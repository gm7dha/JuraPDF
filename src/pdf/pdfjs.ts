/**
 * Reading and drawing PDFs, with Mozilla's pdf.js (the engine inside
 * Firefox's PDF viewer). It does the heavy work in a background worker so
 * the window never freezes.
 */
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";
import workerUrl from "virtual:pdfjs-worker-url";
import { canDrawOff, drawHere, drawOff, noteForDrawing } from "./drawOffThread";

import type { Size } from "../model/zoom";
import { formBoxesFrom, type FormBox } from "../model/forms";
import { linkBoxesFrom, namedPage, type LinkBox } from "../model/links";
import { pageOf } from "./bookmarks";
import { textBoxFrom, type TextBox } from "../model/redact";
import { bitDetailsFrom, type BitDetails, type RunFont, type WordRun } from "../model/replace";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type { PDFDocumentProxy, PDFPageProxy };

/** The PDF needs a password (`wrong`: the one given didn't work). */
export class NeedsPassword extends Error {
  constructor(public wrong: boolean) {
    super(wrong ? "That password didn't open it." : "This PDF is protected by a password.");
  }
}

/** One background worker shared by every PDF opened (each version kept for Undo is one). */
let worker: pdfjs.PDFWorker | null = null;

/** Open a PDF from its bytes. The bytes are copied, so the caller's copy stays usable. */
export async function loadPdf(bytes: Uint8Array, password?: string): Promise<PDFDocumentProxy> {
  const base = import.meta.env.BASE_URL;
  worker ??= new pdfjs.PDFWorker();
  const task = pdfjs.getDocument({
    worker,
    data: bytes.slice(),
    password,
    // Character maps (for Chinese, Japanese and Korean text) and the standard fonts,
    // served with the app (see vite.config.ts) so they also work offline.
    cMapUrl: `${base}pdfjs/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}pdfjs/standard_fonts/`,
    isEvalSupported: false,
    // Let Chrome and Edge unpack JPG pictures themselves: far quicker for scanned pages.
    // (The worker is changed so JPGs with a "which way up" note still go the slow, careful way: see vite.config.ts.)
    isImageDecoderSupported: true,
  });
  try {
    const doc = await task.promise;
    // Pages are drawn away from the window where the browser allows (see drawWorker.ts).
    noteForDrawing(linkOf(doc), bytes, workerUrl, password);
    return doc;
  } catch (e) {
    if (e instanceof Error && e.name === "PasswordException") {
      throw new NeedsPassword((e as Error & { code?: number }).code === pdfjs.PasswordResponses.INCORRECT_PASSWORD);
    }
    throw e;
  }
}

/**
 * Start pdf.js's reader worker before any PDF is opened, so the first one opens without waiting for it
 * (about a sixth sooner in a test). The page-drawing workers aren't started early: that gained nothing.
 */
export function warmReader(): void {
  worker ??= new pdfjs.PDFWorker();
}

/** Every page's size in points, as it shows (turned pages already turned). */
export async function pageSizes(doc: PDFDocumentProxy): Promise<Size[]> {
  // Asked for all at once: the background worker answers them in a stream rather than one round trip each.
  const pages = await Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc.getPage(i + 1)));
  return pages.map((page) => {
    const vp = page.getViewport({ scale: 1 });
    return [vp.width, vp.height];
  });
}

/** pdf.js's own link between a document and its pages (the same object for both). */
const linkOf = (of: PDFDocumentProxy | PDFPageProxy): object => (of as unknown as { _transport: object })._transport;

/** Largest canvas we draw, in pixels (big canvases crash some browsers, Safari especially). */
const MAX_PIXELS = 16_000_000;

/**
 * Draw a page onto a canvas, `cssScale` CSS pixels per point, sharp on
 * high-resolution screens. Returns the task so it can be cancelled.
 */
export function drawPage(page: PDFPageProxy, canvas: HTMLCanvasElement | OffscreenCanvas, cssScale: number, pixelRatio = window.devicePixelRatio || 1): RenderTask {
  const { viewport, ratio, width, height } = drawSize(page, cssScale, pixelRatio);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false }) as CanvasRenderingContext2D | null;
  if (!ctx) throw new Error("This browser couldn't draw the page.");
  return page.render({
    canvasContext: ctx,
    viewport,
    transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
  });
}

/** How big a page's drawing is, in pixels, and how many pixels to a CSS pixel. */
function drawSize(page: PDFPageProxy, cssScale: number, pixelRatio: number) {
  const viewport = page.getViewport({ scale: cssScale });
  let ratio = pixelRatio;
  if (viewport.width * viewport.height * ratio * ratio > MAX_PIXELS) ratio = Math.sqrt(MAX_PIXELS / (viewport.width * viewport.height));
  return { viewport, ratio, width: Math.max(1, Math.floor(viewport.width * ratio)), height: Math.max(1, Math.floor(viewport.height * ratio)) };
}

/** A finished picture on a still ("bitmaprenderer") canvas, or an ordinary one where there are none. */
function stillOf(picture: ImageBitmap): HTMLCanvasElement {
  const still = document.createElement("canvas");
  still.width = picture.width;
  still.height = picture.height;
  const shower = still.getContext("bitmaprenderer");
  if (shower) shower.transferFromImageBitmap(picture);
  else {
    still.getContext("2d")?.drawImage(picture, 0, 0);
    picture.close();
  }
  return still;
}

/**
 * Draw a page as a still picture, away from the window where the browser
 * allows it (so scrolling never waits on it), else in the window (`drawHereStill`).
 */
export function drawStill(page: PDFPageProxy, cssScale: number, pixelRatio = window.devicePixelRatio || 1): { promise: Promise<HTMLCanvasElement>; cancel(): void } {
  const link = linkOf(page);
  if (!canDrawOff(link)) return drawHereStill(page, cssScale, pixelRatio);
  const { ratio, width, height } = drawSize(page, cssScale, pixelRatio);
  const off = drawOff(link, page.pageNumber - 1, cssScale, ratio, width, height);
  let cancelled = false;
  let cancelAgain = () => {};
  const promise = off.promise.then(
    (picture) => {
      if (cancelled) {
        picture.close();
        throw Object.assign(new Error("Rendering cancelled"), { name: "RenderingCancelledException" });
      }
      return stillOf(picture);
    },
    (e: unknown) => {
      if (isCancelled(e) || cancelled) throw e;
      // Couldn't be drawn away from the window: this version is drawn here from now on
      // (unless the worker had just let it go, when only this page is).
      if (!(e instanceof Error && e.name === "NotOpenThere")) drawHere(link);
      const again = drawHereStill(page, cssScale, pixelRatio);
      cancelAgain = again.cancel;
      return again.promise;
    },
  );
  return {
    promise,
    cancel: () => {
      cancelled = true;
      off.cancel();
      cancelAgain();
    },
  };
}

/**
 * Draw a page as a still picture: drawn on a canvas that isn't on the page, then
 * handed to a "bitmaprenderer" canvas. The browser shows a still picture as it
 * is, instead of copying the whole drawing again each time the window is painted
 * (which made scrolling stutter). Same sizes as `drawPage`.
 */
function drawHereStill(page: PDFPageProxy, cssScale: number, pixelRatio: number): { promise: Promise<HTMLCanvasElement>; cancel(): void } {
  // Drawn off the page where the browser allows it, so the finished drawing is handed over as it is,
  // without being copied (copying a big page took the browser a twentieth of a second or more each time).
  const off = typeof OffscreenCanvas === "function" && offscreenWorks ? new OffscreenCanvas(1, 1) : null;
  const canvas = off ?? document.createElement("canvas");
  const task = drawPage(page, canvas, cssScale, pixelRatio);
  let cancelled = false;
  const promise = task.promise.then(
    async () => {
      try {
        const picture = off ? off.transferToImageBitmap() : await createImageBitmap(canvas);
        const still = document.createElement("canvas");
        still.width = picture.width;
        still.height = picture.height;
        const shower = still.getContext("bitmaprenderer");
        if (!shower || cancelled) {
          if (!shower && off) {
            // No still pictures in this browser: draw the picture on an ordinary canvas.
            still.getContext("2d")?.drawImage(picture, 0, 0);
            picture.close();
            return still;
          }
          picture.close();
          return off ? still : (canvas as HTMLCanvasElement);
        }
        shower.transferFromImageBitmap(picture);
        // The drawing's own memory can go now.
        canvas.width = canvas.height = 0;
        return still;
      } catch {
        // An older browser: the ordinary canvas.
        if (off) throw new Error("This browser couldn't show the page.");
        return canvas as HTMLCanvasElement;
      }
    },
    (e: unknown) => {
      // A browser whose off-the-page canvases can't draw PDFs: ordinary canvases from now on.
      if (off && !isCancelled(e)) {
        offscreenWorks = false;
        if (!cancelled) {
          const again = drawHereStill(page, cssScale, pixelRatio);
          cancelAgain = again.cancel;
          return again.promise;
        }
      }
      throw e;
    },
  );
  let cancelAgain = () => {};
  return {
    promise,
    cancel: () => {
      cancelled = true;
      task.cancel();
      cancelAgain();
    },
  };
}

/** Whether pages can be drawn on canvases off the page (turned off for good if one fails). */
let offscreenWorks = true;

/**
 * Lay the page's words over the drawing (invisible) so they can be selected,
 * copied and found. `spans()` gives one span per bit of words, in the same order
 * as `pageTextBits` (for highlighting what the search bar finds).
 */
export function drawTextLayer(page: PDFPageProxy, container: HTMLElement, cssScale: number): { cancel(): void; promise: Promise<void>; spans(): HTMLElement[] } {
  const viewport = page.getViewport({ scale: cssScale });
  container.replaceChildren();
  const layer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container, viewport });
  // Handed back at once, so a page whose PDF changes mid-way can stop it before its words land.
  return { cancel: () => layer.cancel(), promise: layer.render(), spans: () => layer.textDivs };
}

/**
 * Keep only the ink: anything pale (a see-through watermark, a highlight, a
 * coloured background) turns white, the rest grey to black, so faint marks
 * don't muddle the words when they're read.
 */
function inkOnly(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = image.data;
  for (let i = 0; i < px.length; i += 4) {
    const light = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    const v = light > 165 ? 255 : Math.round(light * 0.6);
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  ctx.putImageData(image, 0, 0);
}

/**
 * A page drawn finely for reading the words in its pictures (at `scale`
 * pixels per point, kept under the drawing limit), with the boxes of the words
 * it already has (points from its top-left as shown), so those aren't read twice.
 */
/**
 * How many letters (not spaces) each page's own words have, for finding scanned
 * pages. Gives up (null) as soon as `stop()` says so; lets other work run between pages.
 */
export async function letterCounts(doc: PDFDocumentProxy, stop: () => boolean): Promise<number[] | null> {
  const counts: number[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    if (stop()) return null;
    const page = await doc.getPage(i);
    let n = 0;
    for (const item of (await page.getTextContent()).items) if ("str" in item) n += item.str.replace(/\s+/g, "").length;
    counts.push(n);
    if (i % 8 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  return counts;
}

export async function pageForReading(doc: PDFDocumentProxy, index: number, scale: number): Promise<{ canvas: HTMLCanvasElement; scale: number; words: { x: number; y: number; width: number; height: number }[] }> {
  const page = await doc.getPage(index + 1);
  const unit = page.getViewport({ scale: 1 });
  const fitted = Math.min(scale, Math.sqrt(MAX_PIXELS / (unit.width * unit.height)));
  const canvas = document.createElement("canvas");
  await drawPage(page, canvas, fitted, 1).promise;
  inkOnly(canvas);
  const words: { x: number; y: number; width: number; height: number }[] = [];
  for (const item of (await page.getTextContent()).items) {
    if (!("str" in item) || !item.str.trim()) continue;
    const [a, b, , , e, f] = pdfjs.Util.transform(unit.transform, item.transform);
    // Only words running across the page as shown: a slanted watermark's box would cover half the page.
    if (Math.abs(b) > Math.abs(a) * 0.05 || a <= 0) continue;
    const height = Math.hypot(a, b) || item.height;
    words.push({ x: e, y: f - height, width: item.width, height: height * 1.2 });
  }
  return { canvas, scale: fitted, words };
}

export type { RunFont, WordRun, BitDetails } from "../model/replace";

/** Whether pdf.js put a font of this name into the browser (it does for most fonts carried in a PDF). */
function inBrowser(family: string): boolean {
  if (typeof document === "undefined" || !document.fonts) return false;
  for (const face of document.fonts) if (face.family.replace(/^["']|["']$/g, "") === family && face.status === "loaded") return true;
  return false;
}

/** What pdf.js knows of a font it has loaded for a page. */
function fontFacts(page: PDFPageProxy, loadedName: string): RunFont | null {
  try {
    if (!page.commonObjs.has(loadedName)) return null;
    const f = page.commonObjs.get(loadedName) as { name?: string; bold?: boolean; black?: boolean; italic?: boolean };
    if (!f?.name) return null;
    return { base: f.name, bold: !!(f.bold || f.black) || /bold|black|heavy/i.test(f.name), italic: !!f.italic || /italic|oblique/i.test(f.name), screen: inBrowser(loadedName) ? loadedName : undefined };
  } catch {
    return null;
  }
}

/** The browser font pdf.js loaded for the font a page's PDF calls `base`, if any (to type in). */
export async function screenFontFor(doc: PDFDocumentProxy, index: number, base: string): Promise<string | undefined> {
  const page = await doc.getPage(index + 1);
  const content = await page.getTextContent();
  for (const name of Object.keys(content.styles)) {
    const f = fontFacts(page, name);
    if (f?.base === base) return f.screen;
  }
  return undefined;
}

/** The runs of words on a page that run straight across it as shown. */
export async function wordRuns(doc: PDFDocumentProxy, index: number): Promise<WordRun[]> {
  return (await pageBitDetails(doc, index)).flatMap((d) => (d.run ? [d.run] : []));
}

/** A page's words in reading order, each marked where its line ends. */
export async function pageTextBits(doc: PDFDocumentProxy, index: number): Promise<{ str: string; hasEOL: boolean }[]> {
  const page = await doc.getPage(index + 1);
  const content = await page.getTextContent();
  return content.items.filter((i) => "str" in i).map((i) => ({ str: (i as { str: string }).str, hasEOL: !!(i as { hasEOL?: boolean }).hasEOL }));
}

/** A page as a picture file (PNG or JPG) at `dpi` dots to the inch. */
export async function pagePicture(doc: PDFDocumentProxy, index: number, dpi: number, type: "png" | "jpg"): Promise<Uint8Array> {
  const page = await doc.getPage(index + 1);
  const canvas = document.createElement("canvas");
  const unit = page.getViewport({ scale: 1 });
  const scale = Math.min(dpi / 72, Math.sqrt(MAX_PIXELS / (unit.width * unit.height)));
  // Drawn on white (pages are paper; a PNG would otherwise keep see-through gaps).
  await drawPage(page, canvas, scale, 1).promise;
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type === "png" ? "image/png" : "image/jpeg", 0.92));
  if (!blob) throw new Error("This browser couldn't make the picture.");
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Draw part of a page onto a canvas the size it already is: `scale` canvas
 * pixels per point, the canvas's top-left at (`left`, `top`) canvas pixels from
 * the page's top-left (the magnifying glass).
 */
export function drawPart(page: PDFPageProxy, canvas: HTMLCanvasElement, scale: number, left: number, top: number): RenderTask {
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("This browser couldn't draw the page.");
  return page.render({ canvasContext: ctx, viewport: page.getViewport({ scale }), transform: [1, 0, 0, 1, -left, -top] });
}

/**
 * A picture of part of a page (points from its top-left as shown), `dpi` dots
 * to the inch (fewer for a very big part), as a PNG.
 */
export async function areaPicture(doc: PDFDocumentProxy, index: number, area: { x: number; y: number; width: number; height: number }, dpi: number): Promise<Blob> {
  const page = await doc.getPage(index + 1);
  const scale = Math.min(dpi / 72, Math.sqrt(MAX_PIXELS / Math.max(1, area.width * area.height)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(area.width * scale));
  canvas.height = Math.max(1, Math.round(area.height * scale));
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("This browser couldn't draw the page.");
  await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale }), transform: [1, 0, 0, 1, -area.x * scale, -area.y * scale] }).promise;
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("This browser couldn't make the picture.");
  return blob;
}

/** True when an error is just a drawing that was stopped on purpose (the page scrolled away or the zoom changed). */
export function isCancelled(e: unknown): boolean {
  return e instanceof Error && e.name === "RenderingCancelledException";
}

/** The form boxes on a page that can be filled in (points from its top-left, as shown). */
export async function formBoxes(page: PDFPageProxy): Promise<FormBox[]> {
  const viewport = page.getViewport({ scale: 1 });
  const annotations = await page.getAnnotations({ intent: "display" });
  return formBoxesFrom(annotations, (rect) => viewport.convertToViewportRectangle(rect));
}

/**
 * Each bit of a page's words (in the same order as `pageTextBits`) with its box
 * as shown, in points from the top-left; `usable` is false for mirrored words,
 * and `hasEOL` marks the end of a line.
 */
export async function pageTextBoxes(doc: PDFDocumentProxy, index: number): Promise<(TextBox & { usable: boolean; hasEOL: boolean })[]> {
  const page = await doc.getPage(index + 1);
  const unit = page.getViewport({ scale: 1 });
  const out: (TextBox & { usable: boolean; hasEOL: boolean })[] = [];
  for (const item of (await page.getTextContent()).items) {
    if (!("str" in item)) continue;
    const box = textBoxFrom(item.str, pdfjs.Util.transform(unit.transform, item.transform), item.width, item.height);
    if (box) out.push({ ...box, hasEOL: item.hasEOL });
  }
  return out;
}

/**
 * Page `index` drawn as a JPG picture at `dpi`, with black boxes over `marks`
 * (points from the top-left as shown). Notes and form boxes aren't drawn: the
 * ones left on the page still show by themselves.
 */
export async function pageBlackedOut(doc: PDFDocumentProxy, index: number, dpi: number, marks: readonly { x: number; y: number; width: number; height: number }[]): Promise<Uint8Array> {
  const page = await doc.getPage(index + 1);
  const unit = page.getViewport({ scale: 1 });
  const scale = Math.min(dpi / 72, Math.sqrt(MAX_PIXELS / (unit.width * unit.height)));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("This browser couldn't draw the page.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, annotationMode: pdfjs.AnnotationMode.DISABLE }).promise;
  ctx.fillStyle = "#000";
  for (const m of marks) ctx.fillRect(Math.floor(m.x * scale), Math.floor(m.y * scale), Math.ceil(m.width * scale) + 1, Math.ceil(m.height * scale) + 1);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) throw new Error("This browser couldn't make the picture.");
  return new Uint8Array(await blob.arrayBuffer());
}

/** A page's links, as shown, with where in the PDF each goes worked out. */
export async function pageLinks(doc: PDFDocumentProxy, index: number): Promise<LinkBox[]> {
  const page = await doc.getPage(index + 1);
  const viewport = page.getViewport({ scale: 1 });
  const links = linkBoxesFrom(await page.getAnnotations({ intent: "display" }), (rect) => viewport.convertToViewportRectangle(rect));
  for (const l of links) {
    if (l.dest) l.page = (await pageOf(doc, l.dest)) ?? undefined;
    else if (l.named) l.page = namedPage(l.named, index, doc.numPages) ?? undefined;
  }
  return links;
}

/** The page labels the PDF asks readers to show (i, ii, iii, 1, 2 …), or null when it has none. */
export async function pageLabelsOf(doc: PDFDocumentProxy): Promise<string[] | null> {
  try {
    return await doc.getPageLabels();
  } catch {
    return null;
  }
}

/** Every bit of a page's words with its box, its run, and whether JuraPDF wrote it. */
export async function pageBitDetails(doc: PDFDocumentProxy, index: number): Promise<BitDetails[]> {
  const page = await doc.getPage(index + 1);
  const unit = page.getViewport({ scale: 1 });
  const content = await page.getTextContent({ includeMarkedContent: true });
  return bitDetailsFrom(content.items, content.styles, unit.transform, (name) => fontFacts(page, name));
}

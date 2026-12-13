/**
 * Pages already drawn, kept for a moment so a page that comes back (the next
 * page in one-page view, or one scrolled back to) shows at once instead of
 * being drawn again. A few are kept per version of the PDF; the oldest go first.
 */
import { DrawQueue } from "../model/drawQueue";
import { drawStill, type PDFDocumentProxy } from "../pdf/pdfjs";

/** Every page drawing waits its turn here: the page in the window first, two at a time. */
export const drawQueue = new DrawQueue(2);
if (typeof window !== "undefined" && location.search.includes("smoke")) (window as unknown as { __dq: unknown }).__dq = drawQueue;

/** Drawing ahead of time waits behind every page that's actually near the window. */
const AHEAD = 1e9;

/** Every version keeps at least this many drawings, whatever their size. */
const LEAST = 8;
/** Drawings kept in all, counted in pixels (about 4 bytes each): enough to flick back through a few dozen pages at once. */
const MOST_PIXELS = 72_000_000;

const kept = new WeakMap<PDFDocumentProxy, Map<string, HTMLCanvasElement>>();
const drawing = new WeakMap<PDFDocumentProxy, Set<string>>();
/** Every kept drawing, oldest first, so the oldest go first when the pixels add up. */
const order: { doc: WeakRef<PDFDocumentProxy>; key: string; pixels: number }[] = [];
let pixelsKept = 0;
/** Small drawings of each page (the page list's pictures), shown stretched while the page itself is drawn. */
const small = new WeakMap<PDFDocumentProxy, Map<number, HTMLCanvasElement>>();

const keyOf = (index: number, scale: number) => `${index}@${scale.toFixed(4)}`;

function forget(at: number): void {
  const [gone] = order.splice(at, 1);
  pixelsKept -= gone.pixels;
  const doc = gone.doc.deref();
  if (doc) kept.get(doc)?.delete(gone.key);
}

/** A drawing of this page at this size, if one is kept. */
export function keptCanvas(doc: PDFDocumentProxy, index: number, scale: number): HTMLCanvasElement | undefined {
  const map = kept.get(doc);
  const key = keyOf(index, scale);
  const canvas = map?.get(key);
  if (map && canvas) {
    // Most recently used goes to the back of the queue.
    map.delete(key);
    map.set(key, canvas);
    const at = order.findIndex((o) => o.key === key && o.doc.deref() === doc);
    if (at >= 0) order.push(...order.splice(at, 1));
  }
  return canvas;
}

/** Keep a drawing of this page at this size. */
export function keepCanvas(doc: PDFDocumentProxy, index: number, scale: number, canvas: HTMLCanvasElement): void {
  let map = kept.get(doc);
  if (!map) kept.set(doc, (map = new Map()));
  const key = keyOf(index, scale);
  const at = order.findIndex((o) => o.key === key && o.doc.deref() === doc);
  if (at >= 0) forget(at);
  map.set(key, canvas);
  const pixels = canvas.width * canvas.height;
  order.push({ doc: new WeakRef(doc), key, pixels });
  pixelsKept += pixels;
  // The oldest go first, but the version being read keeps a few whatever their size.
  for (let i = 0; pixelsKept > MOST_PIXELS && i < order.length; ) {
    const of = order[i].doc.deref();
    if (of !== doc || (kept.get(of)?.size ?? 0) > LEAST) forget(i);
    else i++;
  }
}

/** A thumbnail of this page was drawn (shown stretched while the page itself is drawn). */
export function keepSmall(doc: PDFDocumentProxy, index: number, canvas: HTMLCanvasElement): void {
  let map = small.get(doc);
  if (!map) small.set(doc, (map = new Map()));
  map.delete(index);
  map.set(index, canvas);
  // The oldest go first (a long PDF's whole page list would take a lot of memory).
  while (map.size > MOST_SMALL) map.delete(map.keys().next().value as number);
}

/** Small pictures kept per PDF. */
const MOST_SMALL = 160;

/**
 * Something to show for this page at once, while it's drawn sharp: a copy of
 * another drawing of it (another zoom, or the page list's picture), the biggest
 * there is, but no bigger than needed.
 */
export function quickPicture(doc: PDFDocumentProxy, index: number, width: number): HTMLCanvasElement | null {
  let best: HTMLCanvasElement | undefined;
  for (const [key, canvas] of kept.get(doc) ?? []) {
    if (!key.startsWith(`${index}@`) || !canvas.width) continue;
    if (!best || Math.abs(canvas.width - width) < Math.abs(best.width - width)) best = canvas;
  }
  const thumb = small.get(doc)?.get(index);
  if (!best || (thumb && thumb.width > best.width && best.width < width / 4)) best = thumb;
  if (!best || !best.width || !best.height) return null;
  // A copy, at most the size needed (the drawing itself may be on show elsewhere).
  const shrink = Math.min(1, width / best.width);
  const copy = document.createElement("canvas");
  copy.width = Math.max(1, Math.round(best.width * shrink));
  copy.height = Math.max(1, Math.round(best.height * shrink));
  const ctx = copy.getContext("2d", { alpha: false });
  if (!ctx) return null;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(best, 0, 0, copy.width, copy.height);
  return copy;
}

/** The page being read, so drawings made ahead of time that are no longer wanted can be skipped. */
let readingAt = 0;
export function readingPage(index: number): void {
  readingAt = index;
}

/** How far ahead (or back) of the page being read a drawing ahead of time is still worth making. */
const AHEAD_REACH = 4;

/** How far either way small pictures are drawn ahead of time, and the most kept per PDF. */
const WARM_AHEAD = 8;
const WARM_BACK = 3;
const SMALL_WIDTH = 260;
const warming = new WeakMap<PDFDocumentProxy, Set<number>>();

/**
 * Small pictures of the pages around the one being read, drawn quietly once
 * everything else is done: a page flicked to before it's drawn shows its small
 * picture at once. Drawing them also has pdf.js read those pages, so drawing
 * them sharp later is quicker too.
 */
export function warmAround(doc: PDFDocumentProxy, at: number, way: 1 | -1 = 1): void {
  if (localStorage.getItem("jurapdf.noWarm")) return;
  let busy = warming.get(doc);
  if (!busy) warming.set(doc, (busy = new Set()));
  const ahead = way > 0 ? WARM_AHEAD : WARM_BACK;
  const back = way > 0 ? WARM_BACK : WARM_AHEAD;
  for (let i = Math.max(0, at - back); i <= Math.min(doc.numPages - 1, at + ahead); i++) {
    if (i === at || busy.has(i) || small.get(doc)?.has(i) || [...(kept.get(doc)?.keys() ?? [])].some((k) => k.startsWith(`${i}@`))) continue;
    busy.add(i);
    const index = i;
    drawQueue.add({
      distance: () => WARM + Math.abs(index - readingAt),
      run: async () => {
        try {
          // (A version let go meanwhile isn't drawn: pdf.js may never finish it.)
          if (doc.loadingTask.destroyed || Math.abs(index - readingAt) > WARM_AHEAD || small.get(doc)?.has(index)) return;
          const page = await doc.getPage(index + 1);
          const width = page.getViewport({ scale: 1 }).width;
          keepSmall(doc, index, await drawStill(page, SMALL_WIDTH / Math.max(1, width), 1).promise);
        } catch {
          // Just not ready early.
        } finally {
          busy.delete(index);
        }
      },
    });
  }
}

/** Small pictures drawn ahead wait behind the pages drawn ahead in full. */
const WARM = AHEAD * 2;

/** Draw a page ahead of time (quietly), so it's ready when it's wanted. */
export async function drawAhead(doc: PDFDocumentProxy, index: number, scale: number): Promise<void> {
  if (index < 0 || index >= doc.numPages || kept.get(doc)?.has(keyOf(index, scale))) return;
  let busy = drawing.get(doc);
  if (!busy) drawing.set(doc, (busy = new Set()));
  const key = keyOf(index, scale);
  if (busy.has(key)) return;
  busy.add(key);
  await new Promise<void>((done) => {
    drawQueue.add({
      // Nearest the page being read first (flicking quickly, the pages just passed don't hold up the ones coming).
      distance: () => AHEAD + Math.abs(index - readingAt),
      run: async () => {
        try {
          if (doc.loadingTask.destroyed || kept.get(doc)?.has(key) || Math.abs(index - readingAt) > AHEAD_REACH) return;
          const page = await doc.getPage(index + 1);
          keepCanvas(doc, index, scale, await drawStill(page, scale).promise);
        } catch {
          // Not drawn ahead: it'll be drawn when it's shown.
        } finally {
          busy.delete(key);
          done();
        }
      },
    });
  });
}

/**
 * The colours of part of a page's drawing (pages are shown as still pictures,
 * which can't be read directly, so the part is copied out first).
 */
export function pixelsOf(canvas: HTMLCanvasElement, x: number, y: number, width: number, height: number): Uint8ClampedArray {
  const copy = document.createElement("canvas");
  copy.width = width;
  copy.height = height;
  const ctx = copy.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser couldn't read the page.");
  ctx.drawImage(canvas, x, y, width, height, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height).data;
}

/**
 * Pages already drawn, kept for a moment so a page that comes back (the next
 * page in one-page view, or one scrolled back to) shows at once instead of
 * being drawn again. A few are kept per version of the PDF; the oldest go first.
 */
import { DrawQueue } from "../model/drawQueue";
import { drawStill, type PDFDocumentProxy } from "../pdf/pdfjs";

/** Every page drawing waits its turn here: the page in the window first, two at a time. */
export const drawQueue = new DrawQueue(2);

/** Drawing ahead of time waits behind every page that's actually near the window. */
const AHEAD = 1e9;

const MOST = 8;
const kept = new WeakMap<PDFDocumentProxy, Map<string, HTMLCanvasElement>>();
const drawing = new WeakMap<PDFDocumentProxy, Set<string>>();

const keyOf = (index: number, scale: number) => `${index}@${scale.toFixed(4)}`;

/** A drawing of this page at this size, if one is kept. */
export function keptCanvas(doc: PDFDocumentProxy, index: number, scale: number): HTMLCanvasElement | undefined {
  const map = kept.get(doc);
  const key = keyOf(index, scale);
  const canvas = map?.get(key);
  if (map && canvas) {
    // Most recently used goes to the back of the queue.
    map.delete(key);
    map.set(key, canvas);
  }
  return canvas;
}

/** Keep a drawing of this page at this size. */
export function keepCanvas(doc: PDFDocumentProxy, index: number, scale: number, canvas: HTMLCanvasElement): void {
  let map = kept.get(doc);
  if (!map) kept.set(doc, (map = new Map()));
  const key = keyOf(index, scale);
  map.delete(key);
  map.set(key, canvas);
  while (map.size > MOST) map.delete(map.keys().next().value as string);
}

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
      distance: () => AHEAD + index,
      run: async () => {
        try {
          if (kept.get(doc)?.has(key)) return;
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

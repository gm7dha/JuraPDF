/**
 * Draws pages away from the window (a "worker": a second line of work the
 * browser runs beside the window), so scrolling and flicking never wait while a
 * big page, a scan especially, is painted. The window sends the PDF's bytes once
 * per version and then asks for pages; each comes back as a finished picture,
 * handed over without copying. Anything that can't be drawn here is drawn in the
 * window as before (`drawOffThread.ts` decides).
 *
 * This file and `pdfjs.ts` are the only ones that use pdf.js directly.
 */
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";

import type { FromDrawer, ToDrawer } from "./drawMessages";

type Scope = {
  postMessage(message: FromDrawer, transfer?: Transferable[]): void;
  addEventListener(type: "message", listener: (e: MessageEvent<ToDrawer>) => void): void;
  fonts?: FontFaceSet;
};
const scope = self as unknown as Scope;

/** Fonts can be loaded here (not every browser allows it away from the window). */
const fontsWork = typeof FontFace === "function" && !!scope.fonts && typeof OffscreenCanvas === "function";

/** pdf.js asks its "document" for canvases (for see-through groups and patterns) and fonts: these stand in. */
const stand = {
  fonts: scope.fonts,
  createElement(name: string) {
    if (name !== "canvas") throw new Error(`No ${name} away from the window`);
    return new OffscreenCanvas(1, 1);
  },
};

let settings: Extract<ToDrawer, { type: "start" }> | null = null;
let reader: pdfjs.PDFWorker | null = null;
/** The versions open here, most recently used last. */
const docs = new Map<number, Promise<PDFDocumentProxy>>();
const busy = new Map<number, number>();
const KEEP = 4;
const tasks = new Map<number, RenderTask>();
const cancelled = new Set<number>();

function forgetOld(): void {
  for (const [id, doc] of docs) {
    if (docs.size <= KEEP) break;
    if (busy.get(id)) continue;
    docs.delete(id);
    scope.postMessage({ type: "closed", doc: id });
    doc.then((d) => d.destroy()).catch(() => {});
  }
}

function open(id: number, bytes: Uint8Array, password?: string): void {
  if (!settings) return;
  // pdf.js reads the PDF in a worker of its own, so this one only draws.
  reader ??= new pdfjs.PDFWorker({ port: new Worker(settings.reader, { type: "module" }) as unknown as null });
  const doc = pdfjs.getDocument({
    worker: reader,
    data: bytes,
    password,
    cMapUrl: settings.cMaps,
    cMapPacked: true,
    standardFontDataUrl: settings.fonts,
    useWorkerFetch: true,
    isEvalSupported: false,
    isImageDecoderSupported: true,
    ownerDocument: stand as unknown as Document,
  }).promise;
  doc.then(
    () => docs.get(id) === doc && scope.postMessage({ type: "opened", doc: id }),
    () => {
      docs.delete(id);
      scope.postMessage({ type: "closed", doc: id });
    },
  );
  docs.set(id, doc);
  forgetOld();
}

async function draw(m: Extract<ToDrawer, { type: "draw" }>): Promise<void> {
  const doc = docs.get(m.doc);
  if (!doc) throw Object.assign(new Error("not open"), { name: "NotOpen" });
  // Most recently used last, so it's kept longest.
  docs.delete(m.doc);
  docs.set(m.doc, doc);
  busy.set(m.doc, (busy.get(m.doc) ?? 0) + 1);
  try {
    const page = await (await doc).getPage(m.page + 1);
    if (cancelled.has(m.job)) throw Object.assign(new Error("cancelled"), { name: "RenderingCancelledException" });
    const viewport = page.getViewport({ scale: m.scale });
    const canvas = new OffscreenCanvas(m.width, m.height);
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("no canvas");
    const task = page.render({
      canvasContext: ctx as unknown as CanvasRenderingContext2D,
      viewport,
      transform: m.ratio === 1 ? undefined : [m.ratio, 0, 0, m.ratio, 0, 0],
    });
    tasks.set(m.job, task);
    await task.promise;
    const picture = canvas.transferToImageBitmap();
    scope.postMessage({ type: "drawn", job: m.job, picture }, [picture]);
  } finally {
    tasks.delete(m.job);
    cancelled.delete(m.job);
    busy.set(m.doc, (busy.get(m.doc) ?? 1) - 1);
    forgetOld();
  }
}

scope.addEventListener("message", (e) => {
  const m = e.data;
  if (m.type === "start") {
    settings = m;
    scope.postMessage({ type: "ready", works: fontsWork });
  } else if (m.type === "open") open(m.doc, m.bytes, m.password);
  else if (m.type === "cancel") {
    cancelled.add(m.job);
    tasks.get(m.job)?.cancel();
  } else if (m.type === "draw") {
    draw(m).catch((err: unknown) => {
      const name = err instanceof Error ? err.name : "Error";
      scope.postMessage({ type: "failed", job: m.job, cancelled: name === "RenderingCancelledException", message: String(err), notOpen: name === "NotOpen" });
    });
  }
});

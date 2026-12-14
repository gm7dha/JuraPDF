/**
 * The window's side of drawing pages away from it (see `drawWorker.ts`): which
 * versions the worker has, the drawings asked for, and when to give up on it.
 * If the worker can't start, can't load fonts in this browser, or fails a
 * page, that page (or from then on, every page) is drawn in the window instead.
 */
import type { FromDrawer, ToDrawer } from "./drawMessages";

/** A version: its bytes, the workers it was sent to, and those that have read it and can draw it. */
type Known = { id: number; bytes: Uint8Array; password?: string; sent: Set<Worker>; ready: Set<Worker> };
/** Each version's bytes, by pdf.js's own link between a document and its pages. */
const known = new WeakMap<object, Known>();
/** The same, by number (for the workers' answers), let go with the version. */
const byId = new Map<number, WeakRef<Known>>();
let nextDoc = 1;
let nextJob = 1;
/** The smoke test checks pages really are drawn in the workers. */
const smoke = typeof location !== "undefined" && location.search.includes("smoke") ? (window as unknown as { __drawnOff?: number }) : null;
/** Bigger PDFs aren't copied to the worker (it would hold a second copy). */
const MOST_BYTES = 80_000_000;
/** A drawing that takes longer than this is drawn in the window instead (the worker may be stuck). */
const LONGEST = 15_000;

/** Two workers, so two pages are drawn at once (each reads the PDF for itself). */
const HOW_MANY = Number(localStorage.getItem("jurapdf.drawers")) || Math.max(1, Math.min(2, (navigator.hardwareConcurrency || 2) - 2));
let workers: Worker[] = [];
const jobsOn = new Map<Worker, number>();
/** null: not known yet; false: drawn in the window from now on. */
let works: boolean | null = null;
let failures = 0;
const waiting = new Map<number, { on: Worker; done(p: ImageBitmap): void; fail(e: Error): void }>();
const refused = new WeakSet<object>();


function giveUp(): void {
  works = false;
  for (const w of waiting.values()) w.fail(new Error("The page-drawing worker stopped"));
  waiting.clear();
  for (const w of workers) w.terminate();
  workers = [];
}

/** Start the workers (once), if this browser can. */
function start(readerUrl: string): void {
  if (workers.length || works === false) return;
  if (typeof Worker !== "function" || typeof OffscreenCanvas !== "function" || localStorage.getItem("jurapdf.drawHere")) {
    works = false;
    return;
  }
  const at = (path: string) => new URL(path, location.href).href;
  const base = import.meta.env.BASE_URL;
  let ready = 0;
  for (let n = 0; n < HOW_MANY; n++) {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./drawWorker.ts", import.meta.url), { type: "module" });
    } catch {
      giveUp();
      return;
    }
    workers.push(worker);
    jobsOn.set(worker, 0);
    worker.addEventListener("error", giveUp);
    worker.addEventListener("message", (e: MessageEvent<FromDrawer>) => {
      const m = e.data;
      if (!m || typeof m !== "object" || !("type" in m)) return;
      if (m.type === "ready") {
        if (!m.works) giveUp();
        else if (++ready === HOW_MANY) works = true;
        return;
      }
      if (m.type === "opened" || m.type === "closed") {
        const doc = byId.get(m.doc)?.deref();
        if (m.type === "opened") doc?.ready.add(worker);
        else {
          doc?.ready.delete(worker);
          doc?.sent.delete(worker);
        }
        if (!doc) byId.delete(m.doc);
        return;
      }
      const w = waiting.get(m.job);
      waiting.delete(m.job);
      if (w) jobsOn.set(w.on, (jobsOn.get(w.on) ?? 1) - 1);
      if (m.type === "drawn") {
        w?.done(m.picture);
        if (smoke) smoke.__drawnOff = (smoke.__drawnOff ?? 0) + 1;
      }
      else if (m.cancelled) w?.fail(Object.assign(new Error("Rendering cancelled"), { name: "RenderingCancelledException" }));
      // The worker had let that version go meanwhile: just this page is drawn in the window.
      else if (m.notOpen) w?.fail(Object.assign(new Error("Not open in the worker"), { name: "NotOpenThere" }));
      else {
        // A few failures and the window draws everything itself.
        if (++failures >= 3) giveUp();
        w?.fail(new Error(m.message));
      }
    });
    const hello: ToDrawer = { type: "start", reader: at(readerUrl), cMaps: at(`${base}pdfjs/cmaps/`), fonts: at(`${base}pdfjs/standard_fonts/`) };
    worker.postMessage(hello);
  }
}

/** A version was opened: note its bytes so the worker can be given them when it's first drawn. */
export function noteForDrawing(link: object, bytes: Uint8Array, readerUrl: string, password?: string): void {
  if (bytes.length > MOST_BYTES) return;
  const doc: Known = { id: nextDoc++, bytes, password, sent: new Set(), ready: new Set() };
  known.set(link, doc);
  byId.set(doc.id, new WeakRef(doc));
  start(readerUrl);
}

/**
 * Whether this page can be drawn by a worker now. A version no worker has read
 * yet is sent to them all, and drawn in the window meanwhile (it's read there
 * already, so the first pages after opening or a change show soonest).
 */
export function canDrawOff(link: object): boolean {
  const doc = known.get(link);
  if (works !== true || !workers.length || !doc || refused.has(link)) return false;
  for (const w of workers) {
    if (doc.sent.has(w)) continue;
    doc.sent.add(w);
    const copy = doc.bytes.slice();
    const open: ToDrawer = { type: "open", doc: doc.id, bytes: copy, password: doc.password };
    w.postMessage(open, [copy.buffer]);
  }
  return doc.ready.size > 0;
}

/** This version failed in the worker: draw it in the window from now on. */
export function drawHere(link: object): void {
  refused.add(link);
}

/** Have the worker draw a page; the picture comes back ready to show. */
export function drawOff(link: object, page: number, scale: number, ratio: number, width: number, height: number): { promise: Promise<ImageBitmap>; cancel(): void } {
  const doc = known.get(link)!;
  // The least busy worker that has read this version.
  const ready = workers.filter((w) => doc.ready.has(w));
  const on = ready.reduce((a, b) => ((jobsOn.get(b) ?? 0) < (jobsOn.get(a) ?? 0) ? b : a));
  const job = nextJob++;
  jobsOn.set(on, (jobsOn.get(on) ?? 0) + 1);
  const promise = new Promise<ImageBitmap>((done, fail) => {
    const timer = setTimeout(() => {
      if (!waiting.delete(job)) return;
      jobsOn.set(on, (jobsOn.get(on) ?? 1) - 1);
      if (++failures >= 3) giveUp();
      fail(new Error("The page took too long to draw away from the window"));
    }, LONGEST);
    waiting.set(job, {
      on,
      done: (p) => {
        clearTimeout(timer);
        done(p);
      },
      fail: (e) => {
        clearTimeout(timer);
        fail(e);
      },
    });
  });
  const draw: ToDrawer = { type: "draw", job, doc: doc.id, page, scale, ratio, width, height };
  on.postMessage(draw);
  const cancel: ToDrawer = { type: "cancel", job };
  return { promise, cancel: () => on.postMessage(cancel) };
}

/**
 * How smoothly the pages scroll with a mouse wheel: builds a PDF of busy pages
 * (LINES lines drawn on each), drops it on the built app in headless Chromium
 * (DPR: screen sharpness, 2 like a Retina screen), turns the wheel NOTCHES times
 * (DELTA pixels, every GAP ms) and reports long pauses ("long tasks"), slow
 * frames and how often a page in the window was still blank.
 * Run `npm run build` first, then `npm run bench:scroll`.
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { chromium } from "playwright";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const PAGES = 120;
const dist = "dist",
  base = "/JuraPDF/";
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};
const server = createServer(async (req, res) => {
  let path = new URL(req.url, "http://x").pathname;
  if (path.startsWith(base)) path = path.slice(base.length - 1);
  if (path === "/") path = "/index.html";
  try {
    const d = await readFile(join(dist, path));
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" });
    res.end(d);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(4176, "127.0.0.1", r));
const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.Helvetica);
for (let p = 0; p < PAGES; p++) {
  const page = doc.addPage([595, 842]);
  page.drawText(`Page ${p + 1}`, { x: 50, y: 790, size: 24, font });
  for (let l = 0; l < 60; l++)
    page.drawText(`Line ${l} ${p}: the quick brown fox jumps over the lazy dog, again and again and again.`, { x: 40, y: 760 - l * 12, size: 9, font });
  for (let k = 0; k < Number(process.env.LINES || 300); k++)
    page.drawLine({
      start: { x: 20 + ((k * 7) % 550), y: 20 + ((k * 13) % 800) },
      end: { x: 30 + ((k * 11) % 550), y: 40 + ((k * 3) % 800) },
      thickness: 0.5,
      color: rgb((k % 300) / 300, 0.2, 0.5),
    });
}
const pdf = Buffer.from(await doc.save());
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: Number(process.env.DPR || 2) });
const page = await ctx.newPage();
await page.goto(`http://127.0.0.1:4176${base}?smoke`);
await page.getByText("Open a PDF to get started").waitFor();
await page.evaluate(async (b64) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const dt = new DataTransfer();
  dt.items.add(new File([bytes], "Big.pdf", { type: "application/pdf" }));
  window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
}, pdf.toString("base64"));
await page.waitForFunction(() => document.querySelector('.page[data-page="1"].drawn'), null, { timeout: 60000 });
await page.waitForTimeout(1500);
await page.evaluate(() => {
  const w = (window.__prof = { long: [], frames: [], blank: 0, samples: 0, wheelLag: [] });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) w.long.push(Math.round(e.duration));
  }).observe({ type: "longtask" });
  let last = performance.now();
  const sc = document.querySelector(".page-scroller");
  const tick = (t) => {
    w.frames.push(t - last);
    last = t;
    // Is any page in the window still blank?
    const r = sc.getBoundingClientRect();
    for (const p of document.querySelectorAll(".page")) {
      const b = p.getBoundingClientRect();
      if (b.bottom > r.top && b.top < r.bottom) {
        w.samples++;
        if (!p.classList.contains("drawn")) w.blank++;
      }
    }
    w.raf = requestAnimationFrame(tick);
  };
  w.raf = requestAnimationFrame(tick);
  sc.addEventListener(
    "wheel",
    (e) => {
      const t0 = e.timeStamp;
      requestAnimationFrame(() => w.wheelLag.push(performance.now() - t0));
    },
    { passive: true },
  );
});
await page.mouse.move(700, 500);
const NOTCHES = Number(process.env.NOTCHES || 80),
  GAP = Number(process.env.GAP || 60);
const t0 = Date.now();
for (let i = 0; i < NOTCHES; i++) {
  await page.mouse.wheel(0, Number(process.env.DELTA || 100));
  await page.waitForTimeout(GAP);
}
const dur = Date.now() - t0;
await page.waitForTimeout(300);
const r = await page.evaluate(() => {
  cancelAnimationFrame(window.__prof.raf);
  return window.__prof;
});
const cur = await page.evaluate(() => window.jurapdfStore.getState().currentPage);
const f = r.frames.slice(1).sort((a, b) => a - b);
const q = (a, p) => a[Math.floor(a.length * p)]?.toFixed(0);
const lag = r.wheelLag.sort((a, b) => a - b);
console.log(
  JSON.stringify({
    dpr: Number(process.env.DPR || 2),
    scrolledTo: cur + 1,
    ms: dur,
    longTasks: r.long.length,
    longTotal: r.long.reduce((a, b) => a + b, 0),
    longMax: Math.max(0, ...r.long),
    frameP50: q(f, 0.5),
    frameP95: q(f, 0.95),
    frameMax: f.at(-1)?.toFixed(0),
    framesOver50: f.filter((x) => x > 50).length,
    wheelLagP50: q(lag, 0.5),
    wheelLagP95: q(lag, 0.95),
    blankShare: (r.blank / Math.max(1, r.samples)).toFixed(2),
  }),
);
await browser.close();
server.close();

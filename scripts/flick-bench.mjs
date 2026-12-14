/**
 * How quickly pages show while flicking through them: builds a PDF (busy
 * drawings, or with SCANS=1 big photos like a scanned document), opens it in
 * headless Chromium and presses a key FLIPS times, GAP ms apart: → in the
 * usual view, ↓ with one page at a time (ONE=1). For each flip it notes how
 * long until something showed on the new page (a quick picture counts) and
 * until it was sharp, how often the page in the window was blank, how long the
 * flips really took (a busy window holds up the keys) and how long the window
 * was busy in all ("long tasks"). HERE=1 draws pages in the window, not in the
 * page-drawing workers, to compare.
 * Run `npm run build` first, then `npm run bench:flick`.
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { chromium } from "playwright";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";


const FLIPS = Number(process.env.FLIPS || 30);
const GAP = Number(process.env.GAP || 120);
const ONE = process.env.ONE === "1";
const SCANS = process.env.SCANS === "1";
const PAGES = SCANS ? 30 : 80;
const dist = "dist",
  base = "/JuraPDF/";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };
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
await new Promise((r) => server.listen(4177, "127.0.0.1", r));
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: Number(process.env.DPR || 2) });
const page = await ctx.newPage();
await page.goto(`http://127.0.0.1:4177${base}?smoke${process.env.NOWARM ? "&nowarm" : ""}${process.env.HERE ? "&drawhere" : ""}${process.env.DRAWERS ? `&drawers=${process.env.DRAWERS}` : ""}`);
await page.getByText("Open a PDF to get started").waitFor();

const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.Helvetica);
const photos = [];
if (SCANS) {
  // A few different "scans" (noisy photos, 1654 × 2339 like A4 at 200 dpi), made by the browser.
  for (let k = 0; k < PAGES; k++) {
    const b64 = await page.evaluate((k) => {
      const c = (window.__scan ??= document.createElement("canvas"));
      c.width = 1654;
      c.height = 2339;
      const g = c.getContext("2d");
      g.fillStyle = "#f4f1ea";
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = "#222";
      g.font = "32px serif";
      for (let l = 0; l < 60; l++) g.fillText(`Scan ${k} line ${l}: the quick brown fox jumps over the lazy dog`, 150, 140 + l * 36);
      const img = g.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < img.data.length; i += 4) {
        const n = (Math.random() - 0.5) * 30;
        img.data[i] += n;
        img.data[i + 1] += n;
        img.data[i + 2] += n;
      }
      g.putImageData(img, 0, 0);
      return c.toDataURL("image/jpeg", 0.8).split(",")[1];
    }, k);
    photos.push(await doc.embedJpg(Buffer.from(b64, "base64")));
  }
}
for (let p = 0; p < PAGES; p++) {
  const pg = doc.addPage([595, 842]);
  if (SCANS) {
    pg.drawImage(photos[p % photos.length], { x: 0, y: 0, width: 595, height: 842 });
    continue;
  }
  pg.drawText(`Page ${p + 1}`, { x: 50, y: 790, size: 24, font });
  for (let l = 0; l < 60; l++) pg.drawText(`Line ${l} ${p}: the quick brown fox jumps over the lazy dog, again and again.`, { x: 40, y: 760 - l * 12, size: 9, font });
  for (let k = 0; k < 600; k++)
    pg.drawLine({
      start: { x: 20 + ((k * 7) % 550), y: 20 + ((k * 13) % 800) },
      end: { x: 30 + ((k * 11) % 550), y: 40 + ((k * 3) % 800) },
      thickness: 0.5,
      color: rgb((k % 300) / 300, 0.2, 0.5),
    });
}
const pdf = Buffer.from(await doc.save());
await page.evaluate((one) => {
  if (window.location.search.includes("nowarm")) localStorage.setItem("jurapdf.noWarm", "1");
  if (window.location.search.includes("drawhere")) localStorage.setItem("jurapdf.drawHere", "1");
  const drawers = new URLSearchParams(window.location.search).get("drawers");
  if (drawers) localStorage.setItem("jurapdf.drawers", drawers);
  localStorage.setItem("jurapdf.onePage", one ? "1" : "0");
  window.jurapdfStore.getState().setOnePage(one);
}, ONE);
await page.evaluate(async (b64) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const dt = new DataTransfer();
  dt.items.add(new File([bytes], "Flick.pdf", { type: "application/pdf" }));
  window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
}, pdf.toString("base64"));
await page.waitForFunction(() => document.querySelector('.page[data-page="1"].drawn'), null, { timeout: 60000 });
await page.waitForTimeout(1500);
await page.evaluate(() => {
  const w = (window.__flick = { asked: {}, seen: {}, sharp: {}, blank: 0, samples: 0, busy: 0 });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) w.busy += e.duration;
  }).observe({ type: "longtask" });
  const tick = () => {
    const cur = window.jurapdfStore.getState().currentPage + 1;
    const p = document.querySelector(`.page[data-page="${cur}"]`);
    const now = performance.now();
    w.samples++;
    const shows = p && (p.classList.contains("drawn") || p.classList.contains("preview"));
    if (!shows) w.blank++;
    if (shows && w.asked[cur] && !w.seen[cur]) w.seen[cur] = now;
    if (p?.classList.contains("drawn") && w.asked[cur] && !w.sharp[cur]) w.sharp[cur] = now;
    w.raf = requestAnimationFrame(tick);
  };
  w.raf = requestAnimationFrame(tick);
});
await page.mouse.move(700, 500);
const key = ONE ? "ArrowDown" : "ArrowRight";
const loopStart = Date.now();
for (let i = 0; i < FLIPS; i++) {
  await page.evaluate(() => (window.__flick.asked[window.jurapdfStore.getState().currentPage + 2] = performance.now()));
  await page.keyboard.press(key);
  await page.waitForTimeout(GAP);
}
const loopMs = Date.now() - loopStart;
await page.waitForTimeout(1500);
const r = await page.evaluate(() => {
  cancelAnimationFrame(window.__flick.raf);
  return { ...window.__flick, end: performance.now() };
});
// Pages flicked past before anything showed are counted apart (they were blank the whole time they were in the window).
const asked = Object.keys(r.asked).filter((n) => Number(n) <= PAGES);
const wait = (m) => asked.filter((n) => m[n]).map((n) => m[n] - r.asked[n]).sort((a, b) => a - b);
const seen = wait(r.seen),
  sharp = wait(r.sharp);
const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))]?.toFixed(0);
console.log(
  JSON.stringify({
    view: ONE ? "one page" : "scrolling",
    scans: SCANS,
    gap: GAP,
    msPerFlip: Math.round(loopMs / FLIPS),
    showP50: q(seen, 0.5),
    showP95: q(seen, 0.95),
    sharpP50: q(sharp, 0.5),
    sharpP95: q(sharp, 0.95),
    flickedPastBlank: asked.filter((n) => !r.seen[n]).length,
    blankShare: (r.blank / Math.max(1, r.samples)).toFixed(2),
    windowBusyMs: Math.round(r.busy),
  }),
);
await browser.close();
server.close();

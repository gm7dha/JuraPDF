/**
 * Browser smoke test: serves the production build, opens it in headless
 * Chromium and does what a person would: drop a PDF on the window → see its
 * pages and thumbnails drawn → select its words → go to a page → zoom in and
 * out → save it → watermark, print → pick, turn, move, delete and add pages.
 * Fails on any console error. Run after `npm run build`.
 *
 * In GitHub Actions, problems are reported as annotations. SMOKE_SCREENSHOT=1
 * also saves smoke.png. CHROMIUM_PATH uses a Chromium already on the computer.
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { chromium } from "playwright";
import { concatTransformationMatrix, drawObject, PDFDict, PDFDocument, PDFName, PDFString, popGraphicsState, pushGraphicsState } from "pdf-lib";

const inCI = process.env.GITHUB_ACTIONS === "true";
const annotate = (level, title, message) => {
  if (inCI) console.log(`::${level} title=${title}::${String(message).replace(/%/g, "%25").replace(/\r?\n/g, "%0A")}`);
  else console.log(`[${level}] ${title}: ${message}`);
};

// The site's base path, as vite.config.ts builds it (CI passes BASE_PATH; default /JuraPDF/).
const wanted = process.env.BASE_PATH || "/JuraPDF/";
const basePath = `/${wanted.replace(/^\/+|\/+$/g, "")}/`.replace(/^\/\/$/, "/");
const dist = process.env.SMOKE_DIST || "dist";
if (!existsSync(join(dist, "index.html"))) {
  annotate("error", "Smoke test", `No build at ${dist}/index.html. Run npm run build first.`);
  process.exit(1);
}

const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
};
const server = createServer(async (req, res) => {
  let path = new URL(req.url, "http://x").pathname;
  if (path.startsWith(basePath)) path = path.slice(basePath.length - 1);
  if (path === "/" || path === "") path = "/index.html";
  try {
    const data = await readFile(join(dist, path));
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404).end("not found");
  }
});
await new Promise((r) => server.listen(4174, "127.0.0.1", r));

/**
 * A small PDF made here: three pages (A4, A4, then A4 landscape), each with
 * a big black box and the words "Smoke page N" in Helvetica.
 */
function testPdf(words = (i) => `Smoke page ${i + 1}`) {
  const sizes = [
    [595, 842],
    [595, 842],
    [842, 595],
  ];
  const objects = [];
  const add = (body) => objects.push(body) && objects.length;
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const pagesId = objects.length + 1 + sizes.length * 2;
  const kids = [];
  for (const [i, [w, h]] of sizes.entries()) {
    const stream = `0 0 0 rg 60 ${h - 300} 200 160 re f\nBT /F1 28 Tf 60 ${h - 100} Td (${words(i)}) Tj ET`;
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  add(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`);
  const catalog = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
// Save by downloading (the real Save window can't be clicked in a headless browser).
await context.addInitScript(() => {
  delete window.showSaveFilePicker;
  delete window.showOpenFilePicker;
  // Pages are shown as still pictures ("bitmaprenderer" canvases), which can't be read directly: copy one out first.
  window.readable = (c) => {
    const k = document.createElement("canvas");
    k.width = c.width;
    k.height = c.height;
    const g = k.getContext("2d", { willReadFrequently: true });
    g.drawImage(c, 0, 0);
    return g;
  };
});
const page = await context.newPage();
const problems = [];

// Tools that live in the view bar's Pages and More lists: open the list first (if it isn't open), then the tool's button.
const PAGES_MENU = new Set(["Organize pages", "Page numbering", "Change paper size", "Reverse page order", "Fronts and backs together", "Add a blank page", "Copy pages", "Split into several PDFs", "Bring in pages from another PDF", "Bring in pages from another PDF or pictures", "Delete pages", "Move down", "Move up", "Save pages as a new PDF", "Save pages as pictures", "Trim pages", "Turn left", "Turn right"]);
const toolButton = async (name, options = {}) => {
  const menu = PAGES_MENU.has(name) ? "Pages" : "More";
  if (!(await page.locator(`.tool-menu[aria-label="${menu}"]`).count())) await page.locator(".tool-menu-button", { hasText: menu }).click();
  return page.locator(`.tool-menu[aria-label="${menu}"]`).getByRole("button", { name, ...options });
};

// Connect to Claude looks for the extension on each of its ports: the ones with nothing there say so in the console.
const liveProbeRefused = (e) => /^WebSocket connection to 'ws:\/\/127\.0\.0\.1:476(5[5-9]|6[0-4])\/jurapdf-live' failed: .*net::ERR_CONNECTION_REFUSED/.test(e);
page.on("console", (msg) => {
  if (msg.type() === "error" && !liveProbeRefused(msg.text())) problems.push(`Console error: ${msg.text()}`);
});
page.on("pageerror", (err) => problems.push(`Page error: ${err.message}`));

let failed = false;
const step = async (name, fn) => {
  try {
    await fn();
    console.log(`✓ ${name}`);
  } catch (e) {
    failed = true;
    if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: `smoke-failed-${name.replace(/[^a-z]+/gi, "-").slice(0, 40)}.png` }).catch(() => {});
    if (process.env.SMOKE_DEBUG) console.log(await page.evaluate(() => JSON.stringify({ compare: window.jurapdfStore.getState().compare, toasts: window.jurapdfStore.getState().toasts }, (k, v) => (k === "forDoc" ? !!v : k === "other" ? v.length : v))).catch(() => ""));
    // What the app was doing, to tell why (drawing held up, a window or bar left open…).
    console.log(
      `  state: ${await page
        .evaluate(() => {
          const s = window.jurapdfStore.getState();
          return JSON.stringify({
            dialog: s.dialog,
            placing: s.placing?.kind ?? null,
            draft: !!s.draft,
            tabs: s.tabs.length,
            queue: window.__dq ? [window.__dq.size, window.__dq.busy] : null,
            pages: [...document.querySelectorAll(".page")].slice(0, 4).map((p) => `${p.dataset.page}:${p.className.replace("page ", "")}:${p.querySelectorAll("canvas").length}:${(p.querySelector(".textLayer")?.textContent ?? "").slice(0, 14)}`),
            tip: !!document.querySelector(".tip.shown, .tip:not([hidden])"),
            overlay: !!document.querySelector(".drop-overlay, .drop-sign"),
          });
        })
        .catch((e) => String(e))}`,
    );
    annotate("error", `Smoke test: ${name}`, e instanceof Error ? `${e.message}${process.env.SMOKE_DEBUG ? `\n${e.stack}` : ""}` : String(e));
  }
};
const expect = (ok, message) => {
  if (!ok) throw new Error(message);
};

/** Wait for the search bar's count to say `text`. */
const countIs = (text) =>
  page.waitForFunction((t) => document.querySelector(".search-count")?.textContent === t, text, { timeout: 15_000 }).catch(async () => {
    throw new Error(`the search count should say "${text}", not "${await page.locator(".search-count").textContent()}"`);
  });

const pdf = testPdf();

await step("the app opens", async () => {
  await page.goto(`http://127.0.0.1:4174${basePath}?smoke`);
  await page.getByText("Open a PDF to get started").waitFor({ timeout: 15_000 });
});

await step("a new PDF of blank pages can be started", async () => {
  await page.locator(".welcome").getByRole("button", { name: "New PDF" }).click();
  const box = page.locator(".modal");
  await box.getByLabel("Name").fill("Smoke new");
  await box.getByLabel("Paper size").selectOption("Letter");
  await box.getByRole("radio", { name: "On its side" }).click();
  await box.getByLabel("How many pages").fill("2");
  await box.getByText("You'll get 2 blank Letter landscape pages").waitFor();
  await box.getByRole("button", { name: "Create" }).click();
  await page.locator(".page").nth(1).waitFor({ timeout: 15_000 });
  expect((await page.locator(".page").count()) === 2, "expected 2 new pages");
  await page.locator(".doc-title", { hasText: "Smoke new" }).waitFor();
  const shown = await page.locator('.page[data-page="1"]').boundingBox();
  expect(Math.abs(shown.width / shown.height - 11 / 8.5) < 0.02, `a Letter page on its side is 11 × 8½: ${shown.width} × ${shown.height}`);
});

await step("a PDF dropped on the window opens", async () => {
  await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "Smoke test.pdf", { type: "application/pdf" }));
    window.dispatchEvent(new DragEvent("dragenter", { dataTransfer: dt, bubbles: true }));
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, pdf.toString("base64"));
  await page.locator(".page").nth(2).waitFor({ timeout: 15_000 });
  expect((await page.locator(".page").count()) === 3, "expected 3 pages");
  expect((await page.locator(".thumb").count()) === 3, "expected 3 thumbnails");
  await page.locator(".viewbar").getByText("of 3").waitFor();
  await page.locator(".doc-title", { hasText: "Smoke test" }).waitFor();
  // The new PDF started before stays open in a tab of its own; closing that tab leaves this one.
  await page.locator(".pdf-tab").nth(1).waitFor();
  expect((await page.locator(".pdf-tab").count()) === 2, "each PDF has a tab");
  await page.getByRole("button", { name: "Close Smoke new" }).click();
  await page.locator(".tab-bar").waitFor({ state: "detached" });
  expect((await page.locator(".page").count()) === 3, "the dropped PDF stays on show");
});

await step("pages and thumbnails are drawn", async () => {
  await page.waitForFunction(() => document.querySelectorAll(".page.drawn canvas").length >= 2 && document.querySelectorAll(".thumb-picture canvas").length === 3, null, {
    timeout: 15_000,
  });
  // The first page has a big black box on it: some dark pixels, not just white.
  const dark = await page.evaluate(() => {
    const c = document.querySelector('.page[data-page="1"] canvas');
    const ctx = window.readable(c);
    const { data } = ctx.getImageData(0, 0, c.width, c.height);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] < 40 && data[i + 1] < 40 && data[i + 2] < 40) n++;
    return n / (c.width * c.height);
  });
  expect(dark > 0.02, `page 1 looks blank (${(dark * 100).toFixed(2)}% dark)`);
  // Page 3 is landscape: wider than tall.
  const box = await page.locator('.page[data-page="3"]').boundingBox();
  expect(box && box.width > box.height, "page 3 should be landscape");
  // Drawn by the page-drawing workers, away from the window, once they've read the PDF (the first pages are drawn
  // in the window meanwhile): zoom in and out so the pages are drawn again.
  let off = false;
  for (let i = 0; i < 10 && !off; i++) {
    await page.evaluate((k) => window.jurapdfStore.getState().setZoom(k % 2 ? "width" : 1.1), i);
    off = await page
      .waitForFunction(() => (window.__drawnOff ?? 0) > 0, null, { timeout: 1500 })
      .then(() => true)
      .catch(() => false);
  }
  await page.evaluate(() => window.jurapdfStore.getState().setZoom("width"));
  expect(off, "pages should be drawn away from the window");
});

await step("the words can be selected", async () => {
  await page.locator('.page[data-page="1"] .textLayer span', { hasText: "Smoke page 1" }).waitFor({ timeout: 10_000 });
});

await step("finding words: highlights, a count, next and previous, then close", async () => {
  await page.locator(".page-scroller").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+f");
  const box = page.getByLabel("Words to find");
  await box.waitFor({ timeout: 5000 });
  // The typing spot goes in once the bar is on the page (the next frame).
  const focused = await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Words to find", null, { timeout: 3000 }).then(() => true, () => false);
  expect(focused, "Ctrl+F should put the typing spot in the search box");
  await box.fill("smoke PAGE");
  await countIs("1 of 3");
  // The place found is coloured in right over its words.
  const hit = page.locator('.page[data-page="1"] .search-hit.current');
  await hit.waitFor({ timeout: 10_000 });
  const hitBox = await hit.boundingBox();
  const words = await page.locator('.page[data-page="1"] .textLayer span', { hasText: "Smoke page 1" }).boundingBox();
  expect(hitBox && words && Math.abs(hitBox.x - words.x) < 3 && Math.abs(hitBox.y - words.y) < 6 && hitBox.width < words.width, "the highlight should sit on the words found");
  await box.press("Enter");
  await countIs("2 of 3");
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 1);
  await page.locator('.page[data-page="2"] .search-hit.current').waitFor({ timeout: 10_000 });
  await box.press("Enter");
  await countIs("3 of 3");
  await page.locator('.page[data-page="3"] .search-hit.current').waitFor({ timeout: 10_000 });
  await box.press("Enter");
  await countIs("1 of 3");
  await box.press("Shift+Enter");
  await countIs("3 of 3");
  await page.getByRole("button", { name: "Previous place found" }).click();
  await countIs("2 of 3");
  await box.fill("page 3");
  await countIs("1 of 1");
  await box.fill("Page 3");
  await page.getByRole("button", { name: "Match capitals" }).click();
  await countIs("Not found");
  await page.getByRole("button", { name: "Match capitals" }).click();
  await countIs("1 of 1");
  await box.fill("no such words");
  await countIs("Not found");
  await box.press("Escape");
  await page.locator(".search-bar").waitFor({ state: "detached", timeout: 5000 });
  expect((await page.locator(".search-hit").count()) === 0, "closing the search should take the colouring off");
  await page.keyboard.press("Home");
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 0);
});

await step("find and replace: every place replaced in one go, the old words no longer found, then undone", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.locator(".page-scroller").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+h");
  const find = page.getByLabel("Words to find");
  await find.fill("smoke page");
  await countIs("1 of 3");
  await page.getByLabel("Replace with").fill("Trial page");
  await page.locator(".replace-row").getByRole("button", { name: "Replace all" }).click();
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n + 1, steps, { timeout: 20_000 });
  const label = await page.evaluate(() => window.jurapdfStore.getState().past.at(-1).label);
  expect(label === "replace “smoke page” with “Trial page” in 3 places", `the undo step naming the replacing: ${label}`);
  const words = await page.evaluate(async () => {
    const doc = window.jurapdfStore.getState().pdf.doc;
    return (await (await doc.getPage(2)).getTextContent()).items.map((i) => i.str).join(" ");
  });
  expect(/Trial page 2/.test(words), `the new words written on page 2: ${words}`);
  // The old words are covered over: searching for them again finds nothing.
  await countIs("Not found");
  await find.fill("trial page");
  await countIs("1 of 3");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("going to a page", async () => {
  await page.locator('.thumb[data-thumb="3"]').click();
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 2);
  // It stays on page 3 once the view has settled, though page 3 (the last) can't scroll to the top.
  await page.waitForTimeout(400);
  expect((await page.evaluate(() => window.jurapdfStore.getState().currentPage)) === 2, "should stay on page 3");
  // (The box updates when the screen next redraws, so wait for it rather than read it straight away.)
  await page.waitForFunction(() => document.querySelector('[aria-label="Page number"]')?.value === "3", null, { timeout: 5000 }).catch(() => {
    throw new Error("page box should say 3");
  });
  const page3 = await page.locator('.page[data-page="3"]').boundingBox();
  expect(page3 && page3.y < 400, "page 3 should be scrolled into view");
  await page.keyboard.press("Home");
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 0);
  const box = page.getByLabel("Page number");
  await box.fill("2");
  await box.press("Enter");
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 1);
});

await step("zooming", async () => {
  const before = await page.locator('.page[data-page="1"]').boundingBox();
  await page.getByRole("button", { name: "100%" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().shownZoom === 1);
  const real = await page.locator('.page[data-page="1"]').boundingBox();
  expect(Math.abs(real.width - (595 * 96) / 72) < 2, `at 100% an A4 page should be ${Math.round((595 * 96) / 72)} px wide, not ${real.width}`);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().shownZoom === 1.1);
  // The page being read stays the same while zooming.
  expect((await page.evaluate(() => window.jurapdfStore.getState().currentPage)) === 1, "zooming should stay on page 2");
  const zoom = page.getByLabel("Zoom", { exact: true });
  await zoom.fill("50%");
  await zoom.press("Enter");
  await page.waitForFunction(() => window.jurapdfStore.getState().shownZoom === 0.5);
  await page.getByRole("button", { name: "Fit to width" }).click();
  const after = await page.locator('.page[data-page="1"]').boundingBox();
  expect(Math.abs(after.width - before.width) < 2, "Fit to width should go back to the size it opened at");
  // Sharp again once the zoom settles.
  await page.waitForFunction(() => {
    const c = document.querySelector('.page[data-page="2"] canvas');
    const p = c?.parentElement?.parentElement;
    return c && p && Math.abs(c.width / window.devicePixelRatio - p.clientWidth) < 3;
  });
});

await step("hiding and showing the page list", async () => {
  await page.getByRole("button", { name: "Page list" }).click();
  expect((await page.locator(".thumbnails").count()) === 0, "the page list should hide");
  await page.getByRole("button", { name: "Page list" }).click();
  await page.locator(".thumbnails").waitFor();
});

await step("making the side panel wider by dragging its edge", async () => {
  const panelWidth = async () => (await page.locator(".side-panel").boundingBox()).width;
  const thumbWidth = async () => (await page.locator('.thumb[data-thumb="1"] .thumb-picture').boundingBox()).width;
  const before = await panelWidth();
  const edge = await page.locator(".side-resize").boundingBox();
  await page.mouse.move(edge.x + edge.width / 2, edge.y + 200);
  await page.mouse.down();
  await page.mouse.move(edge.x + 120, edge.y + 200, { steps: 5 });
  await page.mouse.up();
  const after = await panelWidth();
  expect(Math.abs(after - before - 116) < 6, `the panel should be about 116px wider: ${before} → ${after}`);
  await page.waitForFunction((w) => document.querySelector('.thumb[data-thumb="1"] .thumb-picture').getBoundingClientRect().width > w, before - 40);
  expect((await thumbWidth()) > before - 40, "the page pictures should grow with the panel");
  expect((await page.evaluate(() => localStorage.getItem("jurapdf.sideWidth")))?.includes(`"pages":${Math.round(after)}`), "the width should be remembered");
  // A double-click on the edge goes back to the usual width.
  await page.locator(".side-resize").dblclick();
  await page.waitForFunction((w) => Math.abs(document.querySelector(".side-panel").getBoundingClientRect().width - w) < 2, before);
});

await step("saving", async () => {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save", exact: true }).click()]);
  expect(download.suggestedFilename() === "Smoke test.pdf", `saved as ${download.suggestedFilename()}`);
  const saved = await readFile(await download.path());
  expect(saved.equals(pdf), "the saved PDF should be the same as the one opened");
  await page.locator(".save-state", { hasText: "Saved" }).waitFor();
});

await step("saving on an iPad: the Share list is offered, asking for another tap when it's needed", async () => {
  // A stand-in for the iPad's Share list, which turns down the first try as if the tap was too long ago.
  await page.evaluate(() => {
    window.shared = [];
    const fake = {
      platform: "MacIntel",
      maxTouchPoints: 5,
      canShare: () => true,
      share: async (d) => {
        window.shared.push(d.files[0].name);
        if (window.shared.length === 1) throw new DOMException("no", "NotAllowedError");
      },
    };
    for (const [k, value] of Object.entries(fake)) Object.defineProperty(navigator, k, { value, configurable: true });
  });
  try {
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const ready = page.getByRole("dialog", { name: "Ready to save" });
    await ready.waitFor();
    if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-ready-to-save.png" });
    await ready.getByRole("button", { name: "Choose where to save" }).click();
    await ready.waitFor({ state: "detached" });
    const shared = await page.evaluate(() => window.shared);
    expect(shared.join() === "Smoke test.pdf,Smoke test.pdf", `shared ${shared}`);
  } finally {
    await page.evaluate(() => {
      for (const k of ["platform", "maxTouchPoints", "canShare", "share"]) delete navigator[k];
    });
  }
});

await step("adding a watermark, undo and redo, and saving it", async () => {
  await page.getByRole("button", { name: "Watermark" }).click();
  const dialog = page.getByRole("dialog", { name: "Watermark" });
  await dialog.waitFor();
  await dialog.getByLabel("Watermark words").fill("SMOKE DRAFT");
  // The preview is a real page with the watermark in it.
  await page.waitForFunction(() => !!document.querySelector(".watermark-preview-page canvas"), null, { timeout: 15_000 });
  if (process.env.SMOKE_SCREENSHOT) {
    await page.waitForTimeout(600);
    await page.screenshot({ path: "smoke-watermark.png" });
  }
  await dialog.getByRole("button", { name: "Add to every page" }).click();
  await dialog.waitFor({ state: "detached", timeout: 15_000 });
  await page.getByText("Unsaved changes").waitFor();
  // The words are really in the pages now: they can be selected like the page's own.
  await page.locator('.page[data-page="1"] .textLayer span', { hasText: "SMOKE DRAFT" }).waitFor({ timeout: 15_000 });
  expect((await page.locator(".page").count()) === 3, "still 3 pages");
  await page.keyboard.press("Control+z");
  await page.locator('.page[data-page="1"] .textLayer span', { hasText: "SMOKE DRAFT" }).waitFor({ state: "detached", timeout: 15_000 });
  await page.keyboard.press("Control+y");
  await page.locator('.page[data-page="1"] .textLayer span', { hasText: "SMOKE DRAFT" }).waitFor({ timeout: 15_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save", exact: true }).click()]);
  const saved = await readFile(await download.path());
  expect(saved.subarray(0, 5).toString() === "%PDF-" && !saved.equals(pdf), "the saved PDF should be a new PDF with the watermark");
  await page.getByText("Unsaved changes").waitFor({ state: "detached" });
});

await step("printing with an Uncontrolled Document watermark and words of your own", async () => {
  await page.getByRole("button", { name: "Print" }).click();
  const dialog = page.getByRole("dialog", { name: "Print" });
  await dialog.waitFor();
  await dialog.getByRole("checkbox").check();
  await dialog.getByLabel("Text", { exact: true }).fill("Work Order W245354");
  // The preview shows the red watermark.
  const redIn = (selector) =>
    page.evaluate((sel) => {
      const c = document.querySelector(sel);
      if (!c) return 0;
      let d;
      if (c instanceof HTMLCanvasElement) d = window.readable(c).getImageData(0, 0, c.width, c.height);
      else {
        const k = document.createElement("canvas");
        k.width = c.naturalWidth;
        k.height = c.naturalHeight;
        k.getContext("2d").drawImage(c, 0, 0);
        d = k.getContext("2d").getImageData(0, 0, k.width, k.height);
      }
      let n = 0;
      for (let i = 0; i < d.data.length; i += 4) if (d.data[i] > 200 && d.data[i] - d.data[i + 1] > 30 && d.data[i] - d.data[i + 2] > 30) n++;
      return n / (d.width * d.height);
    }, selector);
  await page.waitForFunction(() => !!document.querySelector(".print-preview-page canvas"));
  await page.waitForTimeout(400);
  expect((await redIn(".print-preview-page canvas")) > 0.005, "the preview should show the red watermark");
  // Choose pages 1 and 3.
  await dialog.getByRole("radio", { name: "Choose" }).click();
  await dialog.getByLabel("Pages to print").last().fill("1, 3");
  await dialog.getByRole("button", { name: "Print 2 pages" }).click();
  await dialog.waitFor({ state: "detached", timeout: 30_000 });
  // The pages handed to the browser's print window: two pictures, sized as their pages, with the watermark.
  const frame = page.frameLocator("iframe[aria-hidden=true]");
  await frame.locator("img").nth(1).waitFor({ state: "attached" });
  const imgs = await page.evaluate(() => {
    const doc = document.querySelector("iframe[aria-hidden=true]").contentDocument;
    return Array.from(doc.images).map((i) => [i.naturalWidth, i.naturalHeight]);
  });
  expect(imgs.length === 2, `expected 2 printed pages, got ${imgs.length}`);
  expect(imgs[1][0] > imgs[1][1], "page 3 should print landscape");
  const red = await page.evaluate(() => {
    const img = document.querySelector("iframe[aria-hidden=true]").contentDocument.images[0];
    const k = document.createElement("canvas");
    k.width = img.naturalWidth;
    k.height = img.naturalHeight;
    const ctx = k.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, k.width, k.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i] - d[i + 1] > 30 && d[i] - d[i + 2] > 30) n++;
    return n / (k.width * k.height);
  });
  expect(red > 0.005, "the printed page should carry the red watermark");
  // The next print remembers the tick and the words.
  await page.keyboard.press("Control+p");
  await dialog.waitFor();
  expect(await dialog.getByRole("checkbox").isChecked(), "Uncontrolled Document should stay ticked");
  expect((await dialog.getByLabel("Text", { exact: true }).inputValue()) === "Work Order W245354", "the words should be kept");
  // Two pages on a sheet: pages 1 and 3 print on one sheet.
  await dialog.getByRole("radio", { name: "Choose" }).click();
  await dialog.getByLabel("Pages to print").last().fill("1, 3");
  await dialog.getByRole("radio", { name: "2 smaller" }).click();
  await dialog.getByRole("button", { name: "Print 2 pages on 1 sheet" }).click();
  await dialog.waitFor({ state: "detached" });
  const sheets = await page.evaluate(() => {
    const frames = document.querySelectorAll("iframe[aria-hidden=true]");
    return [...frames[frames.length - 1].contentDocument.images].map((i) => [i.naturalWidth, i.naturalHeight]);
  });
  expect(sheets.length === 1, `two pages on one sheet: ${JSON.stringify(sheets)}`);
  await page.keyboard.press("Control+p");
  await dialog.waitFor();
  await dialog.getByRole("radio", { name: "1 (as it is)" }).click();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
});

await step("help opens and closes", async () => {
  await page.keyboard.press("?");
  await page.getByRole("dialog", { name: "Help and shortcuts" }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "Help and shortcuts" }).waitFor({ state: "detached" });
});

await step("what's new opens from the version", async () => {
  await page.locator(".phase-badge").click();
  await page.waitForSelector(".whats-new-list li", { timeout: 5_000 });
  await page.keyboard.press("Escape");
  await page.waitForSelector(".whats-new-list", { state: "detached" });
});

await step("a file that isn't a PDF is turned away kindly", async () => {
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(["hello"], "notes.txt", { type: "text/plain" }));
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await page.getByText("notes.txt isn't a PDF").waitFor();
  // The PDF that was open is still there.
  expect((await page.locator(".page").count()) === 3, "the open PDF should stay open");
});

await step("changing pages: pick, turn, drag to move, delete, add, bring in and save some as a new PDF", async () => {
  const st = () => page.evaluate(() => {
    const s = window.jurapdfStore.getState();
    return { selected: s.selected, sizes: s.pdf.sizes, current: s.currentPage, label: s.past.at(-1)?.label };
  });
  // Waits for page n's words to be redrawn as `words` (they're drawn again after each change).
  const wordsAre = (n, words) =>
    page
      .waitForFunction(([n, words]) => document.querySelector(`.page[data-page="${n}"] .textLayer`)?.textContent?.includes(words), [n, words], { timeout: 15_000 })
      .then(() => true, () => false);
  const pagesIn = async (bytes) => (await PDFDocument.load(bytes)).getPageCount();
  const thumb = (n) => page.locator(`.thumb[data-thumb="${n}"]`);

  // Pick pages 1 and 3.
  await thumb(1).click();
  await thumb(3).click({ modifiers: ["Control"] });
  expect(JSON.stringify((await st()).selected) === "[0,2]", `pages 1 and 3 should be picked, not ${JSON.stringify((await st()).selected)}`);
  await page.locator(".thumbs-picked", { hasText: "2 pages picked" }).waitFor();
  if (process.env.SMOKE_SCREENSHOT) {
    await page.waitForTimeout(600);
    await page.screenshot({ path: "smoke-pages.png" });
  }

  // Turn them a quarter turn: page 1 (A4 upright) lies on its side, page 3 (landscape) stands up.
  await (await toolButton("Turn right")).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "turn pages 1 and 3");
  let now = await st();
  expect(now.sizes[0][0] > now.sizes[0][1] && now.sizes[2][0] < now.sizes[2][1], `pages 1 and 3 should be turned: ${JSON.stringify(now.sizes)}`);
  expect(JSON.stringify(now.selected) === "[0,2]", "the pages should stay picked");
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => window.jurapdfStore.getState().pdf.sizes[0][0] < window.jurapdfStore.getState().pdf.sizes[0][1]);

  // Drag page 3 to the top.
  await thumb(3).click();
  await thumb(3).dragTo(thumb(1), { targetPosition: { x: 60, y: 10 } });
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "move page 3");
  expect((await wordsAre(1, "Smoke page 3")), "page 3 should now be first");
  expect((await wordsAre(2, "Smoke page 1")), "page 1 should now be second");

  // Move it back down with the button (it's still the page being read).
  expect((await st()).current === 0, "the moved page should be the one being read");
  await (await toolButton("Move down")).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "move page 1 down");
  expect((await wordsAre(1, "Smoke page 1")) && (await wordsAre(2, "Smoke page 3")), "page 1 should be first again, with page 3 after it");
  // Undo both moves.
  for (let i = 0; i < 2; i++) await page.keyboard.press("Control+z");
  expect((await wordsAre(1, "Smoke page 1")) && (await wordsAre(3, "Smoke page 3")), "Undo should put the pages back in order");

  // Pick page 2 and delete it with the Delete key; Undo brings it back.
  await thumb(2).click({ modifiers: ["Control"] });
  await thumb(2).click({ modifiers: ["Control"] }); // a second Ctrl-click un-picks it...
  await thumb(1).click();
  await thumb(2).click({ modifiers: ["Shift"] }); // ...and Shift-click picks a run: pages 1 and 2
  expect(JSON.stringify((await st()).selected) === "[0,1]", `pages 1 and 2 should be picked, not ${JSON.stringify((await st()).selected)}`);
  await page.keyboard.press("Delete");
  await page.waitForFunction(() => window.jurapdfStore.getState().pdf.sizes.length === 1);
  await page.getByText("Deleted pages 1 and 2").waitFor();
  expect((await wordsAre(1, "Smoke page 3")), "only page 3 should be left");
  expect(await (await toolButton("Delete pages")).isDisabled(), "the last page can't be deleted");
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => window.jurapdfStore.getState().pdf.sizes.length === 3);

  // Add a blank page after page 3 (landscape, like it).
  await thumb(3).click();
  await (await toolButton("Add a blank page")).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().pdf.sizes.length === 4);
  now = await st();
  expect(now.sizes[3][0] === 842 && now.sizes[3][1] === 595 && now.current === 3, `a landscape blank page 4 should be added and shown: ${JSON.stringify(now)}`);

  // Bring in the pages of another PDF after page 1.
  await thumb(1).click();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), (await toolButton("Bring in pages from another PDF")).click()]);
  await chooser.setFiles({ name: "Other.pdf", mimeType: "application/pdf", buffer: pdf });
  await page.waitForFunction(() => window.jurapdfStore.getState().pdf.sizes.length === 7, null, { timeout: 15_000 });
  await page.getByText("Brought in 3 pages from Other.pdf").waitFor();
  expect(JSON.stringify((await st()).selected) === "[1,2,3]", "the pages brought in should be picked");
  expect((await wordsAre(2, "Smoke page 1")) && (await wordsAre(3, "Smoke page 2")), "the new pages should come after page 1");

  // Save the picked pages as a new PDF of their own.
  const [download] = await Promise.all([page.waitForEvent("download"), (await toolButton("Save pages as a new PDF")).click()]);
  expect(download.suggestedFilename() === "Smoke test (3 pages).pdf", `saved as ${download.suggestedFilename()}`);
  const part = await readFile(await download.path());
  const partPages = await pagesIn(part);
  expect(partPages === 3, `the new PDF should have 3 pages, not ${partPages}`);
  // Back to the 3 pages the next steps expect.
  for (let i = 0; i < 2; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction(() => window.jurapdfStore.getState().pdf.sizes.length === 3);
  await page.keyboard.press("Escape");
});

await step("find a tool: “rotate” finds Turn, and Enter turns the page", async () => {
  // Find a tool: "/" opens it, another program's word ("rotate") finds Turn, and Enter uses it.
  const stepsBefore = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.locator(".page-scroller").focus();
  await page.keyboard.press("/");
  const finder = page.getByRole("dialog", { name: "Find a tool" });
  await finder.waitFor();
  await page.keyboard.type("rotate r");
  expect((await finder.locator(".finder-item.at .finder-label").textContent()) === "Turn right", "“rotate r” should find Turn right first");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => /^turn page/.test(window.jurapdfStore.getState().past.at(-1)?.label ?? ""), null, { timeout: 8000 }).catch(async () => {
    throw new Error(`Turn right from the finder didn't turn a page (last change: ${await page.evaluate(() => window.jurapdfStore.getState().past.at(-1)?.label)})`);
  });
  expect(!(await finder.isVisible()), "the finder should close once a tool is used");
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, stepsBefore);
  // Used lately comes first next time.
  await page.keyboard.press("/");
  await finder.waitFor();
  expect((await finder.locator(".finder-item.at .finder-label").textContent()) === "Turn right", "the tool used lately should come first");
  await page.keyboard.press("Escape");
  await finder.waitFor({ state: "hidden" });
});

await step("right-click lists: on a page in the page list, and on a page", async () => {
  // Right-click a page in the page list: its own tools, here Turn left.
  const stepsNow = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.locator('.thumb[data-thumb="2"]').click({ button: "right" });
  const menu = page.getByRole("menu", { name: "Page 2" });
  await menu.waitFor();
  await menu.getByRole("menuitem", { name: "Turn left" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "turn page 2");
  expect(!(await menu.isVisible()), "the right-click list should close once a tool is used");
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, stepsNow);
  // Right-click on a page itself: Add a note here opens a note at that spot.
  await page.locator('.page[data-page="1"]').click({ button: "right", position: { x: 200, y: 300 } });
  const pageList = page.getByRole("menu");
  await pageList.waitFor();
  expect((await pageList.getAttribute("aria-label")) === "Page 1", `the list should be for page 1, not “${await pageList.getAttribute("aria-label")}”`);
  await pageList.getByRole("menuitem", { name: "Add a note here" }).click();
  await page.locator(".note-window").waitFor();
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.jurapdfStore.getState().setNote(null));
});

await step("back and forward between places: Alt+← returns to the page jumped from", async () => {
  const at = () => page.evaluate(() => window.jurapdfStore.getState().currentPage);
  await page.locator(".page-scroller").focus();
  await page.keyboard.press("Home");
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 0);
  await page.evaluate(() => window.jurapdfStore.setState({ trail: { back: [], forward: [] } }));
  await page.keyboard.press("End");
  const last = await at();
  expect(last >= 2, "End should go to the last page");
  const back = page.locator(".back-chip.shown");
  await back.waitFor();
  expect((await back.textContent()).includes("Back to page 1"), `the Back button should offer page 1, not “${await back.textContent()}”`);
  await page.keyboard.press("Alt+ArrowLeft");
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 0);
  await page.keyboard.press("Alt+ArrowRight");
  await page.waitForFunction((n) => window.jurapdfStore.getState().currentPage === n, last);
  await back.click();
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 0);
  expect(page.url().includes("?smoke"), "Alt+← shouldn't leave JuraPDF");
});

await step("one whole page at a time: the wheel and keys flip pages", async () => {
  const current = () => page.evaluate(() => window.jurapdfStore.getState().currentPage);
  await page.keyboard.press("Home");
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 0);
  await page.getByRole("button", { name: "One page at a time" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".page").length === 1);
  // The whole page fits in the window.
  const box = await page.locator(".page").boundingBox();
  const view = await page.locator(".page-scroller").boundingBox();
  expect(box.height <= view.height && box.width <= view.width, "the whole page should fit in the window");
  // The wheel flips to the next page.
  await page.mouse.move(view.x + view.width / 2, view.y + view.height / 2);
  await page.mouse.wheel(0, 120);
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 1, null, { timeout: 5000 });
  await page.locator('.page[data-page="2"]').waitFor();
  expect((await page.locator(".page").count()) === 1, "still one page showing");
  // Page Down and the arrow keys flip too.
  await page.waitForTimeout(400);
  await page.keyboard.press("PageDown");
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 2);
  await page.keyboard.press("ArrowUp");
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 1);
  await page.mouse.wheel(0, -120);
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 0, null, { timeout: 5000 });
  expect((await current()) === 0, "back on page 1");
  // And back to pages one under another.
  await page.getByRole("button", { name: "One page at a time" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".page").length === 3);
});

await step("bookmarks: add, rename, go to, move inside another, and Undo", async () => {
  const label = () => page.evaluate(() => window.jurapdfStore.getState().past.at(-1)?.label);
  await page.getByRole("tab", { name: "Bookmarks" }).click();
  await page.getByText("This PDF has no bookmarks yet").waitFor();
  // Bookmark page 1 and name it straight away.
  await page.keyboard.press("Home");
  await page.getByRole("button", { name: "Add a bookmark" }).click();
  const box = page.getByRole("textbox", { name: "Bookmark name" });
  await box.waitFor();
  await box.fill("Start here");
  await box.press("Enter");
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "rename bookmark to “Start here”");
  // Bookmark page 3, keeping the name it's given.
  await page.keyboard.press("End");
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 2);
  await page.getByRole("button", { name: "Add a bookmark" }).click();
  await page.getByRole("textbox", { name: "Bookmark name" }).press("Escape");
  const rows = page.getByRole("treeitem");
  expect((await rows.count()) === 2, "two bookmarks");
  expect((await rows.nth(0).textContent()).includes("Start here") && (await rows.nth(1).textContent()).includes("Page 3"), "in page order");
  // Clicking a bookmark goes to its page.
  await page.keyboard.press("Home");
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 0);
  await page.getByRole("button", { name: /^Page 3/ }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 2);
  // Put "Page 3" inside "Start here".
  await page.getByRole("button", { name: "Put it inside the one above" }).click();
  await page.waitForFunction(() => document.querySelector('[role="treeitem"][aria-level="2"]')?.textContent?.includes("Page 3"));
  expect((await label()) === "move bookmark", "moving is an undo step");
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-bookmarks.png" });
  // They're written into the PDF.
  const bytes = Buffer.from(await page.evaluate(() => Array.from(window.jurapdfStore.getState().pdf.bytes)));
  const doc = await PDFDocument.load(bytes);
  const outlines = doc.catalog.lookup(PDFName.of("Outlines"), PDFDict);
  expect(outlines.lookup(PDFName.of("First"), PDFDict).lookup(PDFName.of("Title")).decodeText() === "Start here", "the PDF holds the bookmarks");
  // Undo takes them all away again (two adds, a rename and a move).
  for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
  await page.getByText("This PDF has no bookmarks yet").waitFor();
  await page.getByRole("tab", { name: "Pages" }).click();
  await page.locator(".thumbnails").waitFor();
});

await step("adding words and a picture to pages", async () => {
  const label = () => page.evaluate(() => window.jurapdfStore.getState().past.at(-1)?.label);
  // Words: click the button, click on page 1, type, Done.
  await page.keyboard.press("Home");
  await page.getByRole("button", { name: "Add words" }).click();
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  await page.mouse.click(p1.x + p1.width * 0.2, p1.y + p1.height * 0.5);
  const box = page.getByRole("textbox", { name: "Words to add" });
  await box.waitFor();
  await page.keyboard.type("Checked by Kevin");
  await page.getByRole("combobox", { name: "Font" }).selectOption("HelveticaBold");
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "add “Checked by Kevin” to page 1");
  await page.waitForFunction(() => document.querySelector('.page[data-page="1"] .textLayer')?.textContent?.includes("Checked by Kevin"), null, { timeout: 15_000 });
  // The words land where they were typed: about a fifth of the way across the page.
  const spot = await page.evaluate(() => {
    const span = [...document.querySelectorAll('.page[data-page="1"] .textLayer span')].find((s) => s.textContent.includes("Checked"));
    const pageBox = document.querySelector('.page[data-page="1"]').getBoundingClientRect();
    const r = span.getBoundingClientRect();
    return { across: (r.left - pageBox.left) / pageBox.width, down: (r.top + r.height / 2 - pageBox.top) / pageBox.height };
  });
  expect(Math.abs(spot.across - 0.2) < 0.02 && Math.abs(spot.down - 0.5) < 0.03, `the words should be where the page was clicked: ${JSON.stringify(spot)}`);

  // A picture: choose it, click on page 2, make it bigger by its corner, Done.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAEElEQVR4nGP4z8DAwMDAAAAN/gH/w+1JvwAAAABJRU5ErkJggg==", "base64");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Add a picture" }).click()]);
  await chooser.setFiles({ name: "Stamp.png", mimeType: "image/png", buffer: png });
  await page.getByText("Click on a page where the picture should go").waitFor();
  await page.locator('.page[data-page="2"]').scrollIntoViewIfNeeded();
  const p2 = await page.locator('.page[data-page="2"]').boundingBox();
  await page.mouse.click(p2.x + p2.width / 2, p2.y + p2.height / 2);
  await page.locator(".draft-picture").waitFor();
  const before = await page.locator(".draft-picture").boundingBox();
  const corner = await page.locator(".draft-size").boundingBox();
  await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
  await page.mouse.down();
  await page.mouse.move(corner.x + corner.width / 2 + 60, corner.y + 200, { steps: 4 });
  await page.mouse.up();
  const after = await page.locator(".draft-picture").boundingBox();
  expect(Math.abs(after.width - before.width - 60) < 3 && Math.abs(after.width / after.height - 2) < 0.05, `the picture should grow, keeping its shape: ${JSON.stringify([before, after])}`);
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-add.png" });
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "add a picture to page 2");
  // What was placed stays on show until the page is drawn again with it, then goes.
  await page.locator(".draft").waitFor({ state: "detached", timeout: 5_000 }).catch(() => {
    throw new Error("nothing left waiting to be added");
  });

  // Esc stops adding; Undo takes both back.
  await page.getByRole("button", { name: "Add words" }).click();
  await page.keyboard.press("Escape");
  expect(!(await page.evaluate(() => window.jurapdfStore.getState().placing)), "Esc stops adding words");
  for (let i = 0; i < 2; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction(() => !document.querySelector('.page[data-page="1"] .textLayer')?.textContent?.includes("Checked by Kevin"), null, { timeout: 15_000 });
  expect((await label()) !== "add a picture to page 2", "Undo takes the picture back");
});

await step("highlighting and drawing an arrow, then Undo", async () => {
  const label = () => page.evaluate(() => window.jurapdfStore.getState().past.at(-1)?.label);
  await page.keyboard.press("Home");
  // Highlight: drag across part of page 1, Done, and the page turns yellow there.
  await page.getByRole("button", { name: "Highlight" }).click();
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  await page.mouse.move(p1.x + p1.width * 0.3, p1.y + p1.height * 0.7);
  await page.mouse.down();
  await page.mouse.move(p1.x + p1.width * 0.7, p1.y + p1.height * 0.75, { steps: 5 });
  await page.mouse.up();
  await page.locator(".shape-draft").waitFor();
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "add a highlight to page 1");
  const yellow = () =>
    page.evaluate(() => {
      const c = document.querySelector('.page[data-page="1"] canvas');
      if (!c) return false;
      const [r, g, b] = window.readable(c).getImageData(Math.round(c.width * 0.5), Math.round(c.height * 0.725), 1, 1).data;
      return r > 200 && g > 180 && b < 150;
    });
  await page.waitForFunction(
    () => {
      const c = document.querySelector('.page[data-page="1"] canvas');
      if (!c) return false;
      const [r, g, b] = window.readable(c).getImageData(Math.round(c.width * 0.5), Math.round(c.height * 0.725), 1, 1).data;
      return r > 200 && g > 180 && b < 150;
    },
    null,
    { timeout: 15_000 },
  );

  // Arrow: drag it, move its point by the round handle, Done.
  await page.getByRole("button", { name: "Draw an arrow" }).click();
  await page.mouse.move(p1.x + p1.width * 0.2, p1.y + p1.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(p1.x + p1.width * 0.4, p1.y + p1.height * 0.3, { steps: 5 });
  await page.mouse.up();
  const handle = page.locator(".shape-handle").nth(1);
  const h = await handle.boundingBox();
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2 + 40, h.y + h.height / 2 + 40, { steps: 4 });
  await page.mouse.up();
  const end = await page.evaluate(() => window.jurapdfStore.getState().draft);
  expect(end?.kind === "shape" && end.y2 > end.y1 + 20, `dragging the handle should move the arrow's point: ${JSON.stringify(end)}`);
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-shapes.png" });
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "add an arrow to page 1");

  for (let i = 0; i < 2; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction(() => window.jurapdfStore.getState().future.length >= 2);
  await page.waitForFunction(
    () => {
      const c = document.querySelector('.page[data-page="1"] canvas');
      if (!c) return false;
      const [r, g, b] = window.readable(c).getImageData(Math.round(c.width * 0.5), Math.round(c.height * 0.725), 1, 1).data;
      return !(r > 200 && g > 180 && b < 150);
    },
    null,
    { timeout: 15_000 },
  );
  expect(!(await yellow()) && (await label()) !== "add a highlight to page 1", "Undo takes the highlight away");
});

await step("picking words with the mouse and highlighting them", async () => {
  await page.keyboard.press("Home");
  await page.waitForFunction(() => document.querySelector('.page[data-page="1"] .textLayer')?.textContent?.includes("Smoke page 1"), null, { timeout: 15_000 });
  // Pick "Smoke page 1" by dragging across it.
  const span = page.locator('.page[data-page="1"] .textLayer span', { hasText: "Smoke page 1" }).first();
  const r = await span.boundingBox();
  await page.mouse.move(r.x + 1, r.y + r.height / 2);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width - 1, r.y + r.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("toolbar", { name: "Picked words" }).waitFor();
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-picked.png" });
  await page.getByRole("button", { name: "Highlight the picked words" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "highlight words on page 1");
  // The words are coloured in yellow where they were picked.
  const spot = await page.evaluate((b) => {
    const p = document.querySelector('.page[data-page="1"]').getBoundingClientRect();
    return { x: (b.x + b.width * 0.5 - p.left) / p.width, y: (b.y + b.height * 0.5 - p.top) / p.height };
  }, r);
  await page.waitForFunction(
    (s) => {
      const c = document.querySelector('.page[data-page="1"] canvas');
      if (!c) return false;
      const ctx = window.readable(c);
      // Look along the middle of the words for a yellow bit (between letters).
      for (let dx = -0.05; dx <= 0.05; dx += 0.004) {
        const [r, g, b] = ctx.getImageData(Math.round(c.width * (s.x + dx)), Math.round(c.height * s.y), 1, 1).data;
        if (r > 200 && g > 180 && b < 150) return true;
      }
      return false;
    },
    spot,
    { timeout: 15_000 },
  );
  expect((await page.locator(".picked-bar").count()) === 0, "the bar goes once the words are highlighted");
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label !== "highlight words on page 1");
});

await step("reading the words in a picture so they can be picked", async () => {
  // A picture of words (made here), put on page 3.
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1200;
    c.height = 260;
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#111";
    g.font = "bold 110px Arial, Helvetica, sans-serif";
    g.fillText("INVOICE 4815", 50, 170);
    return c.toDataURL("image/png").split(",")[1];
  });
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Add a picture" }).click()]);
  await chooser.setFiles({ name: "Scan.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.locator('.page[data-page="3"]').scrollIntoViewIfNeeded();
  const p3 = await page.locator('.page[data-page="3"]').boundingBox();
  // Below the page's own words and black box, on clear paper.
  await page.mouse.click(p3.x + p3.width / 2, p3.y + p3.height * 0.75);
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "add a picture to page 3");
  await page.evaluate(() => window.jurapdfStore.getState().goToPage(2));
  // The words in a picture can't be found until they're read; the search bar, left open, finds them once they are.
  await page.keyboard.press("Control+f");
  await page.getByLabel("Words to find").fill("invoice 4815");
  await countIs("Not found");
  await (await toolButton("Read words in pictures")).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "read the words in the pictures on page 3", null, { timeout: 90_000 });
  await page.waitForFunction(() => /INVOICE\s*4815/.test(document.querySelector('.page[data-page="3"] .textLayer')?.textContent ?? ""), null, { timeout: 15_000 });
  const told = await page.evaluate(() => window.jurapdfStore.getState().toasts.map((t) => t.text).join(" | "));
  expect(/Found 2 words in the pictures on page 3/.test(told), `it should say what it found: ${told}`);
  await countIs("1 of 1");
  await page.locator('.page[data-page="3"] .search-hit.current').waitFor({ timeout: 10_000 });
  await page.keyboard.press("Control+z");
  await countIs("Not found");
  await page.keyboard.press("Escape");
  await page.locator(".search-bar").waitFor({ state: "detached", timeout: 5000 });
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => !document.querySelector('.page[data-page="3"] .textLayer')?.textContent?.includes("INVOICE"), null, { timeout: 15_000 });
});

await step("changing words and a picture already on a page", async () => {
  const label = () => page.evaluate(() => window.jurapdfStore.getState().past.at(-1)?.label);
  await page.keyboard.press("Home");
  await page.waitForFunction(() => document.querySelector('.page[data-page="1"] .textLayer')?.textContent?.includes("Smoke page 1"), null, { timeout: 15_000 });
  // Words: click on them, retype, Done.
  await page.getByRole("button", { name: "Change what's on a page" }).click();
  const span = await page.locator('.page[data-page="1"] .textLayer span', { hasText: "Smoke page 1" }).first().boundingBox();
  await page.mouse.click(span.x + span.width / 2, span.y + span.height / 2);
  const box = page.getByRole("textbox", { name: "Words to add" });
  await box.waitFor();
  expect((await box.inputValue()) === "Smoke page 1", `the words to change start as they were: ${await box.inputValue()}`);
  await box.fill("Changed page 1");
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-change-words.png" });
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "change words on page 1 to “Changed page 1”");
  await page.waitForFunction(() => document.querySelector('.page[data-page="1"] .textLayer')?.textContent?.includes("Changed page 1"), null, { timeout: 15_000 });

  // A picture: put one on page 1, then move it and take it off again.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAEElEQVR4nGP4z8DAwMDAAAAN/gH/w+1JvwAAAABJRU5ErkJggg==", "base64");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Add a picture" }).click()]);
  await chooser.setFiles({ name: "Stamp.png", mimeType: "image/png", buffer: png });
  await page.waitForFunction(() => window.jurapdfStore.getState().placing?.kind === "picture");
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  await page.mouse.click(p1.x + p1.width * 0.5, p1.y + p1.height * 0.45);
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "add a picture to page 1");
  await page.getByRole("button", { name: "Change what's on a page" }).click();
  await page.mouse.click(p1.x + p1.width * 0.5, p1.y + p1.height * 0.45);
  await page.locator(".draft-picture").waitFor();
  const before = await page.locator(".draft-picture").boundingBox();
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 - 100, before.y + before.height / 2 + 50, { steps: 4 });
  await page.mouse.up();
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-change-picture.png" });
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "move a picture on page 1");
  // Click where it now is, and delete it.
  await page.getByRole("button", { name: "Change what's on a page" }).click();
  await page.mouse.click(before.x + before.width / 2 - 100, before.y + before.height / 2 + 50);
  await page.getByRole("button", { name: "Delete the picture" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "delete a picture on page 1");
  // Clicking where nothing is says so kindly.
  await page.getByRole("button", { name: "Change what's on a page" }).click();
  await page.mouse.click(p1.x + p1.width * 0.9, p1.y + p1.height * 0.3);
  await page.getByText("There's no picture or words just there").waitFor();
  await page.keyboard.press("Escape");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction(() => document.querySelector('.page[data-page="1"] .textLayer')?.textContent?.includes("Smoke page 1"), null, { timeout: 15_000 });
  expect(!(await label())?.includes("page 1 to"), "Undo takes the changes back");
});

await step("bringing in a picture as a page, and saving pages as pictures and the words as text", async () => {
  await page.keyboard.press("Home");
  const count = () => page.evaluate(() => window.jurapdfStore.getState().pdf.sizes.length);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAEElEQVR4nGP4z8DAwMDAAAAN/gH/w+1JvwAAAABJRU5ErkJggg==", "base64");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), (await toolButton("Bring in pages from another PDF or pictures")).click()]);
  await chooser.setFiles({ name: "Photo.png", mimeType: "image/png", buffer: png });
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "bring in Photo.png as a page");
  expect((await count()) === 4, `a picture becomes one new page: ${await count()}`);

  // One page as a picture.
  await page.evaluate(() => window.jurapdfStore.getState().setSelected([]));
  await page.evaluate(() => window.jurapdfStore.getState().goToPage(0));
  const [one] = await Promise.all([page.waitForEvent("download"), (await toolButton("Save pages as pictures")).click()]);
  expect(one.suggestedFilename() === "Smoke test - page 1.png", `saved as ${one.suggestedFilename()}`);
  const pic = await readFile(await one.path());
  expect(pic.subarray(1, 4).toString() === "PNG" && pic.readUInt32BE(16) > 1500, `page 1 as a PNG about 200 dots to the inch wide: ${pic.readUInt32BE(16)}`);

  // Several pages go in a zip.
  await page.evaluate(() => window.jurapdfStore.getState().setSelected([0, 1]));
  const [zip] = await Promise.all([page.waitForEvent("download"), (await toolButton("Save pages as pictures")).click()]);
  expect(zip.suggestedFilename() === "Smoke test (pages 1 and 2).zip", `saved as ${zip.suggestedFilename()}`);
  const zipped = await readFile(await zip.path());
  expect(zipped.readUInt32LE(0) === 0x04034b50 && zipped.includes("Smoke test - page 2.png"), "the zip holds the pictures");

  // All the words as text.
  const [txt] = await Promise.all([page.waitForEvent("download"), (await toolButton("Save the words as text")).click()]);
  const text = (await readFile(await txt.path())).toString("utf8");
  expect(txt.suggestedFilename() === "Smoke test.txt" && /--- Page 1 ---\nSmoke page 1/.test(text) && /--- Page 3 ---/.test(text), `the words as text: ${text.slice(0, 200)}`);

  await page.evaluate(() => window.jurapdfStore.getState().setSelected([]));
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => window.jurapdfStore.getState().pdf.sizes.length === 3);
});

await step("filling a box, picking it again later to move and delete it, and drawing with the pen", async () => {
  const label = () => page.evaluate(() => window.jurapdfStore.getState().past.at(-1)?.label);
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.keyboard.press("Home");
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  // R draws a box; it shows filled in as soon as a fill colour is picked.
  await page.keyboard.press("r");
  await page.mouse.move(p1.x + p1.width * 0.5, p1.y + p1.height * 0.42);
  await page.mouse.down();
  await page.mouse.move(p1.x + p1.width * 0.7, p1.y + p1.height * 0.49, { steps: 4 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Fill colour (inside)" }).click();
  await page.locator(".colour-menu .swatch").nth(5).click();
  const shown = await page.evaluate(() => document.querySelector(".shape-draft rect")?.getAttribute("fill"));
  expect(shown === "#ffd400", `the fill should show straight away: ${shown}`);
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "add a box to page 1");
  await page.locator(".draft").waitFor({ state: "detached" });
  // Later, with no tool on, a click on it picks it again; drag it, Done.
  await page.mouse.click(p1.x + p1.width * 0.6, p1.y + p1.height * 0.455);
  await page.locator(".shape-draft").waitFor();
  const picked = await page.evaluate(() => window.jurapdfStore.getState().draft);
  expect(picked?.kind === "shape" && picked.fill === "#ffd400" && picked.id !== undefined, `the box should open again as it was: ${JSON.stringify(picked)}`);
  await page.mouse.move(p1.x + p1.width * 0.6, p1.y + p1.height * 0.455);
  await page.mouse.down();
  await page.mouse.move(p1.x + p1.width * 0.6 - 80, p1.y + p1.height * 0.455 + 40, { steps: 4 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "move a box on page 1");
  await page.locator(".draft").waitFor({ state: "detached" });
  // Pick it where it is now, and the Delete key takes it off.
  await page.mouse.click(p1.x + p1.width * 0.6 - 80, p1.y + p1.height * 0.455 + 40);
  await page.locator(".shape-draft").waitFor();
  await page.keyboard.press("Delete");
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "delete a box on page 1");
  // P: the pen. Two strokes, then Enter.
  await page.keyboard.press("p");
  for (const y of [0.3, 0.33]) {
    await page.mouse.move(p1.x + p1.width * 0.55, p1.y + p1.height * y);
    await page.mouse.down();
    await page.mouse.move(p1.x + p1.width * 0.75, p1.y + p1.height * (y + 0.02), { steps: 6 });
    await page.mouse.up();
  }
  const strokes = await page.evaluate(() => window.jurapdfStore.getState().draft?.strokes?.length);
  expect(strokes === 2, `two strokes should be drawn: ${strokes}`);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "draw on page 1");
  await page.keyboard.press("Escape");
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-editing.png" });
  for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
  expect((await label()) !== "draw on page 1", "Undo takes it all back");
});

await step("drawing a revision cloud round a change", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.keyboard.press("Home");
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  await page.keyboard.press("u");
  await page.mouse.move(p1.x + p1.width * 0.3, p1.y + p1.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(p1.x + p1.width * 0.6, p1.y + p1.height * 0.7, { steps: 4 });
  await page.mouse.up();
  const bumps = await page.evaluate(() => (document.querySelector(".shape-draft path")?.getAttribute("d") ?? "").split(" A ").length - 1);
  expect(bumps >= 8, `the cloud shows its bumps while it's drawn: ${bumps}`);
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "add a revision cloud to page 1");
  await page.locator(".draft").waitFor({ state: "detached" });
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("adding a callout: words in a box with an arrow", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.keyboard.press("Home");
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  await page.keyboard.press("q");
  await page.mouse.move(p1.x + p1.width * 0.3, p1.y + p1.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(p1.x + p1.width * 0.6, p1.y + p1.height * 0.4, { steps: 4 });
  await page.mouse.up();
  const words = page.getByLabel("Callout words");
  await words.waitFor();
  await words.fill("Check weld\nsize");
  const shown = await page.evaluate(() => [...document.querySelectorAll(".shape-draft text")].map((t) => t.textContent));
  expect(shown.join("|") === "Check weld|size", `the words show in the box as they're typed: ${shown}`);
  expect((await page.locator(".shape-draft polygon").count()) === 1, "it has an arrow");
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "add a callout to page 1");
  await page.locator(".draft").waitFor({ state: "detached" });
  await page.locator('.page[data-page="1"] .textLayer').getByText("Check weld").waitFor({ timeout: 10_000 });
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("a revision table: filled in, a revision added, put on every page", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await (await toolButton("Revision table")).click();
  const dialog = page.getByRole("dialog", { name: "Revision table" });
  await dialog.getByLabel("by for row 1").fill("KP");
  await dialog.getByRole("button", { name: "Add the next revision" }).click();
  expect((await dialog.getByLabel("rev for row 2").inputValue()) === "B", "the next revision is B");
  expect(/^\d\d\/\d\d\/\d{4}$/.test(await dialog.getByLabel("date for row 2").inputValue()), "with today's date");
  expect((await dialog.getByLabel("by for row 2").inputValue()) === "KP", "and the same person");
  await dialog.getByLabel("description for row 2").fill("Doors moved");
  await dialog.getByRole("img", { name: "How the table will look" }).waitFor();
  await dialog.getByRole("button", { name: /^Put it on (every|the) page$/ }).click();
  await page.waitForFunction(() => /^add the revision table \(rev B\) to /.test(window.jurapdfStore.getState().past.at(-1)?.label ?? ""));
  await dialog.waitFor({ state: "detached" });
  // Remembered for next time.
  await (await toolButton("Revision table")).click();
  expect((await dialog.getByLabel("description for row 2").inputValue()) === "Doors moved", "the table is remembered");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("adding a form box, filling it in, and making the answer part of the page", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.keyboard.press("Home");
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  // F, drag a box, name it, Done: a real text box in the PDF.
  await page.keyboard.press("f");
  await page.mouse.move(p1.x + p1.width * 0.15, p1.y + p1.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(p1.x + p1.width * 0.45, p1.y + p1.height * 0.24, { steps: 4 });
  await page.mouse.up();
  await page.locator(".field-box").waitFor();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Work order");
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "add a text box to page 1");
  await page.locator(".draft").waitFor({ state: "detached" });
  const bytes = Buffer.from(await page.evaluate(() => Array.from(window.jurapdfStore.getState().pdf.bytes)));
  const names = (await PDFDocument.load(bytes)).getForm().getFields().map((f) => f.getName());
  expect(names.includes("Work order"), `the PDF should have a "Work order" box to fill: ${names}`);
  // Fill it in, right here: click it, type, Tab away.
  const box = page.locator('.form-box[aria-label="Work order"]');
  await box.waitFor();
  await box.click();
  await page.keyboard.type("W245354");
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "fill in “Work order”");
  const filled = Buffer.from(await page.evaluate(() => Array.from(window.jurapdfStore.getState().pdf.bytes)));
  const typed = (await PDFDocument.load(filled)).getForm().getTextField("Work order").getText();
  expect(typed === "W245354", `the words typed should be in the PDF's form: ${typed}`);
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-form.png" });
  // The form's own buttons: make the answers part of the page (no form left), then Undo.
  await (await toolButton("Make the answers part of the pages")).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "make the answers part of the pages");
  const flat = Buffer.from(await page.evaluate(() => Array.from(window.jurapdfStore.getState().pdf.bytes)));
  expect((await PDFDocument.load(flat)).getForm().getFields().length === 0, "no form boxes should be left");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("round buttons that make a set, and a date box with a calendar", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.keyboard.press("Home");
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  const click = (fx, fy) => page.mouse.click(p1.x + p1.width * fx, p1.y + p1.height * fy);
  const label = (l) => page.waitForFunction((l) => window.jurapdfStore.getState().past.at(-1)?.label === l, l);
  await page.keyboard.press("f");
  await click(0.6, 0.2);
  await page.getByLabel("Kind of form box").selectOption("round");
  await page.getByRole("textbox", { name: "Set", exact: true }).fill("Shift");
  await page.getByRole("textbox", { name: "Means", exact: true }).fill("Day");
  await page.getByRole("button", { name: "Done" }).click();
  await label("add a round button to page 1");
  await page.locator(".draft").waitFor({ state: "detached" });
  // The next round button joins the same set.
  await page.keyboard.press("f");
  await click(0.7, 0.2);
  const set = await page.getByRole("textbox", { name: "Set", exact: true }).inputValue();
  expect(set === "Shift", `the next round button should join the set, not ${set}`);
  await page.getByRole("textbox", { name: "Means", exact: true }).fill("Night");
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n + 2, steps);
  await page.locator(".draft").waitFor({ state: "detached" });
  await page.keyboard.press("f");
  await click(0.6, 0.26);
  await page.getByLabel("Kind of form box").selectOption("date");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Done on");
  await page.getByLabel("How dates are written").selectOption("d mmmm yyyy");
  await page.getByRole("button", { name: "Done" }).click();
  await label("add a date box to page 1");
  await page.locator(".draft").waitFor({ state: "detached" });
  // Fill them in: pick Night, type a date (written the box's way).
  await page.getByRole("radio", { name: "Shift" }).nth(1).click();
  await label("pick “Night” for “Shift”");
  const date = page.getByRole("textbox", { name: "Done on", exact: true });
  await date.click();
  await date.fill("3/4/2026");
  await date.press("Enter");
  await label("fill in “Done on”");
  const bytes = Buffer.from(await page.evaluate(() => Array.from(window.jurapdfStore.getState().pdf.bytes)));
  const form = (await PDFDocument.load(bytes)).getForm();
  const picked = form.getRadioGroup("Shift").getSelected();
  const when = form.getTextField("Done on").getText();
  expect(picked === "Night" && when === "3 April 2026", `the answers should be Night and 3 April 2026: ${picked}, ${when}`);
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-round-date.png" });
  for (let i = 0; i < 5; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("a list box where several can be picked, which must be filled in", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.keyboard.press("Home");
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  const label = (l) => page.waitForFunction((l) => window.jurapdfStore.getState().past.at(-1)?.label === l, l);
  await page.keyboard.press("f");
  await page.mouse.click(p1.x + p1.width * 0.6, p1.y + p1.height * 0.32);
  await page.getByLabel("Kind of form box").selectOption("list");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Tools");
  await page.getByLabel("Choices").fill("Hammer\nSaw\nDrill");
  await page.getByLabel("Pick several").check();
  await page.getByLabel("Must be filled in").check();
  await page.getByRole("button", { name: "Done" }).click();
  await label("add a list box to page 1");
  await page.locator(".draft").waitFor({ state: "detached" });
  const list = page.getByRole("listbox", { name: "Tools (must be filled in)" });
  await list.waitFor();
  expect(await list.evaluate((e) => e.classList.contains("needed")), "an empty box that must be filled in should have a red edge");
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-list.png" });
  await list.selectOption(["Saw", "Drill"]);
  await label("pick 2 choices for “Tools”");
  await page.waitForFunction(() => !document.querySelector(".form-list.needed"));
  const bytes = Buffer.from(await page.evaluate(() => Array.from(window.jurapdfStore.getState().pdf.bytes)));
  const tools = (await PDFDocument.load(bytes)).getForm().getOptionList("Tools");
  expect(tools.isRequired() && tools.getSelected().join() === "Saw,Drill", `Tools should be needed, with Saw and Drill picked: ${tools.getSelected()}`);
  for (let i = 0; i < 2; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("adding page numbers, then taking them off", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await (await toolButton("Headers and footers")).click();
  await page.locator('.modal:has-text("Headers, footers and page numbers")').waitFor();
  await page.getByRole("button", { name: "Page 1 of 9" }).click();
  await page.getByRole("button", { name: /^(Add to|Change on) every page$/ }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "add page numbers");
  await page.locator('.page[data-page="1"] .textLayer', { hasText: "Page 1 of 3" }).waitFor();
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-headers.png" });
  // Opened again, it knows they're there and can take them off.
  await (await toolButton("Headers and footers")).click();
  await page.getByRole("button", { name: "Take them off" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "take off headers and footers");
  for (let i = 0; i < 2; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("blacking out words for good, then Undo", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.keyboard.press("Home");
  const words = page.locator('.page[data-page="1"] .textLayer span', { hasText: "Smoke page 1" }).first();
  await words.waitFor();
  const box = await words.boundingBox();
  // B, then drag over the words.
  await page.keyboard.press("b");
  await page.mouse.move(box.x - 4, box.y - 4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 4, box.y + box.height + 4, { steps: 4 });
  await page.mouse.up();
  await page.locator(".black-mark").first().waitFor();
  await page.getByRole("button", { name: "Black out for good" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "black out 1 place on page 1");
  await page.locator('.page[data-page="1"].drawn').waitFor();
  // The words are gone from the PDF itself, not just covered.
  const bytes = Buffer.from(await page.evaluate(() => Array.from(window.jurapdfStore.getState().pdf.bytes)));
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise;
  const text = (await (await doc.getPage(1)).getTextContent()).items.map((i) => i.str).join(" ");
  await doc.destroy();
  expect(!text.includes("Smoke page"), `the blacked-out words should be gone: ${text}`);
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-redact.png" });
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("signing: draw a signature, put it on a page, and use it again", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.keyboard.press("Home");
  await page.keyboard.press("s");
  const pad = page.getByLabel("Sign here");
  await pad.waitFor();
  const b = await pad.boundingBox();
  await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.6);
  await page.mouse.down();
  for (const [x, y] of [[0.3, 0.3], [0.4, 0.7], [0.5, 0.35], [0.6, 0.65], [0.75, 0.4]]) await page.mouse.move(b.x + b.width * x, b.y + b.height * y, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Put it on a page" }).click();
  await page.getByText("Click on a page where the signature should go").waitFor();
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  await page.mouse.click(p1.x + p1.width * 0.6, p1.y + Math.min(p1.height * 0.5, 500));
  await page.locator(".draft-picture").waitFor();
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "sign page 1");
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-sign.png" });
  // Kept for next time.
  await page.getByRole("button", { name: "Sign", exact: true }).click();
  await page.getByRole("button", { name: "Use this signature" }).first().waitFor();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("form boxes line up with each other while dragged", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.keyboard.press("Home");
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  const at = { x: p1.x + p1.width * 0.15, y: p1.y + 420 };
  await page.keyboard.press("f");
  await page.mouse.click(at.x, at.y);
  await page.getByLabel("Kind of form box").selectOption("text");
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n + 1, steps);
  await page.locator(".draft").waitFor({ state: "detached" });
  await page.keyboard.press("f");
  await page.mouse.click(at.x + 3, at.y + 50);
  const box = await page.locator(".draft.field .field-box").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 1, box.y + box.height / 2 + 1, { steps: 3 });
  await page.locator(".snap-guide.x").waitFor();
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-line-up.png" });
  await page.mouse.up();
  await page.locator(".snap-guide").waitFor({ state: "detached" });
  const xs = await page.evaluate(async () => {
    const s = window.jurapdfStore.getState();
    return [s.draft.x, s.pdf.sizes[0][0]];
  });
  const want = ((at.x - p1.x) / p1.width) * xs[1];
  expect(Math.abs(xs[0] - want) < 0.6, `the second box should line up with the first: ${xs[0]} vs ${want}`);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("several form boxes changed at once: lined up and made required", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.keyboard.press("Home");
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  for (const [dx, dy] of [[0, 0], [40, 50]]) {
    const n = await page.evaluate(() => window.jurapdfStore.getState().past.length);
    await page.keyboard.press("f");
    await page.mouse.click(p1.x + p1.width * 0.15 + dx, p1.y + 420 + dy);
    await page.getByLabel("Kind of form box").selectOption("text");
    await page.getByRole("button", { name: "Done" }).click();
    await page.waitForFunction((k) => window.jurapdfStore.getState().past.length === k + 1, n);
    await page.locator(".draft").waitFor({ state: "detached" });
  }
  await (await toolButton("Change form boxes")).click();
  const dialog = page.getByRole("dialog", { name: "Change form boxes" });
  await dialog.waitFor();
  await dialog.getByRole("button", { name: "Tick all on this page" }).click();
  await dialog.getByRole("button", { name: "Left edges" }).click();
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n + 3, steps);
  await dialog.getByRole("button", { name: "Required", exact: true }).click();
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n + 4, steps);
  const rows = await dialog.locator(".form-boxes-list li").allTextContents();
  expect(rows.filter((t) => /required/.test(t)).length >= 2, `the ticked boxes showing as required: ${JSON.stringify(rows)}`);
  const xs = await page.evaluate(() => {
    const s = window.jurapdfStore.getState();
    return s.past.at(-1)?.label ?? "";
  });
  expect(/form boxes? required/.test(xs), `one undo step for making them required: ${xs}`);
  await page.getByRole("dialog", { name: "Change form boxes" }).getByRole("button", { name: "Done" }).click();
  await dialog.waitFor({ state: "detached" });
  for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("a signature box: added, then signed with the kept signature, which lands in the box", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.keyboard.press("Home");
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  await page.keyboard.press("f");
  // (Clear of the toasts along the bottom.)
  await page.mouse.click(p1.x + p1.width * 0.15, p1.y + 480);
  await page.getByLabel("Kind of form box").selectOption("signature");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Signed by");
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "add a signature box to page 1");
  await page.locator(".draft").waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Signed by: sign here" }).click();
  await page.getByRole("button", { name: "Use this signature" }).first().click();
  await page.locator(".draft-picture").waitFor();
  const d = await page.evaluate(() => window.jurapdfStore.getState().draft);
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "sign page 1");
  const bytes = Buffer.from(await page.evaluate(() => Array.from(window.jurapdfStore.getState().pdf.bytes)));
  const field = (await PDFDocument.load(bytes)).getForm().getField("Signed by");
  const r = field.acroField.getWidgets()[0].getRectangle();
  const [, ph] = await page.evaluate(() => window.jurapdfStore.getState().pdf.sizes[0]);
  const top = ph - (r.y + r.height);
  expect(d.x >= r.x - 0.5 && d.x + d.width <= r.x + r.width + 0.5 && d.y >= top - 0.5 && d.y + d.height <= top + r.height + 0.5, `the signature should sit in the box: ${JSON.stringify(d)} in ${JSON.stringify(r)}`);
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-sign-box.png" });
  for (let i = 0; i < 2; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("stamping: a RECEIVED stamp with a name and the date, put on a page", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.keyboard.press("Home");
  await page.keyboard.press("k");
  await page.getByRole("listitem").filter({ hasText: "RECEIVED" }).click();
  await page.getByLabel("Name on the stamp").fill("Smoke");
  await page.locator(".stamp-preview img").waitFor();
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-stamp-window.png" });
  await page.getByRole("button", { name: "Put it on a page" }).click();
  await page.getByText("Click on a page where the stamp should go").waitFor();
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  await page.mouse.click(p1.x + p1.width * 0.7, p1.y + 200);
  await page.locator(".draft-picture").waitFor();
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "stamp “RECEIVED” on page 1");
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-stamp.png" });
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("stamping: a work-order stamp saved to My stamps, then put on every page in one go", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.keyboard.press("k");
  const dialog = page.getByRole("dialog", { name: "Stamp" });
  await dialog.getByRole("listitem").filter({ hasText: /^SUPERSEDED$/ }).click();
  await dialog.getByLabel("More words on the stamp").fill("W/O W245354");
  await dialog.getByRole("button", { name: "Save to My stamps" }).click();
  await dialog.getByRole("list", { name: "My stamps" }).getByText("SUPERSEDED · W/O W245354").waitFor();
  await dialog.getByLabel("Where on every page").selectOption("top-left");
  await dialog.getByRole("button", { name: "Stamp every page" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "stamp “SUPERSEDED” on all 3 pages", null, { timeout: 15_000 });
  // The picture is kept in the file once, not once per page.
  const pictures = await page.evaluate(() => (new TextDecoder("latin1").decode(window.jurapdfStore.getState().pdf.bytes).match(/\/Subtype\s*\/Image/g) ?? []).length);
  expect(pictures <= 3, `the stamp's picture stored once (images in the file: ${pictures})`);
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
  // Remembered for next time.
  await page.keyboard.press("k");
  await dialog.getByRole("list", { name: "My stamps" }).getByText("SUPERSEDED · W/O W245354").waitFor();
  await dialog.getByRole("button", { name: "Forget SUPERSEDED · W/O W245354" }).click();
  expect((await dialog.getByRole("list", { name: "My stamps" }).count()) === 0, "a forgotten stamp goes from My stamps");
  await page.keyboard.press("Escape");
});

await step("notes: add a sticky note, read it in the Notes list, change it and delete it", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.keyboard.press("Home");
  await page.keyboard.press("n");
  await page.getByText("Click on a page where the note should go").waitFor();
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  await page.mouse.click(p1.x + p1.width * 0.7, p1.y + 120);
  const box = page.getByRole("textbox", { name: "Note", exact: true });
  await box.waitFor();
  await page.getByLabel("Your name").fill("Smoke");
  await box.fill("Check this page");
  await page.getByRole("button", { name: "Blue note" }).click();
  await page.locator(".note-window").getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "add a note on page 1");
  const icon = page.getByRole("button", { name: "Note: Smoke: Check this page" });
  await icon.waitFor();
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-note.png" });
  // In the side panel's list.
  if (!(await page.locator(".side-panel").isVisible())) await page.getByRole("button", { name: "Page list" }).click();
  await page.getByRole("tab", { name: "Notes" }).click();
  await page.locator(".notes-list").getByText("Check this page").click();
  await box.waitFor();
  await box.fill("Checked");
  await box.press("Control+Enter");
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "change the note on page 1");
  await page.locator(".notes-list").getByText("Checked").waitFor();
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-notes-list.png" });
  // A reply: written under the note, which stays open to show it.
  await page.getByRole("button", { name: "Note: Smoke: Checked" }).click();
  await page.getByRole("textbox", { name: "Reply" }).fill("Looks right to me");
  await page.getByRole("textbox", { name: "Reply" }).press("Enter");
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "reply to the note on page 1");
  await page.locator(".note-window .note-replies").getByText("Looks right to me").waitFor();
  await page.locator(".notes-list").getByText("1 reply").waitFor();
  await page.getByRole("button", { name: "Delete this note" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "delete the note on page 1");
  await page.getByText("No notes in this PDF yet.").waitFor();
  await page.getByRole("tab", { name: "Pages" }).click();
  for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("comparing with another PDF: the differences listed, shown and marked", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  const older = testPdf((i) => (i === 1 ? "Smoke sheet 2" : `Smoke page ${i + 1}`));
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), (await toolButton("Compare with another PDF")).click()]);
  await chooser.setFiles({ name: "Older.pdf", mimeType: "application/pdf", buffer: older });
  // (The pages also have the watermark added earlier, which Older.pdf hasn't: those words are put in.)
  await page.locator(".changes-summary").getByText(/differences from Older\.pdf: .*1 changed\./).waitFor();
  await page.getByRole("tab", { name: "Changes" }).waitFor();
  // The list scrolls on its own inside the window (v0.57.1: a long list ran off the bottom and couldn't scroll).
  const fit = await page.evaluate(() => {
    const ws = document.querySelector(".workspace");
    const list = document.querySelector(".changes-list");
    return { stretched: ws.scrollHeight > ws.clientHeight + 1, scrolls: getComputedStyle(list).overflowY, bottom: list.getBoundingClientRect().bottom, win: innerHeight };
  });
  expect(!fit.stretched && fit.scrolls === "auto" && fit.bottom <= fit.win + 1, `the Changes list should scroll inside the window: ${JSON.stringify(fit)}`);
  // v0.57.2: pressing "changed" in the key lists and colours in only the changed words; pressing it again shows all.
  const all = await page.locator(".changes-list li").count();
  await page.locator(".changes-kind", { hasText: "changed" }).click();
  await page.locator(".changes-showing").getByText(/^Showing 1 of \d+\./).waitFor();
  expect((await page.locator(".changes-list li").count()) === 1, "only the changed words should be listed");
  await page.waitForFunction(() => document.querySelectorAll(".compare-mark.added").length === 0);
  await page.locator(".changes-kind", { hasText: "changed" }).click();
  await page.locator(".changes-showing").waitFor({ state: "detached" });
  expect((await page.locator(".changes-list li").count()) === all, "every difference should be listed again");
  await page.locator(".changes-list").getByText("“sheet” → “page”").click();
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 1);
  await page.locator('.page[data-page="2"] .compare-mark.changed.current').waitFor();
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-compare.png" });
  await page.getByRole("button", { name: "Mark them on this PDF" }).click();
  await page.waitForFunction(() => /^mark \d+ differences from Older\.pdf$/.test(window.jurapdfStore.getState().past.at(-1)?.label));
  await page.getByRole("button", { name: /^Note: Compare: Changed\. In Older\.pdf this was: “sheet”/ }).waitFor();
  // Still one difference after marking it (the words are the same).
  await page.locator(".changes-list").getByText("“sheet” → “page”").waitFor();
  await page.getByRole("button", { name: "Stop comparing" }).click();
  await page.getByRole("tab", { name: "Changes" }).waitFor({ state: "detached" });
  expect((await page.locator(".compare-mark").count()) === 0, "the colours should go when comparing stops");
  await page.getByRole("tab", { name: "Pages" }).click();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("comparing drawings: one PDF laid over another, in colour", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  const older = testPdf((i) => (i === 1 ? "Smoke sheet 2" : `Smoke page ${i + 1}`));
  await (await toolButton("Compare drawings")).click();
  const dialog = page.getByRole("dialog", { name: "Compare drawings" });
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), dialog.getByRole("button", { name: "Choose the other PDF…" }).click()]);
  await chooser.setFiles({ name: "Older.pdf", mimeType: "application/pdf", buffer: older });
  await dialog.getByText("Older.pdf").waitFor();
  await dialog.getByRole("status", { name: "What differs" }).getByText(/on this page|No differences/).waitFor();
  await dialog.getByLabel("This PDF's page").fill("2");
  await page.waitForFunction(() => {
    const c = document.querySelector(".overlay-view canvas");
    if (!c || c.width < 10) return false;
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let red = 0;
    let green = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] === 220 && d[i + 1] === 40) red++;
      if (d[i] === 20 && d[i + 1] === 160) green++;
    }
    return red > 20 && green > 20;
  }, null, { timeout: 15_000 });
  expect(true, "page 2 shows red (taken away) and green (added)");
  await dialog.getByRole("button", { name: "Check every page" }).click();
  await dialog.locator(".overlay-changed").getByText(/differs?\.|the same\./).waitFor({ timeout: 30_000 });
  expect(/Page|Pages/.test(await dialog.locator(".overlay-changed").textContent()), `the pages that differ are listed: ${await dialog.locator(".overlay-changed").textContent()}`);
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), dialog.getByRole("button", { name: "Save as a PDF…" }).click()]);
  expect(/ compared\.pdf$/.test(download.suggestedFilename()), `the saved PDF's name: ${download.suggestedFilename()}`);
  const saved = await PDFDocument.load(await readFile(await download.path()));
  expect(saved.getPageCount() > 1, `every page is saved: ${saved.getPageCount()}`);
  await dialog.getByRole("button", { name: "Done" }).click();
  await dialog.waitFor({ state: "detached" });
  expect((await page.evaluate(() => window.jurapdfStore.getState().past.length)) === steps, "the open PDF isn't changed");
});

await step("trimming the edges off a page, then showing the whole page again", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  const before = await page.evaluate(() => window.jurapdfStore.getState().pdf.sizes[0]);
  await page.keyboard.press("Home");
  await page.keyboard.press("c");
  await page.getByText("Drag a box round the part to keep").waitFor();
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  // From the bottom right up to the top left (the bar sits over the top of the page).
  await page.mouse.move(p1.x + p1.width * 0.9, p1.y + p1.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(p1.x + p1.width * 0.1, p1.y + p1.height * 0.02, { steps: 5 });
  await page.mouse.up();
  await page.locator('.page[data-page="1"] .trim-box').waitFor();
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-trim.png" });
  await page.getByRole("button", { name: "Trim", exact: true }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "trim page 1");
  const after = await page.evaluate(() => window.jurapdfStore.getState().pdf.sizes[0]);
  expect(Math.abs(after[0] - before[0] * 0.8) < 3 && Math.abs(after[1] - before[1] * 0.48) < 3, `page 1 should be trimmed: ${before} → ${after}`);
  await page.waitForFunction(() => document.querySelector('.page[data-page="1"] .textLayer')?.textContent?.includes("Smoke page 1"), null, { timeout: 15_000 });
  await page.keyboard.press("c");
  await page.getByRole("button", { name: "Show whole pages" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "untrim page 1");
  const whole = await page.evaluate(() => window.jurapdfStore.getState().pdf.sizes[0]);
  expect(Math.abs(whole[0] - before[0]) < 0.5 && Math.abs(whole[1] - before[1]) < 0.5, `page 1 should be whole again: ${whole}`);
  for (let i = 0; i < 2; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("making a PDF smaller shrinks a big photo", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  // A big "photo" (made here), brought in as a page.
  const jpg = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 3000;
    c.height = 2000;
    const g = c.getContext("2d");
    for (let i = 0; i < 400; i++) {
      g.fillStyle = `hsl(${(i * 37) % 360} 70% ${30 + (i % 40)}%)`;
      g.fillRect((i * 173) % 3000, (i * 97) % 2000, 300, 200);
    }
    return c.toDataURL("image/jpeg", 0.95).split(",")[1];
  });
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), (await toolButton("Bring in pages from another PDF or pictures")).click()]);
  await chooser.setFiles({ name: "Big photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from(jpg, "base64") });
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "bring in Big photo.jpg as a page");
  const before = await page.evaluate(() => window.jurapdfStore.getState().pdf.bytes.length);
  await (await toolButton("Make smaller")).click();
  await page.getByText("Pictures bigger than the pages need").waitFor();
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-compress.png" });
  await page.locator(".modal").getByRole("button", { name: "Make smaller" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "make the PDF smaller", null, { timeout: 60_000 });
  const after = await page.evaluate(() => window.jurapdfStore.getState().pdf.bytes.length);
  expect(after < before * 0.5, `the photo should be shrunk: ${before} → ${after} bytes`);
  await page.getByText("Made smaller:").waitFor();
  await page.waitForFunction(() => !document.querySelector(".modal"));
  for (let i = 0; i < 2; i++) await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("Connect to Claude with no extension running says what to do", async () => {
  await page.getByRole("button", { name: "Connect to Claude" }).click();
  await page.locator('.modal:has-text("Not connected")').waitFor({ timeout: 60_000 });
  expect((await page.locator(".modal .help-steps li").count()) >= 3, "advice on what to do when Claude isn't there");
  await page.keyboard.press("Escape");
});

// With the extension built (CI builds it before this test): start it the way Claude does, connect, and let
// "Claude" (this test, talking MCP to it) change the open PDF, which must show in the tab.
const extensionServer = "build/claude-extension/server/index.mjs";
if (existsSync(extensionServer)) {
  await step("Live with Claude: Claude changes the open PDF", async () => {
    const folder = mkdtempSync(join(tmpdir(), "jurapdf-smoke-live-"));
    // JURAPDF_LIVE_DEV=1: this test serves JuraPDF from 127.0.0.1, which the shipped extension otherwise turns away.
    const ext = spawn(process.execPath, [extensionServer, folder], { stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, JURAPDF_LIVE_DEV: "1" } });
    let extLog = "";
    ext.stderr.on("data", (d) => (extLog += d));
    const replies = new Map();
    let pending = "";
    ext.stdout.on("data", (d) => {
      pending += d;
      let nl;
      while ((nl = pending.indexOf("\n")) >= 0) {
        const line = pending.slice(0, nl).trim();
        pending = pending.slice(nl + 1);
        if (line) {
          const msg = JSON.parse(line);
          replies.get(msg.id)?.(msg);
        }
      }
    });
    let nextId = 1;
    const mcp = (method, params) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        const timer = setTimeout(() => reject(new Error(`The extension didn't answer ${method}\n${extLog.slice(-1500)}`)), 60_000);
        replies.set(id, (m) => {
          clearTimeout(timer);
          resolve(m);
        });
        ext.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      });
    const tool = async (name, args = {}) => {
      const r = await mcp("tools/call", { name, arguments: args });
      const text = (r.result?.content ?? []).map((c) => c.text).join("\n");
      return { text, failed: !!(r.error || r.result?.isError) };
    };
    const done = async (name, args) => {
      const r = await tool(name, args);
      if (r.failed) throw new Error(`${name} failed: ${r.text}`);
      return r.text;
    };
    const get = (fn) => page.evaluate(fn);
    try {
      await mcp("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1" } });
      ext.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
      for (let i = 0; i < 100 && !/Live link ready/.test(extLog); i++) await new Promise((r) => setTimeout(r, 100));
      expect(/Live link ready/.test(extLog), `the extension's live link starting:\n${extLog.slice(-1500)}`);
      await page.getByRole("button", { name: "Connect to Claude" }).click();
      await page.locator(".live-badge").waitFor({ timeout: 30_000 });
      const stepsBefore = await get(() => window.jurapdfStore.getState().past.length);
      const described = await done("describe_pdf");
      expect(/Smoke test\.pdf: 3 pages/.test(described) && /Page 1: Smoke page 1/.test(described), `Claude seeing the PDF that's open in the tab:\n${described}`);
      const said = await done("turn_pages", { pages: 2, direction: "right" });
      expect(/Live: this now shows in the user's open JuraPDF tab/.test(said), `Claude being told its change is on show:\n${said}`);
      await page.waitForFunction(() => {
        const [w, h] = window.jurapdfStore.getState().pdf.sizes[1];
        return w > h;
      }, null, { timeout: 15_000 });
      await done("add_blank_pages", { after: "end" });
      await page.waitForFunction(() => window.jurapdfStore.getState().pdf.sizes.length === 4, null, { timeout: 15_000 });
      expect((await get(() => window.jurapdfStore.getState().past.length)) === stepsBefore + 2, "each of Claude's changes being one undo step");
      await page.locator(".toast", { hasText: "Claude: added a blank page" }).waitFor();
      // The user undoes Claude's blank page; Claude sees the PDF as it now is.
      await page.keyboard.press("Control+z");
      await page.waitForFunction(() => window.jurapdfStore.getState().pdf.sizes.length === 3);
      let look = "";
      for (let i = 0; i < 50 && !/: 3 pages/.test((look = await done("describe_pdf", { words: false }))); i++) await new Promise((r) => setTimeout(r, 100));
      expect(/: 3 pages/.test(look), `Claude seeing that its page was undone:\n${look}`);
      // With the Watermark window open Claude waits: its change is turned back and nothing is lost.
      await page.getByRole("button", { name: "Watermark" }).click();
      await page.getByRole("dialog", { name: "Watermark" }).waitFor();
      const refused = await tool("delete_pages", { pages: 3 });
      expect(refused.failed && /Watermark window open/.test(refused.text), `Claude's change being turned back while the Watermark window is open:\n${refused.text}`);
      await page.keyboard.press("Escape");
      await page.getByRole("dialog", { name: "Watermark" }).waitFor({ state: "detached" });
      await done("add_watermark", { words: "FROM CLAUDE", pages: 1 });
      await page.locator('.page[data-page="1"] .textLayer span', { hasText: "FROM CLAUDE" }).waitFor({ timeout: 15_000 });
      // Claude marks words to black out: they show as marks for the user, and nothing changes until they say so.
      const stepsNow = await get(() => window.jurapdfStore.getState().past.length);
      const marked = await done("mark_for_black_out", { words: "Smoke page 3" });
      expect(/Marked 1 place on page 3/.test(marked), `Claude marking words to black out:\n${marked}`);
      await page.waitForFunction(() => {
        const s = window.jurapdfStore.getState();
        return s.marks.length === 1 && s.marks[0].page === 2 && s.placing?.kind === "redact";
      }, null, { timeout: 15_000 });
      expect((await get(() => window.jurapdfStore.getState().past.length)) === stepsNow, "Claude's marks not changing the PDF");
      await page.locator(".toast", { hasText: "Black out for good" }).first().waitFor();
      await page.evaluate(() => {
        const s = window.jurapdfStore.getState();
        s.setMarks([]);
        s.setPlacing(null);
      });
      // Disconnect from the badge.
      await page.locator(".live-badge").click();
      await page.locator(".modal button", { hasText: "Disconnect" }).click();
      await page.getByRole("button", { name: "Connect to Claude" }).waitFor();
      for (let i = 0; i < 50 && !/Live: not connected/.test(await done("live_status")); i++) await new Promise((r) => setTimeout(r, 100));
      expect(/Live: not connected/.test(await done("live_status")), "the extension knowing the tab has gone");
      // Back to the PDF the next steps expect.
      for (let i = 0; i < 2; i++) await page.keyboard.press("Control+z");
      await page.waitForFunction(() => {
        const s = window.jurapdfStore.getState();
        return s.pdf.sizes.length === 3 && s.pdf.sizes[1][0] < s.pdf.sizes[1][1];
      });
    } finally {
      ext.kill();
      rmSync(folder, { recursive: true, force: true });
    }
  });
} else console.log("(The Claude extension isn't built, so Live with Claude wasn't tried: npm run build:claude first.)");

await step("dark mode", async () => {
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("radio", { name: "Dark" }).click();
  expect((await page.evaluate(() => document.documentElement.dataset.theme)) === "dark", "should be dark");
  await page.getByRole("radio", { name: "Light" }).click();
  await page.keyboard.press("Escape");
});

// Chrome unpacks JPG pictures itself (quick), but one carrying a "which way up" note (EXIF) must still come out as
// it's stored in the PDF: pdf.js's worker is changed to send those the careful way (pdfjsWorker in vite.config.ts).
await step("a JPG picture with a 'which way up' note isn't turned", async () => {
  const plain = await page.evaluate(() => {
    const c = document.createElement("canvas");
    [c.width, c.height] = [400, 200];
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 400, 200);
    g.fillStyle = "#f00";
    g.fillRect(0, 0, 200, 200);
    return c.toDataURL("image/jpeg", 0.95).split(",")[1];
  });
  const jpg = Buffer.from(plain, "base64");
  // An EXIF note saying "turn a quarter to the right" (orientation 6), just after the start.
  const exif = Buffer.from("ffe10022457869660000" + "4d4d002a00000008" + "0001" + "011200030000000100060000" + "00000000", "hex");
  const raw = Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)]);
  const doc = await PDFDocument.create();
  const img = doc.context.register(doc.context.stream(raw, { Type: "XObject", Subtype: "Image", Width: 400, Height: 200, ColorSpace: "DeviceRGB", BitsPerComponent: 8, Filter: "DCTDecode" }));
  const pg = doc.addPage([400, 200]);
  const name = pg.node.newXObject("Im", img);
  pg.pushOperators(pushGraphicsState(), concatTransformationMatrix(400, 0, 0, 200, 0, 0), drawObject(name), popGraphicsState());
  page.once("dialog", (d) => void d.accept());
  await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "Turned photo.pdf", { type: "application/pdf" }));
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, Buffer.from(await doc.save()).toString("base64"));
  await page.waitForFunction(() => window.jurapdfStore.getState().pdf?.fileName === "Turned photo.pdf" && document.querySelector('.page[data-page="1"].drawn'), null, { timeout: 15_000 });
  await page.waitForTimeout(500);
  const [left, top] = await page.evaluate(() => {
    const c = document.querySelector('.page[data-page="1"] canvas');
    const g = window.readable(c);
    const at = (x, y) => [...g.getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data].slice(0, 3);
    return [at(0.1, 0.5), at(0.5, 0.1)];
  });
  expect(left[0] > 200 && left[1] < 80 && top[1] > 200, `the left half is red and the top middle white: ${left} / ${top}`);
});

// A phone photo saved on its side with a "turn me" note shows upright while it's placed, and must stay so once Done
// writes it into the PDF (src/pdf/embedPicture.ts).
await step("a phone photo stays the right way up once added", async () => {
  const plain = await page.evaluate(() => {
    const c = document.createElement("canvas");
    [c.width, c.height] = [400, 200];
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 400, 200);
    g.fillStyle = "#00f";
    g.fillRect(0, 0, 200, 200);
    return c.toDataURL("image/jpeg", 0.95).split(",")[1];
  });
  const jpg = Buffer.from(plain, "base64");
  // Saved with its left half blue, and a note saying "turn a quarter to the right": it shows tall, blue at the top.
  const exif = Buffer.from("ffe10022457869660000" + "4d4d002a00000008" + "0001" + "011200030000000100060000" + "00000000", "hex");
  const photo = Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)]);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Add a picture" }).click()]);
  await chooser.setFiles({ name: "Phone photo.jpg", mimeType: "image/jpeg", buffer: photo });
  await page.waitForFunction(() => window.jurapdfStore.getState().placing?.kind === "picture");
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  await page.mouse.click(p1.x + p1.width * 0.75, p1.y + p1.height * 0.5);
  const shown = await page.locator(".draft-picture").boundingBox();
  expect(shown.height > shown.width, `the photo shows tall while it's placed: ${shown.width} × ${shown.height}`);
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label?.startsWith("add a picture"));
  await page.waitForFunction(() => !document.querySelector(".draft-picture") && document.querySelector('.page[data-page="1"].drawn'), null, { timeout: 15_000 });
  await page.waitForTimeout(800);
  const box = { x: (shown.x - p1.x) / p1.width, y: (shown.y - p1.y) / p1.height, w: shown.width / p1.width, h: shown.height / p1.height };
  const [top, bottom] = await page.evaluate((b) => {
    const c = document.querySelector('.page[data-page="1"] canvas');
    const g = window.readable(c);
    const at = (x, y) => [...g.getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data].slice(0, 3);
    return [at(b.x + b.w / 2, b.y + b.h / 4), at(b.x + b.w / 2, b.y + (b.h * 3) / 4)];
  }, box);
  expect(top[2] > 200 && top[0] < 80 && bottom[0] > 200, `the photo's top half is blue and its bottom half white: ${top} / ${bottom}`);
  await page.keyboard.press("Control+z");
});

// Links in a PDF: one to another page goes there, one to a web address opens it in a new tab.
await step("links on a page go to other pages and open web addresses", async () => {
  const doc = await PDFDocument.create();
  const one = doc.addPage([400, 500]);
  doc.addPage([400, 500]);
  const three = doc.addPage([400, 500]);
  const ctx = doc.context;
  const link = (rect, action) => ctx.register(ctx.obj({ Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0], ...action }));
  one.node.set(PDFName.of("Annots"), ctx.obj([link([50, 400, 200, 440], { Dest: [three.ref, "Fit"] }), link([50, 300, 200, 340], { A: { S: "URI", URI: PDFString.of("https://example.com/") } })]));
  page.once("dialog", (d) => void d.accept().catch(() => {}));
  await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "Links.pdf", { type: "application/pdf" }));
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, Buffer.from(await doc.save()).toString("base64"));
  await page.waitForFunction(() => window.jurapdfStore.getState().pdf?.fileName === "Links.pdf", null, { timeout: 15_000 });
  const toPage = page.locator('.page[data-page="1"] .page-link[title="Go to page 3"]');
  await toPage.waitFor({ timeout: 10_000 });
  await toPage.click();
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 2, null, { timeout: 5_000 });
  await page.evaluate(() => window.jurapdfStore.getState().goToPage(0));
  await page.waitForTimeout(300);
  const web = page.locator('.page[data-page="1"] .page-link[title="Open https://example.com/"]');
  expect((await web.getAttribute("target")) === "_blank" && (await web.getAttribute("href")) === "https://example.com/", "the web link opens in a new tab");
  // Making a link: Ctrl+K, drag a box, type the page, Enter.
  await page.keyboard.press("Control+k");
  await page.getByRole("toolbar", { name: "Add a link" }).waitFor();
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  const top = Math.max(p1.y, 0) + 120;
  await page.mouse.move(p1.x + p1.width * 0.5, top);
  await page.mouse.down();
  await page.mouse.move(p1.x + p1.width * 0.8, top + 30, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("textbox", { name: "Where the link goes" }).fill("2");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "link on page 1 to page 2", null, { timeout: 15_000 });
  await page.locator('.page[data-page="1"] .page-link[title="Go to page 2"]').waitFor({ timeout: 10_000 });
});

await step("copying a page, and splitting the PDF into several PDFs", async () => {
  const before = await page.evaluate(() => {
    const s = window.jurapdfStore.getState();
    s.setSelected([]);
    s.goToPage(0);
    return s.pdf.sizes.length;
  });
  await (await toolButton("Copy pages")).click();
  await page.waitForFunction((n) => window.jurapdfStore.getState().pdf.sizes.length === n + 1, before, { timeout: 15_000 });
  await (await toolButton("Split into several PDFs")).click();
  const dialog = page.getByRole("dialog", { name: "Split into several PDFs" });
  await dialog.getByRole("spinbutton", { name: "Pages in each PDF" }).fill("1");
  const [zip] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: `Make ${before + 1} PDFs` }).click()]);
  const zipped = await readFile(await zip.path());
  expect(zipped.readUInt32LE(0) === 0x04034b50 && zipped.includes("(1, page 1).pdf") && zipped.includes("%PDF-"), `the zip holds the PDFs: ${zip.suggestedFilename()}`);
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().pdf.sizes.length === n, before, { timeout: 15_000 });
});

await step("read aloud starts on the page being read, and stops", async () => {
  await page.evaluate(() => window.jurapdfStore.getState().goToPage(0));
  await page.getByRole("button", { name: "Read aloud" }).click();
  // Headless Chromium may have no voices, which stops reading by itself (with a message); otherwise Stop does.
  await page.waitForTimeout(300);
  const aloud = await page.evaluate(() => window.jurapdfStore.getState().aloud);
  expect(aloud === null || aloud.page === 0, `it reads page 1: ${JSON.stringify(aloud)}`);
  if (aloud) await page.getByRole("toolbar", { name: "Reading aloud" }).getByRole("button", { name: "Stop" }).click({ timeout: 3_000 }).catch(() => undefined);
  await page.waitForFunction(() => window.jurapdfStore.getState().aloud === null, null, { timeout: 5_000 });
});

await step("Organize pages: the pages in a grid, dragged into a new order, double-click to read one", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await (await toolButton("Organize pages")).click();
  await page.locator(".thumbnails.grid").waitFor();
  await page.locator(".organize-bar").getByText("Organize pages").waitFor();
  const sideBySide = () => page.locator(".thumbnails.grid .thumb").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
  await page.waitForFunction(() => new Set([...document.querySelectorAll(".thumbnails.grid .thumb")].map((e) => Math.round(e.getBoundingClientRect().left))).size === 3, null, { timeout: 5_000 }).catch(() => {});
  const lefts = await sideBySide();
  expect(lefts.length === 3 && new Set(lefts).size === 3, `the three pages side by side: ${JSON.stringify(lefts)}`);
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: "smoke-organize.png" });
  // Drag page 3 before page 1.
  await page.locator('.thumb[data-thumb="3"]').dragTo(page.locator('.thumb[data-thumb="1"]'), { targetPosition: { x: 8, y: 40 } });
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n + 1, steps);
  expect(/move/i.test(await page.evaluate(() => window.jurapdfStore.getState().past.at(-1).label)), "dragging in the grid moving the page");
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
  await page.locator('.thumb[data-thumb="2"]').dblclick();
  await page.locator(".thumbnails.grid").waitFor({ state: "detached" });
  expect((await page.evaluate(() => window.jurapdfStore.getState().currentPage)) === 1, "a double-click reading that page");
  // The page being read is drawn (the pages behind the grid aren't left blank).
  await page.waitForFunction(() => !!document.querySelector('.page[data-page="2"] canvas'), null, { timeout: 5_000 }).catch(() => {
    throw new Error("page 2 was left blank after Organize pages closed");
  });
});

await step("tools without room on a narrow bar are in its Add list", async () => {
  await page.setViewportSize({ width: 1000, height: 860 });
  await page.locator(".tool-menu-button", { hasText: "Add" }).click();
  await page.locator('.tool-menu[aria-label="Add"]').getByRole("button", { name: "Stamp" }).waitFor();
  await page.keyboard.press("Escape");
  // A wide window has room for them all.
  await page.setViewportSize({ width: 1700, height: 860 });
  await page.locator(".tool-menu-button", { hasText: "Add" }).waitFor({ state: "detached" });
  await page.setViewportSize({ width: 1280, height: 860 });
});

await step("page numbering: i for the first page, then 1, 2, in the page box and page list", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.evaluate(() => window.jurapdfStore.getState().goToPage(1));
  await (await toolButton("Page numbering")).click();
  const dialog = page.getByRole("dialog", { name: "Page numbering" });
  // Reading page 2, it starts with i for the front page and 1, 2 from here.
  await dialog.getByRole("combobox", { name: "Range 2: numbers" }).waitFor();
  await dialog.getByRole("button", { name: "Number the pages" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "number the pages", null, { timeout: 15_000 });
  await page.waitForFunction(() => document.querySelector('input[aria-label="Page number"]').value === "1");
  expect((await page.locator(".page-number .muted").textContent()) === "(2 of 3)", "the page box saying which page it really is");
  const numbers = await page.locator(".thumb-number").allTextContents();
  expect(JSON.stringify(numbers) === JSON.stringify(["i", "1", "2"]), `the page list numbered i, 1, 2: ${JSON.stringify(numbers)}`);
  const box = page.getByRole("textbox", { name: "Page number" });
  await box.fill("i");
  await box.press("Enter");
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 0);
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
  await page.waitForFunction(() => document.querySelector(".thumb-number")?.textContent === "1");
});

await step("page order: reversed, then fronts and backs put together, each undone", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  const firstWords = () => page.evaluate(async () => (await (await window.jurapdfStore.getState().pdf.doc.getPage(1)).getTextContent()).items.map((i) => i.str).join(" "));
  const lastWords = await page.evaluate(async () => { const d = window.jurapdfStore.getState().pdf.doc; return (await (await d.getPage(d.numPages)).getTextContent()).items.map((i) => i.str).join(" "); });
  await (await toolButton("Reverse page order")).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "reverse the page order", null, { timeout: 15_000 });
  expect((await firstWords()) === lastWords, "the last page first");
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
  await (await toolButton("Fronts and backs together")).click();
  const dialog = page.getByRole("dialog", { name: "Fronts and backs together" });
  const preview = await dialog.locator(".scan-order-preview").textContent();
  expect(preview === "New order: pages 1, 3, 2", `the new order shown first: ${preview}`);
  await dialog.getByRole("button", { name: "Put in order" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "put fronts and backs together", null, { timeout: 15_000 });
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("paper size: every page made A3, what's on them enlarged to fit, then undone", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  const before = await page.evaluate(() => window.jurapdfStore.getState().pdf.sizes.length);
  const wordsBefore = await page.evaluate(async () => (await (await window.jurapdfStore.getState().pdf.doc.getPage(1)).getTextContent()).items.length);
  const width = await page.evaluate(() => document.querySelector('.page[data-page="1"]').getBoundingClientRect().width);
  await (await toolButton("Change paper size")).click();
  const dialog = page.getByRole("dialog", { name: "Change paper size" });
  await dialog.getByRole("radio", { name: /^All \d+ pages$/ }).click();
  await dialog.getByLabel("New paper size").selectOption("A3");
  await dialog.getByLabel("Which way round").selectOption("portrait");
  await dialog.getByRole("radio", { name: "Shrink or enlarge to fit" }).click();
  expect((await dialog.locator(".paper-content").count()) === 1, "a small picture of the new paper");
  await dialog.getByRole("button", { name: /^Change / }).click();
  await page.waitForFunction(() => /^make .* A3$/.test(window.jurapdfStore.getState().past.at(-1)?.label ?? ""), null, { timeout: 15_000 });
  const sizes = await page.evaluate(() => window.jurapdfStore.getState().pdf.sizes);
  expect(sizes.length === before && sizes.every(([w, h]) => Math.abs(w - 841.89) < 1 && Math.abs(h - 1190.55) < 1), `every page A3: ${JSON.stringify(sizes)}`);
  const words = await page.evaluate(async () => (await (await window.jurapdfStore.getState().pdf.doc.getPage(1)).getTextContent()).items.length);
  expect(words === wordsBefore, `the words still on the page: ${words} of ${wordsBefore}`);
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
  // Laid out as before, ready for the next step.
  // (Only the pages near the window are on the page, so the count comes from the PDF.)
  await page.waitForFunction(([n, w]) => window.jurapdfStore.getState().pdf.sizes.length === n && Math.abs(document.querySelector('.page[data-page="1"]').getBoundingClientRect().width - w) < 1, [before, width]);
});

await step("measuring: a distance clicked out on a page, at a scale, then drawn onto the page", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await (await toolButton("Measure")).click();
  const bar = page.getByRole("toolbar", { name: "Measure" });
  await bar.waitFor();
  await bar.getByLabel("Scale").selectOption("1");
  await bar.getByLabel("Measure in").selectOption("mm");
  const first = page.locator('.page[data-page="1"]');
  await first.scrollIntoViewIfNeeded();
  const box = await first.boundingBox();
  const scale = await page.evaluate(() => document.querySelector('.page[data-page="1"]').getBoundingClientRect().width / window.jurapdfStore.getState().pdf.sizes[0][0]);
  // 100 points apart, across: 35.28 mm.
  await page.mouse.click(box.x + 100, box.y + 400);
  await page.mouse.click(box.x + 100 + 100 * scale, box.y + 400);
  const result = await bar.locator(".measure-result").textContent();
  expect(/^35\.2\d mm$/.test(result), `the distance measured: ${result}`);
  await bar.getByLabel("Scale").selectOption("50");
  await bar.getByLabel("Measure in").selectOption("m");
  const scaled = await bar.locator(".measure-result").textContent();
  expect(/^1\.76 m$/.test(scaled), `the same distance at 1:50 in metres: ${scaled}`);
  expect((await first.locator(".measure-layer circle").count()) === 2, "both points shown on the page");
  await bar.getByRole("button", { name: "Add to page" }).click();
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n + 1, steps, { timeout: 15_000 });
  const words = await page.evaluate(async () => (await (await window.jurapdfStore.getState().pdf.doc.getPage(1)).getTextContent()).items.map((i) => i.str).join(" "));
  expect(/1\.76 m/.test(words), `the measurement written on the page: ${words}`);
  await bar.getByRole("button", { name: "Done" }).click();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("files attached to the PDF: dropped on the Files tab, saved out, and taken off", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.getByRole("tab", { name: "Files" }).click();
  await page.getByText("No files are attached to this PDF.").waitFor();
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(["a,b\n1,2\n"], "Costs.csv", { type: "text/csv" }));
    document.querySelector(".files-pane").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await page.locator(".files-list li", { hasText: "Costs.csv" }).waitFor();
  expect((await page.locator(".drop-overlay").count()) === 0 && (await page.locator(".page").count()) === 3, "a file dropped on the Files tab being attached, not opened");
  expect(/1/.test(await page.getByRole("tab", { name: /Files/ }).textContent()), "the Files tab showing how many are attached");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save Costs.csv" }).click()]);
  expect((await readFile(await download.path(), "utf8")) === "a,b\n1,2\n", "the attached file saved out as it went in");
  await page.getByRole("button", { name: "Take off Costs.csv" }).click();
  await page.getByText("No files are attached to this PDF.").waitFor();
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n + 2, steps);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
  await page.getByRole("tab", { name: "Pages" }).click();
});

await step("PDF details: change the title, which is saved in the PDF", async () => {
  await (await toolButton("PDF details")).click();
  const dialog = page.getByRole("dialog", { name: "PDF details" });
  await dialog.getByRole("textbox", { name: "Title" }).fill("Smoke test title");
  await dialog.getByRole("button", { name: "Save details" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "change the PDF's details", null, { timeout: 15_000 });
  const title = await page.evaluate(async () => {
    const doc = window.jurapdfStore.getState().pdf.doc;
    return (await doc.getMetadata()).info.Title;
  });
  expect(title === "Smoke test title", `pdf.js reads the new title: ${title}`);
});

await step("remove hidden information: the PDF's details taken out, then put back with Undo", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await (await toolButton("Remove hidden information")).click();
  const dialog = page.getByRole("dialog", { name: "Remove hidden information" });
  const details = dialog.getByRole("checkbox", { name: /Details/ });
  await details.waitFor();
  expect(await details.isChecked(), "the details ticked, as there are some");
  await dialog.getByRole("button", { name: "Remove" }).click();
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n + 1, steps, { timeout: 15_000 });
  const title = await page.evaluate(async () => (await window.jurapdfStore.getState().pdf.doc.getMetadata()).info.Title);
  expect(!title, `the title taken out: ${title}`);
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, steps);
});

await step("reading: pages side by side, full screen, and dark pages at night", async () => {
  await page.evaluate(() => {
    const s = window.jurapdfStore.getState();
    s.openDialog(null);
    s.goToPage(0);
  });
  const pages = await page.evaluate(() => window.jurapdfStore.getState().pdf.sizes.length);
  for (let n = pages; n < 3; n++) {
    await (await toolButton("Add a blank page")).click();
    await page.waitForFunction((want) => window.jurapdfStore.getState().pdf.sizes.length === want, n + 1);
  }
  await page.getByRole("button", { name: "Pages side by side" }).click();
  await page.waitForFunction(() => document.querySelector('.page[data-page="2"]'));
  await page.waitForTimeout(300);
  const [a, b] = await page.evaluate(() => [1, 2].map((n) => document.querySelector(`.page[data-page="${n}"]`).getBoundingClientRect()).map((r) => ({ top: r.top, left: r.left, right: r.right, height: r.height })));
  expect(Math.abs(a.top + a.height / 2 - (b.top + b.height / 2)) < 2 && b.left > a.right, `pages 1 and 2 sit side by side: ${JSON.stringify([a, b])}`);
  await page.getByRole("button", { name: "Pages side by side" }).click();
  await page.getByRole("button", { name: "Read full screen" }).click();
  await page.getByRole("toolbar", { name: "Reading full screen" }).waitFor();
  expect(!(await page.locator(".topbar").isVisible()), "the top bar is hidden while reading full screen");
  const was = await page.evaluate(() => window.jurapdfStore.getState().currentPage);
  await page.keyboard.press(was === 0 ? "Space" : "Shift+Space");
  await page.waitForFunction((n) => window.jurapdfStore.getState().currentPage === n, was === 0 ? 1 : was - 1);
  await page.getByRole("button", { name: "Leave full screen" }).click();
  await page.locator(".topbar").waitFor();
  const after = await page.evaluate(() => ({ one: window.jurapdfStore.getState().onePage, side: window.jurapdfStore.getState().sidebar }));
  expect(!after.one && after.side, `leaving full screen puts the view back: ${JSON.stringify(after)}`);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByLabel("Dark pages for reading at night").check();
  const filter = await page.evaluate(() => getComputedStyle(document.querySelector(".page canvas")).filter);
  expect(filter.includes("invert"), `pages are shown dark at night: ${filter}`);
  await page.getByLabel("Dark pages for reading at night").uncheck();
  await page.keyboard.press("Escape");
});

await step("words in a font from the font pack land where they were typed", async () => {
  await page.evaluate(() => {
    const s = window.jurapdfStore.getState();
    s.openDialog(null);
    s.goToPage(0);
  });
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Add words" }).click();
  const p1 = await page.locator('.page[data-page="1"]').boundingBox();
  await page.mouse.click(p1.x + p1.width * 0.3, p1.y + p1.height * 0.3);
  const box = page.getByRole("textbox", { name: "Words to add" });
  await box.waitFor();
  await page.keyboard.type("Font pack Łódź");
  await page.getByRole("combobox", { name: "Font" }).selectOption("pack:Lato-Bold");
  await page.waitForFunction(() => document.fonts.check('16px "JuraPDF Lato Bold"'), null, { timeout: 10_000 });
  await page.waitForTimeout(200);
  const typed = await box.boundingBox();
  const size = await page.evaluate(() => window.jurapdfStore.getState().shownZoom * (96 / 72) * window.jurapdfStore.getState().draft.size);
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label?.includes("Font pack"), null, { timeout: 15_000 });
  await page.waitForFunction(() => document.querySelector('.page[data-page="1"] .textLayer')?.textContent?.includes("Font pack Łódź"), null, { timeout: 15_000 });
  const span = await page.evaluate(() => {
    const el = [...document.querySelectorAll('.page[data-page="1"] .textLayer span')].find((s) => s.textContent.includes("Font pack"));
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, height: r.height };
  });
  const lineMiddle = typed.y + (size * 1.2) / 2;
  const spanMiddle = span.top + span.height / 2;
  expect(Math.abs(spanMiddle - lineMiddle) < size * 0.35, `the words sit on the line they were typed on: ${spanMiddle.toFixed(1)} vs ${lineMiddle.toFixed(1)}`);
  expect(Math.abs(span.left - typed.x) < size, `and start where they were typed: ${span.left.toFixed(1)} vs ${typed.x.toFixed(1)}`);
  await page.keyboard.press("Control+z");
});

await step("lock with a password: a locked copy is saved, the PDF open here unchanged", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await (await toolButton("Lock with a password")).click();
  const dialog = page.getByRole("dialog", { name: "Lock with a password" });
  await dialog.getByLabel("Password", { exact: true }).fill("kev");
  await dialog.getByLabel("Password again").fill("kev");
  await dialog.getByRole("button", { name: "Save a locked copy" }).click();
  await dialog.getByRole("alert").getByText("Use at least 4").waitFor();
  await dialog.getByLabel("Password", { exact: true }).fill("kevin1");
  await dialog.getByLabel("Password again").fill("kevin1");
  await dialog.getByLabel("Copy its words").uncheck();
  expect(/can be printed, but not copied from or changed/.test(await dialog.textContent()), "it says what people may do");
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Save a locked copy" }).click()]);
  expect(/\(locked\)\.pdf$/.test(download.suggestedFilename()), `the copy's name: ${download.suggestedFilename()}`);
  const locked = (await readFile(await download.path())).toString("latin1");
  expect(locked.includes("/Encrypt") && locked.includes("/AESV3") && !locked.includes("Smoke page"), "the copy is encrypted");
  await dialog.waitFor({ state: "detached" });
  expect((await page.evaluate(() => window.jurapdfStore.getState().past.length)) === steps, "the open PDF isn't changed");
});

await step("many PDFs at once: two PDFs stamped on every page, saved in one zip", async () => {
  const steps = await page.evaluate(() => window.jurapdfStore.getState().past.length);
  await page.getByRole("button", { name: "Many", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Many PDFs at once" });
  // (Windows are fetched when first opened: wait for this one to be there.)
  await page.locator(".batch-drop").waitFor();
  await page.evaluate(async (b64) => {
    const data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([data], "Plan A.pdf", { type: "application/pdf" }));
    dt.items.add(new File([data], "Plan B.pdf", { type: "application/pdf" }));
    dt.items.add(new File(["not a pdf"], "notes.txt", { type: "text/plain" }));
    document.querySelector(".batch-drop").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, pdf.toString("base64"));
  await dialog.getByRole("list", { name: "PDFs chosen" }).getByText("Plan B.pdf").waitFor();
  expect((await dialog.locator(".batch-files li").count()) === 2, "only the PDFs are taken");
  await dialog.getByRole("radio", { name: "Stamp" }).click();
  await dialog.getByLabel("Where on each page").selectOption("bottom-right");
  const [zip] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Do 2 PDFs" }).click()]);
  expect(zip.suggestedFilename() === "2 PDFs stamped.zip", `the zip's name: ${zip.suggestedFilename()}`);
  const zipped = await readFile(await zip.path());
  expect(zipped.includes("Plan A.pdf") && zipped.includes("Plan B.pdf") && zipped.includes("%PDF-"), "the zip holds both PDFs");
  await dialog.waitFor({ state: "detached" });
  expect((await page.evaluate(() => window.jurapdfStore.getState().past.length)) === steps, "the open PDF isn't changed");
});

await step("many PDFs at once: joined into one with a bookmark each, then printed with the watermark", async () => {
  const pages = (await PDFDocument.load(pdf)).getPageCount();
  const drop = async () => {
    await page.getByRole("button", { name: "Many", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Many PDFs at once" });
    await page.evaluate(async (b64) => {
      const data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([data], "Plan A.pdf", { type: "application/pdf" }));
      dt.items.add(new File([data], "Plan B.pdf", { type: "application/pdf" }));
      document.querySelector(".batch-drop").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, pdf.toString("base64"));
    await dialog.getByRole("list", { name: "PDFs chosen" }).getByText("Plan B.pdf").waitFor();
    return dialog;
  };
  let dialog = await drop();
  await dialog.getByRole("button", { name: "Move Plan B.pdf up" }).click();
  expect((await dialog.locator(".batch-name").first().textContent()) === "Plan B.pdf", "the order can be changed");
  await dialog.getByRole("radio", { name: "Join" }).click();
  const [joined] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Join 2 PDFs" }).click()]);
  expect(joined.suggestedFilename() === "Plan B and 1 more.pdf", `the joined PDF's name: ${joined.suggestedFilename()}`);
  const out = await PDFDocument.load(await readFile(await joined.path()));
  expect(out.getPageCount() === pages * 2, `the joined PDF has both PDFs' pages: ${out.getPageCount()}`);
  expect(!!out.catalog.get(PDFName.of("Outlines")), "it has bookmarks");
  await dialog.waitFor({ state: "detached" });

  dialog = await drop();
  await dialog.getByRole("radio", { name: "Print" }).click();
  await dialog.getByLabel("Text").fill("Work Order W1");
  const before = await page.locator("iframe[aria-hidden=true]").count();
  await dialog.getByRole("button", { name: "Print 2 PDFs" }).click();
  await dialog.waitFor({ state: "detached", timeout: 30_000 });
  await page.waitForFunction((n) => document.querySelectorAll("iframe[aria-hidden=true]").length > n, before);
  const printed = await page.evaluate(async () => {
    const frames = document.querySelectorAll("iframe[aria-hidden=true]");
    return frames[frames.length - 1].contentDocument.images.length;
  });
  expect(printed === pages * 2, `every page of both PDFs is printed: ${printed}`);
});

await step("a scanned PDF: JuraPDF offers to read its words, and they can then be found", async () => {
  // Two pages that are only pictures of words, as a scanner makes them.
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1240;
    c.height = 1754;
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#111";
    g.font = "bold 90px Arial, Helvetica, sans-serif";
    g.fillText("WORK ORDER 2468", 120, 300);
    return c.toDataURL("image/png").split(",")[1];
  });
  const scan = await PDFDocument.create();
  const picture = await scan.embedPng(Buffer.from(png, "base64"));
  for (let i = 0; i < 2; i++) scan.addPage([595, 842]).drawImage(picture, { x: 0, y: 0, width: 595, height: 842 });
  const bytes = Buffer.from(await scan.save());
  page.once("dialog", (d) => void d.accept().catch(() => {}));
  await page.evaluate(async (b64) => {
    const data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([data], "Scanned.pdf", { type: "application/pdf" }));
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, bytes.toString("base64"));
  await page.locator(".doc-title", { hasText: "Scanned" }).waitFor({ timeout: 15_000 });
  const bar = page.getByRole("toolbar", { name: "Scanned PDF" });
  await bar.waitFor({ timeout: 15_000 });
  expect(/This PDF looks like a scan/.test(await bar.textContent()), `the offer says why: ${await bar.textContent()}`);
  await bar.getByRole("button", { name: "Read the words" }).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label === "read the words in the pictures on 2 pages", null, { timeout: 90_000 });
  expect((await page.getByRole("toolbar", { name: "Scanned PDF" }).count()) === 0, "the offer goes once taken up");
  await page.keyboard.press("Control+f");
  await page.getByLabel("Words to find").fill("work order 2468");
  await countIs("1 of 2");
  await page.keyboard.press("Escape");
});

await step("moving round a page: zoom into an area, then grab and drag the view", async () => {
  await page.evaluate(() => window.jurapdfStore.getState().setZoom("page"));
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => window.jurapdfStore.getState().shownZoom);
  await page.locator(".page-scroller").click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press("Escape");
  await page.keyboard.press("z");
  await page.waitForFunction(() => document.querySelector(".page-scroller.zoom-box-on"));
  const box = await page.locator('.page[data-page="1"]').boundingBox();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.3, { steps: 4 });
  await page.mouse.up();
  await page.waitForFunction((z) => window.jurapdfStore.getState().shownZoom > z * 2, before, { timeout: 5000 });
  expect(!(await page.locator(".page-scroller.zoom-box-on").count()), "zooming into an area ends after one box");
  // The middle button grabs the view: dragging up moves further down the page.
  const scroller = page.locator(".page-scroller");
  const at = await scroller.evaluate((el) => ({ top: el.scrollTop, left: el.scrollLeft }));
  const r = await scroller.boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(r.x + r.width / 2 - 60, r.y + r.height / 2 - 120, { steps: 5 });
  await page.mouse.up({ button: "middle" });
  const moved = await scroller.evaluate((el) => ({ top: el.scrollTop, left: el.scrollLeft }));
  expect(Math.abs(moved.top - at.top - 120) < 3 && Math.abs(moved.left - at.left - 60) < 3, `the view follows the drag: ${JSON.stringify({ at, moved })}`);
  // Space held: the left button grabs too, and nothing is picked or opened on the page.
  await page.keyboard.down(" ");
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2 + 80, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up(" ");
  const back = await scroller.evaluate((el) => el.scrollTop);
  expect(Math.abs(moved.top - 80 - back) < 3, `Space and drag moves the view back up (${moved.top} → ${back})`);
  expect(await page.evaluate(() => !window.jurapdfStore.getState().draft), "nothing was opened on the page");
  await page.evaluate(() => window.jurapdfStore.getState().setZoom("width"));
});

await step("copy a picture of part of a page, from the right-click list", async () => {
  // (Only for this step: granting some permissions refuses all the others, such as reaching Claude on this computer.)
  await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  const target = page.locator('.page[data-page="1"]');
  await target.scrollIntoViewIfNeeded();
  await target.click({ button: "right", position: { x: 100, y: 100 } });
  await page.getByRole("menu").getByRole("menuitem", { name: "Copy a picture of an area" }).click();
  await page.waitForFunction(() => document.querySelector(".page-scroller.area-picture-on"));
  const box = await target.boundingBox();
  await page.mouse.move(box.x + 40, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 40 + 300, box.y + 40 + 150, { steps: 4 });
  await page.mouse.up();
  await page.locator(".toast", { hasText: /Copied a picture of that part of page 1|Saved that part of the page/ }).waitFor({ timeout: 10_000 });
  const size = await page.evaluate(async () => {
    try {
      const [item] = await navigator.clipboard.read();
      const bitmap = await createImageBitmap(await item.getType("image/png"));
      return [bitmap.width, bitmap.height];
    } catch {
      return null;
    }
  });
  // 300 × 150 CSS pixels at the zoom shown, made at 200 dots to the inch.
  if (size) {
    const zoom = await page.evaluate(() => window.jurapdfStore.getState().shownZoom);
    const want = (300 / (zoom * 96 / 72)) * (200 / 72);
    expect(Math.abs(size[0] - want) < want * 0.05 && Math.abs(size[0] / size[1] - 2) < 0.1, `the picture is the part dragged round, sharp (${size} for about ${Math.round(want)} wide)`);
  }
  await context.clearPermissions();
  expect(!(await page.locator(".page-scroller.area-picture-on").count()), "copying a picture ends after one box");
});

await step("a PDF dropped on the page list goes in where it was dropped", async () => {
  const before = await page.evaluate(() => ({ count: window.jurapdfStore.getState().pdf.sizes.length, tabs: window.jurapdfStore.getState().tabs.length, steps: window.jurapdfStore.getState().past.length }));
  const thumb = page.locator('.thumb[data-thumb="2"]');
  await thumb.scrollIntoViewIfNeeded();
  const box = await thumb.boundingBox();
  // A copy of the PDF itself, dropped on the top half of page 2: its pages go in before page 2.
  await page.evaluate(
    async ({ x, y }) => {
      const bytes = window.jurapdfStore.getState().pdf.bytes;
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], "Dropped.pdf", { type: "application/pdf" }));
      const at = document.elementFromPoint(x, y);
      for (const type of ["dragenter", "dragover"]) at.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y }));
      await new Promise((r) => setTimeout(r, 50));
      at.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y }));
    },
    { x: box.x + box.width / 2, y: box.y + box.height * 0.25 },
  );
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n + 1, before.steps, { timeout: 15_000 });
  const after = await page.evaluate(() => ({ count: window.jurapdfStore.getState().pdf.sizes.length, tabs: window.jurapdfStore.getState().tabs.length, selected: window.jurapdfStore.getState().selected, label: window.jurapdfStore.getState().past.at(-1).label }));
  const added = after.count - before.count;
  expect(added === before.count, `all the dropped PDF's pages went in (${added})`);
  expect(after.selected[0] === 1 && after.selected.length === added, `they went in just before page 2 (${JSON.stringify(after.selected)})`);
  expect(after.tabs === before.tabs, "the dropped PDF wasn't opened in a tab of its own");
  expect(/from Dropped\.pdf/.test(after.label), `the Undo step says what came in: ${after.label}`);
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.jurapdfStore.getState().past.length === n, before.steps);
});

await step("the magnifying glass shows the page three times bigger, sharp once the pointer rests", async () => {
  await page.evaluate(() => window.jurapdfStore.getState().setZoom("width"));
  await page.evaluate(() => (document.querySelector(".page-scroller").scrollTop = 0));
  await page.waitForTimeout(300);
  await page.locator(".page-scroller").focus();
  await page.keyboard.press("g");
  // A spot with ink on a page that's in the window (words or a box).
  const spot = await page.evaluate(() => {
    const scroller = document.querySelector(".page-scroller").getBoundingClientRect();
    for (const c of document.querySelectorAll(".page.drawn .page-canvas canvas")) {
      const r = c.getBoundingClientRect();
      if (r.bottom < scroller.top + 20 || r.top > scroller.bottom - 20) continue;
      const d = window.readable(c).getImageData(0, 0, c.width, c.height).data;
      const k = c.width / r.width;
      for (let y = Math.max(r.top, scroller.top + 20); y < Math.min(r.bottom, scroller.bottom - 20); y += 3)
        for (let x = Math.max(r.left, scroller.left) + 10; x < Math.min(r.right, scroller.right) - 10; x += 3) {
          const i = (Math.floor((y - r.top) * k) * c.width + Math.floor((x - r.left) * k)) * 4;
          if (d[i] < 180) return { x, y };
        }
    }
    return null;
  });
  expect(!!spot, "there's something dark on a page to look at");
  await page.mouse.move(spot.x - 4, spot.y - 4);
  await page.mouse.move(spot.x, spot.y, { steps: 2 });
  const glass = page.locator(".magnifier");
  await glass.waitFor({ state: "visible", timeout: 5000 });
  await page.waitForTimeout(600);
  // Somewhere in it there's ink (the page's own words or box), not just white.
  const dark = await page.evaluate(() => {
    const c = document.querySelector(".magnifier canvas");
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 200) n++;
    return n;
  });
  expect(dark > 50, `the glass shows the page (${dark} dark dots)`);
  await page.keyboard.press("Escape");
  await glass.waitFor({ state: "detached" });
});

await step("scroll by itself: the pages glide up, faster with ↓, and Esc stops; Ctrl+G goes to a page", async () => {
  await page.evaluate(() => window.jurapdfStore.getState().setZoom("width"));
  await page.evaluate(() => (document.querySelector(".page-scroller").scrollTop = 0));
  await page.waitForTimeout(300);
  await page.locator(".page-scroller").focus();
  await page.keyboard.press("Control+Shift+H");
  const bar = page.locator(".scroll-bar");
  await bar.waitFor({ state: "visible", timeout: 5000 });
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  const speed = await page.locator(".scroll-speed").textContent();
  expect(/Speed 6 of 9/.test(speed ?? ""), `two steps faster (${speed})`);
  await page.waitForTimeout(1200);
  const top = await page.evaluate(() => document.querySelector(".page-scroller").scrollTop);
  expect(top > 20, `the pages scrolled by themselves (${top} px)`);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Escape");
  await bar.waitFor({ state: "detached" });
  const after = await page.evaluate(() => document.querySelector(".page-scroller").scrollTop);
  await page.waitForTimeout(400);
  const still = await page.evaluate(() => document.querySelector(".page-scroller").scrollTop);
  expect(Math.abs(still - after) < 2, `stopped (${after} → ${still})`);
  await page.locator(".page-scroller").focus();
  await page.keyboard.press("Control+G");
  const focused = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  expect(focused === "Page number", `Ctrl+G is ready to type a page number (${focused})`);
  await page.keyboard.type("2");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.jurapdfStore.getState().currentPage === 1, null, { timeout: 5000 });
});

await step("several PDFs open at once, each in its own tab, with its own page and Undo", async () => {
  const tabs = page.locator(".pdf-tab");
  const count = await tabs.count();
  expect(count >= 2, `the PDFs opened earlier each have a tab (${count})`);
  const shown = await page.evaluate(() => {
    const s = window.jurapdfStore.getState();
    return { name: s.pdf.fileName, label: s.past.at(-1)?.label, active: s.activeTab };
  });
  expect((await page.locator(".pdf-tab.active").textContent()).includes(shown.name.replace(/\.pdf$/i, "")), "the tab on show is the PDF on show");
  // Another tab: its own PDF shows.
  await tabs.first().click();
  await page.waitForFunction((id) => window.jurapdfStore.getState().activeTab !== id, shown.active);
  const other = await page.evaluate(() => window.jurapdfStore.getState().pdf.fileName);
  expect(other !== shown.name, "another PDF shows");
  await page.locator(".doc-title", { hasText: other.replace(/\.pdf$/i, "") }).waitFor();
  await page.locator('.page[data-page="1"] canvas').first().waitFor({ timeout: 15_000 });
  // Back again: just as it was, Undo list and all.
  await page.locator(".pdf-tab", { hasText: shown.name.replace(/\.pdf$/i, "") }).click();
  await page.waitForFunction((id) => window.jurapdfStore.getState().activeTab === id, shown.active);
  const back = await page.evaluate(() => ({ name: window.jurapdfStore.getState().pdf.fileName, label: window.jurapdfStore.getState().past.at(-1)?.label }));
  expect(back.name === shown.name && back.label === shown.label, `the PDF comes back with its own Undo: ${JSON.stringify(back)}`);
  // Opening the same file again just shows its tab.
  // Closing another tab (after saying yes to losing its changes) leaves this one on show.
  page.once("dialog", (d) => void d.accept().catch(() => {}));
  await tabs.first().getByRole("button", { name: /^Close / }).click();
  await page.waitForFunction((n) => window.jurapdfStore.getState().tabs.length === n - 1, count);
  expect((await page.evaluate(() => window.jurapdfStore.getState().pdf.fileName)) === shown.name, "the PDF on show stays");
});

await step("recent PDFs open again where you left off, changes and all", async () => {
  const before = await page.evaluate(() => {
    const s = window.jurapdfStore.getState();
    s.openDialog(null);
    const last = s.pdf.sizes.length - 1;
    s.goToPage(last);
    return { name: s.pdf.fileName, pages: s.pdf.sizes.length, last };
  });
  await page.waitForTimeout(300);
  await (await toolButton("Turn right")).click();
  await page.waitForFunction(() => window.jurapdfStore.getState().past.at(-1)?.label?.startsWith("turn"));
  await page.waitForTimeout(2000);
  await page.reload();
  const entry = page.locator(".recent-open").first();
  await entry.waitFor({ timeout: 10_000 });
  const text = await entry.textContent();
  expect(text.includes(before.name) && text.includes("Unsaved changes"), `the start screen lists ${before.name} with unsaved changes: ${text}`);
  await entry.click();
  await page.waitForFunction(() => window.jurapdfStore.getState().pdf, null, { timeout: 15_000 });
  await page.waitForTimeout(500);
  const after = await page.evaluate(() => ({ unsaved: !!document.querySelector(".save-state.unsaved"), page: window.jurapdfStore.getState().currentPage, pages: window.jurapdfStore.getState().pdf.sizes.length }));
  expect(after.unsaved, "it opens still marked as unsaved");
  expect(after.page === before.last, `it opens at the page being read: ${after.page + 1} (wanted ${before.last + 1})`);
  expect(after.pages === before.pages, "with all its pages");
});

await step("the PDFs that were open in tabs open again together", async () => {
  // A second PDF open beside the one opened again from the list.
  await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "Second tab.pdf", { type: "application/pdf" }));
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, pdf.toString("base64"));
  await page.waitForFunction(() => window.jurapdfStore.getState().tabs.length === 2, null, { timeout: 15_000 });
  // Noted in the recent list (soon after opening).
  await page.waitForTimeout(1500);
  await page.reload();
  const again = page.locator(".open-again");
  await again.waitFor({ timeout: 10_000 });
  const n = Number((await again.textContent()).match(/(\d+) PDFs/)?.[1]);
  expect(n >= 2, `offered to open the PDFs that were open: ${await again.textContent()}`);
  await again.click();
  await page.waitForFunction((n) => window.jurapdfStore.getState().tabs.length === n, n, { timeout: 30_000 });
  await page.locator(".pdf-tab").nth(n - 1).waitFor();
});

if (process.env.SMOKE_SCREENSHOT) {
  await page.screenshot({ path: "smoke.png" });
  console.log("Saved smoke.png");
}

for (const p of problems) {
  failed = true;
  annotate("error", "Smoke test", p);
}

await browser.close();
server.close();
if (failed) process.exit(1);
console.log("Smoke test passed.");

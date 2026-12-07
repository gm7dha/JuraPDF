import { describe, expect, it } from "vitest";
import { PDFArray, PDFDocument, PDFName, StandardFonts, degrees } from "pdf-lib";
import { getDocument, Util } from "pdfjs-dist/legacy/build/pdf.mjs";

import type { ShapeItem } from "../src/model/additions";
import { cleanPaper, changesPage, paperChangeLabel, paperFor, paperName, resizeFor, resizeItem, sizesSummary } from "../src/model/paperSize";
import { addItems, changeItem } from "../src/pdf/additions";
import { keptIn } from "../src/pdf/items";
import { resizePages } from "../src/pdf/pages";

const STANDARD_FONTS = new URL("../node_modules/pdfjs-dist/standard_fonts/", import.meta.url).pathname;
const A4: [number, number] = [595.28, 841.89];

/** A Letter page (turned `turn`) with "Here" at (100, 300) and a link over (100, 300)–(200, 320), then an A4 page. */
async function testPdf(turn = 0): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  if (turn) page.setRotation(degrees(turn));
  page.drawText("Here", { x: 100, y: 300, size: 20, font });
  const link = doc.context.register(doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [100, 300, 200, 320], Border: [0, 0, 0] }));
  page.node.set(PDFName.of("Annots"), doc.context.obj([link]));
  doc.addPage(A4);
  return doc.save();
}

async function shown(bytes: Uint8Array, n = 1) {
  const doc = await getDocument({ data: bytes.slice(), isEvalSupported: false, standardFontDataUrl: STANDARD_FONTS, verbosity: 0 }).promise;
  const page = await doc.getPage(n);
  const view = page.getViewport({ scale: 1 });
  const item = (await page.getTextContent()).items.find((i) => "str" in i && i.str === "Here") as { transform: number[] } | undefined;
  const m = item ? Util.transform(view.transform, item.transform) : [0, 0, 0, 0, 0, 0];
  await doc.destroy();
  return { width: view.width, height: view.height, x: m[4], y: m[5], size: Math.hypot(m[0], m[1]) };
}

describe("paper sizes, worked out", () => {
  it("picks the new paper the same way round, standing up or on its side", () => {
    expect(paperFor(612, 792, { size: "A4", turn: "match" })).toEqual(A4);
    expect(paperFor(792, 612, { size: "A4", turn: "match" })).toEqual([A4[1], A4[0]]);
    expect(paperFor(792, 612, { size: "A4", turn: "portrait" })).toEqual(A4);
    expect(paperFor(612, 792, { size: "Letter", turn: "landscape" })).toEqual([792, 612]);
  });

  it("shrinks or enlarges to fit, centred, or keeps the size", () => {
    const r = resizeFor(612, 792, { size: "A4", turn: "match", fit: "fit" });
    expect(r.scale).toBeCloseTo(595.28 / 612, 5);
    expect(r.dx).toBeCloseTo(0, 5);
    expect(r.dy).toBeCloseTo((841.89 - 792 * r.scale) / 2, 5);
    const k = resizeFor(612, 792, { size: "A4", turn: "match", fit: "keep" });
    expect(k.scale).toBe(1);
    expect(k.dx).toBeCloseTo(-8.36, 2);
    expect(changesPage(...A4, resizeFor(...A4, { size: "A4", turn: "match", fit: "fit" }))).toBe(false);
    expect(changesPage(612, 792, r)).toBe(true);
  });

  it("names sizes in plain words", () => {
    expect(paperName(...A4)).toBe("A4");
    expect(paperName(792, 612)).toBe("Letter on its side");
    expect(paperName(283.46, 425.2)).toBe("100 × 150 mm");
    expect(sizesSummary([A4, A4])).toBe("all A4");
    expect(sizesSummary([A4])).toBe("A4");
    expect(sizesSummary([A4, A4, [612, 792]])).toBe("A4 (2 pages), Letter (1 page)");
    expect(paperChangeLabel({ size: "A4", turn: "landscape" }, "3 pages")).toBe("make 3 pages A4 on its side");
  });

  it("tidies remembered choices", () => {
    expect(cleanPaper({ size: "Legal", turn: "landscape", fit: "keep", all: false })).toEqual({ size: "Legal", turn: "landscape", fit: "keep", all: false });
    expect(cleanPaper({ size: "B9", turn: "up", fit: 3 })).toEqual({ size: "A4", turn: "match", fit: "fit", all: true });
    expect(cleanPaper(null).size).toBe("A4");
  });

  it("moves and sizes JuraPDF's own additions with the page", () => {
    const box: ShapeItem = { kind: "shape", shape: "box", page: 0, x1: 10, y1: 20, x2: 30, y2: 40, colour: "#000000", thickness: 2 };
    expect(resizeItem(box, { scale: 0.5, dx: 5, dy: 10 })).toMatchObject({ x1: 10, y1: 20, x2: 20, y2: 30, thickness: 1 });
  });
});

describe("changing the paper size of a PDF", () => {
  it("shrinks a Letter page onto A4, words, links and all, and leaves pages already A4 alone", async () => {
    const before = await shown(await testPdf());
    const { bytes, changed } = await resizePages(await testPdf(), [0, 1], { size: "A4", turn: "match", fit: "fit" });
    expect(changed).toEqual([0]);
    const after = await shown(bytes);
    const r = resizeFor(612, 792, { size: "A4", turn: "match", fit: "fit" });
    expect(after.width).toBeCloseTo(A4[0], 1);
    expect(after.height).toBeCloseTo(A4[1], 1);
    expect(after.x).toBeCloseTo(before.x * r.scale + r.dx, 1);
    expect(after.y).toBeCloseTo(before.y * r.scale + r.dy, 1);
    expect(after.size).toBeCloseTo(20 * r.scale, 2);
    const doc = await PDFDocument.load(bytes);
    const rect = (doc.getPage(0).node.Annots()!.lookup(0) as unknown as { lookup(n: PDFName): PDFArray }).lookup(PDFName.of("Rect"));
    expect(rect.asArray().map((n) => Math.round(Number(String(n))))).toEqual([Math.round(100 * r.scale), Math.round(300 * r.scale + (A4[1] - 792 * r.scale) / 2), Math.round(200 * r.scale), Math.round(320 * r.scale + (A4[1] - 792 * r.scale) / 2)]);
  });

  it("works on turned pages, centred as shown", async () => {
    for (const turn of [90, 180, 270]) {
      const before = await shown(await testPdf(turn));
      const { bytes } = await resizePages(await testPdf(turn), [0], { size: "A4", turn: "match", fit: "fit" });
      const after = await shown(bytes);
      const r = resizeFor(before.width, before.height, { size: "A4", turn: "match", fit: "fit" });
      expect(after.width).toBeCloseTo(r.width, 1);
      expect(after.height).toBeCloseTo(r.height, 1);
      expect(after.x).toBeCloseTo(before.x * r.scale + r.dx, 1);
      expect(after.y).toBeCloseTo(before.y * r.scale + r.dy, 1);
    }
  });

  it("keeps JuraPDF's additions changeable in their new places", async () => {
    const box: ShapeItem = { kind: "shape", shape: "box", page: 0, x1: 100, y1: 100, x2: 200, y2: 160, colour: "#d1373a", thickness: 2 };
    let bytes: Uint8Array = await addItems(await testPdf(), [box]);
    bytes = (await resizePages(bytes, [0], { size: "A5", turn: "match", fit: "fit" })).bytes;
    const r = resizeFor(612, 792, { size: "A5", turn: "match", fit: "fit" });
    const [kept] = (await keptIn(bytes))[0];
    expect((kept.item as ShapeItem).x1).toBeCloseTo(100 * r.scale + r.dx, 3);
    expect((kept.item as ShapeItem).y2).toBeCloseTo(160 * r.scale + r.dy, 3);
    bytes = await changeItem(bytes, 0, kept.id, { ...(kept.item as ShapeItem), colour: "#000000" });
    expect((await keptIn(bytes))[0][0].item).toMatchObject({ colour: "#000000" });
    expect(((await keptIn(bytes))[0][0].item as ShapeItem).x1).toBeCloseTo(100 * r.scale + r.dx, 3);
  });
});

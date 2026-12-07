import { readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { beforeAll, describe, expect, it } from "vitest";

import { PACK, PACK_FONTS, isPackId, packBaseline, packFont, packStyleFor } from "../src/model/fontPack";
import { baselineOf, LINE_HEIGHT } from "../src/model/additions";
import { cleanSettings, fontLabel, isFontChoice } from "../src/model/watermark";
import { cleanHeaders } from "../src/model/headers";
import { HANDWRITING } from "../src/model/signature";
import { addWords, AddProblem } from "../src/pdf/additions";
import { setPackFontSource } from "../src/pdf/packFonts";
import { addWatermark, WatermarkProblem } from "../src/pdf/watermark";
import { DEFAULT_WATERMARK } from "../src/model/watermark";

const PUBLIC = new URL("../public/", import.meta.url).pathname;

beforeAll(() => setPackFontSource(async (path) => new Uint8Array(await readFile(PUBLIC + path))));

async function wordsOn(bytes: Uint8Array): Promise<{ text: string; fontName: string }[]> {
  const doc = await getDocument({ data: bytes.slice(), isEvalSupported: false, useSystemFonts: false }).promise;
  const page = await doc.getPage(1);
  const content = await page.getTextContent();
  return content.items.filter((i) => "str" in i && i.str.trim()).map((i) => ({ text: (i as { str: string }).str, fontName: (i as { fontName: string }).fontName }));
}

async function blank(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  return doc.save();
}

describe("the font pack", () => {
  it("has every font's file, with its licence", () => {
    for (const f of PACK_FONTS) expect(existsSync(PUBLIC + f.path), f.path).toBe(true);
    for (const fam of PACK) expect(existsSync(`${PUBLIC}fonts/${fam.folder}/OFL.txt`), fam.folder).toBe(true);
  });

  it("knows each font's true heights (they place typed words)", () => {
    for (const fam of PACK) {
      const font = fontkit.create(readFileSync(`${PUBLIC}fonts/${fam.folder}/${fam.file}-Regular.ttf`)) as unknown as { unitsPerEm: number; hhea: { ascent: number; descent: number; lineGap: number } };
      expect(fam.ascent, fam.family).toBeCloseTo(font.hhea.ascent / font.unitsPerEm, 2);
      expect(fam.descent, fam.family).toBeCloseTo(-font.hhea.descent / font.unitsPerEm, 2);
      expect(font.hhea.lineGap, fam.family).toBe(0);
    }
  });

  it("names and checks font choices", () => {
    expect(isPackId("pack:Lato-Bold")).toBe(true);
    expect(isPackId("pack:Nope-Bold")).toBe(false);
    expect(isFontChoice("pack:Lato-Bold") && isFontChoice("Helvetica")).toBe(true);
    expect(fontLabel("pack:Lato-BoldItalic")).toBe("Lato bold slanted");
    expect(fontLabel("TimesRomanBold")).toBe("Times bold");
    expect(cleanSettings({ font: "pack:Lobster-Regular" }).font).toBe("pack:Lobster-Regular");
    expect(cleanSettings({ font: "pack:Gone-Regular" }).font).toBe(DEFAULT_WATERMARK.font);
    expect(cleanHeaders({ font: "pack:Anton-Regular" }).font).toBe("pack:Anton-Regular");
  });

  it("places a pack font's words in the middle of the line, as browsers do", () => {
    const lato = packFont("pack:Lato-Regular")!;
    expect(baselineOf("pack:Lato-Regular")).toBeCloseTo(packBaseline(lato, LINE_HEIGHT));
    expect(packBaseline(lato, LINE_HEIGHT)).toBeCloseTo(0.987);
    expect(baselineOf("Helvetica")).toBeCloseTo(0.947);
  });

  it("picks the nearest style a family has", () => {
    const kalam = PACK.find((f) => f.family === "Kalam")!;
    expect(packStyleFor(kalam, true, true)).toBe("Bold");
    expect(packStyleFor(kalam, false, true)).toBe("Regular");
  });

  it("gives typed signatures pack fonts", () => {
    for (const h of HANDWRITING) expect(packFont(h.font), h.name).toBeTruthy();
  });
});

describe("writing with the font pack", () => {
  it("writes words in a pack font, carrying just the letters used", async () => {
    const before = await blank();
    const out = await addWords(before, { kind: "words", page: 0, x: 72, y: 72, text: "Hello Zoë, 50 € please", font: "pack:Lato-Bold", size: 24, colour: "#123456" });
    const words = await wordsOn(out);
    expect(words.map((w) => w.text).join("")).toContain("Hello Zoë, 50 € please");
    // Cut down to the letters used: far smaller than Lato's 650 KB file.
    expect(out.length - before.length).toBeLessThan(60_000);
  });

  it("writes letters the built-in fonts can't, such as Polish and Russian, in Lato", async () => {
    const out = await addWords(await blank(), { kind: "words", page: 0, x: 72, y: 72, text: "Łódź Привет", font: "pack:Lato-Regular", size: 18, colour: "#000000" });
    expect((await wordsOn(out)).map((w) => w.text).join("")).toContain("Łódź Привет");
  });

  it("says kindly which letters a font hasn't got", async () => {
    await expect(addWords(await blank(), { kind: "words", page: 0, x: 72, y: 72, text: "Привет", font: "pack:Anton-Regular", size: 18, colour: "#000000" })).rejects.toThrow(AddProblem);
    await expect(addWords(await blank(), { kind: "words", page: 0, x: 72, y: 72, text: "Привет", font: "Helvetica", size: 18, colour: "#000000" })).rejects.toThrow(/font pack/);
  });

  it("makes a watermark in a pack font", async () => {
    const out = await addWatermark(await blank(), { ...DEFAULT_WATERMARK, font: "pack:BebasNeue-Regular", text: "DRAFT" });
    expect((await wordsOn(out.bytes)).map((w) => w.text).join("")).toContain("DRAFT");
    await expect(addWatermark(await blank(), { ...DEFAULT_WATERMARK, font: "pack:BebasNeue-Regular", text: "Привет" })).rejects.toThrow(WatermarkProblem);
  });
});

import { readFile } from "node:fs/promises";

import fontkit from "@pdf-lib/fontkit";
import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { beforeAll, describe, expect, it } from "vitest";

import { BASELINE, SCREEN_FONT, underlineIn, type WordsItem } from "../src/model/additions";
import { piecesFor, readToUnicode } from "../src/model/fontCodes";
import { fontFile, isWordsFont, LOOK_ALIKES, lookAlikeFor, sameWidthsAs, wordsFontName } from "../src/model/lookAlikes";
import { addItems } from "../src/pdf/additions";
import { contentOf } from "../src/pdf/pictures";
import { readFontsWith } from "../src/pdf/lookAlikes";

const FONTS = new URL("../public/fonts/", import.meta.url).pathname;
const STANDARD_FONTS = new URL("../node_modules/pdfjs-dist/standard_fonts/", import.meta.url).pathname;

beforeAll(() => readFontsWith((file) => readFile(FONTS + file)));

describe("look-alike fonts", () => {
  it("picks the carried font nearest to the one a PDF names", () => {
    expect(lookAlikeFor("ABCDEF+Calibri-Bold", "sans", false, false)).toBe("CarlitoBold");
    expect(lookAlikeFor("Cambria,Italic", "serif", false, false)).toBe("CaladeaItalic");
    expect(lookAlikeFor("ArialMT", "sans", false, false)).toBe("LiberationSans");
    expect(lookAlikeFor("TimesNewRomanPS-BoldItalicMT", "serif", false, false)).toBe("LiberationSerifBoldItalic");
    expect(lookAlikeFor("CourierNewPSMT", "mono", false, false)).toBe("LiberationMono");
    expect(lookAlikeFor("SegoeUI-Bold", "sans", false, false)).toBe("SelawikBold");
    // Selawik has no slanted letters.
    expect(lookAlikeFor("SegoeUI-Italic", "sans", false, false)).toBe("LiberationSansItalic");
    // Unknown fonts go by their kind, and pdf.js's word on bold/slanted counts too.
    expect(lookAlikeFor("XYZ+SomethingOdd", "serif", true, false)).toBe("LiberationSerifBold");
    expect(lookAlikeFor("XYZ+SomethingOdd", "mono", false, true)).toBe("LiberationMonoItalic");
  });

  it("every carried font has a file, a name, a screen font and a baseline", async () => {
    expect(LOOK_ALIKES).toHaveLength(22);
    for (const f of LOOK_ALIKES) {
      expect((await readFile(FONTS + fontFile(f))).length).toBeGreaterThan(10000);
      expect(wordsFontName(f)).toMatch(/\(like /);
      expect(SCREEN_FONT[f].family).toContain("JuraPDF");
      expect(BASELINE[f]).toBeGreaterThan(0.8);
      expect(isWordsFont(f)).toBe(true);
    }
    expect(wordsFontName("CarlitoBoldItalic")).toBe("Carlito bold slanted (like Calibri)");
    expect(isWordsFont("Helvetica")).toBe(true);
    expect(isWordsFont("Comic")).toBe(false);
    expect(sameWidthsAs("LiberationSerifBold")).toBe("TimesRomanBold");
    expect(sameWidthsAs("Carlito")).toBe(null);
  });

  it("splits a line into the letters a font has and the ones it lacks", () => {
    const codes = readToUnicode("beginbfchar <01> <0048> <02> <0065> <03> <006C> <04> <006F> <05> <0020> endbfchar", 1);
    expect(piecesFor(codes, "Hello World")).toEqual([
      { text: "Hello ", own: true },
      { text: "W", own: false },
      { text: "o", own: true },
      { text: "r", own: false },
      { text: "l", own: true },
      { text: "d", own: false },
    ]);
  });

  it("finds an underline: a row inked nearly all the way along", () => {
    expect(underlineIn([0.1, 0.2, 0.05, 0.1])).toBe(-1);
    expect(underlineIn([0.1, 0.95, 0.9, 0.2, 0.95])).toBe(2);
  });
});

/** A PDF whose words are in Carlito holding only the letters of "Hello" (as PDFs usually carry their fonts). */
async function subsetPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await readFile(FONTS + "Carlito-Regular.ttf"), { subset: true });
  doc.addPage([595, 842]).drawText("Hello", { x: 72, y: 700, size: 20, font });
  return doc.save();
}

async function wordsOn(bytes: Uint8Array): Promise<string> {
  const doc = await getDocument({ data: bytes.slice(), isEvalSupported: false, useSystemFonts: false, standardFontDataUrl: STANDARD_FONTS, verbosity: 0 }).promise;
  const text = (await (await doc.getPage(1)).getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join("");
  await doc.destroy();
  return text;
}

const fontNames = async (bytes: Uint8Array, raw = false) => {
  const page = (await PDFDocument.load(bytes)).getPage(0);
  const fonts = page.node.Resources()!.lookup(PDFName.of("Font"), PDFDict);
  // (Each piece written names its font again; the same font counts once.)
  return [...new Set(fonts.keys().map((k) => fonts.lookup(k, PDFDict)))].map((d) => d.lookup(PDFName.of("BaseFont"), PDFName).decodeText()).map((n) => (raw ? n : n.replace(/^[A-Z]{6}\+/, "").replace(/-\d+$/, "")));
};

describe("changing words in a font the PDF carries only some letters of", () => {
  it("keeps the PDF's font for the letters it has and writes the rest in the look-alike", async () => {
    const before = await subsetPdf();
    const base = (await fontNames(before, true))[0];
    const words: WordsItem = {
      kind: "words",
      page: 0,
      x: 72,
      y: 120,
      text: "Hello World",
      font: "Carlito",
      size: 20,
      colour: "#000000",
      cover: { x: 70, y: 120, width: 60, height: 24 },
      own: { base, label: "Carlito" },
    };
    const after = await addItems(before, [words]);
    expect((await wordsOn(after)).replace(/\s+/g, " ")).toContain("Hello World");
    // The PDF's own font and one more: the carried Carlito, for W, r and d.
    expect(await fontNames(after)).toEqual(["Carlito-Regular", "Carlito-Regular"]);
    // Written in six pieces (own, look-alike, own, …).
    const text = new TextDecoder("latin1").decode(contentOf((await PDFDocument.load(after)).getPage(0)));
    expect(text.match(/\bTj\b/g)!.length).toBe(1 + 6);
  });

  it("writes in a carried font, and draws an underline when asked", async () => {
    const before = await subsetPdf();
    const words: WordsItem = { kind: "words", page: 0, x: 72, y: 300, text: "Ωμέγα and Привет", font: "LiberationSerifBold", size: 18, colour: "#204080", underline: true };
    const after = await addItems(before, [words]);
    expect(await wordsOn(after)).toContain("Ωμέγα and Привет");
    expect(await fontNames(after)).toContain("LiberationSerif-Bold");
    const text = new TextDecoder("latin1").decode(contentOf((await PDFDocument.load(after)).getPage(0)));
    // The underline: a filled box in the words' colour.
    expect(text).toMatch(/0\.50196\d* rg\s+0 w[\s\S]*?149\.73\d* 0 l\s+h\s+f/);
  });

  it("turns away letters no font here has", async () => {
    const words: WordsItem = { kind: "words", page: 0, x: 72, y: 300, text: "日本", font: "Carlito", size: 18, colour: "#000000" };
    await expect(addItems(await subsetPdf(), [words])).rejects.toThrow(/aren't in Carlito: 日 本/);
  });
});

/** The length of each letter's drawing in a TrueType file (from its "loca" list). */
function glyphLengths(file: Buffer): number[] {
  const tables = new Map<string, number>();
  for (let i = 0; i < file.readUInt16BE(4); i++) tables.set(file.toString("latin1", 12 + i * 16, 16 + i * 16), file.readUInt32BE(20 + i * 16));
  const head = tables.get("head") as number;
  const long = file.readInt16BE(head + 50) === 1;
  const maxp = tables.get("maxp") as number;
  const count = file.readUInt16BE(maxp + 4);
  const loca = tables.get("loca") as number;
  const at = (i: number) => (long ? file.readUInt32BE(loca + i * 4) : file.readUInt16BE(loca + i * 2) * 2);
  return Array.from({ length: count }, (_, i) => at(i + 1) - at(i));
}

describe("the carried font files", () => {
  it("every letter's drawing is an even number of bytes long (pdf-lib's letter-picking garbles the others)", async () => {
    for (const f of LOOK_ALIKES) expect(glyphLengths(await readFile(FONTS + fontFile(f))).filter((n) => n % 2), fontFile(f)).toEqual([]);
  });
});

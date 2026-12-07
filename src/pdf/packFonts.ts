/**
 * Writing words in any font choice: one of the PDF's built-in fonts, or a
 * font from the font pack (src/model/fontPack.ts), whose file is fetched the
 * first time it's used and carried in the PDF, cut down to the letters used.
 */
import { PDFDocument, PDFFont } from "pdf-lib";

type Fontkit = Parameters<PDFDocument["registerFontkit"]>[0];

import { packFont, type PackFont } from "../model/fontPack";
import { isStandardFont, type FontChoice } from "../model/watermark";
import { FONTS } from "./watermark";

type Source = (path: string) => Promise<Uint8Array>;

/** In the browser the pack's files come from the site, next to the app. */
const fromSite: Source = async (path) => {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/";
  const res = await fetch(`${base}${path}`);
  if (!res.ok) throw new Error(`The font ${path} couldn't be loaded.`);
  return new Uint8Array(await res.arrayBuffer());
};

let source: Source = fromSite;
const files = new Map<string, Promise<Uint8Array>>();

/** Where pack fonts' files come from (tests and Claude read them from disk). */
export function setPackFontSource(s: Source): void {
  source = s;
  files.clear();
}

/** A pack font's file (fetched once). */
export function packFontFile(f: PackFont): Promise<Uint8Array> {
  let p = files.get(f.path);
  if (!p) {
    p = source(f.path);
    files.set(f.path, p);
    p.catch(() => files.delete(f.path));
  }
  return p;
}

/** fontkit (about a megabyte) is only fetched the first time a pack font is written. */
let kit: Promise<Fontkit> | null = null;
const fontkit = () => {
  kit ??= import("@pdf-lib/fontkit").then((m) => ((m as { default?: Fontkit }).default ?? m) as Fontkit);
  kit.catch(() => (kit = null));
  return kit;
};

/** Fetch fontkit now (installed apps do, so pack fonts work offline). */
export const warmFontkit = (): Promise<unknown> => fontkit().catch(() => undefined);

/** Put a font choice into a PDF, ready to write with. */
export async function embedFontChoice(doc: PDFDocument, choice: FontChoice): Promise<PDFFont> {
  if (isStandardFont(choice)) return doc.embedFont(FONTS[choice]);
  const pack = packFont(choice);
  if (!pack) return doc.embedFont(FONTS.Helvetica);
  doc.registerFontkit(await fontkit());
  return doc.embedFont(await packFontFile(pack), { subset: true, customName: pack.family.family.replace(/\s+/g, "") + (pack.style === "Regular" ? "" : `-${pack.style}`) });
}

/** The letters of `text` a font can't write (each once, with spaces between), or "" when it has them all. */
export function lettersMissing(font: PDFFont, text: string): string {
  const has = new Set(font.getCharacterSet());
  const bad = new Set<string>();
  for (const ch of text.replace(/\s/g, "")) if (!has.has(ch.codePointAt(0)!)) bad.add(ch);
  return [...bad].join(" ");
}

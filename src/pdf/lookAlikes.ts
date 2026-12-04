/**
 * Loading the fonts JuraPDF carries (public/fonts, copied to the site) and
 * putting them into a PDF (pdf-lib with fontkit, which keeps only the letters
 * used, so a few words add only a few thousand bytes). Fetched the first time
 * they're needed, then kept; the offline helper keeps a copy for next time.
 */
import type { PDFDocument, PDFFont } from "pdf-lib";

import { fontFile, type LookAlike } from "../model/lookAlikes";

/** A font file read with fontkit: enough to ask which letters it has and how wide they are. */
export interface FontShapes {
  unitsPerEm: number;
  hasGlyphForCodePoint(codePoint: number): boolean;
  layout(text: string): { advanceWidth: number };
}

interface Loaded {
  bytes: Uint8Array;
  shapes: FontShapes;
}

type Fontkit = { create(bytes: Uint8Array): FontShapes };

let fontkitNow: Promise<Fontkit> | null = null;
const fontkit = () => (fontkitNow ??= import("@pdf-lib/fontkit").then((m) => ((m as unknown as { default?: Fontkit }).default ?? m) as Fontkit));

/** Where the font files come from: the site's fonts/ folder, or (in Node, for tests) a reader set by `readFontsWith`. */
let reader: ((file: string) => Promise<Uint8Array>) | null = null;

/** Read the carried fonts some other way (Node has no site to fetch them from). */
export function readFontsWith(read: (file: string) => Promise<Uint8Array>): void {
  reader = read;
  loaded.clear();
}

async function fetchFont(file: string): Promise<Uint8Array> {
  if (reader) return reader(file);
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "./";
  const res = await fetch(new URL(`${base}fonts/${file}`, document.baseURI));
  if (!res.ok) throw new Error(`fonts/${file}: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

const loaded = new Map<LookAlike, Promise<Loaded>>();

/** A carried font, loaded (once). Rejects when it can't be fetched (e.g. offline before it was ever used). */
export function loadLookAlike(font: LookAlike): Promise<Loaded> {
  let p = loaded.get(font);
  if (!p) {
    p = Promise.all([fetchFont(fontFile(font)), fontkit()]).then(([bytes, kit]) => ({ bytes, shapes: kit.create(bytes) }));
    p.catch(() => loaded.delete(font));
    loaded.set(font, p);
  }
  return p;
}

/** The letters of `text` a carried font lacks (each once, spaces ignored), "" when it has them all. */
export function lacking(shapes: FontShapes, text: string): string {
  const bad = new Set<string>();
  for (const ch of text.replace(/\s/g, "")) if (!shapes.hasGlyphForCodePoint(ch.codePointAt(0) as number)) bad.add(ch);
  return [...bad].join(" ");
}

const embedded = new WeakMap<PDFDocument, Map<LookAlike, Promise<PDFFont>>>();

/** A carried font put into a PDF (once per document: later words add their letters to it). */
export function embedLookAlike(doc: PDFDocument, font: LookAlike): Promise<PDFFont> {
  let fonts = embedded.get(doc);
  if (!fonts) embedded.set(doc, (fonts = new Map()));
  let p = fonts.get(font);
  if (!p) {
    p = (async () => {
      const [{ bytes }, kit] = await Promise.all([loadLookAlike(font), fontkit()]);
      doc.registerFontkit(kit as never);
      return doc.embedFont(bytes, { subset: true });
    })();
    p.catch(() => fonts.delete(font));
    fonts.set(font, p);
  }
  return p;
}

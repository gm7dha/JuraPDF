/**
 * Fonts JuraPDF carries with it (in public/fonts), for words typed onto a
 * page and for words changed when the PDF's own font can't write them. Each
 * is a free look-alike of a font people know: Liberation Sans is shaped and
 * spaced like Arial (and Helvetica), Liberation Serif like Times New Roman,
 * Liberation Mono like Courier New, Carlito like Calibri, Caladea like
 * Cambria and Selawik like Segoe UI. Pure: names, files and which look-alike
 * suits a font a PDF names. src/pdf/additions.ts loads and writes them.
 */
import { FONT_NAMES, nearestFont, type FontChoice } from "./watermark";

export type LookAlikeFamily = "LiberationSans" | "LiberationSerif" | "LiberationMono" | "Carlito" | "Caladea" | "Selawik";
type Style = "" | "Bold" | "Italic" | "BoldItalic";
export type LookAlike = `${LookAlikeFamily}${Style}`;
/** A font words can be written in: one of the PDF's 14 built-in ones, or one JuraPDF carries. */
export type WordsFont = FontChoice | LookAlike;

interface Family {
  /** Its own name. */
  name: string;
  /** The font it's made to look like. */
  like: string;
  kind: "sans" | "serif" | "mono";
  /** Its bold, slanted, … versions (Selawik has no slanted ones). */
  styles: Style[];
  /**
   * How far down a line (in letter sizes) its words sit when the browser lays
   * out a line 1.2 letter sizes tall: half the spare room, then the font's
   * height above the line (from the font's own measurements).
   */
  baseline: number;
}

const ALL_STYLES: Style[] = ["", "Bold", "Italic", "BoldItalic"];

export const FAMILIES: Record<LookAlikeFamily, Family> = {
  LiberationSans: { name: "Liberation Sans", like: "Arial", kind: "sans", styles: ALL_STYLES, baseline: 0.947 },
  LiberationSerif: { name: "Liberation Serif", like: "Times New Roman", kind: "serif", styles: ALL_STYLES, baseline: 0.937 },
  LiberationMono: { name: "Liberation Mono", like: "Courier New", kind: "mono", styles: ALL_STYLES, baseline: 0.866 },
  Carlito: { name: "Carlito", like: "Calibri", kind: "sans", styles: ALL_STYLES, baseline: 0.942 },
  Caladea: { name: "Caladea", like: "Cambria", kind: "serif", styles: ALL_STYLES, baseline: 0.925 },
  Selawik: { name: "Selawik", like: "Segoe UI", kind: "sans", styles: ["", "Bold"], baseline: 0.99 },
};

const FAMILY_IDS = Object.keys(FAMILIES) as LookAlikeFamily[];

/** Every font JuraPDF carries, in the order they're offered. */
export const LOOK_ALIKES: LookAlike[] = FAMILY_IDS.flatMap((f) => FAMILIES[f].styles.map((s) => `${f}${s}` as LookAlike));

const LOOK_ALIKE_SET = new Set<string>(LOOK_ALIKES);

export const isLookAlike = (font: string): font is LookAlike => LOOK_ALIKE_SET.has(font);

/** Whether a font is one words can be written in (e.g. read back from a saved PDF). */
export const isWordsFont = (font: unknown): font is WordsFont => typeof font === "string" && (font in FONT_NAMES || isLookAlike(font));

/** A carried font's family and style: "CarlitoBoldItalic" → Carlito, bold, slanted. */
export function partsOf(font: LookAlike): { family: LookAlikeFamily; bold: boolean; italic: boolean } {
  const family = FAMILY_IDS.find((f) => font.startsWith(f)) as LookAlikeFamily;
  const style = font.slice(family.length);
  return { family, bold: style.startsWith("Bold"), italic: style.endsWith("Italic") };
}

/** The file a carried font comes from, in public/fonts. */
export function fontFile(font: LookAlike): string {
  const { family } = partsOf(font);
  return `${family}-${font.slice(family.length) || "Regular"}.ttf`;
}

const styleWords = (bold: boolean, italic: boolean) => (bold && italic ? " bold slanted" : bold ? " bold" : italic ? " slanted" : "");

/** The name to show for a font in the font list, e.g. "Carlito bold (like Calibri)". */
export function wordsFontName(font: WordsFont): string {
  if (!isLookAlike(font)) return FONT_NAMES[font];
  const { family, bold, italic } = partsOf(font);
  return `${FAMILIES[family].name}${styleWords(bold, italic)} (like ${FAMILIES[family].like})`;
}

/** The fonts to offer, in groups for the font list. */
export const WORDS_FONT_GROUPS: { label: string; fonts: WordsFont[] }[] = [
  { label: "Look-alikes of common fonts", fonts: LOOK_ALIKES },
  { label: "The PDF's built-in fonts", fonts: Object.keys(FONT_NAMES) as FontChoice[] },
];

/** Which family a font a PDF names looks most like, if it's one we know. */
const KNOWN: [RegExp, LookAlikeFamily][] = [
  [/calibri|carlito/i, "Carlito"],
  [/cambria|caladea/i, "Caladea"],
  [/segoe|selawik/i, "Selawik"],
  [/courier|cousine|liberation ?mono|nimbus ?mono|consolas|lucida ?console|monaco|menlo/i, "LiberationMono"],
  [/times|tinos|liberation ?serif|nimbus ?rom|georgia|garamond|book ?antiqua|palatino|minion|century ?schoolbook/i, "LiberationSerif"],
  [/arial|helvetica|arimo|liberation ?sans|nimbus ?sans|verdana|tahoma|trebuchet|roboto|open ?sans|lato|noto ?sans|dejavu ?sans|myriad|frutiger|univers|futura|gill ?sans|source ?sans/i, "LiberationSans"],
];

/**
 * The carried font nearest to one a PDF names (e.g. "ABCDEF+Calibri-Bold"),
 * by its name where we know it, or else by its kind (plain, serif or
 * typewriter) and whether it's bold and/or slanted.
 */
export function lookAlikeFor(base: string, kind: "sans" | "serif" | "mono", bold: boolean, italic: boolean): LookAlike {
  const name = base.replace(/^[A-Z]{6}\+/, "");
  bold ||= /bold|black|heavy|semibold|demi/i.test(name);
  italic ||= /italic|oblique|slanted/i.test(name);
  const family = KNOWN.find(([pattern]) => pattern.test(name))?.[1] ?? (kind === "serif" ? "LiberationSerif" : kind === "mono" ? "LiberationMono" : "LiberationSans");
  // Selawik has no slanted letters: Liberation Sans stands in.
  const use = italic && !FAMILIES[family].styles.includes("Italic") ? "LiberationSans" : family;
  return `${use}${bold ? "Bold" : ""}${italic ? "Italic" : ""}` as LookAlike;
}

/**
 * The PDF built-in font a carried one is shaped and spaced like, when there
 * is one (the Liberation fonts match Helvetica, Times and Courier letter for
 * letter in width), so widths can be worked out before the font is loaded.
 */
export function sameWidthsAs(font: LookAlike): FontChoice | null {
  const { family, bold, italic } = partsOf(font);
  const kind = family === "LiberationSans" ? "sans" : family === "LiberationSerif" ? "serif" : family === "LiberationMono" ? "mono" : null;
  return kind ? nearestFont(kind, bold, italic) : null;
}

/** The family name a carried font is known by in the browser (JuraPDF adds it there when it's needed). */
export const screenName = (font: LookAlike) => `JuraPDF ${FAMILIES[partsOf(font).family].name}`;

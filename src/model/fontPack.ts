/**
 * The font pack: free fonts (SIL Open Font License, from Google Fonts) that
 * come with JuraPDF, in `public/fonts/<folder>/`, loaded the first time
 * they're used and kept for offline use. Pure: the list, names and sizes.
 *
 * A font choice is either one of the 14 fonts every PDF reader has built in
 * ("Helvetica", "TimesRomanBold", …) or a pack font: "pack:" and its file's
 * name without ".ttf" ("pack:Lato-BoldItalic").
 */

export type PackStyle = "Regular" | "Bold" | "Italic" | "BoldItalic";
export type PackGroup = "Everyday" | "Book" | "Typewriter" | "Handwriting" | "Headings";

export interface PackFamily {
  family: string;
  /** Its folder in public/fonts. */
  folder: string;
  /** The start of its files' names ("Lato" → Lato-Regular.ttf). */
  file: string;
  group: PackGroup;
  styles: PackStyle[];
  /** How far above and below the line the font reaches (its hhea numbers, in letter sizes). */
  ascent: number;
  descent: number;
  /** Shown beside it in the font lists. */
  about: string;
}

export const PACK: PackFamily[] = [
  { family: "Lato", folder: "lato", file: "Lato", group: "Everyday", styles: ["Regular", "Bold", "Italic", "BoldItalic"], ascent: 0.987, descent: 0.213, about: "clean and modern" },
  { family: "Atkinson Hyperlegible", folder: "atkinsonhyperlegible", file: "AtkinsonHyperlegible", group: "Everyday", styles: ["Regular", "Bold", "Italic", "BoldItalic"], ascent: 0.95, descent: 0.29, about: "very easy to read" },
  { family: "Comic Neue", folder: "comicneue", file: "ComicNeue", group: "Everyday", styles: ["Regular", "Bold", "Italic", "BoldItalic"], ascent: 0.9, descent: 0.25, about: "friendly" },
  { family: "Crimson Text", folder: "crimsontext", file: "CrimsonText", group: "Book", styles: ["Regular", "Bold", "Italic", "BoldItalic"], ascent: 0.949, descent: 0.351, about: "like a printed book" },
  { family: "Courier Prime", folder: "courierprime", file: "CourierPrime", group: "Typewriter", styles: ["Regular", "Bold", "Italic", "BoldItalic"], ascent: 0.781, descent: 0.342, about: "a nicer Courier" },
  { family: "Kalam", folder: "kalam", file: "Kalam", group: "Handwriting", styles: ["Regular", "Bold"], ascent: 1.063, descent: 0.531, about: "neat handwriting" },
  { family: "Indie Flower", folder: "indieflower", file: "IndieFlower", group: "Handwriting", styles: ["Regular"], ascent: 0.971, descent: 0.488, about: "casual handwriting" },
  { family: "Great Vibes", folder: "greatvibes", file: "GreatVibes", group: "Handwriting", styles: ["Regular"], ascent: 0.851, descent: 0.401, about: "flowing script" },
  { family: "Sacramento", folder: "sacramento", file: "Sacramento", group: "Handwriting", styles: ["Regular"], ascent: 0.93, descent: 0.529, about: "thin script" },
  { family: "Alex Brush", folder: "alexbrush", file: "AlexBrush", group: "Handwriting", styles: ["Regular"], ascent: 0.825, descent: 0.425, about: "brush script" },
  { family: "Pacifico", folder: "pacifico", file: "Pacifico", group: "Handwriting", styles: ["Regular"], ascent: 1.303, descent: 0.453, about: "bold script" },
  { family: "Bebas Neue", folder: "bebasneue", file: "BebasNeue", group: "Headings", styles: ["Regular"], ascent: 0.9, descent: 0.3, about: "tall capitals" },
  { family: "Anton", folder: "anton", file: "Anton", group: "Headings", styles: ["Regular"], ascent: 1.176, descent: 0.329, about: "tall and heavy" },
  { family: "Archivo Black", folder: "archivoblack", file: "ArchivoBlack", group: "Headings", styles: ["Regular"], ascent: 0.878, descent: 0.21, about: "heavy" },
  { family: "Abril Fatface", folder: "abrilfatface", file: "AbrilFatface", group: "Headings", styles: ["Regular"], ascent: 1.058, descent: 0.291, about: "bold and elegant" },
  { family: "Lobster", folder: "lobster", file: "Lobster", group: "Headings", styles: ["Regular"], ascent: 1, descent: 0.25, about: "retro script" },
];

export const PACK_GROUPS: PackGroup[] = ["Everyday", "Book", "Typewriter", "Handwriting", "Headings"];

export type PackId = `pack:${string}`;

/** One font of the pack: a family in one style. */
export interface PackFont {
  id: PackId;
  family: PackFamily;
  style: PackStyle;
  /** Its file, from the site's base: "fonts/lato/Lato-Bold.ttf". */
  path: string;
  /** In the font lists: "Lato bold slanted". */
  label: string;
  /** The name the browser knows it by once loaded, for typing in. */
  cssName: string;
}

const STYLE_WORDS: Record<PackStyle, string> = { Regular: "", Bold: " bold", Italic: " slanted", BoldItalic: " bold slanted" };

export const PACK_FONTS: PackFont[] = PACK.flatMap((family) =>
  family.styles.map((style) => ({
    id: `pack:${family.file}-${style}` as PackId,
    family,
    style,
    path: `fonts/${family.folder}/${family.file}-${style}.ttf`,
    label: `${family.family}${STYLE_WORDS[style]}`,
    cssName: `JuraPDF ${family.family} ${style}`,
  })),
);

const BY_ID = new Map(PACK_FONTS.map((f) => [f.id, f]));

export const isPackId = (v: unknown): v is PackId => typeof v === "string" && BY_ID.has(v as PackId);

/** The pack font for an id, or undefined. */
export const packFont = (id: string): PackFont | undefined => BY_ID.get(id as PackId);

/** The pack's fonts in a group, for the font lists. */
export const packFontsIn = (group: PackGroup) => PACK_FONTS.filter((f) => f.family.group === group);

/**
 * How far down a line LINE_HEIGHT tall a pack font's words sit (in letter
 * sizes): the browser centres the font's height in the line (the fonts are
 * loaded with their hhea numbers as overrides, so every browser agrees).
 */
export function packBaseline(f: PackFont, lineHeight: number): number {
  const { ascent, descent } = f.family;
  return (lineHeight - (ascent + descent)) / 2 + ascent;
}

/** The nearest pack style to bold/slanted that the family has. */
export function packStyleFor(family: PackFamily, bold: boolean, slanted: boolean): PackStyle {
  const want: PackStyle = bold ? (slanted ? "BoldItalic" : "Bold") : slanted ? "Italic" : "Regular";
  if (family.styles.includes(want)) return want;
  if (bold && family.styles.includes("Bold")) return "Bold";
  if (slanted && family.styles.includes("Italic")) return "Italic";
  return "Regular";
}

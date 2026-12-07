/**
 * Page labels: the page "numbers" a PDF asks readers to show, e.g. i, ii, iii
 * for the front pages and then 1, 2, 3 (a PDF's /PageLabels). Each range
 * starts at a page and numbers on from there in one style. Pure.
 */

/** How a range is numbered: 1 2 3, i ii iii, I II III, a b c, A B C, or only its words. */
export type LabelStyle = "decimal" | "roman" | "Roman" | "letters" | "Letters" | "none";

export const LABEL_STYLES: readonly { style: LabelStyle; name: string }[] = [
  { style: "decimal", name: "1, 2, 3" },
  { style: "roman", name: "i, ii, iii" },
  { style: "Roman", name: "I, II, III" },
  { style: "letters", name: "a, b, c" },
  { style: "Letters", name: "A, B, C" },
  { style: "none", name: "No number (just the words before)" },
];

/** One range: from page `from` (0 = the first) to the next range, in `style`, after `prefix`, counting from `start`. */
export interface LabelRange {
  from: number;
  style: LabelStyle;
  prefix: string;
  start: number;
}

export const MOST_PREFIX = 40;
export const MOST_START = 100000;

/** A number as Roman numerals (lower or upper case). Numbers over 3999 carry on with more Ms. */
export function romanOf(n: number, upper: boolean): string {
  const parts: [number, string][] = [
    [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"],
    [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
  ];
  let out = "";
  let left = Math.max(1, Math.floor(n));
  for (const [v, s] of parts)
    while (left >= v) {
      out += s;
      left -= v;
    }
  return upper ? out.toUpperCase() : out;
}

/** A number as letters the PDF way: a … z, then aa … zz, then aaa … */
export function lettersOf(n: number, upper: boolean): string {
  const k = Math.max(1, Math.floor(n)) - 1;
  const letter = String.fromCharCode(97 + (k % 26));
  const out = letter.repeat(Math.floor(k / 26) + 1);
  return upper ? out.toUpperCase() : out;
}

/** The number part of a label. */
export function numberIn(style: LabelStyle, n: number): string {
  switch (style) {
    case "decimal":
      return String(n);
    case "roman":
      return romanOf(n, false);
    case "Roman":
      return romanOf(n, true);
    case "letters":
      return lettersOf(n, false);
    case "Letters":
      return lettersOf(n, true);
    case "none":
      return "";
  }
}

/**
 * Ranges as they'll be written: in page order, one per page at most (the last
 * given wins), kept to the PDF's pages, words trimmed, starts whole and at
 * least 1, and starting at the first page (pages before the first range are
 * numbered 1, 2, 3, as readers would anyway).
 */
export function cleanRanges(ranges: readonly LabelRange[], count: number): LabelRange[] {
  const byPage = new Map<number, LabelRange>();
  for (const r of ranges) {
    const from = Math.floor(r.from);
    if (!(from >= 0 && from < count)) continue;
    byPage.set(from, {
      from,
      style: LABEL_STYLES.some((s) => s.style === r.style) ? r.style : "decimal",
      prefix: (r.prefix ?? "").replace(/[\r\n\t]+/g, " ").slice(0, MOST_PREFIX),
      start: Math.min(MOST_START, Math.max(1, Math.floor(r.start) || 1)),
    });
  }
  const out = [...byPage.values()].sort((a, b) => a.from - b.from);
  if (out.length && out[0].from > 0) out.unshift({ from: 0, style: "decimal", prefix: "", start: 1 });
  return out;
}

/** Every page's label (no ranges: 1, 2, 3 …). */
export function labelsFor(ranges: readonly LabelRange[], count: number): string[] {
  const clean = cleanRanges(ranges, count);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    let r: LabelRange | undefined;
    for (const x of clean) if (x.from <= i) r = x;
    out.push(r ? r.prefix + numberIn(r.style, r.start + i - r.from) : String(i + 1));
  }
  return out;
}

/** Are these labels just 1, 2, 3 … (so there's no need to show them)? */
export function arePlain(labels: readonly string[] | null | undefined): boolean {
  return !labels || labels.every((l, i) => l === String(i + 1));
}

/**
 * The page (from 1) typed in the page box: a page's label first ("iii",
 * "A-2", any capitals), or else a plain page number. null if neither fits.
 */
export function pageFromTyped(text: string, labels: readonly string[] | null | undefined, count: number): number | null {
  const t = text.trim();
  if (!t || count < 1) return null;
  if (labels && !arePlain(labels)) {
    const exact = labels.indexOf(t);
    if (exact >= 0) return exact + 1;
    const lower = t.toLowerCase();
    const loose = labels.findIndex((l) => l.toLowerCase() === lower);
    if (loose >= 0) return loose + 1;
  }
  if (!/^\d+$/.test(t)) return null;
  return Math.min(count, Math.max(1, Number(t)));
}

/** How the page box shows the page being read: "iii" with "(3 of 20)", or "3" with "of 20". */
export function pageBoxText(labels: readonly string[] | null | undefined, index: number, count: number): { typed: string; after: string } {
  if (labels && !arePlain(labels) && labels[index] !== undefined) return { typed: labels[index], after: `(${index + 1} of ${count})` };
  return { typed: String(index + 1), after: `of ${count}` };
}

/** Words for the undo list. */
export function labelsChangeLabel(ranges: readonly LabelRange[]): string {
  return ranges.length ? "number the pages" : "take off the page numbering";
}

/** A range in words, for Claude: "pages 1–4: i, ii, iii …". */
export function rangeText(r: LabelRange, upTo: number, labels: readonly string[]): string {
  const pages = upTo - r.from === 1 ? `page ${r.from + 1}` : `pages ${r.from + 1}–${upTo}`;
  const shown = labels.slice(r.from, Math.min(upTo, r.from + 3));
  return `${pages}: ${shown.map((l) => JSON.stringify(l)).join(", ")}${upTo - r.from > 3 ? " …" : ""}`;
}

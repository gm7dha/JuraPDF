/** Starting a new PDF of blank pages: the paper sizes and choices (pure). */

/** Paper sizes in points (72 to the inch), standing up (width, height). */
export const PAPER_SIZES = {
  A4: [595.28, 841.89],
  A3: [841.89, 1190.55],
  A5: [419.53, 595.28],
  Letter: [612, 792],
  Legal: [612, 1008],
} as const satisfies Record<string, readonly [number, number]>;

export type PaperSize = keyof typeof PAPER_SIZES;

export const PAPER_NAMES = Object.keys(PAPER_SIZES) as PaperSize[];

/** In plain words, for the New PDF window. */
export const PAPER_ABOUT: Record<PaperSize, string> = {
  A4: "210 × 297 mm",
  A3: "297 × 420 mm",
  A5: "148 × 210 mm",
  Letter: "8½ × 11 in",
  Legal: "8½ × 14 in",
};

export const MOST_NEW_PAGES = 200;

export interface NewPdfChoice {
  name: string;
  size: PaperSize;
  landscape: boolean;
  pages: number;
}

export const DEFAULT_NEW_PDF: NewPdfChoice = { name: "New PDF", size: "A4", landscape: false, pages: 1 };

/** A page's width and height in points: on its side (wider than tall) when landscape. */
export function newPageSize(size: PaperSize, landscape: boolean): [number, number] {
  const [w, h] = PAPER_SIZES[size];
  return landscape ? [h, w] : [w, h];
}

/** How many pages, kept between 1 and MOST_NEW_PAGES (whole pages; anything unreadable is 1). */
export function pageCount(n: unknown): number {
  const v = Math.round(Number(n));
  return Number.isFinite(v) ? Math.min(MOST_NEW_PAGES, Math.max(1, v)) : 1;
}

/** Choices remembered from last time (JSON), tidied; anything odd falls back to the usual. */
export function cleanNewPdf(saved: unknown): NewPdfChoice {
  const o = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
  return {
    name: typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 120) : DEFAULT_NEW_PDF.name,
    size: typeof o.size === "string" && o.size in PAPER_SIZES ? (o.size as PaperSize) : DEFAULT_NEW_PDF.size,
    landscape: o.landscape === true,
    pages: o.pages === undefined ? DEFAULT_NEW_PDF.pages : pageCount(o.pages),
  };
}

/** "2 blank A4 landscape pages". */
export function newPdfLabel(c: Pick<NewPdfChoice, "size" | "landscape" | "pages">): string {
  const n = pageCount(c.pages);
  return `${n} blank ${c.size}${c.landscape ? " landscape" : ""} page${n === 1 ? "" : "s"}`;
}

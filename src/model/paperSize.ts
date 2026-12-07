/**
 * Changing pages to another paper size (e.g. making a mix of scans all A4):
 * the new size, and how what's on each page is shrunk or enlarged to fit and
 * centred (pure). Sizes are points (72 to the inch), as shown.
 */
import type { AddItem } from "./additions";
import { PAPER_NAMES, PAPER_SIZES, type PaperSize } from "./newPdf";

/** Which way up the new paper is: the same way as each page is now, standing up, or on its side. */
export type PaperTurn = "match" | "portrait" | "landscape";
/** What's on the page: shrunk or enlarged to fill the new paper, or kept its size (centred; edges added or trimmed). */
export type PaperFit = "fit" | "keep";

export interface PaperChoice {
  size: PaperSize;
  turn: PaperTurn;
  fit: PaperFit;
  /** Every page, or only the picked pages (or the page being read). */
  all: boolean;
}

export const DEFAULT_PAPER: PaperChoice = { size: "A4", turn: "match", fit: "fit", all: true };

export const PAPER_TURNS: { turn: PaperTurn; name: string }[] = [
  { turn: "match", name: "Same way as each page" },
  { turn: "portrait", name: "Standing up" },
  { turn: "landscape", name: "On its side" },
];

/** A page's new size and where what's on it goes: as shown, from the top-left, x → scale·x + dx, y → scale·y + dy. */
export interface Resize {
  width: number;
  height: number;
  scale: number;
  dx: number;
  dy: number;
}

/** Within a point: the same size. */
export const sameSize = (a: readonly [number, number], b: readonly [number, number]) => Math.abs(a[0] - b[0]) < 1 && Math.abs(a[1] - b[1]) < 1;

/** The new paper size for a page now `w` × `h` (as shown). */
export function paperFor(w: number, h: number, c: Pick<PaperChoice, "size" | "turn">): [number, number] {
  const [pw, ph] = PAPER_SIZES[c.size];
  const side = c.turn === "landscape" || (c.turn === "match" && w > h);
  return side ? [ph, pw] : [pw, ph];
}

/** How a page now `w` × `h` (as shown) goes onto its new paper: scaled (or not) and centred. */
export function resizeFor(w: number, h: number, c: Pick<PaperChoice, "size" | "turn" | "fit">): Resize {
  const [width, height] = paperFor(w, h, c);
  // Already that size, give or take a point (595 × 842 is A4): left as it is.
  if (sameSize([w, h], [width, height])) return { width: w, height: h, scale: 1, dx: 0, dy: 0 };
  const scale = c.fit === "fit" && w > 0 && h > 0 ? Math.min(width / w, height / h) : 1;
  return { width, height, scale, dx: (width - w * scale) / 2, dy: (height - h * scale) / 2 };
}

/** Does this resize change anything? */
export const changesPage = (w: number, h: number, r: Resize) => !sameSize([w, h], [r.width, r.height]) || Math.abs(r.scale - 1) > 1e-4 || Math.abs(r.dx) > 0.01 || Math.abs(r.dy) > 0.01;

const mm = (pt: number) => (pt * 25.4) / 72;

/** "A4", "Letter on its side", or else "210 × 140 mm". */
export function paperName(w: number, h: number): string {
  for (const name of PAPER_NAMES) {
    const [pw, ph] = PAPER_SIZES[name];
    if (sameSize([w, h], [pw, ph])) return name;
    if (sameSize([w, h], [ph, pw])) return `${name} on its side`;
  }
  return `${Math.round(mm(w))} × ${Math.round(mm(h))} mm`;
}

/** The sizes of some pages, most first: "A4 (10 pages), Letter (2 pages)" or "all A4". */
export function sizesSummary(sizes: readonly (readonly [number, number])[]): string {
  const counts = new Map<string, number>();
  for (const [w, h] of sizes) {
    const name = paperName(w, h);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const list = [...counts].sort((a, b) => b[1] - a[1]);
  if (list.length === 1) return sizes.length === 1 ? list[0][0] : `all ${list[0][0]}`;
  const shown = list.slice(0, 4).map(([name, n]) => `${name} (${n} ${n === 1 ? "page" : "pages"})`);
  return `${shown.join(", ")}${list.length > 4 ? ` and ${list.length - 4} more sizes` : ""}`;
}

/** For Undo: "make 12 pages A4", "make page 3 Letter on its side". */
export function paperChangeLabel(c: Pick<PaperChoice, "size" | "turn">, pages: string): string {
  return `make ${pages} ${c.size}${c.turn === "landscape" ? " on its side" : ""}`;
}

/** Choices remembered from last time (localStorage), tidied; anything odd falls back to the usual. */
export function cleanPaper(saved: unknown): PaperChoice {
  const o = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
  return {
    size: typeof o.size === "string" && o.size in PAPER_SIZES ? (o.size as PaperSize) : DEFAULT_PAPER.size,
    turn: o.turn === "portrait" || o.turn === "landscape" ? o.turn : "match",
    fit: o.fit === "keep" ? "keep" : "fit",
    all: o.all !== false,
  };
}

/** One of JuraPDF's own additions after its page is resized (so it can still be changed later). */
export function resizeItem<T extends AddItem>(item: T, r: Pick<Resize, "scale" | "dx" | "dy">): T {
  const { scale: s, dx, dy } = r;
  const px = (x: number) => x * s + dx;
  const py = (y: number) => y * s + dy;
  switch (item.kind) {
    case "shape":
      return { ...item, x1: px(item.x1), y1: py(item.y1), x2: px(item.x2), y2: py(item.y2), thickness: item.thickness * s };
    case "ink":
      return { ...item, strokes: item.strokes.map((st) => st.map(([x, y]) => [px(x), py(y)] as [number, number])), thickness: item.thickness * s };
    case "words":
      return {
        ...item,
        x: px(item.x),
        y: py(item.y),
        size: item.size * s,
        ...(item.cover ? { cover: { x: px(item.cover.x), y: py(item.cover.y), width: item.cover.width * s, height: item.cover.height * s } } : {}),
      };
    case "field":
      return { ...item, x: px(item.x), y: py(item.y), width: item.width * s, height: item.height * s, ...(item.size ? { size: item.size * s } : {}) };
    default:
      return { ...item, x: px(item.x), y: py(item.y), width: item.width * s, height: item.height * s };
  }
}

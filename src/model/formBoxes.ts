/**
 * Changing several form boxes at once (the "Change form boxes" window), pure
 * parts: which of JuraPDF's own form boxes there are, and each change worked
 * out for the boxes picked. Positions are points from the page's top-left as
 * shown; lining up and sizing go by the first box picked on each page.
 */
import type { FieldItem, Kept } from "./additions";

/** One of JuraPDF's form boxes, with where it is kept (page 0 = first, and its id there). */
export interface FormBoxRef {
  page: number;
  id: number;
  item: FieldItem;
}

/** Every form box JuraPDF added, page by page, top to bottom then left to right. */
export function formBoxesIn(kept: readonly (readonly Kept[])[]): FormBoxRef[] {
  const out: FormBoxRef[] = [];
  kept.forEach((onPage, page) => {
    const here = onPage
      .filter((k) => k.item.kind === "field")
      .map((k) => ({ page, id: k.id, item: k.item as FieldItem }))
      .sort((a, b) => (Math.abs(a.item.y - b.item.y) > 4 ? a.item.y - b.item.y : a.item.x - b.item.x));
    out.push(...here);
  });
  return out;
}

export type LineUp = "left" | "right" | "top" | "bottom" | "middle" | "centre";
export type SameSize = "width" | "height" | "both";
export type Spread = "across" | "down";

/** A change to the picked boxes. */
export type FormBoxChange =
  | { kind: "required"; on: boolean }
  | { kind: "size"; size: number }
  | { kind: "lineUp"; edge: LineUp }
  | { kind: "sameSize"; which: SameSize }
  | { kind: "spread"; way: Spread }
  | { kind: "delete" };

/** Letter sizes offered for text boxes (0 = fit the box). */
export const LETTER_SIZES = [0, 8, 9, 10, 11, 12, 14, 16, 18];

/** Can this kind of box have a letter size? */
export const takesSize = (f: FieldItem) => f.field === "text" || f.field === "date" || f.field === "choice" || f.field === "list";

/** The same box, whatever order its details are in (undefined ones count as left out). */
export function sameBox(a: FieldItem, b: FieldItem): boolean {
  const flat = (f: FieldItem) => JSON.stringify(Object.entries(f).filter(([, v]) => v !== undefined).sort(([x], [y]) => (x < y ? -1 : 1)));
  return flat(a) === flat(b);
}

const byPage = (boxes: readonly FormBoxRef[]) => {
  const m = new Map<number, FormBoxRef[]>();
  for (const b of boxes) m.set(b.page, [...(m.get(b.page) ?? []), b]);
  return m;
};

/**
 * What each picked box becomes (null = taken off). Boxes a change doesn't
 * touch are left out, so only real changes are written. Pure.
 */
export function changedBoxes(picked: readonly FormBoxRef[], change: FormBoxChange, pageSizes: readonly (readonly [number, number])[]): { page: number; id: number; next: FieldItem | null }[] {
  const out: { page: number; id: number; next: FieldItem | null }[] = [];
  const put = (b: FormBoxRef, next: FieldItem) => {
    const keep = (v: number) => Math.round(v * 100) / 100;
    const [w, h] = pageSizes[b.page] ?? [Infinity, Infinity];
    const fixed = { ...next, x: keep(Math.min(Math.max(0, next.x), Math.max(0, w - next.width))), y: keep(Math.min(Math.max(0, next.y), Math.max(0, h - next.height))) };
    if (!sameBox(fixed, b.item)) out.push({ page: b.page, id: b.id, next: fixed });
  };
  switch (change.kind) {
    case "delete":
      return picked.map((b) => ({ page: b.page, id: b.id, next: null }));
    case "required":
      for (const b of picked) {
        const { required: _, ...rest } = b.item;
        put(b, change.on ? { ...rest, required: true } : rest);
      }
      return out;
    case "size":
      for (const b of picked) if (takesSize(b.item)) put(b, { ...b.item, size: change.size });
      return out;
    case "lineUp":
      for (const boxes of byPage(picked).values()) {
        const [first] = boxes;
        const f = first.item;
        for (const b of boxes) {
          const i = b.item;
          const x =
            change.edge === "left" ? f.x : change.edge === "right" ? f.x + f.width - i.width : change.edge === "centre" ? f.x + (f.width - i.width) / 2 : i.x;
          const y =
            change.edge === "top" ? f.y : change.edge === "bottom" ? f.y + f.height - i.height : change.edge === "middle" ? f.y + (f.height - i.height) / 2 : i.y;
          put(b, { ...i, x, y });
        }
      }
      return out;
    case "sameSize":
      for (const boxes of byPage(picked).values()) {
        const f = boxes[0].item;
        for (const b of boxes) {
          // Tick boxes and round buttons stay square-ish: only sized against their own kind.
          const small = (k: FieldItem) => k.field === "tick" || k.field === "round";
          if (small(b.item) !== small(f)) continue;
          put(b, {
            ...b.item,
            width: change.which === "height" ? b.item.width : f.width,
            height: change.which === "width" ? b.item.height : f.height,
          });
        }
      }
      return out;
    case "spread":
      for (const boxes of byPage(picked).values()) {
        if (boxes.length < 3) continue;
        const across = change.way === "across";
        const start = (b: FormBoxRef) => (across ? b.item.x : b.item.y);
        const size = (b: FormBoxRef) => (across ? b.item.width : b.item.height);
        const sorted = [...boxes].sort((a, b) => start(a) - start(b));
        const from = start(sorted[0]);
        const to = Math.max(...sorted.map((b) => start(b) + size(b)));
        const gap = (to - from - sorted.reduce((n, b) => n + size(b), 0)) / (sorted.length - 1);
        let at = from;
        for (const b of sorted) {
          put(b, across ? { ...b.item, x: at } : { ...b.item, y: at });
          at += size(b) + gap;
        }
      }
      return out;
  }
}

/** Words for the undo list ("line up 3 form boxes"). */
export function formChangeLabel(change: FormBoxChange, count: number): string {
  const boxes = `${count} form ${count === 1 ? "box" : "boxes"}`;
  switch (change.kind) {
    case "delete":
      return `delete ${boxes}`;
    case "required":
      return change.on ? `make ${boxes} required` : `make ${boxes} not required`;
    case "size":
      return change.size ? `set the letter size of ${boxes} to ${change.size}` : `fit the letters of ${boxes} to their box`;
    case "lineUp":
      return `line up ${boxes}`;
    case "sameSize":
      return `make ${boxes} the same size`;
    case "spread":
      return `space out ${boxes} evenly`;
  }
}

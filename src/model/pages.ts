/**
 * Choosing pages in the page list, and working out new page orders. Pure, so
 * it can be tested. Pages are counted from 0 here (page 1 is 0).
 */

/** How a click picks pages: on its own, adding/taking away one (Ctrl/⌘), or a run from the last one picked (Shift). */
export type ClickKind = "only" | "toggle" | "run";

/** The pages picked after a click on page `i`. `anchor` is the page a Shift-run starts from. */
export function pickPages(selected: number[], i: number, kind: ClickKind, anchor: number | null): number[] {
  if (kind === "toggle") return selected.includes(i) ? selected.filter((p) => p !== i) : [...selected, i].sort((a, b) => a - b);
  if (kind === "run" && anchor !== null) {
    const [a, b] = anchor < i ? [anchor, i] : [i, anchor];
    return Array.from({ length: b - a + 1 }, (_, k) => a + k);
  }
  return [i];
}

/** The pages a page action works on: the picked ones, or else the page being read. */
export function targetPages(selected: number[], current: number, count: number): number[] {
  const picked = selected.filter((p) => p >= 0 && p < count);
  return picked.length ? [...new Set(picked)].sort((a, b) => a - b) : count ? [Math.min(Math.max(0, current), count - 1)] : [];
}

/**
 * The new order (old page numbers, in their new places) after moving the
 * `moving` pages, kept in their order, to just before the page that was at
 * `before` (`count` = to the end).
 */
export function moveTo(count: number, moving: number[], before: number): number[] {
  const set = new Set(moving);
  const rest = Array.from({ length: count }, (_, i) => i).filter((i) => !set.has(i));
  // Where `before` lands among the pages that stay.
  let at = rest.findIndex((i) => i >= before);
  if (at < 0) at = rest.length;
  const sorted = [...set].sort((a, b) => a - b);
  return [...rest.slice(0, at), ...sorted, ...rest.slice(at)];
}

/** The new order after moving the pages one place up (-1) or down (+1); null when they can't go further. */
export function moveBy(count: number, moving: number[], step: -1 | 1): number[] | null {
  const sorted = [...new Set(moving)].sort((a, b) => a - b);
  if (!sorted.length) return null;
  if (step < 0) {
    if (sorted[0] === 0) return null;
    return moveTo(count, sorted, sorted[0] - 1);
  }
  const last = sorted[sorted.length - 1];
  if (last === count - 1) return null;
  // Before the page after the one that follows the last moving page.
  const after = Array.from({ length: count }, (_, i) => i).filter((i) => i > last && !sorted.includes(i))[0];
  return moveTo(count, sorted, after + 1);
}

/** The new order with `pages` (two or more; all of them if fewer are given) the other way round, last first, in the same places. */
export function reversedOrder(count: number, pages: number[]): number[] {
  const chosen = [...new Set(pages)].filter((p) => p >= 0 && p < count).sort((a, b) => a - b);
  const these = chosen.length >= 2 ? chosen : Array.from({ length: count }, (_, i) => i);
  const flipped = [...these].reverse();
  const order = Array.from({ length: count }, (_, i) => i);
  these.forEach((at, k) => (order[at] = flipped[k]));
  return order;
}

/**
 * Double-sided pages scanned one side at a time: the fronts first, then the
 * backs (usually last page first, as the pile comes out turned over). The new
 * order puts each back after its front. With an odd count the spare front goes last.
 */
export function frontsAndBacks(count: number, backsReversed: boolean): number[] {
  const fronts = Math.ceil(count / 2);
  const backs = count - fronts;
  const order: number[] = [];
  for (let i = 0; i < fronts; i++) {
    order.push(i);
    if (i < backs) order.push(backsReversed ? count - 1 - i : fronts + i);
  }
  return order;
}

/** "1, 4, 2, 3": the start of an order in page numbers from 1, for showing before it's done. */
export function orderPreview(order: number[], most = 8): string {
  const shown = order.slice(0, most).map((p) => p + 1).join(", ");
  return order.length > most ? `${shown} …` : shown;
}

/** True when an order changes nothing. */
export function sameOrder(order: number[]): boolean {
  return order.every((p, i) => p === i);
}

/** Where pages end up after a reorder: old page → new place. */
export function newPlaces(order: number[]): Map<number, number> {
  return new Map(order.map((old, i) => [old, i]));
}

/** "page 3", "pages 2 and 5", "4 pages" — for messages and Undo. */
export function pagesLabel(pages: number[]): string {
  if (pages.length === 1) return `page ${pages[0] + 1}`;
  if (pages.length === 2) return `pages ${pages[0] + 1} and ${pages[1] + 1}`;
  return `${pages.length} pages`;
}

/** Pages 0…count-1 in groups of `every` (the last may be shorter). */
export function splitEvery(count: number, every: number): number[][] {
  const n = Math.max(1, Math.floor(every) || 1);
  const out: number[][] = [];
  for (let i = 0; i < count; i += n) out.push(Array.from({ length: Math.min(n, count - i) }, (_, k) => i + k));
  return out;
}

/** Pages 0…count-1 in groups starting at each of `starts` (pages before the first start go with the first group). */
export function splitAt(count: number, starts: readonly number[]): number[][] {
  const cuts = [...new Set(starts.filter((p) => p > 0 && p < count))].sort((a, b) => a - b);
  const edges = [0, ...cuts, count];
  return edges.slice(0, -1).map((from, i) => Array.from({ length: edges[i + 1] - from }, (_, k) => from + k));
}

/** A file name for one part of a split: "Report (part 02, pages 3-4).pdf"; `titled` uses a bookmark's title instead. */
export function partName(base: string, part: number, parts: number, pages: readonly number[], titled?: string): string {
  const digits = String(parts).length;
  const n = String(part + 1).padStart(digits, "0");
  const span = pages.length === 1 ? `page ${pages[0] + 1}` : `pages ${pages[0] + 1}-${pages[pages.length - 1] + 1}`;
  const clean = titled?.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return `${base} (${n}${clean ? ` ${clean}` : `, ${span}`}).pdf`;
}

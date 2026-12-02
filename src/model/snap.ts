/**
 * Lining things up (pure): while a form box is dragged or sized, its edges and
 * middle snap to those of the other boxes on the page, and its size to theirs,
 * when within a few points, with guide lines to show what it lined up with.
 */

/** A box in points from the page's top-left, as shown. */
export interface SnapBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A guide line to show: down the page at x = `at`, or across it at y = `at`. */
export interface Guide {
  axis: "x" | "y";
  at: number;
}

/** How near (in points) an edge must be to snap. */
export const SNAP_POINTS = 4;

/** The nearest of `wanted` to any of `have`, as the shift to get there, and where it lines up; null when none is within `tol`. */
function nearest(have: number[], wanted: number[], tol: number): { shift: number; at: number } | null {
  let best: { shift: number; at: number } | null = null;
  for (const h of have)
    for (const w of wanted) {
      const shift = w - h;
      if (Math.abs(shift) <= tol && (!best || Math.abs(shift) < Math.abs(best.shift))) best = { shift, at: w };
    }
  return best;
}

const lefts = (b: SnapBox) => [b.x, b.x + b.width / 2, b.x + b.width];
const tops = (b: SnapBox) => [b.y, b.y + b.height / 2, b.y + b.height];

/** A box being moved: its left, middle or right lines up with another's (and the same down the page), when near enough. */
export function snapMove(box: SnapBox, others: readonly SnapBox[], tol = SNAP_POINTS): { x: number; y: number; guides: Guide[] } {
  const guides: Guide[] = [];
  const sx = nearest(lefts(box), others.flatMap(lefts), tol);
  const sy = nearest(tops(box), others.flatMap(tops), tol);
  if (sx) guides.push({ axis: "x", at: sx.at });
  if (sy) guides.push({ axis: "y", at: sy.at });
  return { x: box.x + (sx?.shift ?? 0), y: box.y + (sy?.shift ?? 0), guides };
}

/**
 * A box being sized from its bottom-right corner: its width (or height) takes
 * another's when near enough (the same size), or else its right (or bottom)
 * edge lines up with another's edge.
 */
export function snapSize(box: SnapBox, others: readonly SnapBox[], tol = SNAP_POINTS): { width: number; height: number; guides: Guide[]; sameWidth: boolean; sameHeight: boolean } {
  const guides: Guide[] = [];
  const side = (size: number, start: number, sizes: number[], edges: number[], axis: "x" | "y") => {
    const same = nearest([size], sizes, tol);
    if (same) return { size: same.at, same: true };
    const edge = nearest([start + size], edges, tol);
    if (edge) {
      guides.push({ axis, at: edge.at });
      return { size: size + edge.shift, same: false };
    }
    return { size, same: false };
  };
  const w = side(box.width, box.x, others.map((o) => o.width), others.flatMap((o) => [o.x, o.x + o.width]), "x");
  const h = side(box.height, box.y, others.map((o) => o.height), others.flatMap((o) => [o.y, o.y + o.height]), "y");
  return { width: w.size, height: h.size, guides, sameWidth: w.same, sameHeight: h.same };
}

/** The other boxes to line up with: all but the one being changed (the one at `self`, give or take a point and a half). */
export function othersThan(boxes: readonly SnapBox[], self: SnapBox | null): SnapBox[] {
  if (!self) return [...boxes];
  const near = (a: number, b: number) => Math.abs(a - b) <= 1.5;
  return boxes.filter((b) => !(near(b.x, self.x) && near(b.y, self.y) && near(b.width, self.width) && near(b.height, self.height)));
}

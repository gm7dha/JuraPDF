/**
 * Comparing two drawings by laying one over the other (pure): two pages drawn
 * at the same scale, pixel by pixel. Ink on both shows grey, ink only on the
 * older one (taken away) red, ink only on this one (added) green: as engineers'
 * "overlay" compares do, and the same colours as comparing words.
 */

/** RGB for each kind of pixel. */
export const OVERLAY_COLOURS = {
  same: [110, 110, 110],
  fadedSame: [215, 215, 215],
  removed: [220, 40, 40],
  added: [20, 160, 60],
} as const;

/** How dark (0–255) a pixel must be to count as ink. */
export const INK_LEVEL = 96;

/** How dark a pixel is, 0 (white, or see-through) to 255 (black). */
function inkOf(d: Uint8ClampedArray, i: number): number {
  const a = d[i + 3] / 255;
  const light = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return Math.round((255 - light) * a);
}

export interface OverlayCount {
  /** Pixels with ink only on the older drawing. */
  removed: number;
  /** Pixels with ink only on this one. */
  added: number;
  /** The box (in pixels) around every difference, or null when there are none. */
  box: { x: number; y: number; width: number; height: number } | null;
}

/**
 * Lay `older` over `newer` (RGBA, both `width` × `height`) into `out`.
 * `fade` lightens what's the same so the changes stand out. Gives how much differs.
 */
export function overlayPixels(older: Uint8ClampedArray, newer: Uint8ClampedArray, out: Uint8ClampedArray, width: number, height: number, fade = false): OverlayCount {
  let removed = 0;
  let added = 0;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  const same = fade ? OVERLAY_COLOURS.fadedSame : OVERLAY_COLOURS.same;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = inkOf(older, i) >= INK_LEVEL;
      const b = inkOf(newer, i) >= INK_LEVEL;
      const c = a && b ? same : a ? OVERLAY_COLOURS.removed : b ? OVERLAY_COLOURS.added : null;
      if (c) {
        out[i] = c[0];
        out[i + 1] = c[1];
        out[i + 2] = c[2];
      } else {
        out[i] = out[i + 1] = out[i + 2] = 255;
      }
      out[i + 3] = 255;
      if (a !== b) {
        if (a) removed++;
        else added++;
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
    }
  }
  return { removed, added, box: x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 } };
}

/** Differences smaller than this share of the page are taken as the same (anti-aliasing, tiny shifts). */
export const SAME_UNDER = 0.0002;

/** Whether the two drawings differ, given what `overlayPixels` counted. */
export function differs(count: OverlayCount, width: number, height: number): boolean {
  return count.removed + count.added > Math.max(4, width * height * SAME_UNDER);
}

/** What to say about one page: "No differences on this page." / "Some lines added (green) and taken away (red)." */
export function overlayText(count: OverlayCount, width: number, height: number): string {
  if (!differs(count, width, height)) return "No differences on this page.";
  const total = count.removed + count.added;
  if (count.added > total * 0.95) return "Things added on this page (green).";
  if (count.removed > total * 0.95) return "Things taken away on this page (red).";
  return "Things added (green) and taken away (red) on this page.";
}

/**
 * The scale both pages are drawn at so the larger fits `width` × `height`
 * pixels: the same for both, so their parts line up (from their top-left corners).
 */
export function overlayScale(a: readonly [number, number], b: readonly [number, number], width: number, height: number): number {
  const w = Math.max(a[0], b[0]);
  const h = Math.max(a[1], b[1]);
  return Math.max(0.01, Math.min(width / w, height / h));
}

/** Which page of the other PDF goes with page `page` (0-based) of this one: the same number, or its last page. */
export const matchingPage = (page: number, otherPages: number) => Math.max(0, Math.min(page, otherPages - 1));

/** The pages (1-based) that differ, said shortly: "Pages 2, 5 and 7 differ." */
export function changedPagesText(changed: readonly number[], checked: number): string {
  if (!checked) return "";
  if (!changed.length) return checked === 1 ? "The page is the same." : `All ${checked} pages are the same.`;
  const list = changed.map((p) => p + 1);
  const said = list.length === 1 ? `${list[0]}` : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
  return `${list.length === 1 ? "Page" : "Pages"} ${said} ${list.length === 1 ? "differs" : "differ"}.`;
}

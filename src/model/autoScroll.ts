/**
 * Scroll by itself (hands-free reading, as in Acrobat's "Automatically scroll"):
 * the pages glide up the window at a steady speed until the end, Esc or Stop.
 * One page at a time, a page that fits the window stays put for a while and then turns.
 */

/** How fast the pages glide up the window, in CSS pixels a second, slowest first. */
export const SCROLL_SPEEDS = [12, 20, 30, 45, 65, 90, 125, 175, 250] as const;

/** Seconds each page stays before it turns, one page at a time (by the same speed). */
export const PAGE_SECONDS = [30, 22, 16, 12, 9, 7, 5, 4, 3] as const;

export const DEFAULT_SPEED = 3;

/** The speed kept (an index into SCROLL_SPEEDS), from whatever was remembered. */
export function cleanSpeed(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return DEFAULT_SPEED;
  return Math.min(SCROLL_SPEEDS.length - 1, Math.max(0, Math.round(n)));
}

/** One step faster (+1) or slower (−1), staying within the speeds there are. */
export function stepSpeed(speed: number, by: number): number {
  return cleanSpeed(cleanSpeed(speed) + by);
}

/** The longest gap between two frames counted (a busy or hidden window doesn't make the pages leap). */
export const LONGEST_FRAME_MS = 100;

/** How far the pages move in a frame that took `ms`. */
export function scrollBy(speed: number, ms: number): number {
  const gap = Math.min(LONGEST_FRAME_MS, Math.max(0, ms));
  return (SCROLL_SPEEDS[cleanSpeed(speed)] * gap) / 1000;
}

/** "Speed 4 of 9", for the bar. */
export function speedLabel(speed: number): string {
  return `${cleanSpeed(speed) + 1} of ${SCROLL_SPEEDS.length}`;
}

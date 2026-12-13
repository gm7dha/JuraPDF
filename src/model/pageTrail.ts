/**
 * Back and Forward between places in a PDF, as in a web browser: a jump of more
 * than a page (a link, a bookmark, a search hit, the page list, Home or End)
 * leaves the page you were on behind, and Back (Alt+←) returns to it.
 */

export interface PageTrail {
  /** Pages to go back to, the latest last. */
  back: number[];
  /** Pages gone back from, to go forward to again, the latest last. */
  forward: number[];
}

export const NO_TRAIL: PageTrail = { back: [], forward: [] };

/** How many places are remembered each way. */
export const MOST_PLACES = 50;

/** A jump from page `from` to page `to`: big jumps are remembered (a step to the next page isn't). */
export function noteJump(trail: PageTrail, from: number, to: number): PageTrail {
  if (Math.abs(to - from) <= 1) return trail;
  const back = trail.back[trail.back.length - 1] === from ? trail.back : [...trail.back, from].slice(-MOST_PLACES);
  return { back, forward: [] };
}

/** Going back from page `at`: where to, and the trail after (null when there's nowhere to go back to). */
export function stepBack(trail: PageTrail, at: number, count: number): { page: number; trail: PageTrail } | null {
  const back = trail.back.filter((p) => p < count);
  while (back.length && back[back.length - 1] === at) back.pop();
  const page = back.pop();
  if (page === undefined) return null;
  return { page, trail: { back, forward: [...trail.forward, at].slice(-MOST_PLACES) } };
}

/** Going forward again from page `at` (null when there's nowhere to go forward to). */
export function stepForward(trail: PageTrail, at: number, count: number): { page: number; trail: PageTrail } | null {
  const forward = trail.forward.filter((p) => p < count);
  while (forward.length && forward[forward.length - 1] === at) forward.pop();
  const page = forward.pop();
  if (page === undefined) return null;
  return { page, trail: { back: [...trail.back, at].slice(-MOST_PLACES), forward } };
}

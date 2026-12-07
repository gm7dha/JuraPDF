/**
 * Replacing words found by the search bar, pure parts: what each bit of a
 * page's words becomes, and which bits are hidden under JuraPDF's covers (old
 * words that were changed, which search shouldn't find any more).
 */
import type { Rect } from "./additions";
import type { SearchHit } from "./search";

/** Letters `from`–`to` of a bit become `text`. */
export interface BitEdit {
  from: number;
  to: number;
  text: string;
}

/**
 * The changes to make for these hits, page by page and bit by bit. A hit over
 * several bits (e.g. across a line end) gets the new words in its first bit,
 * and its letters in the others are taken out.
 */
export function editsFor(hits: readonly SearchHit[], replacement: string): Map<number, Map<number, BitEdit[]>> {
  const out = new Map<number, Map<number, BitEdit[]>>();
  for (const h of hits) {
    let page = out.get(h.page);
    if (!page) out.set(h.page, (page = new Map()));
    h.pieces.forEach((p, i) => {
      const list = page.get(p.bit) ?? [];
      list.push({ from: p.from, to: p.to, text: i === 0 ? replacement : "" });
      page.set(p.bit, list);
    });
  }
  return out;
}

/** A bit's words with its edits made (overlapping ones after the first are left out). */
export function applyEdits(str: string, edits: readonly BitEdit[]): string {
  const sorted = [...edits].sort((a, b) => a.from - b.from);
  let out = "";
  let at = 0;
  for (const e of sorted) {
    if (e.from < at) continue;
    out += str.slice(at, e.from) + e.text;
    at = Math.max(e.from, e.to);
  }
  return out + str.slice(at);
}

/**
 * Bits hidden under one of JuraPDF's covers (their middle is inside it) and
 * not written by JuraPDF itself: old words that were changed.
 */
export function hiddenBits(bits: readonly { mark: number | null; box: Rect | null }[], covers: readonly Rect[]): boolean[] {
  return bits.map((b) => {
    if (b.mark !== null || !b.box || !covers.length) return false;
    const cx = b.box.x + b.box.width / 2;
    const cy = b.box.y + b.box.height / 2;
    return covers.some((c) => cx >= c.x && cx <= c.x + c.width && cy >= c.y && cy <= c.y + c.height);
  });
}

/**
 * Words JuraPDF added, with some of their letters replaced: the letters the
 * hits matched (as they are in the bits) are found in the words in turn.
 * null when they can't be found (the words were drawn some other way).
 */
export function replaceInText(text: string, matched: readonly string[], replacement: string): string | null {
  let out = text;
  let from = 0;
  for (const m of matched) {
    if (!m) continue;
    // Across a line end the bits have no line break: try it as it is, then with one.
    const tries = [m, ...(m.includes(" ") ? [m.replace(/ /g, "\n")] : [])];
    let at = -1;
    let used = m;
    for (const t of tries) {
      at = out.indexOf(t, from);
      if (at >= 0) {
        used = t;
        break;
      }
    }
    if (at < 0) return null;
    out = out.slice(0, at) + replacement + out.slice(at + used.length);
    from = at + replacement.length;
  }
  return out;
}

/** Words for the undo list. */
export function replaceLabel(query: string, replacement: string, count: number): string {
  const what = `“${query.trim()}”`;
  const into = replacement ? ` with “${replacement}”` : "";
  if (!replacement) return count === 1 ? `take out ${what}` : `take out ${what} in ${count} places`;
  return count === 1 ? `replace ${what}${into}` : `replace ${what}${into} in ${count} places`;
}

/**
 * Replacing words found by the search bar, pure parts: what each bit of a
 * page's words becomes, and which bits are hidden under JuraPDF's covers (old
 * words that were changed, which search shouldn't find any more).
 */
import { baselineOf, type Kept, type Rect, type WordsItem } from "./additions";
import { fontLabel as ownFontLabel } from "./fontCodes";
import { textBoxFrom, type TextBox } from "./redact";
import type { SearchHit } from "./search";
import { nearestFont } from "./watermark";

/** A run of words on a page as it shows (points from its top-left), for changing them. */
export interface WordRun {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Where the letters sit, and their size. */
  baseline: number;
  size: number;
  /** "serif", "sans-serif" or "monospace", as near as can be told. */
  family: string;
  /** The font the words are in, as the PDF names it, and what pdf.js tells of it (null when it can't be told). */
  font: RunFont | null;
}

export interface RunFont {
  /** Its name in the PDF, e.g. "ABCDEF+Calibri-Bold". */
  base: string;
  bold: boolean;
  italic: boolean;
  /** The font pdf.js loaded into the browser for it (a CSS font name), if it did. */
  screen?: string;
}

/** One bit of a page's words (as pdf.js gives them, in order), with what replacing it needs. */
export interface BitDetails {
  str: string;
  hasEOL: boolean;
  /** Inside one of JuraPDF's own additions: its id on the page (from its /JuraPDF<id> mark), else null. */
  mark: number | null;
  /** Its box as shown (points from the top-left), or null if it can't be told. */
  box: TextBox | null;
  /** The words as a run to change, or null when they don't run straight across (turned or mirrored). */
  run: WordRun | null;
}

/** What pdf.js's text content gives (the parts used here). */
type TextItem = { str: string; transform: number[]; width: number; height: number; fontName: string; hasEOL?: boolean } | { type: string; tag?: string | null };
type Styles = Record<string, { ascent?: number; descent?: number; fontFamily?: string }>;

const times = (m1: readonly number[], m2: readonly number[]): number[] => [
  m1[0] * m2[0] + m1[2] * m2[1],
  m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3],
  m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
  m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
];

/**
 * Each bit of a page's words from pdf.js's text content (read with marked
 * content), with its box and run as shown (`unit` is the page's viewport
 * transform at scale 1), and the JuraPDF addition it's in, if any. Pure.
 */
export function bitDetailsFrom(items: readonly unknown[], styles: Styles, unit: readonly number[], fontOf: (fontName: string) => RunFont | null): BitDetails[] {
  const out: BitDetails[] = [];
  const marks: (number | null)[] = [];
  for (const raw of items as TextItem[]) {
    if (!("str" in raw)) {
      if (raw.type === "beginMarkedContent" || raw.type === "beginMarkedContentProps") {
        const id = /^JuraPDF(\d+)$/.exec(raw.tag ?? "");
        marks.push(id ? Number(id[1]) : null);
      } else if (raw.type === "endMarkedContent") marks.pop();
      continue;
    }
    const item = raw;
    const mark = [...marks].reverse().find((v) => v !== null) ?? null;
    const t = times(unit, item.transform);
    const box = textBoxFrom(item.str, t, item.width, item.height);
    const [a, b, c, d, e, f] = t;
    let run: WordRun | null = null;
    if (item.str.trim() && Math.abs(b) <= Math.abs(a) * 0.05 && a > 0) {
      // The letter size is how tall the letters are drawn (a squeeze across doesn't change it).
      const size = Math.hypot(c, d) || Math.hypot(a, b);
      const style = styles[item.fontName];
      const ascent = style?.ascent && style.ascent > 0.5 ? style.ascent : 0.8;
      const descent = style?.descent && style.descent < 0 ? -style.descent : 0.2;
      run = { text: item.str, x: e, y: f - ascent * size, width: item.width, height: (ascent + descent) * size, baseline: f, size, family: style?.fontFamily ?? "sans-serif", font: fontOf(item.fontName) };
    }
    out.push({ str: item.str, hasEOL: !!item.hasEOL, mark, box: box ? { str: box.str, x: box.x, y: box.y, width: box.width, height: box.height, along: box.along } : null, run });
  }
  return out;
}

/**
 * Words already on a page, changed to `text`: covered over in `paper` and
 * written again where they were in `ink`, in the PDF's own font where it has
 * the letters (else the nearest built-in one).
 */
export function changedWords(run: WordRun, page: number, text: string, ink = "#000000", paper = "#ffffff"): WordsItem {
  const family = run.family === "serif" ? "serif" : run.family === "monospace" ? "mono" : "sans";
  const font = nearestFont(family, !!run.font?.bold, !!run.font?.italic);
  const size = Math.round(run.size * 100) / 100;
  const pad = Math.max(1, size * 0.08);
  return {
    kind: "words",
    page,
    x: run.x,
    y: run.baseline - baselineOf(font) * size,
    text,
    font,
    size,
    colour: ink,
    cover: { x: run.x - pad, y: run.y - pad, width: run.width + pad * 2, height: run.height + pad * 2 },
    coverColour: paper,
    own: run.font ? { base: run.font.base, label: ownFontLabel(run.font.base), screen: run.font.screen } : undefined,
  };
}

/** What replacing comes to: runs of the page's own words to cover and write again, and JuraPDF's own words changed. */
export interface ReplacePlan {
  runs: { page: number; run: WordRun; text: string }[];
  changes: { page: number; id: number; next: WordsItem }[];
  /** Places replaced, and places that couldn't be (words not running straight across). */
  done: number;
  skipped: number;
}

/** Work out replacing these hits, given each page's bits (`details`) and JuraPDF's additions on it (`kept`). Pure. */
export function planReplace(hits: readonly SearchHit[], replacement: string, details: ReadonlyMap<number, readonly BitDetails[]>, kept: readonly (readonly Kept[])[]): ReplacePlan {
  const plan: ReplacePlan = { runs: [], changes: [], done: 0, skipped: 0 };
  for (const [page, bits] of editsFor(hits, replacement)) {
    const here = details.get(page) ?? [];
    const onPage = kept[page] ?? [];
    const hitsHere = hits.filter((h) => h.page === page);
    // Words JuraPDF added: changed in place, the letters each hit matched found in their words.
    const mine = new Map<number, string[]>();
    for (const h of hitsHere) {
      const marks = h.pieces.map((p) => here[p.bit]?.mark ?? null);
      if (marks[0] === null || !marks.every((m) => m === marks[0])) continue;
      mine.set(marks[0], [...(mine.get(marks[0]) ?? []), h.pieces.map((p) => here[p.bit].str.slice(p.from, p.to)).join(" ")]);
    }
    for (const [id, matched] of mine) {
      const k = onPage.find((x) => x.id === id);
      const next = k?.item.kind === "words" ? replaceInText(k.item.text, matched, replacement) : null;
      if (!k || next === null) plan.skipped += matched.length;
      else {
        plan.changes.push({ page, id, next: { ...(k.item as WordsItem), text: next } });
        plan.done += matched.length;
      }
    }
    // The page's own words: each run with a change is covered and written again.
    const counted = new Set<SearchHit>();
    for (const [bit, edits] of bits) {
      const d = here[bit];
      if (!d || d.mark !== null) continue;
      const owners = hitsHere.filter((h) => h.pieces.some((p) => p.bit === bit));
      const fresh = owners.filter((h) => !counted.has(h));
      fresh.forEach((h) => counted.add(h));
      if (!d.run) plan.skipped += fresh.length;
      else {
        plan.runs.push({ page, run: d.run, text: applyEdits(d.str, edits) });
        plan.done += fresh.length;
      }
    }
  }
  return plan;
}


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

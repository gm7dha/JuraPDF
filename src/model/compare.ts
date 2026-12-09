/**
 * Comparing two PDFs by their words, pure: each file's words in reading order
 * (where each sits, in pdf.js's bits of words), the fewest words taken out and
 * put in to turn the other file into this one (Myers' way of comparing), and
 * those gathered into changes ("words put in", "taken out", "changed").
 */
import { foldLetter } from "./search";

/** Where part of a word sits: letters `from` to `to` of bit `bit` of a page's words. */
export interface WordPiece {
  bit: number;
  from: number;
  to: number;
}

/** A word in a file: its text, how it's compared (curly quotes, dashes, ligatures made plain), its page (from 0) and where it sits. */
export interface WordAt {
  text: string;
  key: string;
  page: number;
  pieces: WordPiece[];
}

export type ChangeKind = "added" | "removed" | "changed";

/** One difference: words only in this file, only in the other, or both (words changed). */
export interface Change {
  kind: ChangeKind;
  /** The other file's words here (none for words put in). */
  was: string;
  /** This file's words here (none for words taken out). */
  now: string;
  /** The page in this file (from 0) and in the other file. */
  page: number;
  otherPage: number;
  /** This file's words that are new or changed (for colouring them in). */
  words: WordAt[];
  /** For words taken out: the word in this file just before the gap (or just after, at the very start), to show where. */
  near: WordAt | null;
  /** True when `near` is the word after the gap. */
  nearIsAfter: boolean;
}

/**
 * At most this many differences are worked out exactly (Myers) in one stretch
 * of words between matching landmarks; a stretch that differs more is shown
 * as one change (its old words out, its new words in).
 */
export const MOST_DIFFERENCES = 1500;

/** Stretches with more words than this (both files together) are first split at landmarks before comparing exactly. */
const EXACT_UP_TO = 6000;

/** The words on a page, from pdf.js's bits of words in order (line ends count as a space). A word may run across bits. */
export function wordsIn(bits: readonly { str: string; hasEOL?: boolean }[], page: number): WordAt[] {
  const out: WordAt[] = [];
  let text = "";
  let key = "";
  let pieces: WordPiece[] = [];
  const end = () => {
    if (key) out.push({ text, key, page, pieces });
    text = "";
    key = "";
    pieces = [];
  };
  bits.forEach((bit, b) => {
    const letters = [...bit.str];
    let at = 0;
    for (const c of letters) {
      const f = foldLetter(c, true);
      const i = at;
      at += c.length;
      if (f === " ") {
        end();
        continue;
      }
      if (!f) continue;
      text += c;
      key += f;
      const last = pieces[pieces.length - 1];
      if (last && last.bit === b && last.to === i) last.to = at;
      else pieces.push({ bit: b, from: i, to: at });
    }
    if (bit.hasEOL) end();
  });
  end();
  return out;
}

/** One step from the other file's words to this file's: keep one, take one out (of the other) or put one in (from this). */
export type Step = { op: "same"; a: number; b: number } | { op: "out"; a: number } | { op: "in"; b: number };

/**
 * Steps turning `a` into `b`, always found, even for very long lists. Short
 * stretches get the fewest steps (Myers' way). Long ones are first split at
 * landmarks: words (or, failing that, runs of 3 or 8 words) found exactly once
 * in each list, in the same order (patience comparing), and each stretch in
 * between is compared on its own. A stretch with more than `most` differences
 * (and no landmarks left) is taken out and put in whole.
 */
export function compareLists(a: readonly string[], b: readonly string[], most = MOST_DIFFERENCES): Step[] {
  const steps: Step[] = [];
  compareStretch(a, b, 0, a.length, 0, b.length, most, steps, 0);
  return steps;
}

function compareStretch(a: readonly string[], b: readonly string[], a0: number, a1: number, b0: number, b1: number, most: number, steps: Step[], depth: number): void {
  // The start and end they share first.
  while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) steps.push({ op: "same", a: a0++, b: b0++ });
  let endA = a1;
  let endB = b1;
  while (endA > a0 && endB > b0 && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const n = endA - a0;
  const m = endB - b0;
  let middle: Step[] | null = null;
  if (!n || !m || n + m <= EXACT_UP_TO) middle = middleSteps(a, b, a0, endA, b0, endB, Math.min(most, n + m));
  if (middle) steps.push(...middle);
  else {
    const marks = depth < 40 ? landmarks(a, b, a0, endA, b0, endB) : [];
    if (marks.length) {
      let x = a0;
      let y = b0;
      for (const [ma, mb, len] of marks) {
        compareStretch(a, b, x, ma, y, mb, most, steps, depth + 1);
        for (let i = 0; i < len; i++) steps.push({ op: "same", a: ma + i, b: mb + i });
        x = ma + len;
        y = mb + len;
      }
      compareStretch(a, b, x, endA, y, endB, most, steps, depth + 1);
    } else if (n + m <= EXACT_UP_TO) {
      // Too unlike to line up: all of this stretch out, then all of it in.
      for (let i = a0; i < endA; i++) steps.push({ op: "out", a: i });
      for (let i = b0; i < endB; i++) steps.push({ op: "in", b: i });
    } else inWindows(a, b, a0, endA, b0, endB, most, steps);
  }
  for (let i = 0; endA + i < a1; i++) steps.push({ op: "same", a: endA + i, b: endB + i });
}

/**
 * A long stretch with no landmarks (words repeated over and over): compared a
 * window at a time from the start, keeping the steps for the first half of
 * each window (where the window's end can't have misled them).
 */
function inWindows(a: readonly string[], b: readonly string[], a0: number, a1: number, b0: number, b1: number, most: number, steps: Step[]): void {
  const size = EXACT_UP_TO / 2;
  let x = a0;
  let y = b0;
  while (a1 - x + (b1 - y) > EXACT_UP_TO) {
    const wa = Math.min(a1, x + size);
    const wb = Math.min(b1, y + size);
    const got = middleSteps(a, b, x, wa, y, wb, most);
    // Keep steps up to the last word both share in the first half.
    let keep = 0;
    if (got) got.forEach((s, i) => s.op === "same" && s.a < x + size / 2 && s.b < y + size / 2 && (keep = i + 1));
    if (got && keep) {
      for (const s of got.slice(0, keep)) steps.push(s);
      const last = got[keep - 1] as { a: number; b: number };
      x = last.a + 1;
      y = last.b + 1;
    } else {
      const ea = Math.min(a1, x + size / 2);
      const eb = Math.min(b1, y + size / 2);
      while (x < ea) steps.push({ op: "out", a: x++ });
      while (y < eb) steps.push({ op: "in", b: y++ });
    }
  }
  const rest = middleSteps(a, b, x, a1, y, b1, most);
  if (rest) steps.push(...rest);
  else {
    while (x < a1) steps.push({ op: "out", a: x++ });
    while (y < b1) steps.push({ op: "in", b: y++ });
  }
}

/**
 * Landmarks in a stretch: [where in a, where in b, how many words], in order
 * in both lists and not overlapping. Runs of 1, then 3, then 8 words found
 * exactly once in each list's stretch; the longest set in order is kept.
 */
function landmarks(a: readonly string[], b: readonly string[], a0: number, a1: number, b0: number, b1: number): [number, number, number][] {
  for (const len of [1, 3, 8]) {
    const run = (list: readonly string[], i: number) => (len === 1 ? list[i] : list.slice(i, i + len).join("\u0000"));
    // Each run's place in a (-1 once seen twice), then in b.
    const inA = new Map<string, number>();
    for (let i = a0; i + len <= a1; i++) {
      const r = run(a, i);
      inA.set(r, inA.has(r) ? -1 : i);
    }
    const inB = new Map<string, number>();
    for (let j = b0; j + len <= b1; j++) {
      const r = run(b, j);
      if (inA.has(r) && inA.get(r)! >= 0) inB.set(r, inB.has(r) ? -1 : j);
    }
    // Pairs in b's order; keep the longest run of them also in a's order.
    const pairs: [number, number][] = [];
    for (const [r, j] of inB) if (j >= 0) pairs.push([inA.get(r)!, j]);
    if (!pairs.length) continue;
    pairs.sort((p, q) => p[1] - q[1]);
    const kept = longestInOrder(pairs.map((p) => p[0])).map((i) => pairs[i]);
    // Runs longer than one word may overlap: keep those that don't.
    const marks: [number, number, number][] = [];
    let x = a0;
    let y = b0;
    for (const [i, j] of kept) {
      if (i < x || j < y) continue;
      marks.push([i, j, len]);
      x = i + len;
      y = j + len;
    }
    if (marks.length) return marks;
  }
  return [];
}

/** Which of `values` (by index) make the longest rising run (patience sorting). */
export function longestInOrder(values: readonly number[]): number[] {
  // tails[k]: the index ending the best rising run of k + 1 values so far.
  const tails: number[] = [];
  const before = new Int32Array(values.length).fill(-1);
  values.forEach((v, i) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (values[tails[mid]] < v) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) before[i] = tails[lo - 1];
    tails[lo] = i;
  });
  const out: number[] = [];
  for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = before[i]) out.push(i);
  return out.reverse();
}

function middleSteps(a: readonly string[], b: readonly string[], a0: number, a1: number, b0: number, b1: number, most: number): Step[] | null {
  const n = a1 - a0;
  const m = b1 - b0;
  if (!n && !m) return [];
  if (!n) return Array.from({ length: m }, (_, i) => ({ op: "in", b: b0 + i }) as Step);
  if (!m) return Array.from({ length: n }, (_, i) => ({ op: "out", a: a0 + i }) as Step);
  const max = Math.min(n + m, most);
  // v[k] = how far along `a` the furthest path on diagonal k (x − y) reaches; one copy kept for each number of differences, to walk back.
  const trace: Int32Array[] = [];
  let v = new Int32Array(3);
  let found = -1;
  for (let d = 0; d <= max && found < 0; d++) {
    const next = new Int32Array(2 * d + 3);
    // Diagonal k sits at next[k + d + 1]; the last round's diagonal k at v[k + d].
    const old = (k: number) => (k >= -(d - 1) && k <= d - 1 ? v[k + d] : -1);
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (d === 0) x = 0;
      else if (k === -d || (k !== d && old(k - 1) < old(k + 1))) x = old(k + 1);
      else x = old(k - 1) + 1;
      let y = x - k;
      while (x < n && y < m && a[a0 + x] === b[b0 + y]) {
        x++;
        y++;
      }
      next[k + d + 1] = x;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
    trace.push(next);
    v = next;
  }
  if (found < 0) return null;
  // Walk back from the end.
  const steps: Step[] = [];
  let x = n;
  let y = m;
  for (let d = found; d > 0; d--) {
    const prev = trace[d - 1];
    const at = (k: number) => (k >= -(d - 1) && k <= d - 1 ? prev[k + d] : -1);
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const pk = down ? k + 1 : k - 1;
    const px = at(pk);
    const py = px - pk;
    while (x > px + (down ? 0 : 1) && y > py + (down ? 1 : 0)) {
      x--;
      y--;
      steps.push({ op: "same", a: a0 + x, b: b0 + y });
    }
    if (down) {
      y--;
      steps.push({ op: "in", b: b0 + y });
    } else {
      x--;
      steps.push({ op: "out", a: a0 + x });
    }
  }
  while (x > 0 && y > 0) {
    x--;
    y--;
    steps.push({ op: "same", a: a0 + x, b: b0 + y });
  }
  return steps.reverse();
}

/**
 * The changes from the other file's words to this file's, in reading order.
 */
export function changesBetween(other: readonly WordAt[], mine: readonly WordAt[], most = MOST_DIFFERENCES): Change[] {
  const steps = compareLists(
    other.map((w) => w.key),
    mine.map((w) => w.key),
    most,
  );
  const changes: Change[] = [];
  let outs: WordAt[] = [];
  let ins: WordAt[] = [];
  // How far along each file the steps have got.
  let nextA = 0;
  let nextB = 0;
  const flush = () => {
    if (!outs.length && !ins.length) return;
    const kind: ChangeKind = !outs.length ? "added" : !ins.length ? "removed" : "changed";
    const before = nextB > 0 ? mine[nextB - 1 - ins.length] ?? null : null;
    const after = mine[nextB] ?? null;
    const near = kind === "removed" ? before ?? after : null;
    const otherPage = outs[0]?.page ?? other[nextA]?.page ?? other[nextA - 1]?.page ?? 0;
    const page = ins[0]?.page ?? near?.page ?? 0;
    changes.push({ kind, was: joined(outs), now: joined(ins), page, otherPage, words: ins, near, nearIsAfter: kind === "removed" && !before && !!after });
    outs = [];
    ins = [];
  };
  for (const s of steps) {
    if (s.op === "same") {
      flush();
      nextA = s.a + 1;
      nextB = s.b + 1;
    } else if (s.op === "out") {
      outs.push(other[s.a]);
      nextA = s.a + 1;
    } else {
      ins.push(mine[s.b]);
      nextB = s.b + 1;
    }
  }
  flush();
  return changes;
}

const joined = (words: readonly WordAt[]) => words.map((w) => w.text).join(" ");

/** Words cut short for a list: "the quick brown…". */
export function clip(words: string, most = 70): string {
  return words.length > most ? `${words.slice(0, most - 1).trimEnd()}…` : words;
}

/** How a change reads in the list, e.g. “quick” → “slow”. */
export function changeLine(c: Pick<Change, "kind" | "was" | "now">, most = 70): string {
  if (c.kind === "added") return `Put in: “${clip(c.now, most)}”`;
  if (c.kind === "removed") return `Taken out: “${clip(c.was, most)}”`;
  return `“${clip(c.was, most)}” → “${clip(c.now, most)}”`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A line saying what was found, e.g. "3 changes: 2 words put in, 1 taken out, 1 changed." */
export function compareSummary(changes: readonly Change[] | null, otherName: string): string {
  if (!changes) return `This PDF and ${otherName} are too different to compare word by word.`;
  if (!changes.length) return `The words in this PDF and ${otherName} are the same.`;
  const count = (k: ChangeKind) => changes.filter((c) => c.kind === k).length;
  const parts = [
    count("added") && `${count("added")} put in`,
    count("removed") && `${count("removed")} taken out`,
    count("changed") && `${count("changed")} changed`,
  ].filter(Boolean);
  return `${plural(changes.length, "difference")} from ${otherName}: ${parts.join(", ")}.`;
}

/** What a sticky note says for a change marked on the page (none for words just put in: they're coloured in). */
export function noteFor(c: Pick<Change, "kind" | "was" | "now">, otherName: string): string | null {
  if (c.kind === "added") return null;
  if (c.kind === "removed") return `Taken out (was in ${otherName}): “${clip(c.was, 600)}”`;
  return `Changed. In ${otherName} this was: “${clip(c.was, 600)}”`;
}

/** A plain-text list of the changes, for Claude or to save: one line each with its page (from 1). */
export function changesText(changes: readonly Change[] | null, otherName: string, most = 300): string {
  const lines = [compareSummary(changes, otherName)];
  if (!changes) return lines[0];
  for (const c of changes.slice(0, most)) lines.push(`- Page ${c.page + 1} (page ${c.otherPage + 1} in ${otherName}): ${changeLine(c, 200)}`);
  if (changes.length > most) lines.push(`(and ${changes.length - most} more)`);
  return lines.join("\n");
}

/**
 * A box in points from a page's top-left, as shown. Words that aren't level
 * have `turn` (degrees, clockwise as shown): the box is then drawn turned
 * about its bottom-left corner, (x, y + height).
 */
export interface PlaceBox {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  turn?: number;
}

/** Comparing the open PDF with another one (kept in the store). */
export interface CompareState {
  /** The other file's name. */
  otherName: string;
  /** Its words, and how many pages it has. */
  other: WordAt[];
  otherPages: number;
  /** The differences, once worked out for the version `forDoc` (null: too different). */
  changes: Change[] | null;
  /** Where each change shows on this file: its new words' boxes, or a thin bar where words were taken out. */
  places: PlaceBox[][];
  /** Which version of this file they're for (a pdf.js document), or null while reading. */
  forDoc: unknown;
  /** "Reading page 4 of 20…" while busy. */
  progress: string | null;
  /** The change being shown (-1 for none), and whether the page view should scroll to it (once it's drawn). */
  current: number;
  scrollTo: boolean;
  /** v0.57.2: the kinds of change pressed in the key, so only those are listed and coloured in (empty or missing: all). */
  only?: ChangeKind[];
}

/** The order the key shows the kinds in. */
export const KINDS: readonly ChangeKind[] = ["added", "changed", "removed"];

/** Whether changes of this kind show with these kinds pressed in the key (none pressed: all show). */
export function kindShows(only: readonly ChangeKind[] | undefined, kind: ChangeKind): boolean {
  return !only?.length || only.includes(kind);
}

/** Press a kind in the key: it's added to the ones shown, or taken off again; with all three pressed it's the same as none. */
export function toggleKind(only: readonly ChangeKind[] | undefined, kind: ChangeKind): ChangeKind[] {
  const now = only?.includes(kind) ? only.filter((k) => k !== kind) : [...(only ?? []), kind];
  return now.length >= KINDS.length ? [] : KINDS.filter((k) => now.includes(k));
}

/** Which changes (by number) show with these kinds pressed. */
export function shownChanges(changes: readonly Change[] | null, only: readonly ChangeKind[] | undefined): number[] {
  const out: number[] = [];
  changes?.forEach((c, i) => {
    if (kindShows(only, c.kind)) out.push(i);
  });
  return out;
}

/** The change shown after `current` going `step` (1 on, -1 back) among those `shown`, going round; -1 if none show. */
export function stepAmong(shown: readonly number[], current: number, step: 1 | -1): number {
  if (!shown.length) return -1;
  if (step > 0) return shown.find((i) => i > current) ?? shown[0];
  for (let k = shown.length - 1; k >= 0; k--) if (current < 0 || shown[k] < current) return shown[k];
  return shown[shown.length - 1];
}

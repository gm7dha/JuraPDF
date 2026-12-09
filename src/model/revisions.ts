/**
 * A revision table, as drawings carry above their title block (pure): its
 * rows (revision, date, what changed, by, checked), the next revision's
 * letter or number, and where each cell goes, in points.
 */

export interface RevisionRow {
  rev: string;
  date: string;
  what: string;
  by: string;
  checked: string;
}

export type RevisionKey = keyof RevisionRow;

export interface RevisionTable {
  rows: RevisionRow[];
  /** The newest revision on the top row (as when the table grows up from a title block), or at the bottom. */
  newestOnTop: boolean;
  /** How wide the table is, in points. */
  width: number;
}

export const REVISION_COLUMNS: { key: RevisionKey; name: string; share: number }[] = [
  { key: "rev", name: "REV", share: 0.09 },
  { key: "date", name: "DATE", share: 0.16 },
  { key: "what", name: "DESCRIPTION", share: 0.47 },
  { key: "by", name: "BY", share: 0.13 },
  { key: "checked", name: "CHECKED", share: 0.15 },
];

export const TABLE_WIDTHS: { width: number; name: string }[] = [
  { width: 220, name: "Small" },
  { width: 300, name: "Medium" },
  { width: 400, name: "Large" },
];

/** The most rows a table holds. */
export const MOST_ROWS = 30;
/** Letter size and row height, in points, for a table 300 points wide (others are scaled). */
export const TABLE_LETTERS = 7;
export const ROW_HEIGHT = 12;

export const EMPTY_ROW: RevisionRow = { rev: "", date: "", what: "", by: "", checked: "" };

const text = (v: unknown, most = 120) => (typeof v === "string" ? v.slice(0, most) : "");

/** A table read back from localStorage (or anything else), made safe. */
export function cleanTable(raw: unknown): RevisionTable {
  const r = (raw ?? {}) as Partial<RevisionTable>;
  const rows = Array.isArray(r.rows)
    ? r.rows.slice(0, MOST_ROWS).map((row) => {
        const o = (row ?? {}) as Partial<RevisionRow>;
        return { rev: text(o.rev, 12), date: text(o.date, 24), what: text(o.what), by: text(o.by, 24), checked: text(o.checked, 24) };
      })
    : [];
  const width = TABLE_WIDTHS.some((w) => w.width === r.width) ? (r.width as number) : 300;
  return { rows: rows.length ? rows : [{ ...EMPTY_ROW, rev: "A", what: "First issue" }], newestOnTop: r.newestOnTop !== false, width };
}

/** The revision after `rev`: A → B, Z → AA, 3 → 4, P01 → P02, C2 → C3. Empty when it can't tell. */
export function nextRev(rev: string): string {
  const t = rev.trim();
  const digits = /^(.*?)(\d+)$/.exec(t);
  if (digits) {
    const n = String(Number(digits[2]) + 1).padStart(digits[2].length, "0");
    return digits[1] + n;
  }
  if (/^[A-Za-z]+$/.test(t)) {
    const upper = t === t.toUpperCase();
    const letters = t.toUpperCase().split("");
    let i = letters.length - 1;
    while (i >= 0 && letters[i] === "Z") letters[i--] = "A";
    if (i < 0) letters.unshift("A");
    else letters[i] = String.fromCharCode(letters[i].charCodeAt(0) + 1);
    const out = letters.join("");
    return upper ? out : out.toLowerCase();
  }
  return "";
}

/** A date written as drawings usually have it: 09/12/2026 (day first). */
export function tableDate(d: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** A new row for the next revision: the next letter or number after the newest row, today's date, the same people. */
export function newRow(rows: readonly RevisionRow[], today: Date): RevisionRow {
  const last = rows[rows.length - 1];
  return { rev: last ? nextRev(last.rev) : "A", date: tableDate(today), what: "", by: last?.by ?? "", checked: last?.checked ?? "" };
}

export interface TableCell {
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  header: boolean;
}

/** Where each cell goes (points from the table's top-left): a heading row, then the rows (newest on top if asked). */
export function tableLayout(t: RevisionTable): { width: number; height: number; size: number; cells: TableCell[] } {
  const k = t.width / 300;
  const row = ROW_HEIGHT * k;
  const rows = t.newestOnTop ? [...t.rows].reverse() : t.rows;
  const cells: TableCell[] = [];
  let x = 0;
  for (const col of REVISION_COLUMNS) {
    const w = col.share * t.width;
    cells.push({ x, y: 0, width: w, height: row, text: col.name, header: true });
    rows.forEach((r, i) => cells.push({ x, y: row * (i + 1), width: w, height: row, text: r[col.key].trim(), header: false }));
    x += w;
  }
  return { width: t.width, height: row * (rows.length + 1), size: TABLE_LETTERS * k, cells };
}

/** How the table is named in Undo: "revision table (rev C)". */
export function tableLabel(t: RevisionTable): string {
  const newest = t.rows[t.rows.length - 1]?.rev.trim();
  return newest ? `revision table (rev ${newest})` : "revision table";
}

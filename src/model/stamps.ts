/**
 * Stamps (pure): the ready-made ones ("APPROVED", "RECEIVED"…), their
 * colours, the line under the words (a name and the date), and the settings
 * remembered on this computer.
 */

export interface StampChoice {
  words: string;
  colour: string;
}

export const STAMP_COLOURS: { name: string; hex: string }[] = [
  { name: "Green", hex: "#2e7d32" },
  { name: "Blue", hex: "#1f4fa8" },
  { name: "Red", hex: "#c62828" },
  { name: "Black", hex: "#222222" },
];

const [GREEN, BLUE, RED, BLACK] = STAMP_COLOURS.map((c) => c.hex);

export const STAMPS: StampChoice[] = [
  { words: "APPROVED", colour: GREEN },
  { words: "NOT APPROVED", colour: RED },
  { words: "RECEIVED", colour: BLUE },
  { words: "REVIEWED", colour: BLUE },
  { words: "COMPLETED", colour: GREEN },
  { words: "CONFIDENTIAL", colour: RED },
  { words: "DRAFT", colour: RED },
  { words: "FINAL", colour: GREEN },
  { words: "VOID", colour: RED },
  { words: "COPY", colour: BLACK },
  { words: "FOR INFORMATION", colour: BLUE },
  { words: "AS BUILT", colour: BLUE },
  { words: "UNCONTROLLED", colour: RED },
  { words: "CONTROLLED COPY", colour: BLUE },
  { words: "SUPERSEDED", colour: RED },
  { words: "FOR CONSTRUCTION", colour: GREEN },
];

export interface StampSettings {
  words: string;
  colour: string;
  /** Put the date under the words. */
  date: boolean;
  /** A name under the words ("" for none). */
  name: string;
  /** More words under them, e.g. a work order number ("" for none). */
  extra: string;
}

export const DEFAULT_STAMP: StampSettings = { words: "APPROVED", colour: GREEN, date: true, name: "", extra: "" };

/** The most letters a stamp's words or name can have. */
export const STAMP_MOST = 40;

/** The date as it goes on a stamp: "27 Nov 2026". */
export function stampDate(d: Date): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

/** The stamp's words (in capitals, as stamps are) and the smaller line under them ("" for none). */
export function stampLines(s: StampSettings, now: Date): { main: string; sub: string } {
  const main = s.words.replace(/\s+/g, " ").trim().toUpperCase().slice(0, STAMP_MOST);
  const tidy = (t: string) => t.replace(/\s+/g, " ").trim().slice(0, STAMP_MOST);
  const sub = [tidy(s.extra ?? ""), tidy(s.name), s.date ? stampDate(now) : ""].filter(Boolean).join(" · ");
  return { main, sub };
}

const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

/** Settings remembered on this computer, tidied (anything odd gives the usual). */
export function cleanStamp(raw: unknown): StampSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof StampSettings, unknown>>;
  return {
    words: typeof r.words === "string" && r.words.trim() ? r.words.slice(0, STAMP_MOST) : DEFAULT_STAMP.words,
    colour: isHex(r.colour) ? r.colour : DEFAULT_STAMP.colour,
    date: typeof r.date === "boolean" ? r.date : DEFAULT_STAMP.date,
    name: typeof r.name === "string" ? r.name.slice(0, STAMP_MOST) : "",
    extra: typeof r.extra === "string" ? r.extra.slice(0, STAMP_MOST) : "",
  };
}

/** How many of your own stamps are kept. */
export const MOST_MY_STAMPS = 16;

const sameStamp = (a: StampSettings, b: StampSettings) =>
  a.words.trim().toUpperCase() === b.words.trim().toUpperCase() && a.colour === b.colour && a.date === b.date && a.name.trim() === b.name.trim() && a.extra.trim() === b.extra.trim();

/** Your saved stamps as remembered (localStorage), tidied: anything unreadable or empty is left out. */
export function cleanMyStamps(raw: unknown): StampSettings[] {
  if (!Array.isArray(raw)) return [];
  const out: StampSettings[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object" || typeof (r as { words?: unknown }).words !== "string" || !(r as { words: string }).words.trim()) continue;
    const st = cleanStamp(r);
    if (!out.some((o) => sameStamp(o, st))) out.push(st);
  }
  return out.slice(0, MOST_MY_STAMPS);
}

/** Save a stamp: it goes first (moved up if it was there already), keeping at most MOST_MY_STAMPS. */
export function withMyStamp(list: readonly StampSettings[], st: StampSettings): StampSettings[] {
  return [st, ...list.filter((o) => !sameStamp(o, st))].slice(0, MOST_MY_STAMPS);
}

/** Is this stamp one of yours already? */
export const isMyStamp = (list: readonly StampSettings[], st: StampSettings) => list.some((o) => sameStamp(o, st));

/** A saved stamp's label in the list: "SUPERSEDED · W245354". */
export function myStampLabel(st: StampSettings): string {
  const main = st.words.replace(/\s+/g, " ").trim().toUpperCase();
  return [main, st.extra.trim(), st.name.trim()].filter(Boolean).join(" · ");
}

/** Where a stamp goes on every page. */
export type StampSpot = "top-right" | "top-left" | "bottom-right" | "bottom-left" | "middle";

export const STAMP_SPOTS: { spot: StampSpot; name: string }[] = [
  { spot: "top-right", name: "Top right" },
  { spot: "top-left", name: "Top left" },
  { spot: "bottom-right", name: "Bottom right" },
  { spot: "bottom-left", name: "Bottom left" },
  { spot: "middle", name: "Middle" },
];

/** A stamp `w` × `h` points on a page `pw` × `ph` (as shown): its top-left corner, `margin` in from the edges. */
export function stampSpotOn(pw: number, ph: number, w: number, h: number, spot: StampSpot, margin = 24): { x: number; y: number } {
  const m = Math.max(0, Math.min(margin, (pw - w) / 2, (ph - h) / 2));
  const left = m;
  const right = Math.max(0, pw - w - m);
  const top = m;
  const bottom = Math.max(0, ph - h - m);
  switch (spot) {
    case "top-left":
      return { x: left, y: top };
    case "bottom-right":
      return { x: right, y: bottom };
    case "bottom-left":
      return { x: left, y: bottom };
    case "middle":
      return { x: Math.max(0, (pw - w) / 2), y: Math.max(0, (ph - h) / 2) };
    default:
      return { x: right, y: top };
  }
}

export const isStampSpot = (v: unknown): v is StampSpot => STAMP_SPOTS.some((s) => s.spot === v);

/** How big a stamp goes on the page at first, in "pixels" as pictures are sized (¾ of a point each): 40 points tall, at most 220 wide. */
export function stampPlacingSize(width: number, height: number): { pixelsWide: number; pixelsHigh: number } {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const tall = Math.min(40, (220 * h) / w);
  return { pixelsWide: (tall * w) / h / 0.75, pixelsHigh: tall / 0.75 };
}

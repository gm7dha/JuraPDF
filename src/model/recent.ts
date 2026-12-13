/**
 * Recent PDFs, kept in this browser so they can be opened again with one
 * click, at the page you were reading, with any changes you hadn't saved
 * (pure: which ones to keep, and how to describe them).
 */

/** What's remembered about a recent PDF (its bytes are kept alongside, under the same key). */
export interface RecentPdf {
  /** The key: the file's name, without caring about capitals ("report.pdf"). */
  key: string;
  /** The file's name as it was opened, e.g. "Report.pdf". */
  name: string;
  /** How many pages it has. */
  pages: number;
  /** The page being read when it was last looked at (0 = first). */
  page: number;
  /** When it was last opened or changed (ms since 1970). */
  at: number;
  /** How big it is, in bytes. */
  size: number;
  /** It has changes that haven't been saved to a file. */
  unsaved: boolean;
}

/** How many recent PDFs are kept. */
export const MOST_RECENT = 12;
/** All the kept PDFs together stay under this (bytes). */
export const MOST_RECENT_BYTES = 400e6;
/** A PDF bigger than this isn't kept (bytes). */
export const BIGGEST_KEPT = 150e6;

/** The key a file is remembered by. */
export const recentKey = (name: string) => name.trim().toLowerCase();

/**
 * The list once `entry` has been opened or changed: newest first, one per
 * name, no more than MOST_RECENT, and together under MOST_RECENT_BYTES (the
 * newest always stays, if it isn't too big on its own). Also gives the keys
 * that dropped off, so their bytes can be let go.
 */
export function withRecent(list: RecentPdf[], entry: RecentPdf): { list: RecentPdf[]; dropped: string[] } {
  const others = list.filter((r) => r.key !== entry.key).sort((a, b) => b.at - a.at);
  const kept: RecentPdf[] = [];
  const dropped: string[] = [];
  let total = 0;
  if (entry.size <= BIGGEST_KEPT) {
    kept.push(entry);
    total = entry.size;
  } else if (list.some((r) => r.key === entry.key)) dropped.push(entry.key);
  for (const r of others) {
    if (kept.length < MOST_RECENT && total + r.size <= MOST_RECENT_BYTES) {
      kept.push(r);
      total += r.size;
    } else dropped.push(r.key);
  }
  return { list: kept, dropped };
}

/** "just now", "5 minutes ago", "today at 14:05", "yesterday", "Tuesday", "3 Dec", "3 Dec 2025". */
export function whenLabel(at: number, now: number): string {
  const mins = Math.floor((now - at) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const then = new Date(at);
  const today = new Date(now);
  const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((dayStart(today) - dayStart(then)) / 86_400_000);
  const time = `${String(then.getHours()).padStart(2, "0")}:${String(then.getMinutes()).padStart(2, "0")}`;
  if (days <= 0) return `today at ${time}`;
  if (days === 1) return "yesterday";
  if (days < 7) return then.toLocaleDateString("en-GB", { weekday: "long" });
  const sameYear = then.getFullYear() === today.getFullYear();
  return then.toLocaleDateString("en-GB", sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
}

/** "2.4 MB", "640 KB". */
export function sizeLabel(bytes: number): string {
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(bytes >= 1e7 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

/** Whether JuraPDF keeps recent PDFs (Settings; on unless turned off). */
export function keepsRecent(stored: string | null): boolean {
  return stored !== "off";
}

/** The PDFs that were open in tabs when JuraPDF was last left (kept in localStorage as JSON). */
export interface OpenTabsNote {
  /** Recent-list keys, in tab order. */
  keys: string[];
  /** The one that was on show. */
  shown: string | null;
}

/** Reads the note back, ignoring anything that isn't one. */
export function readOpenTabs(stored: string | null): OpenTabsNote {
  try {
    const v = JSON.parse(stored ?? "") as Partial<OpenTabsNote>;
    const keys = Array.isArray(v.keys) ? [...new Set(v.keys.filter((k): k is string => typeof k === "string" && k.length > 0))] : [];
    return { keys, shown: typeof v.shown === "string" && keys.includes(v.shown) ? v.shown : null };
  } catch {
    return { keys: [], shown: null };
  }
}

/** The recent PDFs that were open, in tab order (those no longer kept left out). Offered only for two or more. */
export function hadOpen(note: OpenTabsNote, list: readonly RecentPdf[]): RecentPdf[] {
  const found = note.keys.map((k) => list.find((r) => r.key === k)).filter((r): r is RecentPdf => !!r);
  return found.length > 1 ? found : [];
}

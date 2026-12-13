/**
 * Several PDFs open at once, one tab each. Only the tab on show lives in the
 * store's own fields (pdf, past, future…); each tab in the background keeps
 * its place (what it was showing, its Undo list, where it was saved) until
 * it's shown again.
 */

/** A tab: its place is null while it's the one on show. */
export interface Tab<Place> {
  id: number;
  place: Place | null;
  /** The file's name and size when it was opened (to tell when the same file is opened again). */
  opened: { name: string; size: number };
}

/** The tab to show once `closing` is closed: the one to its right, else the one to its left (null if none is left). */
export function tabAfterClosing<P>(tabs: readonly Tab<P>[], closing: number, active: number | null): number | null {
  if (closing !== active) return active;
  const i = tabs.findIndex((t) => t.id === closing);
  if (i < 0) return active;
  return (tabs[i + 1] ?? tabs[i - 1])?.id ?? null;
}

/** The tab `way` along from the one on show, going round at the ends. */
export function stepTab<P>(tabs: readonly Tab<P>[], active: number | null, way: 1 | -1): number | null {
  if (!tabs.length) return null;
  const i = tabs.findIndex((t) => t.id === active);
  if (i < 0) return tabs[0].id;
  return tabs[(i + way + tabs.length) % tabs.length].id;
}

/** A tab already holding this file, as it was opened (same name and size). */
export function tabWithFile<P>(tabs: readonly Tab<P>[], name: string, size: number): Tab<P> | undefined {
  const lower = name.toLowerCase();
  return tabs.find((t) => t.opened.name.toLowerCase() === lower && t.opened.size === size);
}

/** Put a new tab just after the one on show (or at the end). */
export function withTabAfter<P>(tabs: readonly Tab<P>[], tab: Tab<P>, active: number | null): Tab<P>[] {
  const i = tabs.findIndex((t) => t.id === active);
  if (i < 0) return [...tabs, tab];
  return [...tabs.slice(0, i + 1), tab, ...tabs.slice(i + 1)];
}

/** Move tab `id` to sit where `before` is (or to the end when `before` is null). */
export function moveTab<P>(tabs: readonly Tab<P>[], id: number, before: number | null): Tab<P>[] {
  const tab = tabs.find((t) => t.id === id);
  if (!tab || id === before) return [...tabs];
  const rest = tabs.filter((t) => t.id !== id);
  const at = before === null ? rest.length : rest.findIndex((t) => t.id === before);
  return at < 0 ? [...rest, tab] : [...rest.slice(0, at), tab, ...rest.slice(at)];
}

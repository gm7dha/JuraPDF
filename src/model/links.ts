/**
 * Links on pages: the boxes pdf.js finds (web addresses, places in the PDF,
 * and "next page"-style buttons) as shown, in points from the page's top-left.
 */

export interface LinkBox {
  x: number;
  y: number;
  width: number;
  height: number;
  /** A web address (or email address) it opens, when it's one that's safe to open. */
  url?: string;
  /** Where in the PDF it goes, as pdf.js gives it (worked out into `page`). */
  dest?: string | unknown[];
  /** "NextPage", "PrevPage", "FirstPage" or "LastPage". */
  named?: string;
  /** The page (from 0) it goes to, once worked out. */
  page?: number;
}

interface LinkData {
  subtype?: string;
  rect?: number[];
  url?: string;
  unsafeUrl?: string;
  dest?: string | unknown[];
  action?: string;
  hidden?: boolean;
}

const SAFE = /^(https?:|mailto:|tel:)/i;

/** A web address that's safe to open from a page (http, https, mailto, tel), or null. A bare "www.…" gets https. */
export function safeUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  const u = url.trim();
  if (SAFE.test(u)) return u;
  if (/^www\.[^\s]+$/i.test(u)) return `https://${u}`;
  return null;
}

const NAMED = new Set(["NextPage", "PrevPage", "FirstPage", "LastPage"]);

/** The links among a page's annotations (pdf.js's getAnnotations), placed as shown. */
export function linkBoxesFrom(annotations: readonly unknown[], toShown: (rect: number[]) => number[]): LinkBox[] {
  const out: LinkBox[] = [];
  for (const raw of annotations) {
    const a = raw as LinkData;
    if (a.subtype !== "Link" || !a.rect || a.hidden) continue;
    const [x1, y1, x2, y2] = toShown(a.rect);
    const box: LinkBox = { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
    if (box.width < 1 || box.height < 1) continue;
    const url = safeUrl(a.url ?? a.unsafeUrl);
    if (url) box.url = url;
    else if (a.dest) box.dest = a.dest;
    else if (a.action && NAMED.has(a.action)) box.named = a.action;
    else continue;
    out.push(box);
  }
  return out;
}

/** The page (from 0) a "next page"-style link goes to from page `from`, or null. */
export function namedPage(named: string, from: number, count: number): number | null {
  const to = named === "NextPage" ? from + 1 : named === "PrevPage" ? from - 1 : named === "FirstPage" ? 0 : named === "LastPage" ? count - 1 : -1;
  return to >= 0 && to < count ? to : null;
}

/** What a link does, in words (shown when the pointer rests on it). */
export function linkTitle(link: LinkBox): string {
  if (link.url) return link.url.startsWith("mailto:") ? `Write to ${link.url.slice(7)}` : `Open ${link.url}`;
  if (link.page !== undefined) return `Go to page ${link.page + 1}`;
  return "This link doesn't go anywhere in this PDF";
}

/** Where a new link goes: a web address, or a page (from 0). */
export type LinkTarget = { url: string } | { page: number };

/**
 * What was typed for a new link, as a target: a page number ("5", "page 5"),
 * an email address, or a web address ("example.com" gets https://).
 */
export function linkTarget(typed: string, pageCount: number): LinkTarget | { problem: string } {
  const t = typed.trim();
  if (!t) return { problem: "Type a web address, an email address or a page number for the link." };
  const page = /^(?:p(?:age)?\.?\s*)?(\d+)$/i.exec(t);
  if (page) {
    const n = Number(page[1]);
    if (n < 1 || n > pageCount) return { problem: `There's no page ${n}: this PDF has ${pageCount === 1 ? "1 page" : `${pageCount} pages`}.` };
    return { page: n - 1 };
  }
  if (/^[^\s@/:]+@[^\s@/]+\.[^\s@/]+$/.test(t)) return { url: `mailto:${t}` };
  const url = safeUrl(t) ?? (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(t) ? `https://${t}` : null);
  if (!url || /\s/.test(url)) return { problem: `“${t}” isn't a web address, email address or page number.` };
  return { url };
}

/** A link's target in words, for Undo and messages. */
export function targetLabel(t: LinkTarget): string {
  return "page" in t ? `page ${t.page + 1}` : t.url.replace(/^mailto:/, "");
}

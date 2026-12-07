/**
 * Writing links: a box on a page that goes to another page or opens a web
 * address, as an ordinary PDF link that every reader follows. Invisible on
 * the page (no border), as links made by Word and Acrobat are.
 */
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFString } from "pdf-lib";

import type { LinkTarget } from "../model/links";
import { fromPageSpace, shownSize, toPageSpace } from "../model/watermark";
import { frameOf, loadForEditing, saveEdited } from "./watermark";

export interface LinkPlace {
  /** Page, from 0. */
  page: number;
  /** Points from the page's top-left as shown. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export class LinkProblem extends Error {}

const N = PDFName.of;

/** The PDF with a link added. */
export async function addLink(bytes: Uint8Array, place: LinkPlace, target: LinkTarget): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await loadForEditing(bytes);
  const pages = doc.getPages();
  const page = pages[place.page];
  if (!page) throw new LinkProblem(`There's no page ${place.page + 1}.`);
  if (place.width < 2 || place.height < 2) throw new LinkProblem("Drag a bigger box for the link.");
  const frame = frameOf(page);
  const [, h] = shownSize(frame);
  const a = toPageSpace(frame, place.x, h - place.y, 0);
  const b = toPageSpace(frame, place.x + place.width, h - place.y - place.height, 0);
  const rect = [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)];
  const ctx = doc.context;
  let action: Record<string, unknown>;
  if ("page" in target) {
    const to = pages[target.page];
    if (!to) throw new LinkProblem(`There's no page ${target.page + 1}.`);
    // Go to the top of that page, keeping the reader's zoom.
    action = { Dest: [to.ref, N("XYZ"), null, null, null] };
  } else {
    action = { A: { S: N("URI"), URI: PDFString.of(target.url) } };
  }
  const link = ctx.register(ctx.obj({ Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0], F: 4, ...action }));
  const annots = page.node.lookup(N("Annots"));
  if (annots instanceof PDFArray) annots.push(link);
  else page.node.set(N("Annots"), ctx.obj([link]));
  return saveEdited(doc);
}

/** The PDF with every link on a page whose middle is inside a box taken off; how many went. */
export async function removeLinksIn(bytes: Uint8Array, place: LinkPlace): Promise<{ bytes: Uint8Array<ArrayBuffer>; removed: number }> {
  const doc = await loadForEditing(bytes);
  const page = doc.getPages()[place.page];
  const annots = page?.node.lookup(N("Annots"));
  if (!page || !(annots instanceof PDFArray)) return { bytes: bytes as Uint8Array<ArrayBuffer>, removed: 0 };
  const frame = frameOf(page);
  const [, h] = shownSize(frame);
  let removed = 0;
  for (let i = annots.size() - 1; i >= 0; i--) {
    const d = annots.lookup(i);
    if (!(d instanceof PDFDict) || d.lookup(N("Subtype")) !== N("Link")) continue;
    const r = d.lookup(N("Rect"));
    if (!(r instanceof PDFArray) || r.size() < 4) continue;
    const n = r.asArray().map((v) => (v instanceof PDFNumber ? v.asNumber() : 0));
    const mid = fromPageSpace(frame, (n[0] + n[2]) / 2, (n[1] + n[3]) / 2);
    const [mx, my] = [mid.x, h - mid.y];
    if (mx >= place.x && mx <= place.x + place.width && my >= place.y && my <= place.y + place.height) {
      annots.remove(i);
      removed++;
    }
  }
  if (!removed) return { bytes: bytes as Uint8Array<ArrayBuffer>, removed };
  return { bytes: await saveEdited(doc), removed };
}

/**
 * Changing a PDF's pages with pdf-lib: turn, delete, reorder, add blank pages,
 * bring pages in from another PDF, and save some pages as a new PDF. Each
 * gives back the new file. Pages are counted from 0.
 */
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, degrees, type PDFPage } from "pdf-lib";
import type { PictureFile } from "./additions";

import { moveItem } from "../model/additions";
import { changesPage, resizeFor, resizeItem, type PaperChoice } from "../model/paperSize";
import { keptBox, ownBox, type Margins, type ShownBox } from "../model/trim";
import { fromPageSpace, normalRotation, shownSize, toPageSpace } from "../model/watermark";
import { keptOn, setKept } from "./items";
import { frameOf, LockedPdf, loadForEditing, saveEdited } from "./watermark";
import { drawPicture, embedPicture } from "./embedPicture";

/** Something about the request can't be done; the message says why. */
export class PageProblem extends Error {}

const save = saveEdited;

/** Turn pages a quarter turn clockwise (90) or anticlockwise (-90), or half a turn (180). */
export async function turnPages(bytes: Uint8Array, pages: number[], by: 90 | -90 | 180): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await loadForEditing(bytes);
  for (const i of pages) {
    const page = doc.getPage(i);
    page.setRotation(degrees(normalRotation(page.getRotation().angle + by)));
  }
  return save(doc);
}

/**
 * Show only part of each page: trim `m` off its edges (as it shows). The rest
 * is still in the file (Untrim brings it back). Pages that would be left too
 * small are skipped. Things JuraPDF added keep their places on the page.
 */
export async function trimPages(bytes: Uint8Array, pages: number[], m: Margins): Promise<{ bytes: Uint8Array<ArrayBuffer>; trimmed: number[]; skipped: number[] }> {
  const doc = await loadForEditing(bytes);
  const trimmed: number[] = [];
  const skipped: number[] = [];
  for (const i of pages) {
    const page = doc.getPage(i);
    const frame = frameOf(page);
    const [w, h] = shownSize(frame);
    const keep = keptBox(m, w, h);
    if (!keep) {
      skipped.push(i);
      continue;
    }
    reframe(page, i, ownBox(frame, keep, h));
    trimmed.push(i);
  }
  return { bytes: trimmed.length ? await save(doc) : new Uint8Array(bytes), trimmed, skipped };
}

/** Show the whole of each page again (as big as its paper, the media box). Gives the pages that had been trimmed. */
export async function untrimPages(bytes: Uint8Array, pages: number[]): Promise<{ bytes: Uint8Array<ArrayBuffer>; untrimmed: number[] }> {
  const doc = await loadForEditing(bytes);
  const untrimmed: number[] = [];
  for (const i of pages) {
    const page = doc.getPage(i);
    const crop = page.getCropBox();
    const media = page.getMediaBox();
    if (Math.abs(crop.x - media.x) + Math.abs(crop.y - media.y) + Math.abs(crop.width - media.width) + Math.abs(crop.height - media.height) < 0.01) continue;
    reframe(page, i, media);
    untrimmed.push(i);
  }
  return { bytes: untrimmed.length ? await save(doc) : new Uint8Array(bytes), untrimmed };
}

/** Is any page trimmed (showing less than its paper)? */
export function isTrimmed(page: PDFPage): boolean {
  const crop = page.getCropBox();
  const media = page.getMediaBox();
  return crop.x > media.x + 0.01 || crop.y > media.y + 0.01 || crop.x + crop.width < media.x + media.width - 0.01 || crop.y + crop.height < media.y + media.height - 0.01;
}

/** Give a page a new visible box (in its own space), moving what JuraPDF remembers about its additions to match. */
function reframe(page: PDFPage, index: number, box: ShownBox): void {
  const old = frameOf(page);
  const [, oldH] = shownSize(old);
  const next = { ...old, x: box.x, y: box.y, width: box.width, height: box.height };
  const [, newH] = shownSize(next);
  // Where the old top-left corner (as shown) lands in the new view.
  const corner = toPageSpace(old, 0, oldH, 0);
  const at = fromPageSpace(next, corner.x, corner.y);
  const dx = at.x;
  const dy = newH - at.y;
  page.setCropBox(box.x, box.y, box.width, box.height);
  const kept = keptOn(page, index);
  if (kept.length && (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6)) {
    setKept(
      page,
      kept.map((k) => ({ ...k, item: moveItem(k.item, dx, dy), box: { ...k.box, x: k.box.x + dx, y: k.box.y + dy } })),
    );
  }
}

/**
 * Change pages to another paper size (`resizeFor`): what's on each is shrunk
 * or enlarged to fit (or kept its size) and centred, notes, links and form
 * boxes with it. Things JuraPDF added stay changeable. Gives the pages that
 * changed (ones already that size are left as they are).
 */
export async function resizePages(bytes: Uint8Array, pages: number[], c: Pick<PaperChoice, "size" | "turn" | "fit">): Promise<{ bytes: Uint8Array<ArrayBuffer>; changed: number[] }> {
  const doc = await loadForEditing(bytes);
  const changed: number[] = [];
  const done = new Set<PDFDict>();
  for (const i of pages) {
    if (i < 0 || i >= doc.getPageCount()) continue;
    const page = doc.getPage(i);
    const f = frameOf(page);
    const [w, h] = shownSize(f);
    const r = resizeFor(w, h, c);
    if (!changesPage(w, h, r)) continue;
    const turned = normalRotation(f.rotation) % 180 !== 0;
    const [pw, ph] = turned ? [r.height, r.width] : [r.width, r.height];
    // In the page's own space: p → s·(p − corner) + (ox, oy), centred the same way as shown.
    const s = r.scale;
    const ox = (pw - f.width * s) / 2 - f.x * s;
    const oy = (ph - f.height * s) / 2 - f.y * s;
    const ctx = doc.context;
    page.node.normalize();
    const contents = page.node.lookup(PDFName.of("Contents"));
    if (contents instanceof PDFArray) {
      const num = (n: number) => String(Math.round(n * 10000) / 10000);
      contents.insert(0, ctx.register(ctx.flateStream(`q ${num(s)} 0 0 ${num(s)} ${num(ox)} ${num(oy)} cm\n`)));
      contents.push(ctx.register(ctx.flateStream("\nQ\n")));
    }
    for (const name of ["BleedBox", "TrimBox", "ArtBox"]) page.node.delete(PDFName.of(name));
    page.setMediaBox(0, 0, pw, ph);
    page.setCropBox(0, 0, pw, ph);
    const annots = page.node.Annots();
    for (let k = 0; annots && k < annots.size(); k++) {
      const a = annots.lookup(k);
      if (!(a instanceof PDFDict) || done.has(a)) continue;
      done.add(a);
      moveAnnotation(a, s, ox, oy);
    }
    const kept = keptOn(page, i);
    if (kept.length) setKept(page, kept.map((k) => ({ ...k, item: resizeItem(k.item, r), box: { x: k.box.x * s + r.dx, y: k.box.y * s + r.dy, width: k.box.width * s, height: k.box.height * s } })));
    changed.push(i);
  }
  return { bytes: changed.length ? await save(doc) : new Uint8Array(bytes), changed };
}

/** Move and size a note, link or form box (its box and any points it lists) along with its page's drawing. */
function moveAnnotation(a: PDFDict, s: number, ox: number, oy: number): void {
  for (const key of ["Rect", "QuadPoints", "Vertices", "L"]) {
    const list = a.lookup(PDFName.of(key));
    if (list instanceof PDFArray) movePoints(a, key, list, s, ox, oy);
  }
  const ink = a.lookup(PDFName.of("InkList"));
  if (ink instanceof PDFArray) {
    const ctx = a.context;
    a.set(PDFName.of("InkList"), ctx.obj(ink.asArray().map((_, k) => moved(ink.lookup(k), s, ox, oy) ?? [])));
  }
}

function moved(list: unknown, s: number, ox: number, oy: number): number[] | null {
  if (!(list instanceof PDFArray)) return null;
  const nums = list.asArray().map((n) => (n instanceof PDFNumber ? n.asNumber() : NaN));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  return nums.map((n, k) => n * s + (k % 2 === 0 ? ox : oy));
}

function movePoints(a: PDFDict, key: string, list: PDFArray, s: number, ox: number, oy: number): void {
  const next = moved(list, s, ox, oy);
  if (next) a.set(PDFName.of(key), a.context.obj(next));
}

/** Delete pages (at least one page must stay). */
export async function deletePages(bytes: Uint8Array, pages: number[]): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await loadForEditing(bytes);
  const gone = [...new Set(pages)].filter((i) => i >= 0 && i < doc.getPageCount()).sort((a, b) => b - a);
  if (gone.length >= doc.getPageCount()) throw new PageProblem("A PDF needs at least one page, so the last page can't be deleted.");
  for (const i of gone) doc.removePage(i);
  return save(doc);
}

/** Put the pages in a new order (`order` lists the old page numbers in their new places). */
export async function reorderPages(bytes: Uint8Array, order: number[]): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await loadForEditing(bytes);
  const pages = doc.getPages();
  if (order.length !== pages.length || new Set(order).size !== pages.length) throw new PageProblem("That page order doesn't fit this PDF.");
  for (let i = pages.length - 1; i >= 0; i--) doc.removePage(i);
  for (const old of order) doc.addPage(pages[old]);
  return save(doc);
}

/** A new PDF of `count` blank pages of one size (width, height in points). */
export async function blankPdf(count: number, [width, height]: readonly [number, number]): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await PDFDocument.create();
  doc.setProducer("JuraPDF");
  doc.setCreator("JuraPDF");
  for (let i = 0; i < count; i++) doc.addPage([width, height]);
  return (await doc.save()) as Uint8Array<ArrayBuffer>;
}

/** Add a blank page at place `at` (0 = the start), the size of the page beside it as shown. */
export async function addBlankPage(bytes: Uint8Array, at: number): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await loadForEditing(bytes);
  const count = doc.getPageCount();
  const near = doc.getPage(Math.min(Math.max(0, at - 1), count - 1));
  const { width, height } = near.getSize();
  const turned = normalRotation(near.getRotation().angle) % 180 !== 0;
  doc.insertPage(Math.min(Math.max(0, at), count), turned ? [height, width] : [width, height]);
  return save(doc);
}

/** Bring every page of another PDF in at place `at`. Gives the new file and how many pages came in. */
export async function insertPdf(bytes: Uint8Array, other: Uint8Array, otherName: string, at: number): Promise<{ bytes: Uint8Array<ArrayBuffer>; added: number }> {
  const doc = await loadForEditing(bytes);
  let source: PDFDocument;
  try {
    source = await loadForEditing(other);
  } catch (e) {
    if (e instanceof LockedPdf) throw new PageProblem(`${otherName} is locked with a password, so its pages can't be brought in.`);
    throw new PageProblem(`${otherName} couldn't be read as a PDF.`);
  }
  const copied = await doc.copyPages(source, source.getPageIndices());
  const start = Math.min(Math.max(0, at), doc.getPageCount());
  copied.forEach((page, k) => doc.insertPage(start + k, page));
  return { bytes: await save(doc), added: copied.length };
}

/**
 * Several PDFs joined into one, in order. Gives the new file and how many pages
 * each brought; a PDF that can't be read (or is locked) is left out with a note.
 */
export async function joinPdfs(files: readonly { name: string; bytes: Uint8Array }[]): Promise<{ bytes: Uint8Array<ArrayBuffer>; counts: number[]; notes: (string | null)[] }> {
  const doc = await PDFDocument.create();
  doc.setProducer("JuraPDF");
  const counts: number[] = [];
  const notes: (string | null)[] = [];
  for (const f of files) {
    try {
      const source = await loadForEditing(f.bytes);
      const copied = await doc.copyPages(source, source.getPageIndices());
      if (!copied.length) throw new PageProblem("no pages");
      copied.forEach((p) => doc.addPage(p));
      counts.push(copied.length);
      notes.push(null);
    } catch (e) {
      counts.push(0);
      notes.push(e instanceof LockedPdf ? "it's locked with a password" : "couldn't be read as a PDF");
    }
  }
  if (!doc.getPageCount()) throw new PageProblem("None of these PDFs could be read.");
  return { bytes: (await doc.save()) as Uint8Array<ArrayBuffer>, counts, notes };
}

/** A new PDF with one PNG picture per page, each filling a page of its size in points. */
export async function picturesPdf(pictures: readonly { png: Uint8Array; width: number; height: number }[]): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await PDFDocument.create();
  doc.setProducer("JuraPDF");
  for (const p of pictures) {
    const image = await doc.embedPng(p.png);
    doc.addPage([p.width, p.height]).drawImage(image, { x: 0, y: 0, width: p.width, height: p.height });
  }
  return (await doc.save()) as Uint8Array<ArrayBuffer>;
}

/** Copies of these pages, put in just after the last of them (in the same order). Gives where the copies start. */
export async function duplicatePages(bytes: Uint8Array, pages: number[]): Promise<{ bytes: Uint8Array<ArrayBuffer>; at: number }> {
  const doc = await loadForEditing(bytes);
  const chosen = [...new Set(pages)].filter((i) => i >= 0 && i < doc.getPageCount()).sort((a, b) => a - b);
  if (!chosen.length) throw new PageProblem("Pick some pages to copy first.");
  const copies = await doc.copyPages(doc, chosen);
  const at = chosen[chosen.length - 1] + 1;
  copies.forEach((page, k) => doc.insertPage(at + k, page));
  return { bytes: await save(doc), at };
}

/** The PDF split into several new PDFs, one for each group of pages (the PDF itself doesn't change). */
export async function splitPdf(bytes: Uint8Array, groups: number[][]): Promise<Uint8Array<ArrayBuffer>[]> {
  const source = await loadForEditing(bytes);
  const out: Uint8Array<ArrayBuffer>[] = [];
  for (const pages of groups) {
    const doc = await PDFDocument.create();
    doc.setProducer("JuraPDF");
    const copied = await doc.copyPages(source, pages);
    copied.forEach((p) => doc.addPage(p));
    out.push((await doc.save()) as Uint8Array<ArrayBuffer>);
  }
  return out;
}

/** A new PDF of just these pages, in this order. */
export async function extractPages(bytes: Uint8Array, pages: number[]): Promise<Uint8Array<ArrayBuffer>> {
  const source = await loadForEditing(bytes);
  const doc = await PDFDocument.create();
  const copied = await doc.copyPages(source, pages);
  copied.forEach((p) => doc.addPage(p));
  return doc.save() as Promise<Uint8Array<ArrayBuffer>>;
}

/**
 * Bring pictures in as new pages at place `at`: each on a page the size of
 * the pages around it (turned to suit the picture's shape), filling it as far
 * as it can while keeping its own shape, in the middle.
 */
export async function insertPictures(bytes: Uint8Array, pictures: PictureFile[], at: number): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await loadForEditing(bytes);
  const count = doc.getPageCount();
  const near = doc.getPage(Math.min(Math.max(0, at - 1), count - 1));
  const size = near.getSize();
  const turned = normalRotation(near.getRotation().angle) % 180 !== 0;
  const [w, h] = turned ? [size.height, size.width] : [size.width, size.height];
  let place = Math.min(Math.max(0, at), count);
  for (const picture of pictures) {
    let image;
    try {
      image = await embedPicture(doc, picture);
    } catch {
      throw new PageProblem(`${picture.name} couldn't be read as a picture. Try a PNG or JPG.`);
    }
    const wide = image.width > image.height;
    const [pw, ph] = wide === w > h ? [w, h] : [h, w];
    const page = doc.insertPage(place++, [pw, ph]);
    const scale = Math.min(pw / image.width, ph / image.height);
    const iw = image.width * scale;
    const ih = image.height * scale;
    drawPicture(page, image, { x: (pw - iw) / 2, y: (ph - ih) / 2, width: iw, height: ih });
  }
  return save(doc);
}

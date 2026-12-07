/**
 * "Remove hidden information" with pdf-lib: finding what a PDF carries besides
 * its pages' drawing (details, notes, attached files, form answers, scripts,
 * bookmarks) and taking the chosen kinds out. Objects nothing uses any more
 * (often bits of earlier versions of the file) always go too.
 */
import { PDFArray, PDFCheckBox, PDFDict, PDFDropdown, PDFName, PDFOptionList, PDFRadioGroup, PDFTextField, type PDFDocument } from "pdf-lib";

import type { HiddenCounts, HiddenKind } from "../model/sanitize";
import { dropUnused } from "./compress";
import { answerIn } from "./forms";
import { keptOn } from "./items";
import { loadForEditing, peekForReading, saveEdited } from "./watermark";

const N = (n: string) => PDFName.of(n);
/** Annotations that are part of how the page works, not notes: links and form boxes. */
const NOT_NOTES = new Set(["/Link", "/Widget", "/Popup"]);

function infoOf(doc: PDFDocument): PDFDict | undefined {
  const info = doc.context.lookup(doc.context.trailerInfo.Info);
  return info instanceof PDFDict ? info : undefined;
}

function annotsOf(doc: PDFDocument): { page: number; list: PDFArray; dict: PDFDict; index: number }[] {
  const out: { page: number; list: PDFArray; dict: PDFDict; index: number }[] = [];
  doc.getPages().forEach((p, page) => {
    const list = p.node.Annots();
    if (!list) return;
    for (let index = 0; index < list.size(); index++) {
      const dict = list.lookup(index);
      if (dict instanceof PDFDict) out.push({ page, list, dict, index });
    }
  });
  return out;
}

const subtypeOf = (d: PDFDict) => d.get(N("Subtype"))?.toString() ?? "";
const isJs = (d: unknown) => d instanceof PDFDict && d.get(N("S"))?.toString() === "/JavaScript";

function outlineCount(doc: PDFDocument): number {
  const root = doc.catalog.lookupMaybe(N("Outlines"), PDFDict);
  let n = 0;
  const seen = new Set<PDFDict>();
  const walk = (first: unknown) => {
    let at = first instanceof PDFDict ? first : null;
    while (at && !seen.has(at) && n < 100000) {
      seen.add(at);
      n++;
      walk(at.lookup(N("First")));
      const next = at.lookup(N("Next"));
      at = next instanceof PDFDict ? next : null;
    }
  };
  if (root) walk(root.lookup(N("First")));
  return n;
}

function scriptsIn(doc: PDFDocument): number {
  let n = 0;
  const names = doc.catalog.lookupMaybe(N("Names"), PDFDict);
  if (names?.has(N("JavaScript"))) n++;
  if (isJs(doc.catalog.lookup(N("OpenAction")))) n++;
  if (doc.catalog.has(N("AA"))) n++;
  for (const p of doc.getPages()) if (p.node.has(N("AA"))) n++;
  for (const { dict } of annotsOf(doc)) {
    if (dict.has(N("AA"))) n++;
    if (isJs(dict.lookup(N("A")))) n++;
  }
  // Form boxes' own actions (a box can be its own widget, counted above, or have kids).
  for (const f of doc.getForm().getFields()) if (f.acroField.dict.has(N("AA")) && !f.acroField.dict.has(N("Subtype"))) n++;
  return n;
}

function answersIn(doc: PDFDocument): number {
  return doc
    .getForm()
    .getFields()
    .filter((f) => !f.isReadOnly() && answerIn(doc, f.getName()) !== null).length;
}

function countsIn(doc: PDFDocument): HiddenCounts {
  const info = infoOf(doc);
  const details = (info ? info.keys().length : 0) + (doc.catalog.has(N("Metadata")) ? 1 : 0) + (doc.catalog.has(N("PieceInfo")) ? 1 : 0);
  const annots = annotsOf(doc);
  const names = doc.catalog.lookupMaybe(N("Names"), PDFDict);
  const embedded = names?.has(N("EmbeddedFiles")) ? countNames(names.lookup(N("EmbeddedFiles"))) : 0;
  let covered = 0;
  doc.getPages().forEach((p, i) => (covered += keptOn(p, i).filter((k) => k.item.kind === "words" && !!k.item.cover).length));
  return {
    details,
    notes: annots.filter((a) => !NOT_NOTES.has(subtypeOf(a.dict)) && subtypeOf(a.dict) !== "/FileAttachment").length,
    attachments: embedded + annots.filter((a) => subtypeOf(a.dict) === "/FileAttachment").length,
    formAnswers: answersIn(doc),
    scripts: scriptsIn(doc),
    bookmarks: outlineCount(doc),
    covered,
  };
}

function countNames(node: unknown, depth = 0): number {
  if (!(node instanceof PDFDict) || depth > 20) return 0;
  const list = node.lookup(N("Names"));
  let n = list instanceof PDFArray ? Math.floor(list.size() / 2) : 0;
  const kids = node.lookup(N("Kids"));
  if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) n += countNames(kids.lookup(i), depth + 1);
  return n;
}

/** What this version of the file carries besides its pages. */
export async function hiddenIn(bytes: Uint8Array): Promise<HiddenCounts> {
  const doc = await peekForReading(bytes);
  if (!doc) return { details: 0, notes: 0, attachments: 0, formAnswers: 0, scripts: 0, bookmarks: 0, covered: 0 };
  return countsIn(doc);
}

/** The PDF with the chosen kinds taken out (and objects nothing uses). One new version. */
export async function removeHidden(bytes: Uint8Array, kinds: readonly HiddenKind[]): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await loadForEditing(bytes);
  const want = new Set(kinds);
  if (want.has("details")) {
    const info = infoOf(doc);
    if (info) for (const k of info.keys()) info.delete(k);
    doc.catalog.delete(N("Metadata"));
    doc.catalog.delete(N("PieceInfo"));
    for (const p of doc.getPages()) {
      p.node.delete(N("Metadata"));
      p.node.delete(N("PieceInfo"));
    }
  }
  if (want.has("notes") || want.has("attachments")) {
    // Back to front, so the places in each list stay right.
    for (const a of annotsOf(doc).reverse()) {
      const kind = subtypeOf(a.dict);
      const note = !NOT_NOTES.has(kind) && kind !== "/FileAttachment";
      const popupOfNote = kind === "/Popup" && want.has("notes");
      if ((want.has("notes") && (note || popupOfNote)) || (want.has("attachments") && kind === "/FileAttachment")) a.list.remove(a.index);
    }
  }
  if (want.has("attachments")) {
    const names = doc.catalog.lookupMaybe(N("Names"), PDFDict);
    names?.delete(N("EmbeddedFiles"));
    doc.catalog.delete(N("AF"));
  }
  if (want.has("formAnswers")) {
    for (const f of doc.getForm().getFields()) {
      if (f.isReadOnly()) continue;
      try {
        if (f instanceof PDFTextField) f.setText(undefined);
        else if (f instanceof PDFCheckBox) f.uncheck();
        else if (f instanceof PDFRadioGroup || f instanceof PDFDropdown || f instanceof PDFOptionList) f.clear();
      } catch {
        // (A box pdf-lib can't change is left as it is.)
      }
    }
  }
  if (want.has("scripts")) {
    doc.catalog.lookupMaybe(N("Names"), PDFDict)?.delete(N("JavaScript"));
    if (isJs(doc.catalog.lookup(N("OpenAction")))) doc.catalog.delete(N("OpenAction"));
    doc.catalog.delete(N("AA"));
    for (const p of doc.getPages()) p.node.delete(N("AA"));
    for (const { dict } of annotsOf(doc)) {
      dict.delete(N("AA"));
      if (isJs(dict.lookup(N("A")))) dict.delete(N("A"));
    }
    for (const f of doc.getForm().getFields()) f.acroField.dict.delete(N("AA"));
  }
  if (want.has("bookmarks")) {
    doc.catalog.delete(N("Outlines"));
    if (doc.catalog.get(N("PageMode"))?.toString() === "/UseOutlines") doc.catalog.delete(N("PageMode"));
  }
  dropUnused(doc);
  try {
    return await saveEdited(doc);
  } catch {
    // (Emptied form boxes pdf-lib can't draw are left for readers to draw.)
    doc.getForm().acroForm.dict.set(N("NeedAppearances"), doc.context.obj(true));
    return saveEdited(doc, { updateFieldAppearances: false });
  }
}

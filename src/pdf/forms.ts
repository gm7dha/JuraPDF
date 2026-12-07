/**
 * Filling in a PDF's own form (any PDF's, not only boxes JuraPDF added), with
 * pdf-lib: reading what's in it, writing answers, and making the answers part
 * of the page ("flattening", so they can't be changed any more). Works in the
 * browser and in Node (Claude's tools).
 */
import { PDFArray, PDFCheckBox, PDFDict, PDFNumber, type PDFObject, PDFDocument, PDFDropdown, PDFHexString, PDFName, PDFOptionList, PDFRadioGroup, PDFRawStream, PDFSignature, PDFString, PDFTextField, PDFBool, decodePDFRawStream, type PDFField } from "pdf-lib";

import { dateFormatIn, fieldLabel, tabOrder, type Answer, type FormFieldInfo, type FormValue, type TabWay } from "../model/forms";
import { fromPageSpace, shownSize } from "../model/watermark";
import { keptOn, setKept } from "./items";
import { frameOf, loadForEditing, peekForReading, saveEdited } from "./watermark";

/** Something about an answer that can't be done, said kindly. */
export class FormProblem extends Error {}

const quoted = (name: string) => `“${fieldLabel(name)}”`;

/** Which page (from 0) each form box's drawing is on. */
function pagesOfWidgets(doc: PDFDocument): Map<PDFDict, number> {
  const at = new Map<PDFDict, number>();
  doc.getPages().forEach((page, i) => {
    const annots = page.node.Annots();
    if (!annots) return;
    for (let k = 0; k < annots.size(); k++) {
      const a = annots.lookup(k);
      if (a instanceof PDFDict) at.set(a, i);
    }
  });
  return at;
}

function describe(field: PDFField, pageOf: Map<PDFDict, number>): FormFieldInfo {
  const name = field.getName();
  const pages = [...new Set(field.acroField.getWidgets().map((w) => pageOf.get(w.dict)).filter((p): p is number => p !== undefined))].sort((a, b) => a - b);
  const readOnly = field.isReadOnly() || undefined;
  const required = field.isRequired() || undefined;
  if (field instanceof PDFTextField) return { name, kind: "text", value: field.getText() ?? "", multiline: field.isMultiline() || undefined, readOnly, required, pages, dateFormat: dateFormatOf(field) };
  if (field instanceof PDFCheckBox) return { name, kind: "tick", value: field.isChecked(), readOnly, required, pages };
  if (field instanceof PDFRadioGroup) return { name, kind: "radio", value: field.getSelected() ?? "", options: field.getOptions(), readOnly, required, pages };
  if (field instanceof PDFDropdown) return { name, kind: "choice", value: field.getSelected()[0] ?? "", options: field.getOptions(), readOnly, required, pages };
  if (field instanceof PDFOptionList) return { name, kind: "list", value: field.getSelected(), options: field.getOptions(), readOnly, required, pages };
  if (field instanceof PDFSignature) return { name, kind: "signature", value: "", readOnly, required, pages };
  return { name, kind: "button", value: "", readOnly, pages };
}

/**
 * What's in a box now, to be put back after the box is changed (moved, sized,
 * renamed…), or null when it's empty or can't be filled in.
 */
export function answerIn(doc: PDFDocument, name: string): FormValue | null {
  const field = doc.getForm().getFieldMaybe(name);
  if (!field || field instanceof PDFSignature) return null;
  const { value } = describe(field, new Map());
  return value === "" || value === false || (Array.isArray(value) && !value.length) ? null : value;
}

/** Put an answer back into a box (quietly leaving it empty if it no longer fits, e.g. a choice that's gone). */
export function putBack(doc: PDFDocument, name: string, value: FormValue): void {
  try {
    answer(doc, { name, value });
  } catch {
    // (The box changed so the old answer can't go in: it's left empty.)
  }
}

/** A date box's way of writing dates, from its own instructions (Acrobat's), if it has them. */
function dateFormatOf(field: PDFTextField): string | undefined {
  const actions = field.acroField.dict.lookupMaybe(PDFName.of("AA"), PDFDict);
  const script = (key: string) => {
    const js = actions?.lookupMaybe(PDFName.of(key), PDFDict)?.lookup(PDFName.of("JS"));
    if (js instanceof PDFString || js instanceof PDFHexString) return js.decodeText();
    if (js instanceof PDFRawStream) return new TextDecoder("latin1").decode(decodePDFRawStream(js).decode());
    return undefined;
  };
  return dateFormatIn(script("F") ?? script("K"));
}

/** Every field in the PDF's form, in the form's own order (none when it has no form or can't be read). */
export async function formFields(bytes: Uint8Array): Promise<FormFieldInfo[]> {
  const doc = await peekForReading(bytes);
  if (!doc) return [];
  try {
    const pageOf = pagesOfWidgets(doc);
    return doc.getForm().getFields().map((f) => describe(f, pageOf));
  } catch {
    return [];
  }
}

/** Write one answer into its field (a FormProblem when it doesn't fit). */
function answer(doc: PDFDocument, a: Answer): void {
  const form = doc.getForm();
  const field = form.getFieldMaybe(a.name);
  if (!field) throw new FormProblem(`This PDF's form has no box called ${quoted(a.name)}.`);
  if (field.isReadOnly()) throw new FormProblem(`${quoted(a.name)} can't be changed (the form doesn't allow it).`);
  const v = a.value;
  if (field instanceof PDFTextField) {
    const words = Array.isArray(v) ? v.join(", ") : String(v);
    const most = field.getMaxLength();
    if (most !== undefined && words.length > most) throw new FormProblem(`${quoted(a.name)} takes at most ${most} letters.`);
    try {
      const font = form.getDefaultFont();
      for (const line of words.split(/\r\n|\r|\n/)) font.encodeText(line);
    } catch {
      throw new FormProblem(`Some of those letters can't be written in ${quoted(a.name)} (form boxes are written with a font that covers English and most European letters).`);
    }
    // Several lines with "fit the box" come out far too big with pdf-lib: a size that fits the lines is set instead.
    if (field.isMultiline() && words) fitLines(field, words.split(/\r\n|\r|\n/).length);
    field.setText(words === "" ? undefined : words);
  } else if (field instanceof PDFCheckBox) {
    if (v === true || v === "true") field.check();
    else field.uncheck();
  } else if (field instanceof PDFRadioGroup) {
    const pick = Array.isArray(v) ? (v[0] ?? "") : String(v);
    if (pick === "" || v === false) field.clear();
    else {
      if (field.getOptions().includes(pick)) field.select(pick);
      else {
        // The app picks a round button by its own name for "on" (what pdf.js tells), which can differ from the choice's name.
        const widgets = field.acroField.getWidgets();
        const on = widgets.map((w) => w.getOnValue()).find((v) => v?.decodeText() === pick);
        if (!on) throw new FormProblem(`${quoted(a.name)} has no choice “${pick}”.`);
        field.acroField.dict.set(PDFName.of("V"), on);
        for (const w of widgets) w.setAppearanceState(w.getOnValue() === on ? on : PDFName.of("Off"));
      }
    }
  } else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
    const picks = (Array.isArray(v) ? v : [String(v)]).filter((p) => p !== "");
    if (!picks.length) field.clear();
    else {
      const options = field.getOptions();
      const editable = field instanceof PDFDropdown && field.isEditable();
      const odd = picks.find((p) => !options.includes(p));
      if (odd !== undefined && !editable) throw new FormProblem(`${quoted(a.name)} has no choice “${odd}”.`);
      if (picks.length > 1 && !field.isMultiselect()) throw new FormProblem(`${quoted(a.name)} takes just one choice.`);
      field.select(picks.length === 1 ? picks[0] : picks);
    }
  } else {
    throw new FormProblem(`${quoted(a.name)} is a button or signature box, which can't be filled in here.`);
  }
}

const SIZE_IN_DA = /([\d.]+)(\s+Tf)/;

/**
 * A several-line text box whose letter size is "fit the box", more than 12 or too big for
 * `lines` lines gets a size that fits them (pdf-lib's own fitting makes them
 * far too big), wherever its size is set.
 */
function fitLines(field: PDFTextField, lines: number): void {
  const widgets = field.acroField.getWidgets();
  const holders: { get(): string | undefined; set(da: string): void }[] = [
    { get: () => field.acroField.getDefaultAppearance(), set: (da) => field.acroField.setDefaultAppearance(da) },
    ...widgets.map((w) => ({ get: () => w.getDefaultAppearance(), set: (da: string) => w.setDefaultAppearance(da) })),
  ];
  const height = widgets[0]?.getRectangle().height ?? 40;
  const fits = Math.max(4, Math.floor(((height - 4) / (lines * 1.2)) * 2) / 2);
  for (const h of holders) {
    const da = h.get();
    const m = da ? SIZE_IN_DA.exec(da) : null;
    if (!da || !m) continue;
    const size = Number(m[1]);
    const want = Math.min(size > 0 ? size : 12, fits, 12);
    if (want !== size) h.set(da.replace(SIZE_IN_DA, `${want}$2`));
  }
}

/** Ask readers to draw the boxes' contents themselves (when pdf-lib couldn't draw them). */
function letReadersDraw(doc: PDFDocument): void {
  doc.getForm().acroForm.dict.set(PDFName.of("NeedAppearances"), PDFBool.True);
}

/** Save after filling in, drawing what's in each box changed (or, if that can't be done, leaving it to readers). */
async function saveFilled(doc: PDFDocument): Promise<Uint8Array<ArrayBuffer>> {
  try {
    return await saveEdited(doc);
  } catch {
    letReadersDraw(doc);
    return await saveEdited(doc, { updateFieldAppearances: false });
  }
}

/** The PDF with these answers written into its form (one new version). */
export async function fillForm(bytes: Uint8Array, answers: readonly Answer[]): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await loadForEditing(bytes);
  for (const a of answers) answer(doc, a);
  return saveFilled(doc);
}

/** Empty every box in the form that can be changed. */
export async function clearForm(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await loadForEditing(bytes);
  for (const field of doc.getForm().getFields()) {
    if (field.isReadOnly()) continue;
    if (field instanceof PDFTextField) field.setText(undefined);
    else if (field instanceof PDFCheckBox) field.uncheck();
    else if (field instanceof PDFRadioGroup || field instanceof PDFDropdown || field instanceof PDFOptionList) field.clear();
  }
  return saveFilled(doc);
}

/**
 * Make what's filled in part of the pages, and take the form away: the answers
 * stay where they are but can't be changed any more (in any reader).
 */
export async function flattenForm(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await loadForEditing(bytes);
  const form = doc.getForm();
  if (!form.getFields().length) throw new FormProblem("This PDF has no form boxes.");
  // Its form boxes may sit on pages pdf-lib doesn't link them to: they're found by looking through each page.
  const pageOf = pagesOfWidgets(doc);
  for (const field of form.getFields()) {
    for (const w of field.acroField.getWidgets()) {
      const at = pageOf.get(w.dict);
      if (!w.P() && at !== undefined) w.setP(doc.getPages()[at].ref);
    }
  }
  try {
    form.flatten();
  } catch {
    throw new FormProblem("This PDF's form couldn't be made part of the pages (some of its boxes are drawn in a way JuraPDF can't copy).");
  }
  // Form boxes JuraPDF added are no longer boxes, so they're no longer remembered as its own.
  doc.getPages().forEach((page, i) => {
    const kept = keptOn(page, i);
    if (kept.some((k) => k.item.kind === "field")) setKept(page, kept.filter((k) => k.item.kind !== "field"));
  });
  return saveEdited(doc);
}

/**
 * Set the order Tab goes through the form's boxes on every page: the page's
 * list of boxes is put in that order (JuraPDF, pdf.js and most readers follow
 * it) and the page says so (/Tabs /R or /C, which Acrobat follows).
 */
export async function setTabOrder(bytes: Uint8Array, way: TabWay): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await loadForEditing(bytes);
  let any = false;
  doc.getPages().forEach((page, p) => {
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) return;
    const frame = frameOf(page);
    const [, shownH] = shownSize(frame);
    const slots: number[] = [];
    const widgets: { raw: PDFObject; page: number; x: number; y: number; width: number; height: number }[] = [];
    for (let i = 0; i < annots.size(); i++) {
      const dict = annots.lookup(i);
      if (!(dict instanceof PDFDict) || dict.lookup(PDFName.of("Subtype")) !== PDFName.of("Widget")) continue;
      const rect = dict.lookup(PDFName.of("Rect"));
      if (!(rect instanceof PDFArray) || rect.size() < 4) continue;
      const [x1, y1, x2, y2] = [0, 1, 2, 3].map((k) => (rect.lookup(k) as PDFNumber).asNumber?.() ?? 0);
      const a = fromPageSpace(frame, x1, y1);
      const b = fromPageSpace(frame, x2, y2);
      slots.push(i);
      widgets.push({ raw: annots.get(i), page: p, x: Math.min(a.x, b.x), y: shownH - Math.max(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) });
    }
    if (!widgets.length) return;
    any = true;
    // The boxes go back into the places boxes had in the list, in their new order (anything else stays where it was).
    tabOrder(widgets, way).forEach((w, k) => annots.set(slots[k], w.raw));
    page.node.set(PDFName.of("Tabs"), PDFName.of(way === "rows" ? "R" : "C"));
  });
  if (!any) throw new FormProblem("This PDF has no form boxes.");
  return saveEdited(doc);
}

/** Which way Tab goes on each page that says (from the page's /Tabs), for showing the form the same way. */
export async function tabWaysIn(bytes: Uint8Array): Promise<(TabWay | undefined)[]> {
  const doc = await peekForReading(bytes);
  if (!doc) return [];
  return doc.getPages().map((page) => {
    const t = page.node.lookup(PDFName.of("Tabs"));
    return t === PDFName.of("C") ? "columns" : t === PDFName.of("R") ? "rows" : undefined;
  });
}

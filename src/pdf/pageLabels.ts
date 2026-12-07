/**
 * Reading and writing a PDF's page labels (the catalog's /PageLabels number
 * tree) with pdf-lib. Works in the browser and in Node (Claude's tools).
 */
import { PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFString, type PDFDocument } from "pdf-lib";

import { cleanRanges, type LabelRange, type LabelStyle } from "../model/pageLabels";
import { loadForEditing, peekForReading, saveEdited } from "./watermark";

const STYLE_OF: Record<string, LabelStyle> = { D: "decimal", r: "roman", R: "Roman", a: "letters", A: "Letters" };
const NAME_OF: Record<Exclude<LabelStyle, "none">, string> = { decimal: "D", roman: "r", Roman: "R", letters: "a", Letters: "A" };

/** The PDF's numbering ranges as written in it (none: []). */
export function rangesIn(doc: PDFDocument): LabelRange[] {
  const tree = doc.catalog.lookupMaybe(PDFName.of("PageLabels"), PDFDict);
  if (!tree) return [];
  const out: LabelRange[] = [];
  const seen = new Set<PDFDict>();
  const walk = (node: PDFDict, depth: number) => {
    if (seen.has(node) || depth > 20) return;
    seen.add(node);
    const nums = node.lookupMaybe(PDFName.of("Nums"), PDFArray);
    if (nums)
      for (let i = 0; i + 1 < nums.size(); i += 2) {
        const at = nums.lookup(i);
        const d = nums.lookup(i + 1);
        if (!(at instanceof PDFNumber) || !(d instanceof PDFDict)) continue;
        const s = d.lookup(PDFName.of("S"));
        const p = d.lookup(PDFName.of("P"));
        const st = d.lookup(PDFName.of("St"));
        out.push({
          from: at.asNumber(),
          style: s instanceof PDFName ? (STYLE_OF[s.decodeText()] ?? "decimal") : "none",
          prefix: p instanceof PDFString || p instanceof PDFHexString ? p.decodeText() : "",
          start: st instanceof PDFNumber ? st.asNumber() : 1,
        });
      }
    const kids = node.lookupMaybe(PDFName.of("Kids"), PDFArray);
    if (kids) for (let i = 0; i < kids.size(); i++) {
      const k = kids.lookup(i);
      if (k instanceof PDFDict) walk(k, depth + 1);
    }
  };
  walk(tree, 0);
  return cleanRanges(out, doc.getPageCount());
}

/** The numbering ranges of this version of the file. */
export async function readPageLabels(bytes: Uint8Array): Promise<LabelRange[]> {
  const doc = await peekForReading(bytes);
  return doc ? rangesIn(doc) : [];
}

/** Write the ranges into a document being changed ([] takes the numbering off). */
export function writeRanges(doc: PDFDocument, ranges: readonly LabelRange[]): void {
  const clean = cleanRanges(ranges, doc.getPageCount());
  const key = PDFName.of("PageLabels");
  if (!clean.length) {
    doc.catalog.delete(key);
    return;
  }
  const nums: (PDFNumber | PDFDict)[] = [];
  for (const r of clean) {
    const d = doc.context.obj({}) as PDFDict;
    if (r.style !== "none") d.set(PDFName.of("S"), PDFName.of(NAME_OF[r.style]));
    if (r.prefix) d.set(PDFName.of("P"), PDFHexString.fromText(r.prefix));
    if (r.start !== 1) d.set(PDFName.of("St"), PDFNumber.of(r.start));
    nums.push(PDFNumber.of(r.from), d);
  }
  doc.catalog.set(key, doc.context.obj({ Nums: doc.context.obj(nums) }));
}

/** The PDF with these numbering ranges ([] takes the numbering off). One new version. */
export async function setPageLabels(bytes: Uint8Array, ranges: readonly LabelRange[]): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await loadForEditing(bytes);
  writeRanges(doc, ranges);
  return saveEdited(doc);
}

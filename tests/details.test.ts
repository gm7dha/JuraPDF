import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { cleanDetail, detailDate, pdfVersionOf, sameDetails } from "../src/model/details";
import { readDetails, writeDetails } from "../src/pdf/details";

async function aPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.setTitle("Old title");
  doc.setAuthor("Someone");
  doc.setCreator("Microsoft Word");
  // An XMP copy of the details, as Word writes, that Acrobat would read first.
  doc.catalog.set(PDFName.of("Metadata"), doc.context.register(doc.context.stream("<x:xmpmeta/>", { Type: "Metadata", Subtype: "XML" })));
  return doc.save();
}

describe("PDF details", () => {
  it("tidies what's typed", () => {
    expect(cleanDetail("  Work \n order ")).toBe("Work order");
    expect(cleanDetail(5)).toBe("");
    expect(sameDetails({ title: "a ", author: "", subject: "", keywords: "" }, { title: "a", author: "", subject: "", keywords: "" })).toBe(true);
    expect(pdfVersionOf(new TextEncoder().encode("%PDF-1.7\n%…"))).toBe("1.7");
    expect(detailDate(null)).toBe("");
  });

  it("writes the details so other readers see them, and takes out empty ones", async () => {
    const before = await readDetails(await aPdf());
    expect(before).toMatchObject({ title: "Old title", author: "Someone", creator: "Microsoft Word" });
    const now = new Date("2026-12-07T12:00:00Z");
    const bytes = await writeDetails(await aPdf(), { title: "Work order W245354", author: "", subject: "Pump repair", keywords: "pump, repair" }, now);
    const pdf = await getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
    const { info, metadata } = await pdf.getMetadata();
    await pdf.destroy();
    expect(info).toMatchObject({ Title: "Work order W245354", Subject: "Pump repair", Keywords: "pump, repair", Creator: "Microsoft Word" });
    expect(info).not.toHaveProperty("Author");
    expect(metadata).toBeNull();
    expect((await readDetails(bytes)).modified?.getTime()).toBe(now.getTime());
  });
});

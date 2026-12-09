import { describe, expect, it } from "vitest";

import { batchNames, batchSummary, batchZipName, isAllInOne, joinedName, joinStarts } from "../src/model/batch";

describe("batch jobs", () => {
  it("gives each PDF in the zip its own name", () => {
    expect(batchNames(["Report.pdf", "report.PDF", "a/b.pdf", "Plan", ".pdf"])).toEqual(["Report.pdf", "report (2).pdf", "a-b.pdf", "Plan.pdf", "PDF.pdf"]);
  });

  it("names the zip and sums up", () => {
    expect(batchZipName("watermark", 12)).toBe("12 PDFs watermarked.zip");
    expect(batchZipName("smaller", 1)).toBe("1 PDF made smaller.zip");
    const ok = { name: "A.pdf", bytes: new Uint8Array(1) };
    expect(batchSummary([ok, ok])).toBe("Done 2 of 2 PDFs.");
    expect(batchSummary([ok, { name: "B.pdf", bytes: null, note: "it's locked against changes" }])).toBe("Done 1 of 2 PDFs. B.pdf: it's locked against changes.");
  });

  it("names a joined PDF and finds where each starts", () => {
    expect(joinedName(["Plan A.pdf", "Plan B.pdf", "C.pdf"])).toBe("Plan A and 2 more.pdf");
    expect(joinedName(["Only.pdf"])).toBe("Only (joined).pdf");
    expect(joinedName([])).toBe("Joined.pdf");
    expect(joinStarts([3, 1, 5])).toEqual([0, 3, 4]);
    expect(isAllInOne("join") && isAllInOne("print") && !isAllInOne("stamp")).toBe(true);
  });
});

describe("joining PDFs", () => {
  it("joins them in order and leaves out one that can't be read", async () => {
    const { PDFDocument } = await import("pdf-lib");
    const { joinPdfs } = await import("../src/pdf/pages");
    const make = async (n: number, w: number) => {
      const d = await PDFDocument.create();
      for (let i = 0; i < n; i++) d.addPage([w, 800]);
      return d.save();
    };
    const out = await joinPdfs([
      { name: "A.pdf", bytes: await make(2, 500) },
      { name: "Bad.pdf", bytes: new TextEncoder().encode("%PDF-1.7 nonsense") },
      { name: "B.pdf", bytes: await make(1, 600) },
    ]);
    expect(out.counts).toEqual([2, 0, 1]);
    expect(out.notes[1]).toBe("couldn't be read as a PDF");
    const doc = await PDFDocument.load(out.bytes);
    expect(doc.getPages().map((p) => p.getWidth())).toEqual([500, 500, 600]);
  });
});

import { describe, expect, it } from "vitest";

import { batchNames, batchSummary, batchZipName } from "../src/model/batch";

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
});

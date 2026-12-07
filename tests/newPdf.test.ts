import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { cleanNewPdf, DEFAULT_NEW_PDF, MOST_NEW_PAGES, newPageSize, newPdfLabel, pageCount, PAPER_NAMES } from "../src/model/newPdf";
import { paperName } from "../src/model/pdfFile";
import { blankPdf } from "../src/pdf/pages";

describe("new PDF choices", () => {
  it("knows each paper by name, both ways round", () => {
    for (const size of PAPER_NAMES) {
      expect(paperName(...newPageSize(size, false))).toBe(size);
      expect(paperName(...newPageSize(size, true))).toBe(`${size} landscape`);
    }
  });

  it("keeps the page count sensible", () => {
    expect(pageCount("3")).toBe(3);
    expect(pageCount(0)).toBe(1);
    expect(pageCount(-4)).toBe(1);
    expect(pageCount(2.6)).toBe(3);
    expect(pageCount("lots")).toBe(1);
    expect(pageCount(5000)).toBe(MOST_NEW_PAGES);
  });

  it("tidies remembered choices", () => {
    expect(cleanNewPdf(null)).toEqual(DEFAULT_NEW_PDF);
    expect(cleanNewPdf({ size: "Letter", landscape: true, pages: 7 })).toEqual({ name: "New PDF", size: "Letter", landscape: true, pages: 7 });
    expect(cleanNewPdf({ size: "B5", landscape: "yes", pages: "x", name: "  " })).toEqual(DEFAULT_NEW_PDF);
  });

  it("says what you'll get", () => {
    expect(newPdfLabel({ size: "A4", landscape: false, pages: 1 })).toBe("1 blank A4 page");
    expect(newPdfLabel({ size: "Letter", landscape: true, pages: 3 })).toBe("3 blank Letter landscape pages");
  });

  it("makes a PDF of blank pages that size", async () => {
    const bytes = await blankPdf(3, newPageSize("A5", true));
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(3);
    for (const page of doc.getPages()) {
      const { width, height } = page.getSize();
      expect(paperName(width, height)).toBe("A5 landscape");
    }
  });
});

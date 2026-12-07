import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { arePlain, cleanRanges, labelsFor, lettersOf, pageBoxText, pageFromTyped, romanOf, type LabelRange } from "../src/model/pageLabels";
import { readPageLabels, setPageLabels } from "../src/pdf/pageLabels";

const range = (from: number, style: LabelRange["style"], prefix = "", start = 1): LabelRange => ({ from, style, prefix, start });

describe("page labels", () => {
  it("writes numbers in each style", () => {
    expect([1, 4, 9, 14, 40, 90, 400, 1994].map((n) => romanOf(n, false))).toEqual(["i", "iv", "ix", "xiv", "xl", "xc", "cd", "mcmxciv"]);
    expect(romanOf(12, true)).toBe("XII");
    expect([1, 26, 27, 52, 53].map((n) => lettersOf(n, false))).toEqual(["a", "z", "aa", "zz", "aaa"]);
    expect(lettersOf(28, true)).toBe("BB");
  });

  it("labels pages from ranges", () => {
    expect(labelsFor([], 3)).toEqual(["1", "2", "3"]);
    expect(labelsFor([range(0, "roman"), range(3, "decimal")], 6)).toEqual(["i", "ii", "iii", "1", "2", "3"]);
    expect(labelsFor([range(2, "decimal", "A-", 5)], 4)).toEqual(["1", "2", "A-5", "A-6"]);
    expect(labelsFor([range(0, "none", "Cover"), range(1, "Letters")], 3)).toEqual(["Cover", "A", "B"]);
  });

  it("tidies ranges", () => {
    expect(cleanRanges([range(5, "roman"), range(1, "decimal", "x\ny", 0), range(1, "Roman"), range(9, "roman")], 6)).toEqual([
      range(0, "decimal"),
      range(1, "Roman"),
      range(5, "roman"),
    ]);
    expect(cleanRanges([range(0, "decimal", "", 2.7)], 2)[0].start).toBe(2);
  });

  it("finds a page by its label or its number", () => {
    const labels = ["i", "ii", "iii", "1", "2"];
    expect(pageFromTyped("iii", labels, 5)).toBe(3);
    expect(pageFromTyped("II", labels, 5)).toBe(2);
    expect(pageFromTyped("2", labels, 5)).toBe(5);
    expect(pageFromTyped("7", labels, 5)).toBe(5);
    expect(pageFromTyped("x", labels, 5)).toBeNull();
    expect(pageFromTyped("2", null, 5)).toBe(2);
    expect(arePlain(["1", "2"])).toBe(true);
    expect(pageBoxText(labels, 2, 5)).toEqual({ typed: "iii", after: "(3 of 5)" });
    expect(pageBoxText(["1", "2"], 1, 2)).toEqual({ typed: "2", after: "of 2" });
  });

  it("writes them into the PDF so other readers show them, and reads them back", async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 6; i++) doc.addPage([200, 200]);
    const bytes = await doc.save();
    const ranges = [range(0, "roman"), range(3, "decimal", "Part ", 10)];
    const labelled = await setPageLabels(bytes, ranges);
    expect(await readPageLabels(labelled)).toEqual(ranges);
    const pdfjs = await getDocument({ data: labelled.slice(), isEvalSupported: false, verbosity: 0 }).promise;
    expect(await pdfjs.getPageLabels()).toEqual(["i", "ii", "iii", "Part 10", "Part 11", "Part 12"]);
    const off = await setPageLabels(labelled, []);
    expect(await readPageLabels(off)).toEqual([]);
  });
});

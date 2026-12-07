import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { attachmentsCount, freshName, kindOf, mimeFor, safeFileName } from "../src/model/attachments";
import { addAttachment, attachmentBytes, listAttachments, removeAttachment } from "../src/pdf/attachments";

const text = (s: string) => new TextEncoder().encode(s);

describe("files attached to a PDF", () => {
  it("names and kinds", () => {
    expect(mimeFor("Costs.XLSX")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(kindOf("Costs.xlsx")).toBe("Excel spreadsheet");
    expect(kindOf("part.abc")).toBe("ABC file");
    expect(kindOf("README")).toBe("File");
    expect(safeFileName("../../etc/pass:wd")).toBe("pass_wd");
    expect(safeFileName("...")).toBe("Attached file");
    expect(freshName("a.txt", ["A.TXT", "a (2).txt"])).toBe("a (3).txt");
    expect(freshName("b.txt", ["a.txt"])).toBe("b.txt");
    expect(attachmentsCount(1)).toBe("1 attached file");
  });

  it("attaches, lists, unpacks, replaces and takes off files, and other readers see them", async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    let bytes: Uint8Array = await doc.save();
    expect(await listAttachments(bytes)).toEqual([]);
    bytes = await addAttachment(bytes, { name: "Costs.csv", bytes: text("a,b\n1,2\n"), description: "The sums", modified: new Date(Date.UTC(2026, 0, 2, 3, 4, 5)) });
    bytes = await addAttachment(bytes, { name: "Ärger notes.txt", bytes: text("hello") });
    const list = await listAttachments(bytes);
    expect(list.map((a) => [a.name, a.size, a.description])).toEqual([
      ["Costs.csv", 8, "The sums"],
      ["Ärger notes.txt", 5, ""],
    ]);
    expect(list[0].modified?.toISOString()).toBe("2026-01-02T03:04:05.000Z");
    expect(new TextDecoder().decode((await attachmentBytes(bytes, "Costs.csv"))!)).toBe("a,b\n1,2\n");
    // Same name again: replaced, not doubled.
    bytes = await addAttachment(bytes, { name: "Costs.csv", bytes: text("new") });
    expect((await listAttachments(bytes)).length).toBe(2);
    expect(new TextDecoder().decode((await attachmentBytes(bytes, "Costs.csv"))!)).toBe("new");
    // pdf.js (as Firefox and other readers) finds them.
    const pdf = await getDocument({ data: bytes.slice(), isEvalSupported: false, verbosity: 0 }).promise;
    const seen = (await pdf.getAttachments()) as Record<string, { filename: string; content: Uint8Array }>;
    expect(Object.values(seen).map((a) => a.filename).sort()).toEqual(["Costs.csv", "Ärger notes.txt"]);
    await pdf.destroy();
    bytes = await removeAttachment(bytes, "Costs.csv");
    expect((await listAttachments(bytes)).map((a) => a.name)).toEqual(["Ärger notes.txt"]);
    bytes = await removeAttachment(bytes, "Ärger notes.txt");
    expect(await listAttachments(bytes)).toEqual([]);
    expect((await PDFDocument.load(bytes)).catalog.has(PDFName.of("Names"))).toBe(false);
    await expect(removeAttachment(bytes, "gone")).rejects.toThrow(/isn't attached/);
  });
});

import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName, PDFString, StandardFonts } from "pdf-lib";

import { countLabel, removedLabel } from "../src/model/sanitize";
import { addAttachment, listAttachments } from "../src/pdf/attachments";
import { writeBookmarks } from "../src/pdf/bookmarks";
import { addNote, listNotes } from "../src/pdf/notes";
import { hiddenIn, removeHidden } from "../src/pdf/sanitize";

/** A PDF with something of every kind: details, a note, a file, a filled-in box with a script, a bookmark. */
async function busyPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 400]);
  page.drawText("Page", { x: 50, y: 300, size: 20, font: await doc.embedFont(StandardFonts.Helvetica) });
  doc.setTitle("Secret plan");
  doc.setAuthor("Someone");
  const field = doc.getForm().createTextField("Name");
  field.addToPage(page, { x: 50, y: 100, width: 150, height: 20 });
  field.setText("Kevin");
  field.acroField.dict.set(PDFName.of("AA"), doc.context.obj({ K: doc.context.obj({ S: "JavaScript", JS: PDFString.of("app.alert(1)") }) }));
  doc.catalog.set(PDFName.of("OpenAction"), doc.context.obj({ S: "JavaScript", JS: PDFString.of("app.alert(2)") }));
  let bytes: Uint8Array = await doc.save();
  bytes = (await addNote(bytes, { page: 0, x: 20, y: 20, text: "Don't send this" })).bytes;
  bytes = await addAttachment(bytes, { name: "costs.csv", bytes: new TextEncoder().encode("a,b") });
  bytes = await writeBookmarks(bytes, [{ title: "Start", page: 0, open: true, children: [{ title: "Inside", page: 0, open: true, children: [] }] }]);
  return bytes;
}

describe("removing hidden information", () => {
  it("finds what a PDF carries besides its pages", async () => {
    const found = await hiddenIn(await busyPdf());
    expect(found.details).toBeGreaterThanOrEqual(2);
    expect(found).toMatchObject({ notes: 1, attachments: 1, formAnswers: 1, bookmarks: 2, covered: 0 });
    expect(found.scripts).toBe(2);
  });

  it("takes out the kinds chosen, and only those", async () => {
    const bytes = await busyPdf();
    const out = await removeHidden(bytes, ["notes", "attachments", "scripts"]);
    const left = await hiddenIn(out);
    expect(left).toMatchObject({ notes: 0, attachments: 0, scripts: 0, formAnswers: 1, bookmarks: 2 });
    expect(left.details).toBeGreaterThanOrEqual(2);
    expect(listNotes(await PDFDocument.load(out))).toEqual([]);
    expect(await listAttachments(out)).toEqual([]);
    const all = await removeHidden(out, ["details", "formAnswers", "bookmarks"]);
    expect(await hiddenIn(all)).toEqual({ details: 0, notes: 0, attachments: 0, formAnswers: 0, scripts: 0, bookmarks: 0, covered: 0 });
    // The form box itself stays, empty; and objects nothing uses are gone (the file is smaller).
    const doc = await PDFDocument.load(all);
    expect(doc.getForm().getTextField("Name").getText()).toBeUndefined();
    expect(doc.getTitle()).toBeUndefined();
    expect(all.length).toBeLessThan(bytes.length);
    const text = new TextDecoder("latin1").decode(all);
    expect(text).not.toContain("costs.csv");
    expect(text).not.toContain("app.alert");
  });

  it("says what it found and did in plain words", () => {
    expect(countLabel("notes", 3)).toBe("3 notes or markings");
    expect(countLabel("attachments", 1)).toBe("1 file");
    expect(countLabel("scripts", 0)).toBe("");
    expect(removedLabel(["notes", "details", "scripts"])).toBe("remove details, notes and markings and scripts");
    expect(removedLabel([])).toBe("tidy away leftovers");
  });
});

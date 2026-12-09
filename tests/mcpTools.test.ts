/**
 * Claude's tools (src/mcp/tools.ts), on a session of their own: reading a PDF,
 * changing its pages, watermarks, the checks on what's given, saving and
 * opening files — only inside the chosen folder.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { afterEach, describe, expect, it } from "vitest";
import { PdfFolder } from "../src/mcp/files";
import { pageWords } from "../src/mcp/reading";
import { Session } from "../src/mcp/session";
import { callTool, FORMAT_GUIDE, pagesOf, TOOLS, type ToolResult } from "../src/mcp/tools";
import { setPackFontSource } from "../src/pdf/packFonts";

setPackFontSource(async (path) => new Uint8Array(readFileSync(new URL(`../public/${path}`, import.meta.url))));

const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((f) => f()));

/** A PDF of A4 pages, each saying "<name> page N". */
async function pdfOf(name: string, count: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= count; i++) doc.addPage([595, 842]).drawText(`${name} page ${i}`, { x: 60, y: 760, size: 24, font });
  return doc.save();
}

async function session(files: Record<string, Uint8Array> = {}) {
  const root = mkdtempSync(join(tmpdir(), "jurapdf-mcp-"));
  cleanups.push(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "JuraPDF");
  const s = new Session(new PdfFolder(dir));
  for (const [name, bytes] of Object.entries(files)) writeFileSync(join(dir, name), bytes);
  return { dir, s };
}
const textOf = (r: ToolResult) => r.content.map((c) => c.text).join("\n");
async function ok(s: Session, name: string, args: unknown = {}) {
  const r = await callTool(s, name, args);
  if (r.isError) throw new Error(`${name} failed: ${textOf(r)}`);
  return textOf(r);
}
async function bad(s: Session, name: string, args: unknown = {}) {
  const before = s.doc;
  const r = await callTool(s, name, args);
  expect(r.isError, `${name} should be refused`).toBe(true);
  expect(s.doc, `${name}: a refused call changes nothing`).toBe(before);
  return textOf(r);
}
/** The words of every page of the PDF being worked on. */
async function words(s: Session): Promise<string[]> {
  const count = (await PDFDocument.load(s.doc!.bytes)).getPageCount();
  return pageWords(s.doc!.bytes, Array.from({ length: count }, (_, i) => i));
}

describe("the tool list", () => {
  it("has a name, title, description and schema for each", () => {
    expect(TOOLS.length).toBeGreaterThan(12);
    expect(new Set(TOOLS.map((t) => t.name)).size).toBe(TOOLS.length);
    for (const t of TOOLS) {
      expect(t.name).toMatch(/^[a-z_]+$/);
      expect(t.title.length).toBeGreaterThan(3);
      expect(t.description.length).toBeGreaterThan(20);
      expect(t.inputSchema.type).toBe("object");
      for (const key of t.inputSchema.required ?? []) expect(Object.keys(t.inputSchema.properties)).toContain(key);
      // The guide names every tool that changes something.
      if (!t.readOnly && !["save_pdf", "new_pdf", "open_pdf"].includes(t.name)) expect(FORMAT_GUIDE).toContain(t.name);
    }
  });
});

describe("page numbers", () => {
  it("reads numbers, lists, ranges and words, from 1 as the user counts", () => {
    expect(pagesOf(2, 5, "p")).toEqual([1]);
    expect(pagesOf([3, 1, 3], 5, "p")).toEqual([0, 2]);
    expect(pagesOf("1-3, 5", 5, "p")).toEqual([0, 1, 2, 4]);
    expect(pagesOf("4-", 5, "p")).toEqual([3, 4]);
    expect(pagesOf("all", 3, "p")).toEqual([0, 1, 2]);
    expect(pagesOf("odd", 5, "p")).toEqual([0, 2, 4]);
    expect(pagesOf("even", 5, "p")).toEqual([1, 3]);
    expect(pagesOf("last", 5, "p")).toEqual([4]);
    expect(() => pagesOf(9, 5, "p")).toThrow(/no page 9/);
    expect(() => pagesOf("even", 1, "p")).toThrow(/only one page/);
    expect(() => pagesOf("two", 5, "p")).toThrow(/isn't a page number/);
    expect(() => pagesOf(undefined, 5, "p")).toThrow(/missing/);
  });
});

describe("reading and changing a PDF", () => {
  it("opens a PDF from the folder and says what's on its pages", async () => {
    const { s } = await session({ "Report.pdf": await pdfOf("Report", 3) });
    expect(await bad(s, "describe_pdf")).toMatch(/No PDF is open yet/);
    const opened = await ok(s, "open_pdf", { filename: "Report" });
    expect(opened).toMatch(/Report\.pdf: 3 pages/);
    expect(opened).toMatch(/Pages 1-3: A4 \(portrait\)/);
    expect(opened).toMatch(/Page 2: Report page 2/);
    expect(await ok(s, "read_words", { pages: "2-3" })).toBe("--- Page 2 ---\nReport page 2\n--- Page 3 ---\nReport page 3");
  });

  it("trims pages and shows them whole again", async () => {
    const { s } = await session({ "Report.pdf": await pdfOf("Report", 3) });
    await ok(s, "open_pdf", { filename: "Report" });
    expect(await ok(s, "trim_pages", { pages: "1-2", left: 72, bottom: 36 })).toBe("Trimmed pages 1 and 2: 2.5 cm off the left, 1.3 cm off the bottom.");
    expect(await ok(s, "describe_pdf")).toMatch(/Pages 1-2: 185 × 284 mm/);
    expect(await bad(s, "trim_pages", { pages: 3 })).toMatch(/at least one edge/);
    expect(await bad(s, "trim_pages", { pages: 3, left: 590 })).toMatch(/too little of page 3/);
    expect(await bad(s, "trim_pages", { pages: 3, whole_pages: true })).toMatch(/Page 3 isn't trimmed/);
    expect(await ok(s, "trim_pages", { pages: "all", whole_pages: true })).toBe("Pages 1 and 2 show all of the paper again.");
  });

  it("reverses pages and puts fronts and backs together", async () => {
    const { s } = await session({ "Scan.pdf": await pdfOf("Scan", 4) });
    await ok(s, "open_pdf", { filename: "Scan" });
    expect(await ok(s, "reorder_pages", { way: "reverse" })).toBe("Reversed all the pages: they now run last first.");
    expect(await ok(s, "read_words", { pages: 1 })).toMatch(/Scan page 4/);
    expect(await bad(s, "reorder_pages", { way: "reverse", pages: 2 })).toMatch(/two or more pages/);
    await ok(s, "undo");
    expect(await ok(s, "reorder_pages", { way: "fronts_and_backs" })).toBe("Put the fronts (pages 1-2) and backs (pages 3-4, last first) together: the new order is pages 1, 4, 2, 3.");
    expect(await ok(s, "read_words", { pages: 2 })).toMatch(/Scan page 4/);
  });

  it("changes the paper size of pages", async () => {
    const { s } = await session({ "Report.pdf": await pdfOf("Report", 3) });
    await ok(s, "open_pdf", { filename: "Report" });
    expect(await ok(s, "change_paper_size", { pages: "1-2", size: "Letter" })).toBe("Made pages 1 and 2 Letter, shrunk or enlarged to fit.");
    expect(await ok(s, "describe_pdf")).toMatch(/Pages 1-2: Letter/);
    expect(await ok(s, "read_words", { pages: 1 })).toMatch(/Report page 1/);
    expect(await bad(s, "change_paper_size", { pages: 3, size: "A4" })).toMatch(/Page 3 is already A4/);
    expect(await ok(s, "change_paper_size", { pages: "all", size: "A4", way_round: "landscape", keep_size: true })).toBe("Made 3 pages A4 on its side, keeping what's on them its size.");
  });

  it("replaces words, keeping the PDF's own font, and changes its own words in place", async () => {
    const { s } = await session({ "Report.pdf": await pdfOf("Report", 3) });
    await ok(s, "open_pdf", { filename: "Report" });
    expect(await ok(s, "replace_words", { find: "report PAGE", replace_with: "Summary page", pages: "1-2" })).toBe("Replaced 2 places (pages 1 and 2).");
    let all = await words(s);
    expect(all[0]).toContain("Summary page 1");
    expect(all[2]).toContain("Report page 3");
    // The old words are covered: they aren't found again (only the third page's are).
    expect(await ok(s, "replace_words", { find: "Report page", replace_with: "Annex page" })).toBe("Replaced 1 place (page 3).");
    // JuraPDF's own words are changed where they are, not covered again.
    expect(await ok(s, "replace_words", { find: "Summary", replace_with: "Overview", match_capitals: true })).toBe("Replaced 2 places (pages 1 and 2).");
    all = await words(s);
    expect(all[0]).toContain("Overview page 1");
    expect(all[0]).not.toContain("Summary");
    expect(await ok(s, "replace_words", { find: "nowhere", replace_with: "x" })).toMatch(/isn't in the PDF/);
    expect(await bad(s, "replace_words", { find: "Overview", replace_with: "a\nb" })).toMatch(/one line/);
    expect(await ok(s, "replace_words", { find: "Annex ", replace_with: "" })).toBe("Took out 1 place (page 3).");
    expect((await words(s))[2]).toContain("page 3");
  });

  it("compares with another PDF in the folder", async () => {
    const { s } = await session({ "Report.pdf": await pdfOf("Report", 3), "Old.pdf": await pdfOf("Report", 2), "Same.pdf": await pdfOf("Report", 3) });
    await ok(s, "open_pdf", { filename: "Report" });
    const got = await ok(s, "compare_pdfs", { filename: "Old" });
    expect(got).toBe("Comparing Report.pdf (this PDF) with Old.pdf.\n1 difference from Old.pdf: 1 put in.\n- Page 3 (page 2 in Old.pdf): Put in: “Report page 3”");
    expect(await ok(s, "compare_pdfs", { filename: "Same" })).toMatch(/are the same/);
    expect(await bad(s, "compare_pdfs", { filename: "Missing" })).toMatch(/no file called/);
  });

  it("turns, moves, deletes and adds pages, joins another PDF, and undoes", async () => {
    const { s } = await session({ "Report.pdf": await pdfOf("Report", 3), "Extra.pdf": await pdfOf("Extra", 2) });
    await ok(s, "open_pdf", { filename: "Report.pdf" });
    expect(await ok(s, "turn_pages", { pages: "1, 3", direction: "right" })).toBe("Turned pages 1 and 3 a quarter turn clockwise.");
    expect(await ok(s, "describe_pdf", { words: false })).toMatch(/Page 1: A4 landscape, turned 90°\n- Page 2: A4 \(portrait\)\n- Page 3: A4 landscape, turned 90°/);
    expect(await ok(s, "move_pages", { pages: 3, before: 1 })).toMatch(/Moved page 3: it's now page 1/);
    expect(await words(s)).toEqual(["Report page 3", "Report page 1", "Report page 2"]);
    expect(await ok(s, "move_pages", { pages: 1, before: "end" })).toMatch(/now page 3/);
    expect(await words(s)).toEqual(["Report page 1", "Report page 2", "Report page 3"]);
    expect(await ok(s, "move_pages", { pages: 1, before: 1 })).toMatch(/already there/);
    expect(await ok(s, "bring_in_pdf", { filename: "Extra", after: 1 })).toMatch(/Brought in 2 pages from Extra\.pdf after page 1: now pages 2-3\. The PDF has 5 pages/);
    expect(await words(s)).toEqual(["Report page 1", "Extra page 1", "Extra page 2", "Report page 2", "Report page 3"]);
    expect(await ok(s, "add_blank_pages", { after: 0, count: 2 })).toMatch(/Added 2 blank pages at the start: pages 1-2/);
    expect((await words(s)).slice(0, 3)).toEqual(["", "", "Report page 1"]);
    expect(await ok(s, "delete_pages", { pages: "1-2" })).toMatch(/Deleted pages 1 and 2\. The PDF now has 5 pages/);
    expect(await bad(s, "delete_pages", { pages: "all" })).toMatch(/at least one page/);
    expect(await ok(s, "undo")).toBe('Took back: deleted pages 1 and 2.');
    expect(await words(s)).toHaveLength(7);
    await ok(s, "undo");
    await ok(s, "undo");
    expect(await words(s)).toEqual(["Report page 1", "Report page 2", "Report page 3"]);
  });

  it("adds a watermark of words or of a picture, on chosen pages", async () => {
    const { s, dir } = await session({ "Report.pdf": await pdfOf("Report", 3) });
    await ok(s, "open_pdf", { filename: "Report" });
    expect(await ok(s, "add_watermark", { words: "CI DRAFT", colour: "blue", pages: "odd", see_through: 50 })).toBe('Added the "CI DRAFT" watermark to pages 1 and 3.');
    const w = await words(s);
    expect(w[0]).toContain("CI DRAFT");
    expect(w[1]).not.toContain("CI DRAFT");
    expect(await bad(s, "add_watermark", {})).toMatch(/either "words" or "picture"/);
    expect(await bad(s, "add_watermark", { words: "x", colour: "tartan" })).toMatch(/colour/);
    expect(await bad(s, "add_watermark", { words: "x", placement: "under" })).toMatch(/placement must be one of/);
    expect(await bad(s, "add_watermark", { words: "x", sizes: 3 })).toMatch(/"sizes" isn't a setting/);
    expect(await bad(s, "add_watermark", { words: "日本" })).toMatch(/./);
    // A 1×1 PNG from the folder.
    const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c6360f8cfc0000003010100c9fe92ef0000000049454e44ae426082", "hex");
    writeFileSync(join(dir, "logo.png"), png);
    expect(await ok(s, "list_pdfs")).toMatch(/Pictures \(for add_picture and add_watermark\):\n- logo\.png/);
    expect(await ok(s, "add_watermark", { picture: "logo.png", placement: "top-right", picture_width: 20, pages: 2 })).toBe("Added the logo.png watermark to page 2.");
    expect(await bad(s, "add_watermark", { picture: "missing.png" })).toMatch(/no file called/);
    // Words and a picture on one page.
    expect(await ok(s, "add_words", { page: 1, words: "Signed: K. Pugh\n24 Nov 2026", x: 100, y: 700, size: 12, colour: "blue" })).toBe("Added the words to page 1, 100 points from the left and 700 from the top.");
    expect((await words(s))[0]).toContain("Signed: K. Pugh");
    expect(await ok(s, "add_words", { page: 1, words: "Kevin", x: 100, y: 650, size: 20, font: "pack:GreatVibes-Regular" })).toMatch(/^Added the words/);
    expect((await words(s))[0]).toContain("Kevin");
    expect(await bad(s, "add_words", { page: 1, words: "x", font: "pack:Nope-Regular" })).toMatch(/font/);
    expect(await ok(s, "add_link", { page: 1, x: 100, y: 100, width: 120, height: 20, address: "example.com" })).toBe("Added a link on page 1 that goes to https://example.com.");
    expect(await bad(s, "add_link", { page: 1, x: 100, y: 100, width: 120, height: 20 })).toMatch(/to_page or address/);
    expect(await ok(s, "add_link", { page: 1, x: 90, y: 90, width: 200, height: 50, take_off: true })).toBe("Took off 1 link on page 1.");
    // Files carried inside the PDF.
    writeFileSync(join(dir, "Costs.csv"), "a,b\n1,2\n");
    expect(await ok(s, "attached_files")).toMatch(/no attached files/);
    expect(await ok(s, "attach_file", { filename: "Costs.csv", description: "The sums" })).toMatch(/^Attached Costs\.csv \(8 bytes\)/);
    expect(await ok(s, "attached_files")).toMatch(/1 attached file:\n- Costs\.csv: Spreadsheet \(CSV\), 8 bytes — The sums/);
    expect(await ok(s, "describe_pdf", { words: false })).toMatch(/carries 1 attached file: Costs\.csv/);
    expect(await bad(s, "attached_files", { save: "Costs.csv" })).toMatch(/already a file/);
    expect(await ok(s, "attached_files", { save: "costs.csv", save_as: "Costs copy.csv" })).toMatch(/^Saved the attached file Costs copy\.csv/);
    expect(readFileSync(join(dir, "Costs copy.csv"), "utf8")).toBe("a,b\n1,2\n");
    expect(await bad(s, "attach_file", { filename: "../secret.txt" })).toMatch(/plain file name/);
    expect(await ok(s, "attach_file", { take_off: "Costs.csv" })).toMatch(/^Took the attached file Costs\.csv off/);
    expect(await bad(s, "attach_file", { take_off: "Costs.csv" })).toMatch(/no attached files/);
    // Page labels.
    expect(await ok(s, "number_pages")).toBe("The pages are numbered 1, 2, 3 from the first page.");
    expect(await ok(s, "number_pages", { ranges: [{ from_page: 1, numbers: "i" }, { from_page: 2, numbers: "1", words_before: "P-", start_at: 5 }] })).toBe(
      'The pages are numbered:\n- page 1: "i"\n- pages 2–3: "P-5", "P-6"',
    );
    expect(await ok(s, "describe_pdf", { words: false })).toMatch(/numbered "i", "P-5", "P-6" in readers/);
    expect(await bad(s, "number_pages", { ranges: [{ from_page: 9, numbers: "1" }] })).toMatch(/from_page/);
    expect(await bad(s, "number_pages", { ranges: [{ from_page: 1, numbers: "x" }] })).toMatch(/numbers/);
    expect(await ok(s, "number_pages", { take_off: true })).toMatch(/^Took off the page numbering/);
    expect(await ok(s, "number_pages", { take_off: true })).toMatch(/already numbered/);
    // Hidden information.
    expect(await ok(s, "remove_hidden_info")).toMatch(/^What this PDF carries besides its pages:\n- details: \d+ details\n- notes: none/);
    expect(await ok(s, "pdf_details", { title: "Report", keywords: "a, b" })).toBe("Changed the title, keywords.");
    expect(await ok(s, "pdf_details")).toMatch(/^Title: Report\nAuthor: \(none\)\nSubject: \(none\)\nKeywords: a, b/);
    expect(await ok(s, "remove_hidden_info")).toMatch(/- details: \d+ details/);
    expect(await bad(s, "remove_hidden_info", { remove: ["secrets"] })).toMatch(/remove/);
    expect(await ok(s, "remove_hidden_info", { remove: ["details"] })).toMatch(/^Took out \d+ details\. Save the PDF/);
    expect(await ok(s, "pdf_details")).toMatch(/^Title: \(none\)/);
    expect(await ok(s, "remove_hidden_info", { remove: ["details"] })).toBe("None of that is in this PDF, so nothing was changed.");
    expect(await ok(s, "add_picture", { page: 1, picture: "logo.png", x: 400, y: 50 })).toBe("Added logo.png to page 1: 72 × 72 points, its top-left corner 400 points from the left and 50 from the top.");
    expect(await ok(s, "add_shape", { page: 1, shape: "highlight", x1: 100, y1: 690, x2: 220, y2: 704 })).toBe("Added a highlight to page 1.");
    expect(await ok(s, "add_shape", { page: 1, shape: "arrow", x1: 300, y1: 300, x2: 200, y2: 200, colour: "blue", thickness: 3 })).toBe("Added an arrow to page 1.");
    expect(await bad(s, "add_shape", { page: 1, shape: "star", x1: 1, y1: 1, x2: 50, y2: 50 })).toMatch(/shape/);
    expect(await ok(s, "add_shape", { page: 1, shape: "callout", x1: 100, y1: 300, x2: 250, y2: 200, text: "Check weld" })).toBe("Added a callout to page 1.");
    expect(await bad(s, "add_shape", { page: 1, shape: "callout", x1: 100, y1: 300, x2: 250, y2: 200 })).toMatch(/needs its words/);
    expect(await bad(s, "add_shape", { page: 1, shape: "box", x1: 10, y1: 10, x2: 10, y2: 10 })).toMatch(/same place/);
    expect(await ok(s, "add_form_box", { page: 1, kind: "text", x: 100, y: 100, name: "Work order" })).toBe("Added a text box to page 1.");
    expect(await ok(s, "add_form_box", { page: 1, kind: "choice", x: 100, y: 140, choices: ["Yes", "No"] })).toBe("Added a choice list to page 1.");
    expect(await bad(s, "add_form_box", { page: 1, kind: "choice", x: 100, y: 180 })).toMatch(/choice/i);
    // Filling in the form.
    expect(await ok(s, "add_form_box", { page: 1, kind: "tick", x: 100, y: 180, name: "Agree" })).toBe("Added a tick box to page 1.");
    expect(await ok(s, "read_form")).toMatch(/"Work order": text box on page 1, empty/);
    expect(await ok(s, "fill_form", { answers: { "work order": "W245354", Agree: "yes", "Choice 1": "No" } })).toBe("Filled in 3 form boxes.");
    const form = await ok(s, "read_form");
    expect(form).toMatch(/"Work order": text box on page 1, "W245354"/);
    expect(form).toMatch(/"Agree": tick box on page 1, ticked/);
    expect(form).toMatch(/drop-down list on page 1, "No"; choices "Yes", "No"/);
    expect(await bad(s, "fill_form", { answers: { Agree: "perhaps" } })).toMatch(/tick box/);
    expect(await bad(s, "fill_form", { answers: { Nope: "x" } })).toMatch(/no form box called "Nope"/);
    // Round buttons in a set, and a date box.
    expect(await ok(s, "add_form_box", { page: 1, kind: "round", x: 300, y: 100, name: "Shift", option: "Day" })).toBe("Added a round button to page 1.");
    await ok(s, "add_form_box", { page: 1, kind: "round", x: 340, y: 100, name: "Shift", option: "Night" });
    expect(await ok(s, "add_form_box", { page: 1, kind: "date", x: 300, y: 140, name: "Done on", date_format: "d mmmm yyyy" })).toBe("Added a date box to page 1.");
    expect(await ok(s, "fill_form", { answers: { Shift: "night", "Done on": "2026-11-28" } })).toBe("Filled in 2 form boxes.");
    const more = await ok(s, "read_form");
    expect(more).toMatch(/"Shift": set of round buttons on page 1, "Night"; choices "Day", "Night"/);
    expect(more).toMatch(/"Done on": date box \(dates written d mmmm yyyy\) on page 1, "28 November 2026"/);
    expect(await bad(s, "fill_form", { answers: { "Done on": "someday" } })).toMatch(/date box/);
    // A list box where several can be picked, which must be filled in.
    expect(await ok(s, "add_form_box", { page: 1, kind: "list", x: 300, y: 200, name: "Tools", choices: ["Hammer", "Saw", "Drill"], several: true, required: true })).toBe("Added a list box to page 1.");
    expect(await ok(s, "fill_form", { answers: { Tools: ["saw", "drill"] } })).toBe("Filled in 1 form box.");
    expect(await ok(s, "read_form")).toMatch(/"Tools": list on page 1, "Saw", "Drill"; choices "Hammer", "Saw", "Drill"; must be filled in/);
    expect(await bad(s, "add_form_box", { page: 1, kind: "list", x: 300, y: 300 })).toMatch(/choices/);
    expect(await ok(s, "add_form_box", { page: 1, kind: "signature", x: 300, y: 300, name: "Signed" })).toBe("Added a signature box to page 1.");
    expect(await ok(s, "read_form")).toMatch(/"Signed": signature box on page 1/);
    // Changing JuraPDF's form boxes.
    expect(await ok(s, "read_form")).toMatch(/"Work order": text box on page 1, "W245354"; added with JuraPDF, at 100, 100 \(180 × 22\)/);
    expect(await ok(s, "change_form_boxes", { names: ["Work order", "Agree"], line_up: "right" })).toBe("Changed 1 form box: \"Agree\" is now 14 × 14 points, its top-left corner 266 points from the left and 180 from the top of page 1.");
    expect(await ok(s, "change_form_boxes", { names: ["work order"], x: 120, width: 200, new_name: "Order number" })).toMatch(/^Changed 1 form box: "Order number" is now 200 × 22 points, its top-left corner 120 points/);
    const changed = await ok(s, "read_form");
    expect(changed).toMatch(/"Agree": tick box on page 1, ticked; added with JuraPDF, at 266, 180/);
    expect(changed).toMatch(/"Order number": text box on page 1, "W245354"; added with JuraPDF, at 120, 100 \(200 × 22\)/);
    expect(changed).toMatch(/"Shift": set of round buttons on page 1, "Night"; choices "Day", "Night"; added with JuraPDF, at 300, 100 \(14 × 14\) and 340, 100 \(14 × 14\)/);
    expect(await ok(s, "change_form_boxes", { names: ["Shift"], width: 18 })).toBe("Changed 2 form boxes.");
    expect(await ok(s, "read_form")).toMatch(/"Shift": set of round buttons on page 1, "Night";.* at 300, 100 \(18 × 18\) and 340, 100 \(18 × 18\)/);
    expect(await bad(s, "change_form_boxes", { names: ["Shift"], new_name: "Rota" })).toMatch(/round button/);
    expect(await bad(s, "change_form_boxes", { names: ["Order number", "Signed"], x: 5 })).toMatch(/one box at a time/);
    expect(await bad(s, "change_form_boxes", { names: ["Tools"], new_name: "Signed" })).toMatch(/already a form box called "Signed"/);
    expect(await bad(s, "change_form_boxes", { names: ["Nope"], required: true })).toMatch(/These can be changed: /);
    expect(await bad(s, "change_form_boxes", { names: ["Signed"] })).toMatch(/Say what to change/);
    expect(await bad(s, "change_form_boxes", { names: ["Signed"], delete: true, required: true })).toMatch(/on its own/);
    expect(await ok(s, "change_form_boxes", { names: ["Order number"], letter_size: 12, required: true })).toBe("Changed 1 form box: \"Order number\" is now 200 × 22 points, its top-left corner 120 points from the left and 100 from the top of page 1.");
    expect(await ok(s, "read_form")).toMatch(/"Order number": text box on page 1, "W245354"; must be filled in/);
    expect(await ok(s, "change_form_boxes", { names: ["Order number"], required: true })).toMatch(/^Nothing needed changing/);
    expect(await ok(s, "change_form_boxes", { names: ["Signed"], delete: true })).toBe("Took off 1 form box.");
    expect(await ok(s, "read_form")).not.toMatch(/"Signed"/);
    // Page numbers and headers.
    expect(await ok(s, "add_headers", { bottom_middle: "Page {page} of {pages}" })).toMatch(/^Added page numbers to every page\.$/);
    expect((await words(s))[0]).toContain("Page 1 of");
    expect(await ok(s, "add_headers", { top_right: "ACME{page}", digits: 6, pages: "2-" })).toMatch(/^Added a header to /);
    expect((await words(s))[0]).not.toContain("Page 1 of");
    expect(await ok(s, "add_headers", { take_off: true })).toBe("Took off the headers and footers.");
    expect(await bad(s, "add_headers", {})).toMatch(/at least one spot/);
    // Sticky notes.
    expect(await ok(s, "read_notes")).toBe("This PDF has no notes. add_note adds one.");
    const added = await ok(s, "add_note", { page: 2, words: "Check this\nplease", x: 100, y: 50, colour: "blue" });
    const id = /its id is (\d+R)/.exec(added)?.[1];
    expect(id).toBeTruthy();
    expect(await ok(s, "read_notes")).toMatch(new RegExp(`^1 note:\\n- ${id}: page 2, 100 from the left and 50 from the top, by Claude, \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d UTC: "Check this\\\\nplease"$`));
    expect(await bad(s, "add_note", { page: 1, words: " " })).toMatch(/some text/);
    expect(await bad(s, "add_note", { page: 1, words: "x", colour: "purple" })).toMatch(/colour must be one of "yellow"/);
    expect(await ok(s, "reply_to_note", { id, words: "Done" })).toBe("Replied to the note on page 2.");
    expect(await ok(s, "read_notes")).toMatch(/\n  - reply by Claude, .+ UTC: "Done"$/);
    expect(await bad(s, "reply_to_note", { id: "1R", words: "x" })).toMatch(/no note "1R"/);
    expect(await bad(s, "delete_note", { id: "1R" })).toMatch(/no note "1R"/);
    expect(await ok(s, "delete_note", { id })).toBe("Deleted the note on page 2 and its 1 reply.");
    expect(await ok(s, "read_notes")).toMatch(/no notes/);
    expect(await ok(s, "tidy_pdf")).toMatch(/^Tidied it/);
    expect(await bad(s, "add_words", { page: 1, words: "Tick ✓" })).toMatch(/✓/);
    expect(await bad(s, "add_words", { page: 99, words: "x" })).toMatch(/page must be/);
    expect(await bad(s, "add_picture", { page: 1, picture: "missing.png" })).toMatch(/no file called/);
  });

  it("starts a new PDF, and says what's wrong in words", async () => {
    const { s } = await session();
    expect(await ok(s, "new_pdf", { name: "Notes", pages: 2, size: "Letter", landscape: true })).toBe("Started Notes.pdf: 2 blank Letter landscape pages.");
    expect(await ok(s, "describe_pdf", { words: false })).toMatch(/Pages 1-2: Letter landscape/);
    expect(await bad(s, "turn_pages", { pages: 1, direction: "sideways" })).toMatch(/direction must be one of "right", "left", "half"/);
    expect(await bad(s, "turn_pages", { pages: 3, direction: "left" })).toMatch(/no page 3/);
    expect(await bad(s, "add_blank_pages", { after: 9 })).toMatch(/after must be a number from 0 to 2/);
    expect(await bad(s, "new_pdf", { pages: 0 })).toMatch(/pages must be a number from 1 to 200/);
    expect(await bad(s, "no_such_tool")).toMatch(/no tool called/);
  });
});

describe("files", () => {
  it("saves, lists and opens — only inside its folder", async () => {
    const { s, dir } = await session({ "Report.pdf": await pdfOf("Report", 3) });
    await ok(s, "open_pdf", { filename: "Report" });
    await ok(s, "delete_pages", { pages: 2 });
    // Saving again to its own file needs no asking; another file is not replaced unasked.
    expect(await ok(s, "save_pdf")).toMatch(/Saved Report\.pdf/);
    expect((await PDFDocument.load(readFileSync(join(dir, "Report.pdf")))).getPageCount()).toBe(2);
    expect(await bad(s, "save_pdf", { filename: "../escape" })).toMatch(/plain file name/);
    expect(await bad(s, "save_pdf", { filename: "C:\\x" })).toMatch(/plain file name/);
    writeFileSync(join(dir, "other.pdf"), await pdfOf("Other", 1));
    expect(await bad(s, "save_pdf", { filename: "other" })).toMatch(/already a file/);
    await ok(s, "save_pdf", { filename: "other", overwrite: true });
    expect(await ok(s, "save_pages_as_pdf", { pages: 2, filename: "Just page 2" })).toMatch(/Saved page 2 as Just page 2\.pdf/);
    expect(await pageWords(new Uint8Array(readFileSync(join(dir, "Just page 2.pdf"))), [0])).toEqual(["Report page 3"]);
    expect(await ok(s, "split_pdf", { filename: "Part", every: 1 })).toMatch(/into 2 PDFs .*Part \(1, page 1\)\.pdf, Part \(2, page 2\)\.pdf\.$/);
    expect(await pageWords(new Uint8Array(readFileSync(join(dir, "Part (2, page 2).pdf"))), [0])).toEqual(["Report page 3"]);
    expect(await bad(s, "split_pdf", { filename: "Part", every: 1 })).toMatch(/already a file/);
    expect(await bad(s, "lock_pdf", { password: "abc" })).toMatch(/at least 4/);
    expect(await ok(s, "lock_pdf", { password: "kevin1", allow_copying: false })).toBe(`Saved a locked copy as Report (locked).pdf in ${dir}: it needs the password to open, and can be printed, but not copied from or changed.`);
    expect(new TextDecoder("latin1").decode(readFileSync(join(dir, "Report (locked).pdf")))).toMatch(/\/Encrypt/);
    expect(await ok(s, "copy_pages", { pages: 1 })).toBe("Copied page 1: the copy is page 2.");
    expect(await ok(s, "undo")).toMatch(/copied page 1/);
    expect(await ok(s, "list_pdfs")).toMatch(/- Just page 2\.pdf/);
    expect(await bad(s, "open_pdf", { filename: "missing" })).toMatch(/no file called/);
    writeFileSync(join(dir, "broken.pdf"), "not a PDF");
    expect(await bad(s, "open_pdf", { filename: "broken" })).toMatch(/doesn't look like a PDF/);
    expect(await bad(s, "bring_in_pdf", { filename: "notes.txt" })).toMatch(/should end in \.pdf/);
    try {
      symlinkSync(join(dir, "..", "outside.pdf"), join(dir, "link.pdf"));
      writeFileSync(join(dir, "..", "outside.pdf"), await pdfOf("Outside", 1));
      expect(await bad(s, "open_pdf", { filename: "link" })).toMatch(/shortcut/);
    } catch (e) {
      // (No links on this file system: nothing to check.)
      if (!(e instanceof Error) || !/EPERM|ENOSYS/.test(e.message)) throw e;
    }
    expect(readdirSync(dir).some((n) => n.endsWith(".saving"))).toBe(false);
  });

  it("can read a locked PDF but not change it", async () => {
    // A PDF with an /Encrypt entry in its trailer is treated as locked by pdf-lib.
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    const plain = Buffer.from(await doc.save({ useObjectStreams: false })).toString("latin1");
    const locked = plain.replace(/trailer\s*<</, "trailer\n<<\n/Encrypt << /Filter /Standard /V 1 /R 2 /O (x) /U (x) /P -4 >>");
    expect(locked).not.toBe(plain);
    const { s } = await session({ "Locked.pdf": Buffer.from(locked, "latin1") });
    const opened = await callTool(s, "open_pdf", { filename: "Locked" });
    if (opened.isError) {
      expect(textOf(opened)).toMatch(/locked|password|read/i);
      return;
    }
    expect(textOf(opened)).toMatch(/locked against changes/);
    expect(await bad(s, "turn_pages", { pages: 1, direction: "left" })).toMatch(/locked against changes/);
  });

  it("takes back a cancelled call", async () => {
    const { s } = await session({ "Report.pdf": await pdfOf("Report", 2) });
    await ok(s, "open_pdf", { filename: "Report" });
    const before = s.doc;
    const stop = new AbortController();
    stop.abort();
    const r = await callTool(s, "delete_pages", { pages: 1 }, stop.signal);
    expect(r.isError).toBe(true);
    expect(textOf(r)).toMatch(/Cancelled/);
    expect(s.doc).toBe(before);
  });
});

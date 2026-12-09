/**
 * The tools Claude has for working on PDFs with JuraPDF: each one checks what
 * it's given (plain-English messages when something's wrong), changes the
 * session's PDF with the app's own code (src/pdf/pages.ts, src/pdf/watermark.ts),
 * and says what it did. While a JuraPDF tab is connected (Live with Claude) the
 * same tools work on the PDF open there (src/mcp/live.ts).
 */
import { jpgOrientation, swapsSides } from "../model/exif";
import { PDFDocument } from "pdf-lib";

import { pagesLabel, partName, splitAt, splitEvery } from "../model/pages";
import { allowedText, lockedName, passwordProblem } from "../model/lock";
import { lockPdf } from "../pdf/lock";
import { paperChangeLabel, type PaperFit, type PaperTurn } from "../model/paperSize";
import { MOST_NEW_PAGES, newPageSize, newPdfLabel, PAPER_NAMES, type PaperSize } from "../model/newPdf";
import { looksLikePdf, paperName, PDF_EXTENSION, sizeLabel } from "../model/pdfFile";
import { parsePageRange } from "../model/printMark";
import { PACK_FONTS } from "../model/fontPack";
import { linkTarget, targetLabel } from "../model/links";
import { cleanDetails, DETAIL_FIELDS } from "../model/details";
import { readDetails, writeDetails } from "../pdf/details";
import { addLink, LinkProblem, removeLinksIn } from "../pdf/links";
import { DEFAULT_WATERMARK, FONT_NAMES, PLACEMENT_NAMES, type FontChoice, type Placement, type WatermarkSettings } from "../model/watermark";
import { addBlankPage, blankPdf, deletePages, duplicatePages, extractPages, splitPdf, insertPdf, PageProblem, reorderPages, resizePages, trimPages, turnPages, untrimPages } from "../pdf/pages";
import { marginsLabel, trims } from "../model/trim";
import { addWatermark, LockedPdf, WatermarkProblem, type WatermarkPicture } from "../pdf/watermark";
import { additionLabel, canFill, choicesOf, FIELD_SIZE, cleanSize, DEFAULT_WORDS, linesOf, SHAPE_NAMES, SHAPE_STYLE, startingPictureSize, type ShapeKind } from "../model/additions";
import { answerFor, answerLabel, DATE_FORMATS, FORM_KIND_NAMES, type Answer, type FormBoxKind, type FormValue } from "../model/forms";
import { fillForm, formFields, FormProblem } from "../pdf/forms";
import { DEFAULT_HEADERS, dateText, hasWords, headersLabel, type HeaderSettings } from "../model/headers";
import { addHeaders, HeaderProblem, removeHeaders } from "../pdf/headers";
import { inReadingOrder, NOTE_COLOURS, NOTE_SIZE, readPdfDate } from "../model/notes";
import { addNote, listNotes, NoteProblem, removeNote, replyToNote } from "../pdf/notes";
import { squeeze } from "../pdf/compress";
import { countLabel, HIDDEN_KINDS, removedLabel, type HiddenCounts, type HiddenKind } from "../model/sanitize";
import { hiddenIn, removeHidden } from "../pdf/sanitize";
import { AddProblem, addItems, addPicture, addShape, addWords, changeItems, pictureType } from "../pdf/additions";
import { keptIn } from "../pdf/items";
import { changedBoxes, formBoxesIn, formChangeLabel, sameBox, takesSize, type FormBoxChange, type FormBoxRef } from "../model/formBoxes";
import { arePlain, cleanRanges, labelsFor, MOST_START, rangeText, type LabelRange } from "../model/pageLabels";
import { readPageLabels, setPageLabels } from "../pdf/pageLabels";
import { frontsAndBacks, moveTo, reversedOrder, sameOrder } from "../model/pages";
import { InputError, bool, noExtras, num, object, oneOf, text } from "./args";
import { bitDetails, isLocked, pageBits, pageBoxes, pageFacts, pageWords } from "./reading";
import { changedWords, hiddenBits, planReplace, replaceLabel } from "../model/replace";
import { lettersBox, markFrom, marksLabel, type Mark } from "../model/redact";
import { findOnPage, foldQuery, pageWords as searchWords } from "../model/search";
import { MOST_MARKS } from "../live/protocol";
import { attachmentsCount, extensionOf, kindOf, safeFileName } from "../model/attachments";
import { addAttachment, attachmentBytes, listAttachments, removeAttachment } from "../pdf/attachments";
import { changesBetween, changesText, wordsIn, type WordAt } from "../model/compare";
import { Cancelled, type PdfDoc, type Session } from "./session";
import { checkFree, fileNameFor, needFolder, say, writeOut, type ToolDef, type ToolResult } from "./toolKit";

export type { ToolDef, ToolResult } from "./toolKit";

/** How PDFs are described to the tools: sent to Claude with the server's instructions, and by the format_guide tool. */
export const FORMAT_GUIDE = `How JuraPDF works with PDFs:
- You work on one PDF at a time. Live with Claude (live_status): when the user's JuraPDF tab is connected, that's the PDF open there, and each change shows there at once as one step in its Undo list. Otherwise open one from the JuraPDF folder (list_pdfs, open_pdf), or start one (new_pdf), and save_pdf when done.
- Pages are numbered from 1, as the user sees them. "pages" takes a number, a list of numbers, or text like "1-3, 5", "4-" (4 to the end), "all", "odd", "even" or "last".
- Sizes are paper names (A4, Letter…) or millimetres; "landscape" means wider than tall. A page's "turn" is how it has been rotated to show (0, 90, 180 or 270 degrees clockwise).
- describe_pdf gives the pages and a taste of their words; read_words gives the words of chosen pages (scanned pages, being pictures, have none); compare_pdfs lists the words that differ from another PDF in the folder (an older version, say).
- Changes: add_watermark (words or a PNG/JPG picture from the folder, saved into the pages), replace_words (find words and put others in their place), add_words and add_picture (writing or a PNG/JPG picture such as a signature on one page, placed in points from its top-left corner as it shows; describe_pdf gives the page sizes), pdf_details (the title, author, subject and keywords readers show), remove_hidden_info (details, notes, attached files, form answers, scripts, bookmarks: before sending a PDF to someone), add_link (part of a page that goes to another page or a web address when clicked), add_shape (a see-through highlight over words, or a box, oval, line or arrow to point something out, or a revision cloud round a change on a drawing, a box, oval or cloud filled in if wanted; read_words gives where words are), add_form_box (a text box, tick box, drop-down list, list box, set of round buttons, date box or signature box that whoever opens the PDF can fill in, e.g. to make a printed form fillable), change_form_boxes (move, size, line up, space out, rename or take off ones added with JuraPDF), fill_form (fill in the PDF's form boxes; read_form lists them with what's in them), add_headers (page numbers, Bates numbers or words along the top and bottom of pages), number_pages (how readers number the pages, e.g. i, ii, iii then 1, 2, 3; nothing printed), add_note (a sticky note, a comment pinned to a page; read_notes lists the notes and their replies, reply_to_note answers one, delete_note takes one off), tidy_pdf (a little smaller, looking the same), turn_pages, trim_pages (crop the edges off pages; whole_pages brings them back), change_paper_size (make pages A4, Letter, etc., what is on them shrunk or enlarged to fit), delete_pages (one page must stay), move_pages, reorder_pages (reverse the order, or put double-sided scans' fronts and backs together), add_blank_pages, bring_in_pdf (all the pages of another PDF from the folder: this is how to join PDFs), save_pages_as_pdf (some pages as a new PDF in the folder), lock_pdf (a copy that needs a password to open, saved in the folder), split_pdf (into several PDFs, every so many pages or at chosen pages), copy_pages, attached_files and attach_file (files carried inside the PDF), mark_for_black_out (live only: marks words or boxes in the user's JuraPDF tab for them to check and black out for good themselves). undo takes back your last change.
- Locked PDFs (with a password or protected against changes) can be read but not changed.
- Fonts: the 14 built into every PDF reader (Helvetica, TimesRoman, Courier… with Bold/Oblique/Italic), or the font pack's, named pack:<File>-<Style> (e.g. pack:Lato-Regular, pack:CrimsonText-Italic, pack:Kalam-Bold, pack:GreatVibes-Regular for handwriting); the tools' font lists name them all.
- Talk to the user in plain words: "pages", "words", "picture", "see-through" — not PDF jargon.`;

/** Every font the tools take: the 14 built into every reader, then the font pack's (carried in the PDF). */
const FONT_CHOICES = [...Object.keys(FONT_NAMES), ...PACK_FONTS.map((f) => f.id)] as FontChoice[];
const fontSchema = (fallback: string) => ({
  type: "string",
  enum: FONT_CHOICES,
  description: `${fallback} if left out. The pack: fonts (e.g. pack:Lato-Bold, handwriting pack:GreatVibes-Regular) are carried in the PDF, so they look the same everywhere.`,
});

const COLOURS: Record<string, string> = { red: "#d1373a", grey: "#808080", gray: "#808080", blue: "#1f5fbf", black: "#000000", green: "#2e8b3a", orange: "#e07b00" };
const MOST_WORDS = 60_000;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "line up 3 form boxes" → "lined up 3 form boxes", for the undo list. */
const pastTense = (label: string) =>
  label.replace(/^(line up|make|set|fit|space out|change)/, (w) => ({ "line up": "lined up", make: "made", set: "set", fit: "fitted", "space out": "spaced out", change: "changed" })[w] ?? w);

/** Where a JuraPDF form box sits, for read_form (change_form_boxes can change those). */
function whereBoxes(boxes: readonly FormBoxRef[]): string {
  if (!boxes.length) return "";
  const at = boxes.map((b) => `${Math.round(b.item.x)}, ${Math.round(b.item.y)} (${Math.round(b.item.width)} × ${Math.round(b.item.height)})`);
  return `added with JuraPDF, at ${at.join(" and ")}`;
}

/** The one group change change_form_boxes was asked for, for its undo label. */
function changeFor(key: string, a: Record<string, unknown>): FormBoxChange {
  if (key === "required") return { kind: "required", on: a.required === true };
  if (key === "letter_size") return { kind: "size", size: Number(a.letter_size) };
  if (key === "same_size") return { kind: "sameSize", which: a.same_size as "both" };
  if (key === "space_out") return { kind: "spread", way: a.space_out as "across" };
  return { kind: "lineUp", edge: a.line_up as "left" };
}

function liveLine(s: Session): string {
  return s.live ? s.live.status().text : "Live: not available in this copy of the extension. save_pdf saves the PDF in the JuraPDF folder to open in JuraPDF.";
}

/** The PDF being worked on, or a kind message saying how to get one. */
function needDoc(s: Session): PdfDoc {
  if (s.doc) return s.doc;
  throw new InputError(
    s.live?.connected
      ? "JuraPDF is connected but has no PDF open. Ask the user to open one there."
      : "No PDF is open yet. Use open_pdf (list_pdfs shows the PDFs in the JuraPDF folder) or new_pdf, or ask the user to connect their JuraPDF tab (live_status says how).",
  );
}

/** Page numbers Claude gave (from 1) as page indexes (from 0), in order, no repeats. */
export function pagesOf(v: unknown, count: number, where: string): number[] {
  if (v === undefined || v === null || v === "") throw new InputError(`${where} is missing: give page numbers, e.g. 2, [1, 3] or "1-3, 5".`);
  let words: string;
  if (typeof v === "number") words = String(v);
  else if (Array.isArray(v)) {
    words = v
      .map((p) => {
        if (typeof p === "number" && Number.isInteger(p)) return String(p);
        if (typeof p === "string" && p.trim()) return p.trim();
        throw new InputError(`${where}: ${JSON.stringify(p)} isn't a page number.`);
      })
      .join(", ");
  } else if (typeof v === "string") words = v;
  else throw new InputError(`${where} should be page numbers, e.g. 2, [1, 3] or "1-3, 5".`);
  const all = Array.from({ length: count }, (_, i) => i);
  const t = words.trim().toLowerCase();
  if (t === "all") return all;
  if (t === "odd") return all.filter((i) => i % 2 === 0);
  if (t === "even") {
    if (count < 2) throw new InputError("This PDF has only one page, so there are no even pages.");
    return all.filter((i) => i % 2 === 1);
  }
  const r = parsePageRange(t.replace(/\blast\b/g, String(count)), count);
  if ("error" in r) throw new InputError(`${where}: ${r.error}`);
  if (!r.pages.length) throw new InputError(`${where}: no pages given.`);
  return r.pages.map((p) => p - 1);
}

/** A page number (from 1) something goes after: 0 = the start, "end" = after the last. */
function placeOf(v: unknown, count: number, where: string): number {
  if (typeof v === "string") {
    const t = v.trim().toLowerCase();
    if (t === "start" || t === "beginning") return 0;
    if (t === "end" || t === "last") return count;
  }
  return num(v, where, { min: 0, max: count, integer: true });
}

/** Where moved pages go: just before page N (from 1; count + 1 = the end), "start" or "end". As an index, count = the end. */
function beforeOf(v: unknown, count: number): number {
  if (typeof v === "string") {
    const t = v.trim().toLowerCase();
    if (t === "start" || t === "beginning") return 0;
    if (t === "end" || t === "last") return count;
  }
  return num(v, "before", { min: 1, max: count + 1, integer: true }) - 1;
}

/** A colour by name or "#rrggbb". */
function colourOf(v: unknown): string {
  if (v === undefined || v === null) return DEFAULT_WATERMARK.colour;
  if (typeof v === "string") {
    const t = v.trim().toLowerCase();
    if (COLOURS[t]) return COLOURS[t];
    if (/^#[0-9a-f]{6}$/.test(t)) return t;
    if (/^[0-9a-f]{6}$/.test(t)) return `#${t}`;
  }
  throw new InputError(`colour: give ${Object.keys(COLOURS).filter((c) => c !== "gray").join(", ")}, or a colour like "#336699" (got ${JSON.stringify(v)}).`);
}

/** A PNG or JPG picture from the folder. */
function readPicture(folder: ReturnType<typeof needFolder>, path: string): WatermarkPicture {
  const bytes = folder.read(path);
  const name = path.split(/[\\/]/).pop() ?? "picture";
  const type = pictureType(bytes);
  if (!type) throw new InputError(`${name} isn't a PNG or JPG picture inside.`);
  return { bytes, type, name };
}

/** A picture's size in pixels, read from its file. */
function pixelSize(bytes: Uint8Array, type: "png" | "jpg"): { w: number; h: number } {
  if (type === "png") {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { w: v.getUint32(16), h: v.getUint32(20) };
  }
  // JPG: the first "start of frame" block holds the size.
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = bytes[i + 1];
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const h = (bytes[i + 5] << 8) | bytes[i + 6];
      const w = (bytes[i + 7] << 8) | bytes[i + 8];
      // A phone photo saved on its side shows (and is put in) the other way round.
      return swapsSides(jpgOrientation(bytes)) ? { w: h, h: w } : { w, h };
    }
    i += 2 + len;
  }
  return { w: 100, h: 100 };
}

/** Words for a change of the PDF, for Claude and the user's Undo list. */
async function describeDoc(doc: PdfDoc, opts: { words?: boolean } = {}): Promise<string> {
  const facts = await pageFacts(doc.bytes);
  const locked = await isLocked(doc.bytes);
  const lines = [`${doc.name}: ${plural(facts.length, "page")}, ${sizeLabel(doc.bytes.length)}.${locked ? " It's locked against changes (it can be read, not changed)." : ""}`];
  // Runs of pages the same size and turn, so a long PDF stays short to read.
  let from = 0;
  for (let i = 1; i <= facts.length; i++) {
    const a = facts[from];
    const b = facts[i];
    if (b && paperName(a.width, a.height) === paperName(b.width, b.height) && a.turn === b.turn) continue;
    const which = i - from === 1 ? `Page ${from + 1}` : `Pages ${from + 1}-${i}`;
    lines.push(`- ${which}: ${paperName(a.width, a.height)}${a.width > a.height ? "" : " (portrait)"}${a.turn ? `, turned ${a.turn}°` : ""}`);
    from = i;
  }
  const ranges = await readPageLabels(doc.bytes);
  const labels = labelsFor(ranges, facts.length);
  if (!arePlain(labels)) lines.push(`- Its pages are numbered ${labels.slice(0, 4).map((l) => JSON.stringify(l)).join(", ")}${facts.length > 4 ? " …" : ""} in readers (number_pages); page numbers in these tools still count from 1 at the first page.`);
  const attached = await listAttachments(doc.bytes);
  if (attached.length) lines.push(`- It carries ${attachmentsCount(attached.length)}: ${attached.map((f) => f.key).join(", ")} (attached_files).`);
  if (opts.words) {
    const shown = Math.min(facts.length, 30);
    const words = await pageWords(doc.bytes, Array.from({ length: shown }, (_, i) => i));
    lines.push("", "The start of each page's words:");
    words.forEach((w, i) => lines.push(`- Page ${i + 1}: ${w ? `${w.replace(/\n/g, " / ").slice(0, 160)}${w.length > 160 ? "…" : ""}` : "(no words — blank, or a scanned picture)"}`));
    if (facts.length > shown) lines.push(`(read_words gives the rest: pages ${shown + 1}-${facts.length}.)`);
  }
  return lines.join("\n");
}

/** Run a page change from src/pdf, turning its problems into messages for Claude. */
async function change(s: Session, run: (bytes: Uint8Array<ArrayBuffer>) => Promise<Uint8Array<ArrayBuffer>>, label: string): Promise<PdfDoc> {
  const doc = needDoc(s);
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = await run(doc.bytes);
  } catch (e) {
    if (e instanceof LockedPdf) throw new InputError("This PDF is locked against changes (it has a password or is protected), so it can't be changed. It can still be read.");
    if (e instanceof PageProblem || e instanceof WatermarkProblem || e instanceof AddProblem || e instanceof FormProblem || e instanceof HeaderProblem || e instanceof NoteProblem || e instanceof LinkProblem) throw new InputError(e.message);
    throw e;
  }
  s.throwIfCancelled();
  s.commit(bytes, label);
  return s.doc!;
}

/** Read a PDF from the folder (for open_pdf and bring_in_pdf). */
function readPdfFile(s: Session, filename: unknown): { name: string; bytes: Uint8Array<ArrayBuffer> } {
  const folder = needFolder(s);
  const path = folder.pathFor(text(filename, "filename"), [PDF_EXTENSION], "PDF");
  const bytes = folder.read(path);
  const name = path.split(/[\\/]/).pop() ?? "Document.pdf";
  if (!looksLikePdf(bytes)) throw new InputError(`${name} doesn't look like a PDF inside. It may be damaged.`);
  return { name, bytes };
}

const PAGES = { description: 'Page numbers from 1: a number, a list, or text like "1-3, 5", "all", "odd", "even", "last".' };

export const TOOLS: ToolDef[] = [
  {
    name: "format_guide",
    title: "How JuraPDF works",
    description: "Read this first: how PDFs and pages are described to the other tools.",
    inputSchema: { type: "object", properties: {} },
    readOnly: true,
    run: () => say(FORMAT_GUIDE),
  },
  {
    name: "live_status",
    title: "Is JuraPDF connected live?",
    description: "Says whether the user's open JuraPDF tab is connected (Live with Claude), so changes show there as you make them — and how to connect if not.",
    inputSchema: { type: "object", properties: {} },
    readOnly: true,
    run: (s) => say(liveLine(s)),
  },
  {
    name: "describe_pdf",
    title: "Look at the PDF",
    description: "The PDF being worked on: its pages, their paper sizes and turns, and (unless \"words\": false) the start of each page's words.",
    inputSchema: { type: "object", properties: { words: { type: "boolean", description: "Include the start of each page's words (true if left out)." } } },
    readOnly: true,
    async run(s, a) {
      noExtras(a, ["words"], "describe_pdf");
      const doc = needDoc(s);
      return say(await describeDoc(doc, { words: bool(a.words, "words", true) }), s.live?.connected ? null : s.file ? `File: ${s.file}` : "Not saved to a file yet.", liveLine(s));
    },
  },
  {
    name: "read_words",
    title: "Read the words",
    description: "All the words on the chosen pages, page by page (scanned pages are pictures and have none).",
    inputSchema: { type: "object", properties: { pages: PAGES }, required: ["pages"] },
    readOnly: true,
    async run(s, a) {
      noExtras(a, ["pages"], "read_words");
      const doc = needDoc(s);
      const count = (await pageFacts(doc.bytes)).length;
      const pages = pagesOf(a.pages, count, "pages");
      const words = await pageWords(doc.bytes, pages);
      const out: string[] = [];
      let used = 0;
      for (let k = 0; k < pages.length; k++) {
        const block = `--- Page ${pages[k] + 1} ---\n${words[k] || "(no words — blank, or a scanned picture)"}`;
        if (used + block.length > MOST_WORDS) {
          out.push(`(That's as much as fits in one reply: ask for pages ${pages[k] + 1}-${pages[pages.length - 1] + 1} next.)`);
          break;
        }
        out.push(block);
        used += block.length;
      }
      return say(...out);
    },
  },
  {
    name: "add_headers",
    title: "Add headers, footers or page numbers",
    description:
      "Put words or page numbers along the top and bottom of pages, at the left, middle or right. In the words, {page} is the page's number, {pages} the last number, {date} today's date and {file} the file's name: e.g. bottom_middle \"Page {page} of {pages}\", or Bates numbers with bottom_right \"ABC{page}\" and digits 6. Adding them again replaces the ones added before; take_off: true takes them off.",
    inputSchema: {
      type: "object",
      properties: {
        top_left: { type: "string" },
        top_middle: { type: "string" },
        top_right: { type: "string" },
        bottom_left: { type: "string" },
        bottom_middle: { type: "string" },
        bottom_right: { type: "string" },
        font: fontSchema("Helvetica"),
        size: { type: "number", description: "Letter size in points (10 if left out)." },
        colour: { type: "string", description: `${Object.keys(COLOURS).filter((c) => c !== "gray").join(", ")} or "#rrggbb" (dark grey if left out).` },
        margin: { type: "number", description: "Points from the page's edges (28, about 1 cm, if left out)." },
        pages: { type: "string", description: "Which pages, e.g. \"2-\" to leave out a cover page (all if left out)." },
        start_at: { type: "number", description: "The number the first of those pages gets (1 if left out)." },
        digits: { type: "number", description: "Make numbers at least this many digits long with zeros in front, e.g. 6 for 000001 (0 if left out)." },
        take_off: { type: "boolean", description: "Take off the headers and footers added before instead." },
      },
    },
    async run(s, a) {
      const slots = { top_left: "topLeft", top_middle: "topCentre", top_right: "topRight", bottom_left: "bottomLeft", bottom_middle: "bottomCentre", bottom_right: "bottomRight" } as const;
      noExtras(a, [...Object.keys(slots), "font", "size", "colour", "color", "margin", "pages", "start_at", "digits", "take_off"], "add_headers");
      const doc = needDoc(s);
      if (bool(a.take_off, "take_off")) {
        await change(s, (bytes) => removeHeaders(bytes), "took off headers and footers");
        return say("Took off the headers and footers.");
      }
      const t = Object.fromEntries(Object.entries(slots).map(([k, slot]) => [slot, a[k] === undefined ? "" : text(a[k], k, "")])) as HeaderSettings["text"];
      const count = (await pageFacts(doc.bytes)).length;
      const settings: HeaderSettings = {
        ...DEFAULT_HEADERS,
        text: t,
        font: oneOf(a.font, FONT_CHOICES, "font", DEFAULT_HEADERS.font),
        size: num(a.size, "size", { min: 4, max: 72, fallback: DEFAULT_HEADERS.size }),
        colour: a.colour === undefined && a.color === undefined ? DEFAULT_HEADERS.colour : colourOf(a.colour ?? a.color),
        margin: num(a.margin, "margin", { min: 0, max: 200, fallback: DEFAULT_HEADERS.margin }),
        pages: a.pages === undefined ? "all" : "range",
        range: a.pages === undefined ? "" : pagesOf(a.pages, count, "pages").map((p) => p + 1).join(", "),
        startAt: num(a.start_at, "start_at", { min: 0, max: 9_999_999, integer: true, fallback: 1 }),
        digits: num(a.digits, "digits", { min: 0, max: 12, integer: true, fallback: 0 }),
      };
      if (!hasWords(settings)) throw new InputError("Give the words for at least one spot, e.g. bottom_middle: \"Page {page} of {pages}\".");
      let pages: number[] = [];
      await change(
        s,
        async (bytes) => {
          const out = await addHeaders(bytes, settings, doc.name, dateText(new Date(), "en-GB"));
          pages = out.pages;
          return out.bytes;
        },
        `added ${headersLabel(settings)}`,
      );
      return say(`Added ${headersLabel(settings)} to ${pages.length === count ? "every page" : pagesLabel(pages.map((p) => p - 1))}.`);
    },
  },
  {
    name: "read_form",
    title: "Read the form",
    description: "The PDF's form boxes (any PDF's, not only ones added with add_form_box): each one's name, kind, what's in it now, its choices and its pages, and for ones added with JuraPDF where they sit (left, top, then width × height, in points from the page's top-left; change_form_boxes changes those). fill_form fills them in.",
    inputSchema: { type: "object", properties: {} },
    readOnly: true,
    async run(s, a) {
      noExtras(a, [], "read_form");
      const doc = needDoc(s);
      const fields = await formFields(doc.bytes);
      if (!fields.length) return say("This PDF has no form boxes to fill in. add_form_box adds some.");
      const ours = formBoxesIn(await keptIn(doc.bytes));
      const shown = (v: FormValue) => (typeof v === "boolean" ? (v ? "ticked" : "not ticked") : Array.isArray(v) ? (v.length ? v.map((x) => JSON.stringify(x)).join(", ") : "nothing picked") : v === "" ? "empty" : JSON.stringify(v));
      return say(
        `${plural(fields.length, "form box", "form boxes")}:`,
        ...fields.map((f) => {
          const where = f.pages.length ? ` on ${pagesLabel(f.pages)}` : "";
          const bits = [
            `- ${JSON.stringify(f.name)}: ${f.dateFormat ? `date box (dates written ${f.dateFormat})` : FORM_KIND_NAMES[f.kind]}${f.multiline ? " (several lines)" : ""}${where}, ${shown(f.value)}`,
            f.options?.length ? `choices ${f.options.map((o) => JSON.stringify(o)).join(", ")}` : "",
            f.readOnly ? "can't be changed" : "",
            f.required ? "must be filled in" : "",
            whereBoxes(ours.filter((b) => b.item.name === f.name)),
          ];
          return bits.filter(Boolean).join("; ");
        }),
      );
    },
  },
  {
    name: "fill_form",
    title: "Fill in the form",
    description:
      "Fill in the PDF's form boxes by name (read_form lists them): words for a text box (\"\" empties it), true or false for a tick box, one of the choices for round buttons and drop-down lists, a list of choices for a list where several can be picked. All the answers are one change.",
    inputSchema: {
      type: "object",
      properties: {
        answers: {
          type: "object",
          description: "Each box's name and its answer, e.g. {\"Work order\": \"W245354\", \"Agree\": true, \"Shift\": \"Night\"}.",
          additionalProperties: { anyOf: [{ type: "string" }, { type: "boolean" }, { type: "number" }, { type: "array", items: { type: "string" } }] },
        },
      },
      required: ["answers"],
    },
    async run(s, a) {
      noExtras(a, ["answers"], "fill_form");
      const doc = needDoc(s);
      const given = object(a.answers, "answers");
      const names = Object.keys(given);
      if (!names.length) throw new InputError("answers is empty: give each box's name and what to put in it.");
      const fields = await formFields(doc.bytes);
      if (!fields.length) throw new InputError("This PDF has no form boxes to fill in. add_form_box adds some.");
      const answers: Answer[] = names.map((name) => {
        const field = fields.find((f) => f.name === name) ?? fields.find((f) => f.name.toLowerCase() === name.toLowerCase());
        if (!field) throw new InputError(`There's no form box called ${JSON.stringify(name)}. read_form lists them: ${fields.map((f) => JSON.stringify(f.name)).join(", ")}.`);
        const r = answerFor(field, given[name]);
        if ("problem" in r) throw new InputError(r.problem);
        return { name: field.name, value: r.value };
      });
      const label = answers.length === 1 ? answerLabel(fields.find((f) => f.name === answers[0].name)!.kind as FormBoxKind, answers[0].name, answers[0].value) : `fill in ${plural(answers.length, "form box", "form boxes")}`;
      await change(s, (bytes) => fillForm(bytes, answers), label.replace(/^fill in/, "filled in").replace(/^pick/, "picked").replace(/^tick/, "ticked").replace(/^untick/, "unticked").replace(/^clear/, "cleared"));
      return say(`Filled in ${plural(answers.length, "form box", "form boxes")}.`);
    },
  },
  {
    name: "read_notes",
    title: "Read the notes",
    description: "The sticky notes (comments) on the PDF's pages, from any reader (Acrobat, Preview, JuraPDF…): each one's id, page, place, who wrote it and when, its words and any replies.",
    inputSchema: { type: "object", properties: {} },
    readOnly: true,
    async run(s, a) {
      noExtras(a, [], "read_notes");
      const doc = needDoc(s);
      const notes = inReadingOrder(listNotes(await PDFDocument.load(doc.bytes, { updateMetadata: false, ignoreEncryption: true })));
      if (!notes.length) return say("This PDF has no notes. add_note adds one.");
      const when = (w: string) => readPdfDate(w)?.toISOString().slice(0, 16).replace("T", " ") ?? "";
      const by = (author: string, w: string) => [author && `by ${author}`, when(w) && `${when(w)} UTC`].filter(Boolean).join(", ");
      return say(
        `${plural(notes.length, "note")}:`,
        ...notes.flatMap((n) => [
          `- ${n.id}: page ${n.page + 1}, ${Math.round(n.x)} from the left and ${Math.round(n.y)} from the top${by(n.author, n.when) ? `, ${by(n.author, n.when)}` : ""}: ${JSON.stringify(n.text)}`,
          ...n.replies.map((r) => `  - reply${by(r.author, r.when) ? ` ${by(r.author, r.when)}` : ""}: ${JSON.stringify(r.text)}`),
        ]),
      );
    },
  },
  {
    name: "add_note",
    title: "Add a sticky note",
    description:
      "Pin a sticky note (a comment) to one page: a small note icon that opens to show the words, in JuraPDF, Acrobat, Preview and other readers. It doesn't change what the page shows when printed plainly. Place it in points from the page's top-left corner as it shows, e.g. next to what it's about (read_words gives where words are).",
    inputSchema: {
      type: "object",
      properties: {
        page: { type: "number", description: "The page, from 1." },
        words: { type: "string", description: "What the note says (several lines are fine)." },
        x: { type: "number", description: "Points from the page's left edge to the note's icon (36 if left out)." },
        y: { type: "number", description: "Points from the page's top edge to the note's icon (36 if left out)." },
        author: { type: "string", description: "Whose note it is, shown with it (\"Claude\" if left out)." },
        colour: { type: "string", enum: NOTE_COLOURS.map((c) => c.name.toLowerCase()), description: "yellow if left out." },
      },
      required: ["page", "words"],
    },
    async run(s, a) {
      noExtras(a, ["page", "words", "x", "y", "author", "colour", "color"], "add_note");
      const doc = needDoc(s);
      const facts = await pageFacts(doc.bytes);
      const page = num(a.page, "page", { min: 1, max: facts.length, integer: true }) - 1;
      const { width, height } = facts[page];
      const words = text(a.words, "words");
      const x = num(a.x, "x", { min: 0, max: width, fallback: 36 });
      const y = num(a.y, "y", { min: 0, max: height, fallback: 36 });
      const author = a.author === undefined ? "Claude" : text(a.author, "author");
      const colour = oneOf(a.colour ?? a.color, NOTE_COLOURS.map((c) => c.name.toLowerCase()), "colour", "yellow");
      const rgb = NOTE_COLOURS.find((c) => c.name.toLowerCase() === colour)!.rgb;
      let id = "";
      await change(
        s,
        async (bytes) => {
          const out = await addNote(bytes, { page, x: Math.min(x, width - NOTE_SIZE), y: Math.min(y, height - NOTE_SIZE), text: words, author, colour: rgb });
          id = out.id;
          return out.bytes;
        },
        `added a note on page ${page + 1}`,
      );
      return say(`Added a note on page ${page + 1} (its id is ${id}).`);
    },
  },
  {
    name: "reply_to_note",
    title: "Reply to a sticky note",
    description: "Write a reply under a sticky note, by the note's id from read_notes. Replies show as a conversation under the note in JuraPDF, Acrobat and other readers.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "The note's id, e.g. \"12R\" (read_notes lists them)." },
        words: { type: "string", description: "The reply." },
        author: { type: "string", description: "Whose reply it is (\"Claude\" if left out)." },
      },
      required: ["id", "words"],
    },
    async run(s, a) {
      noExtras(a, ["id", "words", "author"], "reply_to_note");
      const doc = needDoc(s);
      const id = text(a.id, "id").trim();
      const words = text(a.words, "words");
      const author = a.author === undefined ? "Claude" : text(a.author, "author");
      const notes = listNotes(await PDFDocument.load(doc.bytes, { updateMetadata: false, ignoreEncryption: true }));
      const note = notes.find((n) => n.id === id);
      if (!note) throw new InputError(notes.length ? `There's no note ${JSON.stringify(id)}. read_notes lists them: ${notes.map((n) => n.id).join(", ")}.` : "This PDF has no notes.");
      await change(s, async (bytes) => (await replyToNote(bytes, id, { text: words, author })).bytes, `replied to the note on page ${note.page + 1}`);
      return say(`Replied to the note on page ${note.page + 1}.`);
    },
  },
  {
    name: "delete_note",
    title: "Delete a sticky note",
    description: "Take a sticky note (and its replies) off the PDF, by its id from read_notes.",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "The note's id, e.g. \"12R\" (read_notes lists them)." } }, required: ["id"] },
    async run(s, a) {
      noExtras(a, ["id"], "delete_note");
      const doc = needDoc(s);
      const id = text(a.id, "id").trim();
      const notes = listNotes(await PDFDocument.load(doc.bytes, { updateMetadata: false, ignoreEncryption: true }));
      const note = notes.find((n) => n.id === id);
      if (!note) throw new InputError(notes.length ? `There's no note ${JSON.stringify(id)}. read_notes lists them: ${notes.map((n) => n.id).join(", ")}.` : "This PDF has no notes.");
      await change(s, (bytes) => removeNote(bytes, id), `deleted the note on page ${note.page + 1}`);
      return say(`Deleted the note on page ${note.page + 1}${note.replies.length ? ` and its ${plural(note.replies.length, "reply", "replies")}` : ""}.`);
    },
  },
  {
    name: "tidy_pdf",
    title: "Tidy the PDF to make it smaller",
    description:
      "Make the PDF a little smaller without changing how it looks: drops parts left over from earlier changes that nothing uses any more and packs the rest together. Shrinking its pictures (usually the big saving) needs the JuraPDF app: the user can click \"Make smaller\" there.",
    inputSchema: { type: "object", properties: {} },
    async run(s, a) {
      noExtras(a, [], "tidy_pdf");
      const before = needDoc(s).bytes.length;
      const after = await change(s, async (bytes) => (await squeeze(bytes, "medium")).bytes, "tidied the PDF");
      const saved = before - after.bytes.length;
      return say(
        saved > 0 ? `Tidied it: ${sizeLabel(before)} → ${sizeLabel(after.bytes.length)}.` : `Tidied it, but it was already tidy (${sizeLabel(after.bytes.length)}).`,
        "For a much smaller file, the user can click \"Make smaller\" in JuraPDF, which also shrinks big pictures.",
      );
    },
  },
  {
    name: "list_pdfs",
    title: "List the PDFs in the folder",
    description: "The PDFs in the JuraPDF folder (and PNG/JPG pictures there, which add_watermark can use).",
    inputSchema: { type: "object", properties: {} },
    readOnly: true,
    run(s) {
      const folder = needFolder(s);
      const pdfs = folder.list([PDF_EXTENSION]);
      const pictures = folder.list([".png", ".jpg", ".jpeg"]);
      return say(
        pdfs.length ? `PDFs in ${folder.root}:` : `There are no PDFs in ${folder.root} yet. The user can put PDFs there for you to open.`,
        ...pdfs.map((f) => `- ${f.name} (${sizeLabel(f.bytes)}, ${f.modified.toISOString().slice(0, 10)})`),
        pictures.length > 0 && "Pictures (for add_picture and add_watermark):",
        ...pictures.map((f) => `- ${f.name}`),
      );
    },
  },
  {
    name: "open_pdf",
    title: "Open a PDF from the folder",
    description: "Open a PDF from the JuraPDF folder to work on. When JuraPDF is connected live, it opens there too, in place of the user's PDF (they can Undo that).",
    inputSchema: { type: "object", properties: { filename: { type: "string" } }, required: ["filename"] },
    destructive: true,
    async run(s, a) {
      noExtras(a, ["filename"], "open_pdf");
      const doc = readPdfFile(s, a.filename);
      const facts = await pageFacts(doc.bytes).catch((e: Error) => {
        throw new InputError(`${doc.name}: ${e.message}`);
      });
      if (!facts.length) throw new InputError(`${doc.name} has no pages.`);
      s.reset(doc, doc.name);
      s.label = `opened ${doc.name}`;
      return say(`Opened ${doc.name}.`, await describeDoc(doc, { words: true }));
    },
  },
  {
    name: "new_pdf",
    title: "Start a new PDF",
    description: "Start a new PDF of blank pages (the one being worked on is dropped unless it was saved).",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: 'Its file name, e.g. "Notes" (".pdf" is added).' },
        pages: { type: "number", description: "How many blank pages, 1–200 (1 if left out)." },
        size: { type: "string", enum: PAPER_NAMES, description: "Paper size (A4 if left out)." },
        landscape: { type: "boolean" },
      },
    },
    destructive: true,
    async run(s, a) {
      noExtras(a, ["name", "pages", "size", "landscape"], "new_pdf");
      const count = num(a.pages, "pages", { min: 1, max: MOST_NEW_PAGES, integer: true, fallback: 1 });
      const size = oneOf<PaperSize>(a.size, PAPER_NAMES, "size", "A4");
      const wide = bool(a.landscape, "landscape");
      const name = `${fileNameFor(text(a.name, "name", "New PDF")).replace(/\.pdf$/i, "")}${PDF_EXTENSION}`;
      s.reset({ name, bytes: await blankPdf(count, newPageSize(size, wide)) }, null);
      s.label = `started ${name}`;
      return say(`Started ${name}: ${newPdfLabel({ size, landscape: wide, pages: count })}.`);
    },
  },
  {
    name: "save_pdf",
    title: "Save the PDF",
    description: "Save the PDF in the JuraPDF folder, for the user to open in JuraPDF (or anything else that opens PDFs).",
    inputSchema: { type: "object", properties: { filename: { type: "string", description: "Left out: the file it was opened from (or its name)." }, overwrite: { type: "boolean" } } },
    run(s, a) {
      noExtras(a, ["filename", "overwrite"], "save_pdf");
      const doc = needDoc(s);
      const folder = needFolder(s);
      const given = typeof a.filename === "string" && a.filename.trim() ? a.filename : null;
      const path = folder.pathFor(given ?? s.file ?? doc.name, [PDF_EXTENSION], "PDF");
      const name = path.split(/[\\/]/).pop() ?? "";
      // Saving again to the file it came from needs no asking.
      if (name !== s.file) checkFree(s, path, a.overwrite);
      writeOut(s, path, doc.bytes);
      if (!s.live?.connected) s.file = name;
      return say(
        `Saved ${name} in ${folder.root}.`,
        s.live?.connected ? "This is a copy: the user's own PDF is saved with Save in JuraPDF." : "The user can open it at https://gm7dha.github.io/JuraPDF/ with Open (or by dragging the file onto the window).",
      );
    },
  },
  {
    name: "add_watermark",
    title: "Add a watermark",
    description:
      'Add a watermark saved into the pages: words (e.g. "CONFIDENTIAL", "DRAFT", "UNCONTROLLED DOCUMENT") or a PNG/JPG picture from the JuraPDF folder (e.g. a logo). Corner to corner, see-through red, in front, on every page unless told otherwise.',
    inputSchema: {
      type: "object",
      properties: {
        words: { type: "string", description: "The words (one line, ordinary letters)." },
        picture: { type: "string", description: "Instead of words: a PNG or JPG file in the JuraPDF folder." },
        font: fontSchema("HelveticaBold"),
        colour: { type: "string", description: `${Object.keys(COLOURS).filter((c) => c !== "gray").join(", ")} or "#rrggbb" (red if left out).` },
        size: { description: '"fit" (fills the page, the usual) or a letter size in points, 4–400.' },
        picture_width: { type: "number", description: "A picture's width, 5–100 % of the page (50 if left out)." },
        angle: { description: '"diagonal" (corner to corner, the usual), "level", or degrees from -180 to 180 rising to the right.' },
        placement: { type: "string", enum: Object.keys(PLACEMENT_NAMES), description: '"middle" if left out; "repeat" tiles it across the page.' },
        see_through: { type: "number", description: "How see-through, 0 (solid) to 95 (barely there); 70 if left out." },
        behind: { type: "boolean", description: "Behind what's on the page instead of in front (it can be hidden on scanned pages)." },
        pages: { ...PAGES, description: `${PAGES.description} Every page if left out.` },
      },
    },
    async run(s, a) {
      noExtras(a, ["words", "picture", "font", "colour", "color", "size", "picture_width", "angle", "placement", "see_through", "behind", "pages"], "add_watermark");
      const doc = needDoc(s);
      const hasWords = typeof a.words === "string" && a.words.trim() !== "";
      const hasPicture = typeof a.picture === "string" && a.picture.trim() !== "";
      if (hasWords === hasPicture) throw new InputError('add_watermark: give either "words" or "picture" (one of them).');
      const settings: WatermarkSettings = { ...DEFAULT_WATERMARK, kind: hasWords ? "words" : "picture", text: hasWords ? text(a.words, "words") : "" };
      settings.font = oneOf(a.font, FONT_CHOICES, "font", DEFAULT_WATERMARK.font);
      settings.colour = colourOf(a.colour ?? a.color);
      if (a.size !== undefined && a.size !== null && a.size !== "fit") {
        settings.sizeMode = "set";
        settings.size = num(a.size, "size", { min: 4, max: 400 });
      }
      settings.pictureWidth = num(a.picture_width, "picture_width", { min: 5, max: 100, fallback: DEFAULT_WATERMARK.pictureWidth });
      if (a.angle === "level" || a.angle === "diagonal" || a.angle === undefined || a.angle === null) settings.angle = (a.angle as "level" | "diagonal" | undefined) ?? "diagonal";
      else {
        settings.angle = "custom";
        settings.customAngle = num(a.angle, "angle", { min: -180, max: 180 });
      }
      settings.placement = oneOf(a.placement, Object.keys(PLACEMENT_NAMES) as Placement[], "placement", "middle");
      settings.seeThrough = num(a.see_through, "see_through", { min: 0, max: 95, fallback: DEFAULT_WATERMARK.seeThrough });
      settings.behind = bool(a.behind, "behind");
      let picture: WatermarkPicture | undefined;
      if (hasPicture) {
        const folder = needFolder(s);
        const path = folder.pathFor(text(a.picture, "picture"), [".png", ".jpg", ".jpeg"], "picture");
        picture = readPicture(folder, path);
      }
      const count = (await pageFacts(doc.bytes)).length;
      const pages = a.pages === undefined || a.pages === null ? undefined : pagesOf(a.pages, count, "pages");
      let on: number[] = [];
      const what = hasWords ? `"${settings.text}"` : picture!.name;
      const where = pages ? pagesLabel(pages) : "every page";
      await change(
        s,
        async (bytes) => {
          const out = await addWatermark(bytes, settings, picture, pages?.map((p) => p + 1));
          on = out.pages;
          return out.bytes as Uint8Array<ArrayBuffer>;
        },
        `added a ${what} watermark to ${where}`,
      );
      return say(`Added the ${what} watermark to ${on.length === count ? "every page" : pagesLabel(on.map((p) => p - 1))}${settings.behind ? ", behind what's on the page" : ""}.`);
    },
  },
  {
    name: "add_words",
    title: "Add words to a page",
    description:
      "Write words onto one page, where they're asked for (e.g. a note, a name and date, \"Approved\"). Positions are in points (72 to the inch) from the page's top-left corner as it shows; describe_pdf gives each page's size. Several lines are fine (\\n between them).",
    inputSchema: {
      type: "object",
      properties: {
        page: { type: "number", description: "The page, from 1." },
        words: { type: "string", description: "The words (ordinary letters: English and most European ones)." },
        x: { type: "number", description: "Points from the page's left edge to where the words start (72 if left out)." },
        y: { type: "number", description: "Points from the page's top edge to the top of the first line (72 if left out)." },
        font: fontSchema("Helvetica"),
        size: { type: "number", description: `Letter size in points, 4–300 (${DEFAULT_WORDS.size} if left out).` },
        colour: { type: "string", description: `${Object.keys(COLOURS).filter((c) => c !== "gray").join(", ")} or "#rrggbb" (near-black if left out).` },
      },
      required: ["page", "words"],
    },
    async run(s, a) {
      noExtras(a, ["page", "words", "x", "y", "font", "size", "colour", "color"], "add_words");
      const doc = needDoc(s);
      const facts = await pageFacts(doc.bytes);
      const page = num(a.page, "page", { min: 1, max: facts.length, integer: true }) - 1;
      const { width, height } = facts[page];
      const item = {
        kind: "words" as const,
        page,
        text: text(a.words, "words"),
        x: num(a.x, "x", { min: 0, max: width, fallback: 72 }),
        y: num(a.y, "y", { min: 0, max: height, fallback: 72 }),
        font: oneOf(a.font, FONT_CHOICES, "font", DEFAULT_WORDS.font),
        size: cleanSize(num(a.size, "size", { min: 4, max: 300, fallback: DEFAULT_WORDS.size })),
        colour: a.colour === undefined && a.color === undefined ? DEFAULT_WORDS.colour : colourOf(a.colour ?? a.color),
      };
      if (!linesOf(item.text).length) throw new InputError("words: give some words to write.");
      const label = additionLabel(item).replace(/^add/, "added");
      await change(s, (bytes) => addWords(bytes, item), label);
      return say(`Added the words to page ${page + 1}, ${Math.round(item.x)} points from the left and ${Math.round(item.y)} from the top.`);
    },
  },
  {
    name: "number_pages",
    title: "Number the pages",
    description:
      "How the PDF's pages are numbered in readers' page boxes and page lists (page labels), e.g. i, ii, iii for the front pages and then 1, 2, 3, or A-1, A-2 for an appendix. Nothing is printed on the pages (add_headers does that). Give ranges, each starting at a page and numbering on from there until the next range; with neither ranges nor take_off it says how the pages are numbered now.",
    inputSchema: {
      type: "object",
      properties: {
        ranges: {
          type: "array",
          description: "The ranges, e.g. [{\"from_page\": 1, \"numbers\": \"i\"}, {\"from_page\": 5, \"numbers\": \"1\"}]. Pages before the first range are numbered 1, 2, 3.",
          items: {
            type: "object",
            properties: {
              from_page: { type: "number", description: "The page (counting from 1 at the first page) where this range starts." },
              numbers: { type: "string", enum: ["1", "i", "I", "a", "A", "none"], description: "1, 2, 3 / i, ii, iii / I, II, III / a, b, c / A, B, C, or none (only the words before)." },
              words_before: { type: "string", description: "Words before each number, e.g. \"A-\" (none if left out)." },
              start_at: { type: "number", description: "The number of the range's first page (1 if left out)." },
            },
            required: ["from_page", "numbers"],
          },
        },
        take_off: { type: "boolean", description: "true: go back to numbering the pages 1, 2, 3 from the first page." },
      },
    },
    async run(s, a) {
      noExtras(a, ["ranges", "take_off"], "number_pages");
      const doc = needDoc(s);
      const count = (await pageFacts(doc.bytes)).length;
      const describe = (ranges: LabelRange[]) => {
        if (!ranges.length) return "The pages are numbered 1, 2, 3 from the first page.";
        const labels = labelsFor(ranges, count);
        return ["The pages are numbered:", ...ranges.map((r, i) => `- ${rangeText(r, ranges[i + 1]?.from ?? count, labels)}`)].join("\n");
      };
      if (bool(a.take_off, "take_off")) {
        if (a.ranges !== undefined) throw new InputError("take_off goes back to 1, 2, 3, so give it without ranges.");
        if (!(await readPageLabels(doc.bytes)).length) return say("The pages are already numbered 1, 2, 3 from the first page.");
        await change(s, (bytes) => setPageLabels(bytes, []), "took off the page numbering");
        return say("Took off the page numbering: the pages are numbered 1, 2, 3 from the first page again.");
      }
      if (a.ranges === undefined) return say(describe(await readPageLabels(doc.bytes)));
      if (!Array.isArray(a.ranges) || !a.ranges.length) throw new InputError("ranges should be a list of ranges, e.g. [{\"from_page\": 1, \"numbers\": \"i\"}, {\"from_page\": 5, \"numbers\": \"1\"}].");
      const styles = { "1": "decimal", i: "roman", I: "Roman", a: "letters", A: "Letters", none: "none" } as const;
      const ranges = (a.ranges as unknown[]).map((r, n) => {
        const o = object(r, `ranges[${n}]`);
        noExtras(o, ["from_page", "numbers", "words_before", "start_at"], `ranges[${n}]`);
        return {
          from: num(o.from_page, `ranges[${n}].from_page`, { min: 1, max: count, integer: true }) - 1,
          style: styles[oneOf(o.numbers, ["1", "i", "I", "a", "A", "none"] as const, `ranges[${n}].numbers`)],
          prefix: o.words_before === undefined ? "" : text(o.words_before, `ranges[${n}].words_before`),
          start: num(o.start_at, `ranges[${n}].start_at`, { min: 1, max: MOST_START, integer: true, fallback: 1 }),
        } satisfies LabelRange;
      });
      const clean = cleanRanges(ranges, count);
      await change(s, (bytes) => setPageLabels(bytes, clean), "numbered the pages");
      return say(describe(clean));
    },
  },
  {
    name: "remove_hidden_info",
    title: "Remove hidden information",
    description:
      "What the PDF carries besides its pages, and taking it out before it's sent to someone: details (title, author, the program it was made in, dates), notes and markings, attached files, form answers (the boxes stay, empty), scripts, bookmarks. With no remove it only says what's there. Objects nothing uses (often bits of earlier versions) always go too. Words changed with JuraPDF still have the old words underneath: mark_for_black_out takes those out for good.",
    inputSchema: {
      type: "object",
      properties: {
        remove: {
          type: "array",
          items: { type: "string", enum: [...HIDDEN_KINDS.map((k) => k.kind), "everything"] },
          description: "The kinds to take out, e.g. [\"details\", \"notes\"], or [\"everything\"].",
        },
      },
    },
    async run(s, a) {
      noExtras(a, ["remove"], "remove_hidden_info");
      const doc = needDoc(s);
      const found = await hiddenIn(doc.bytes);
      const report = (f: HiddenCounts) => {
        const lines = HIDDEN_KINDS.map((k) => `- ${k.kind}: ${countLabel(k.kind, f[k.kind]) || "none"}`);
        if (f.covered) lines.push(`(${plural(f.covered, "place")} where words were changed still ${f.covered === 1 ? "has" : "have"} the old words underneath.)`);
        return lines;
      };
      if (a.remove === undefined) return say("What this PDF carries besides its pages:", ...report(found));
      if (!Array.isArray(a.remove) || !a.remove.length) throw new InputError(`remove should be a list of kinds: ${HIDDEN_KINDS.map((k) => k.kind).join(", ")}, or ["everything"].`);
      const kinds = new Set<HiddenKind>();
      for (const k of a.remove) {
        if (k === "everything") HIDDEN_KINDS.forEach((h) => kinds.add(h.kind));
        else kinds.add(oneOf(k, HIDDEN_KINDS.map((h) => h.kind), "remove"));
      }
      const list = [...kinds].filter((k) => found[k] > 0);
      if (!list.length) return say("None of that is in this PDF, so nothing was changed.");
      await change(s, (bytes) => removeHidden(bytes, list), removedLabel(list).replace(/^remove/, "removed"));
      return say(`Took out ${list.map((k) => countLabel(k, found[k])).join(", ")}. Save the PDF to keep it this way.`, ...(found.covered ? [`(${plural(found.covered, "place")} where words were changed still ${found.covered === 1 ? "has" : "have"} the old words underneath: mark_for_black_out takes them out for good.)`] : []));
    },
  },
  {
    name: "pdf_details",
    title: "Read or change the PDF's details",
    description:
      "The PDF's details (its title, author, subject and keywords, as other readers show under Properties, and when and how it was made). Give any of title, author, subject or keywords to change them (\"\" takes one out); give none to just read them.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        author: { type: "string" },
        subject: { type: "string" },
        keywords: { type: "string", description: "Words to find it by, with commas between." },
      },
    },
    async run(s, a) {
      noExtras(a, ["title", "author", "subject", "keywords"], "pdf_details");
      const doc = needDoc(s);
      const now = await readDetails(doc.bytes);
      const given = DETAIL_FIELDS.filter(({ key }) => a[key] !== undefined);
      if (!given.length) {
        const lines = [
          ...DETAIL_FIELDS.map(({ key, label }) => `${label}: ${now[key] || "(none)"}`),
          now.creator && `Made in: ${now.creator}`,
          now.producer && `Written by: ${now.producer}`,
          now.created && `Made on: ${now.created.toISOString().slice(0, 16).replace("T", " ")} UTC`,
          now.modified && `Last changed: ${now.modified.toISOString().slice(0, 16).replace("T", " ")} UTC`,
        ].filter(Boolean);
        return say(lines.join("\n"));
      }
      const next = cleanDetails({ ...now, ...Object.fromEntries(given.map(({ key }) => [key, text(a[key], key, "")])) });
      await change(s, (bytes) => writeDetails(bytes, next), "changed the PDF's details");
      return say(`Changed the ${given.map(({ label }) => label.toLowerCase()).join(", ")}.`);
    },
  },
  {
    name: "add_link",
    title: "Add a link to a page",
    description:
      "Make part of a page a link that goes to another page or opens a web or email address when clicked, in any PDF reader. Give the box (in points from the page's top-left as it shows; read_words gives where words are) and either to_page or address. take_off: true takes off the links in the box instead.",
    inputSchema: {
      type: "object",
      properties: {
        page: { type: "number", description: "The page the link is on, from 1." },
        x: { type: "number", description: "Points from the left edge to the box's left side." },
        y: { type: "number", description: "Points from the top edge to the box's top." },
        width: { type: "number", description: "The box's width in points." },
        height: { type: "number", description: "The box's height in points." },
        to_page: { type: "number", description: "The page it goes to, from 1." },
        address: { type: "string", description: "A web address (https://…) or an email address it opens." },
        take_off: { type: "boolean", description: "Take off the links in the box instead." },
      },
      required: ["page", "x", "y", "width", "height"],
    },
    async run(s, a) {
      noExtras(a, ["page", "x", "y", "width", "height", "to_page", "address", "take_off"], "add_link");
      const doc = needDoc(s);
      const facts = await pageFacts(doc.bytes);
      const page = num(a.page, "page", { min: 1, max: facts.length, integer: true }) - 1;
      const { width, height } = facts[page];
      const place = {
        page,
        x: num(a.x, "x", { min: 0, max: width }),
        y: num(a.y, "y", { min: 0, max: height }),
        width: num(a.width, "width", { min: 2, max: width }),
        height: num(a.height, "height", { min: 2, max: height }),
      };
      if (bool(a.take_off, "take_off")) {
        let removed = 0;
        await change(s, async (bytes) => {
          const out = await removeLinksIn(bytes, place);
          removed = out.removed;
          if (!removed) throw new InputError(`There are no links in that box on page ${page + 1}.`);
          return out.bytes;
        }, `took off links on page ${page + 1}`);
        return say(`Took off ${plural(removed, "link")} on page ${page + 1}.`);
      }
      if ((a.to_page === undefined) === (a.address === undefined)) throw new InputError("Give either to_page or address (one of them).");
      const target = linkTarget(a.to_page !== undefined ? String(num(a.to_page, "to_page", { min: 1, max: facts.length, integer: true })) : text(a.address, "address"), facts.length);
      if ("problem" in target) throw new InputError(target.problem);
      await change(s, (bytes) => addLink(bytes, place, target), `added a link on page ${page + 1} to ${targetLabel(target)}`);
      return say(`Added a link on page ${page + 1} that goes to ${targetLabel(target)}.`);
    },
  },
  {
    name: "attached_files",
    title: "Files attached to the PDF",
    description:
      "List the files carried inside the PDF (attachments, e.g. the spreadsheet or drawing it was made from). save: a file's name saves that one in the JuraPDF folder (it's never opened or run).",
    inputSchema: {
      type: "object",
      properties: {
        save: { type: "string", description: "The name of an attached file to save in the JuraPDF folder." },
        save_as: { type: "string", description: "The name to save it as (its own name if left out)." },
        overwrite: { type: "boolean" },
      },
    },
    async run(s, a) {
      noExtras(a, ["save", "save_as", "overwrite"], "attached_files");
      const doc = needDoc(s);
      const files = await listAttachments(doc.bytes);
      if (a.save === undefined) {
        if (!files.length) return say(`${doc.name} has no attached files. attach_file adds one from the JuraPDF folder.`);
        return say(
          `${doc.name} has ${attachmentsCount(files.length)}:`,
          ...files.map((f) => `- ${f.key}${f.name !== f.key ? ` (${f.name})` : ""}: ${kindOf(f.name)}${f.size !== null ? `, ${sizeLabel(f.size)}` : ""}${f.description ? ` — ${f.description}` : ""}`),
        );
      }
      const want = text(a.save, "save");
      const file = files.find((f) => f.key === want) ?? files.find((f) => f.key.toLowerCase() === want.toLowerCase() || f.name.toLowerCase() === want.toLowerCase());
      if (!file) throw new InputError(files.length ? `There's no attached file called ${JSON.stringify(want)}. The attached files are: ${files.map((f) => JSON.stringify(f.key)).join(", ")}.` : `${doc.name} has no attached files.`);
      const bytes = await attachmentBytes(doc.bytes, file.key);
      if (!bytes) throw new InputError(`${JSON.stringify(file.key)} couldn't be unpacked from the PDF: it may be damaged.`);
      const folder = needFolder(s);
      const name = safeFileName(a.save_as !== undefined ? text(a.save_as, "save_as") : file.name);
      const path = folder.pathFor(name, [extensionOf(name)], "file");
      checkFree(s, path, a.overwrite);
      writeOut(s, path, bytes);
      return say(`Saved the attached file ${path.split(/[\\/]/).pop()} (${sizeLabel(bytes.length)}) in ${folder.root}.`);
    },
  },
  {
    name: "attach_file",
    title: "Attach a file to the PDF",
    description:
      "Carry a file from the JuraPDF folder inside the PDF (any kind: a spreadsheet, a drawing, a photo…); readers list it under attachments. One of the same name is replaced. take_off: a file's name takes that attached file off instead.",
    inputSchema: {
      type: "object",
      properties: {
        filename: { type: "string", description: "A file in the JuraPDF folder, with its extension (e.g. \"Costs.xlsx\")." },
        description: { type: "string", description: "A short note about it, shown by some readers." },
        take_off: { type: "string", description: "Instead: the name of an attached file to take off." },
      },
    },
    async run(s, a) {
      noExtras(a, ["filename", "description", "take_off"], "attach_file");
      const doc = needDoc(s);
      if (a.take_off !== undefined) {
        const key = text(a.take_off, "take_off");
        const files = await listAttachments(doc.bytes);
        const file = files.find((f) => f.key === key) ?? files.find((f) => f.key.toLowerCase() === key.toLowerCase());
        if (!file) throw new InputError(files.length ? `There's no attached file called ${JSON.stringify(key)}. The attached files are: ${files.map((f) => JSON.stringify(f.key)).join(", ")}.` : `${doc.name} has no attached files.`);
        await change(s, (bytes) => removeAttachment(bytes, file.key), `took off the attached file ${file.key}`);
        return say(`Took the attached file ${file.key} off ${doc.name}.`);
      }
      const folder = needFolder(s);
      const given = text(a.filename, "filename");
      const path = folder.pathFor(given, [extensionOf(given)], "file");
      const bytes = folder.read(path);
      const name = safeFileName(path.split(/[\\/]/).pop() ?? given);
      const description = typeof a.description === "string" ? a.description.trim().slice(0, 300) : "";
      await change(s, (b) => addAttachment(b, { name, bytes, description }), `attached ${name}`);
      return say(`Attached ${name} (${sizeLabel(bytes.length)}) to ${doc.name}. It's carried inside the PDF; readers list it under attachments (JuraPDF's Files tab).`);
    },
  },
  {
    name: "replace_words",
    title: "Replace words",
    description:
      "Find words in the PDF and put other words in their place (like Find and replace in the app): each place is covered over and the new words written where the old ones were, in the PDF's own font and size where it has the letters (else the nearest built-in font), in black on white (the app reads the real colours: in live mode, the user's tab can also do it with its search bar's Replace). Capitals and accents don't matter unless match_capitals. An empty replace_with takes the words out. The old words are covered, not taken out of the file: for private details use mark_for_black_out. All of it is one change.",
    inputSchema: {
      type: "object",
      properties: {
        find: { type: "string", description: "The words to find, e.g. \"W245354\"." },
        replace_with: { type: "string", description: "The words to put in their place (\"\" takes them out)." },
        match_capitals: { type: "boolean", description: "Only find words written with the same capitals and accents (false if left out)." },
        pages: { ...PAGES, description: `Only on these pages (every page if left out). ${PAGES.description}` },
      },
      required: ["find", "replace_with"],
    },
    async run(s, a) {
      noExtras(a, ["find", "replace_with", "match_capitals", "pages"], "replace_words");
      const doc = needDoc(s);
      const find = text(a.find, "find");
      const replacement = typeof a.replace_with === "string" ? a.replace_with : text(a.replace_with, "replace_with");
      if (/[\r\n]/.test(replacement)) throw new InputError("replace_with should be on one line.");
      const matchCase = bool(a.match_capitals, "match_capitals");
      const folded = foldQuery(find, matchCase);
      if (!folded.trim()) throw new InputError("find should have some words in it.");
      const all = await pageBits(doc.bytes);
      const pages = a.pages === undefined ? all.map((_, i) => i) : pagesOf(a.pages, all.length, "pages");
      // Pages with a place found, then looked at closely (words already covered over by JuraPDF don't count).
      const likely = pages.filter((p) => findOnPage(searchWords(all[p], matchCase), folded, p).length);
      const details = await bitDetails(doc.bytes, likely);
      const kept = await keptIn(doc.bytes);
      const hits = likely.flatMap((p) => {
        const here = details.get(p) ?? [];
        const covers = (kept[p] ?? []).flatMap((k) => (k.item.kind === "words" && k.item.cover ? [k.item.cover] : []));
        const hidden = hiddenBits(here, covers);
        return findOnPage(searchWords(here.map((d, i) => ({ str: hidden[i] ? "" : d.str, hasEOL: d.hasEOL })), matchCase), folded, p);
      });
      if (!hits.length) return say(`${JSON.stringify(find)} isn't in the PDF${a.pages === undefined ? "" : " on those pages"}. (Scanned pages have no words until they're read in the app.)`);
      const plan = planReplace(hits, replacement, details, kept);
      if (!plan.runs.length && !plan.changes.length) throw new InputError("Those words run sideways or upside down, so they can't be replaced.");
      const label = replaceLabel(find, replacement, plan.done).replace(/^replace/, "replaced").replace(/^take out/, "took out");
      await change(
        s,
        async (bytes) => {
          let out = bytes;
          if (plan.changes.length) out = await changeItems(out, plan.changes);
          if (plan.runs.length) out = await addItems(out, plan.runs.map((r) => changedWords(r.run, r.page, r.text)));
          return out;
        },
        label,
      );
      const where = pagesLabel([...new Set(hits.map((h) => h.page))]);
      return say(`${replacement ? "Replaced" : "Took out"} ${plural(plan.done, "place")} (${where}).${plan.skipped ? ` ${plural(plan.skipped, "place")} couldn't be: the words run sideways or upside down.` : ""}`);
    },
  },
  {
    name: "mark_for_black_out",
    title: "Mark words to black out",
    description:
      "Mark words (every place they're found, e.g. a name, an account number or an email address) or boxes on pages to black out for good (redaction: what's under them is gone from the PDF, not just covered). Live only: the marks show in the user's open JuraPDF tab for them to check, and nothing is blacked out until they click \"Black out for good\" there. Give words and/or boxes (points from the page's top-left as it shows; read_words gives the words).",
    inputSchema: {
      type: "object",
      properties: {
        words: {
          anyOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
          description: "Words to find and mark everywhere they're found: some text, or a list of them.",
        },
        match_capitals: { type: "boolean", description: "Only find words with the same capitals (off if left out)." },
        pages: { ...PAGES, description: `Where to look for the words (all pages if left out). ${PAGES.description}` },
        boxes: {
          type: "array",
          description: "Boxes to mark as well: each {page (from 1), x, y, width, height} in points from the page's top-left as it shows.",
          items: { type: "object", properties: { page: { type: "number" }, x: { type: "number" }, y: { type: "number" }, width: { type: "number" }, height: { type: "number" } }, required: ["page", "x", "y", "width", "height"] },
        },
        message: { type: "string", description: "A short note shown to the user with the marks, e.g. why they're marked." },
      },
    },
    async run(s, a) {
      noExtras(a, ["words", "match_capitals", "pages", "boxes", "message"], "mark_for_black_out");
      const doc = needDoc(s);
      if (!s.live?.connected || !s.live.showMarks) {
        throw new InputError(
          "Blacking out can't be taken back once the PDF is saved, so it's done by the user in JuraPDF, where they check the marks first. Ask them to open this PDF in JuraPDF (https://gm7dha.github.io/JuraPDF/) and click \"Connect to Claude\" (live_status says how), then mark again: the marks will show there for them to black out.",
        );
      }
      const facts = await pageFacts(doc.bytes);
      const matchCase = bool(a.match_capitals, "match_capitals");
      const marks: Mark[] = [];
      const found: string[] = [];
      if (a.words !== undefined && a.words !== null && a.words !== "") {
        const list = Array.isArray(a.words) ? a.words.map((w, i) => text(w, `words[${i}]`)) : [text(a.words, "words")];
        const pages = a.pages === undefined ? facts.map((_, i) => i) : pagesOf(a.pages, facts.length, "pages");
        const boxes = await pageBoxes(doc.bytes, pages);
        for (const w of list) {
          const folded = foldQuery(w, matchCase);
          if (!folded) continue;
          let count = 0;
          pages.forEach((page, k) => {
            const bits = boxes[k];
            for (const hit of findOnPage(searchWords(bits, matchCase), folded, page)) {
              count++;
              for (const piece of hit.pieces) {
                const bit = bits[piece.bit];
                if (bit && bit.width > 0) marks.push(lettersBox(bit, piece.from, piece.to, page));
              }
            }
          });
          found.push(`${JSON.stringify(w)}: ${count ? `found ${plural(count, "time")}` : "not found"}`);
        }
      }
      if (a.boxes !== undefined) {
        if (!Array.isArray(a.boxes)) throw new InputError("boxes should be a list of {page, x, y, width, height}.");
        a.boxes.forEach((b, i) => {
          const o = object(b, `boxes[${i}]`);
          const page = num(o.page, `boxes[${i}].page`, { min: 1, max: facts.length, integer: true }) - 1;
          const { width, height } = facts[page];
          const x = num(o.x, `boxes[${i}].x`, { min: 0, max: width });
          const y = num(o.y, `boxes[${i}].y`, { min: 0, max: height });
          const m = markFrom(page, x, y, x + num(o.width, `boxes[${i}].width`, { min: 0 }), y + num(o.height, `boxes[${i}].height`, { min: 0 }), width, height);
          if (!m) throw new InputError(`boxes[${i}] is too small to mark (at least 2 points each way).`);
          marks.push(m);
        });
      }
      if (!marks.length) {
        if (found.length) throw new InputError(`Nothing to mark: ${found.join("; ")}. Scanned pages have no words until they're read (the user can use "Read words in pictures" in JuraPDF).`);
        throw new InputError("Give words to find, or boxes to mark.");
      }
      if (marks.length > MOST_MARKS) throw new InputError(`That's ${marks.length} places, more than ${MOST_MARKS} at once: mark fewer pages at a time.`);
      const shown = await s.live.showMarks(doc, marks, typeof a.message === "string" ? a.message.trim().slice(0, 300) : "");
      if ("problem" in shown) throw new InputError(shown.problem);
      return say(
        `Marked ${marksLabel(marks)} to black out in the user's JuraPDF tab.${found.length ? ` (${found.join("; ")}.)` : ""}`,
        "Nothing is blacked out yet: the user checks the marks there (dropping or adding any) and clicks \"Black out for good\". Once they do, the change comes back to you like any other. Tell them that's what's next.",
      );
    },
  },
  {
    name: "add_shape",
    title: "Highlight or draw on a page",
    description:
      "Highlight words (a see-through colour over them, yellow unless asked otherwise) or draw a box, oval, line, arrow or revision cloud on one page, e.g. to point something out, or add a callout (words in a box with an arrow: x1, y1 is what it points at, x2, y2 the middle of its box of words, given as text). Give two corners (or a line's two ends, an arrow pointing at the second) in points from the page's top-left corner as it shows.",
    inputSchema: {
      type: "object",
      properties: {
        page: { type: "number", description: "The page, from 1." },
        shape: { type: "string", enum: Object.keys(SHAPE_NAMES), description: "What to draw." },
        x1: { type: "number", description: "Points from the left edge to the first corner (or the start of a line or arrow)." },
        y1: { type: "number", description: "Points from the top edge to the first corner." },
        x2: { type: "number", description: "Points from the left edge to the opposite corner (or where an arrow points)." },
        y2: { type: "number", description: "Points from the top edge to the opposite corner." },
        colour: { type: "string", description: `${Object.keys(COLOURS).filter((c) => c !== "gray").join(", ")}, yellow or "#rrggbb" (yellow for a highlight, red otherwise, if left out).` },
        thickness: { type: "number", description: "How thick the lines are in points, 0.5–20 (2 if left out; not used by a highlight)." },
        fill: { type: "string", description: "A box or oval filled in with this colour (same choices as colour); left empty if left out." },
        see_through: { type: "number", description: "How see-through a box, oval, line or arrow is, 0 (solid, if left out) to 90 percent." },
        text: { type: "string", description: "A callout's words (new lines with \\n). Only for a callout, which needs them." },
        size: { type: "number", description: "A callout's letter size in points, 6–36 (10 if left out)." },
      },
      required: ["page", "shape", "x1", "y1", "x2", "y2"],
    },
    async run(s, a) {
      noExtras(a, ["page", "shape", "x1", "y1", "x2", "y2", "colour", "color", "thickness", "fill", "see_through", "text", "size"], "add_shape");
      const doc = needDoc(s);
      const facts = await pageFacts(doc.bytes);
      const page = num(a.page, "page", { min: 1, max: facts.length, integer: true }) - 1;
      const { width, height } = facts[page];
      const shape = oneOf(a.shape, Object.keys(SHAPE_NAMES) as ShapeKind[], "shape", "box");
      const c = a.colour ?? a.color;
      const item = {
        kind: "shape" as const,
        shape,
        page,
        x1: num(a.x1, "x1", { min: 0, max: width }),
        y1: num(a.y1, "y1", { min: 0, max: height }),
        x2: num(a.x2, "x2", { min: 0, max: width }),
        y2: num(a.y2, "y2", { min: 0, max: height }),
        colour: c === undefined ? SHAPE_STYLE[shape].colour : typeof c === "string" && c.trim().toLowerCase() === "yellow" ? "#ffd400" : colourOf(c),
        thickness: shape === "highlight" ? 0 : num(a.thickness, "thickness", { min: 0.5, max: 20, fallback: SHAPE_STYLE[shape].thickness }),
        fill: a.fill === undefined || a.fill === null || a.fill === "" || !canFill(shape) ? null : typeof a.fill === "string" && a.fill.trim().toLowerCase() === "yellow" ? "#ffd400" : colourOf(a.fill),
        seeThrough: shape === "highlight" ? undefined : num(a.see_through, "see_through", { min: 0, max: 90, fallback: 0 }),
        ...(shape === "callout" ? { text: typeof a.text === "string" ? a.text : "", size: num(a.size, "size", { min: 6, max: 36, fallback: 10 }) } : {}),
      };
      if (shape === "callout" && !(item.text ?? "").trim()) throw new InputError("A callout needs its words: give them as text.");
      if (Math.hypot(item.x2 - item.x1, item.y2 - item.y1) < 2) throw new InputError("The two corners are in the same place: give two points apart.");
      const label = additionLabel(item).replace(/^add/, "added");
      await change(s, (bytes) => addShape(bytes, item), label);
      return say(`Added ${additionLabel(item).replace(/^add /, "")}.`);
    },
  },
  {
    name: "add_form_box",
    title: "Add a form box to fill in",
    description:
      "Put a form box on one page that whoever opens the PDF (in Acrobat, Preview, a browser…) can fill in: a text box to type in, a tick box, a drop-down choice list, a list box (every choice showing; several: true lets more than one be picked), a round button (round buttons with the same name make a set, of which only one can be picked: add one for each choice, each with its own option), a date box, or a signature box (a box to sign in: Acrobat signs in it, JuraPDF puts a signature picture in it). required: true marks it as one that must be filled in. Give its top-left corner in points from the page's top-left as it shows, and its size (left out: a usual size for the kind). read_words gives where the words are, e.g. to put a box beside a label.",
    inputSchema: {
      type: "object",
      properties: {
        page: { type: "number", description: "The page, from 1." },
        kind: { type: "string", enum: ["text", "tick", "choice", "list", "round", "date", "signature"], description: "A text box, a tick box, a drop-down choice list, a list box, a round button, a date box or a signature box." },
        x: { type: "number", description: "Points from the left edge to its left side." },
        y: { type: "number", description: "Points from the top edge to its top." },
        width: { type: "number", description: "Its width in points (180 for a text box, 14 for a tick box or round button, 150 for a choice list or list box, 120 for a date box, 180 for a signature box, if left out)." },
        height: { type: "number", description: "Its height in points (22, 60 for a list box, 40 for a signature box, or 14 for a tick box or round button, if left out; those are square)." },
        name: { type: "string", description: "Its name in the form, e.g. \"Work order\" (each box's is different; a number is added if it's taken). Round buttons: the set's name, the same for each button in the set." },
        option: { type: "string", description: "A round button: what picking it means, e.g. \"Yes\" (different for each button in its set)." },
        date_format: { type: "string", enum: DATE_FORMATS, description: "A date box: how dates are written in it (dd/mm/yyyy if left out)." },
        several_lines: { type: "boolean", description: "A text box: let several lines be typed (false if left out)." },
        choices: { type: "array", items: { type: "string" }, description: "A choice list or list box: what can be chosen." },
        several: { type: "boolean", description: "A list box: let more than one choice be picked (false if left out)." },
        required: { type: "boolean", description: "It must be filled in: readers warn whoever fills in the form if it's left empty (false if left out)." },
      },
      required: ["page", "kind", "x", "y"],
    },
    async run(s, a) {
      noExtras(a, ["page", "kind", "x", "y", "width", "height", "name", "several_lines", "choices", "option", "date_format", "several", "required"], "add_form_box");
      const doc = needDoc(s);
      const facts = await pageFacts(doc.bytes);
      const page = num(a.page, "page", { min: 1, max: facts.length, integer: true }) - 1;
      const { width: pw, height: ph } = facts[page];
      const field = oneOf(a.kind, ["text", "tick", "choice", "list", "round", "date", "signature"] as const, "kind");
      const size = FIELD_SIZE[field];
      const width = num(a.width, "width", { min: 6, max: pw, fallback: size.width });
      const height = field === "tick" || field === "round" ? width : num(a.height, "height", { min: 6, max: ph, fallback: size.height });
      let choices: string[] | undefined;
      if (field === "choice" || field === "list") {
        if (!Array.isArray(a.choices) || !a.choices.every((c) => typeof c === "string")) throw new InputError("choices should be a list of words, e.g. [\"Day\", \"Night\"].");
        choices = choicesOf((a.choices as string[]).join("\n"));
        if (!choices.length) throw new InputError("choices should have at least one choice.");
      }
      const item = {
        kind: "field" as const,
        field,
        page,
        x: num(a.x, "x", { min: 0, max: pw - 1 }),
        y: num(a.y, "y", { min: 0, max: ph - 1 }),
        width,
        height,
        name: a.name === undefined ? "" : text(a.name, "name"),
        multiline: bool(a.several_lines, "several_lines"),
        choices,
        option: field === "round" && a.option !== undefined ? text(a.option, "option") : undefined,
        dateFormat: field === "date" ? (a.date_format === undefined ? DATE_FORMATS[0] : oneOf(a.date_format, DATE_FORMATS, "date_format")) : undefined,
        several: field === "list" ? bool(a.several, "several") : undefined,
        required: bool(a.required, "required"),
      };
      await change(s, (bytes) => addItems(bytes, [item]), additionLabel(item).replace(/^add/, "added"));
      return say(`Added ${additionLabel(item).replace(/^add /, "")}.`);
    },
  },
  {
    name: "change_form_boxes",
    title: "Change form boxes",
    description:
      "Change form boxes added with JuraPDF (read_form says which): line them up, make them the same size, space them out evenly, make them required or not, set the letter size of text boxes, or take them off. For one box you can also move it (x, y), size it (width, height), rename it (new_name) or change a list's choices. Boxes are picked by name (a set of round buttons by its name, every button in it); left out, every JuraPDF form box (on pages, if given). Lining up and sizing go by the first box picked on each page (top to bottom, then left to right). Everything asked is one change.",
    inputSchema: {
      type: "object",
      properties: {
        names: { type: "array", items: { type: "string" }, description: "The boxes' names, as read_form gives them. Left out: every form box JuraPDF added." },
        pages: { ...PAGES, description: `Only boxes on these pages. ${PAGES.description}` },
        line_up: { type: "string", enum: ["left", "right", "top", "bottom", "middle", "centre"], description: "Line up their left sides, right sides, tops, bottoms, middles (across) or centres (up and down) with the first box's." },
        same_size: { type: "string", enum: ["width", "height", "both"], description: "Make them as wide, as tall, or the same size as the first box (tick boxes and round buttons only match each other)." },
        space_out: { type: "string", enum: ["across", "down"], description: "Space three or more boxes on a page evenly across or down, keeping the outside ones where they are." },
        required: { type: "boolean", description: "true: they must be filled in; false: they needn't be." },
        letter_size: { type: "number", description: "Text, date and list boxes: the letter size in points, or 0 to fit the box." },
        x: { type: "number", description: "One box: points from the page's left edge to its left side." },
        y: { type: "number", description: "One box: points from the page's top edge to its top." },
        width: { type: "number", description: "One box: its width in points." },
        height: { type: "number", description: "One box: its height in points (tick boxes and round buttons stay square)." },
        new_name: { type: "string", description: "One box (not a round button): its new name in the form." },
        choices: { type: "array", items: { type: "string" }, description: "One choice list or list box: its new choices." },
        delete: { type: "boolean", description: "true: take the boxes off (on its own, with nothing else asked)." },
      },
    },
    async run(s, a) {
      const asks = ["line_up", "same_size", "space_out", "required", "letter_size", "x", "y", "width", "height", "new_name", "choices", "delete"];
      noExtras(a, ["names", "pages", ...asks], "change_form_boxes");
      const doc = needDoc(s);
      const facts = await pageFacts(doc.bytes);
      const all = formBoxesIn(await keptIn(doc.bytes));
      if (!all.length) throw new InputError("This PDF has no form boxes added with JuraPDF to change (form boxes made by other programs can be filled in with fill_form, but not moved). add_form_box adds some.");
      let picked = all;
      if (a.pages !== undefined) {
        const pages = new Set(pagesOf(a.pages, facts.length, "pages"));
        picked = picked.filter((b) => pages.has(b.page));
      }
      if (a.names !== undefined) {
        if (!Array.isArray(a.names) || !a.names.length || !a.names.every((n) => typeof n === "string")) throw new InputError("names should be a list of form box names, e.g. [\"Work order\", \"Date\"].");
        const known = [...new Set(all.map((b) => b.item.name))];
        const wanted = (a.names as string[]).map((n) => {
          const name = known.find((k) => k === n) ?? known.find((k) => k.toLowerCase() === n.toLowerCase());
          if (!name) throw new InputError(`There's no form box added with JuraPDF called ${JSON.stringify(n)}. These can be changed: ${known.map((k) => JSON.stringify(k)).join(", ")}.`);
          return name;
        });
        picked = picked.filter((b) => wanted.includes(b.item.name)).sort((p, q) => wanted.indexOf(p.item.name) - wanted.indexOf(q.item.name) || p.page - q.page);
      }
      if (!picked.length) throw new InputError("None of JuraPDF's form boxes are on those pages.");
      const given = asks.filter((k) => a[k] !== undefined);
      if (!given.length) throw new InputError(`Say what to change: ${asks.join(", ")}.`);
      const count = plural(picked.length, "form box", "form boxes");
      if (a.delete !== undefined) {
        if (!bool(a.delete, "delete")) throw new InputError("delete should be true to take the boxes off, or left out.");
        if (given.length > 1) throw new InputError("delete takes the boxes off, so ask for it on its own.");
        await change(s, (bytes) => changeItems(bytes, changedBoxes(picked, { kind: "delete" }, [])), formChangeLabel({ kind: "delete" }, picked.length).replace(/^delete/, "deleted"));
        return say(`Took off ${count}.`);
      }
      const sizes = facts.map((f) => [f.width, f.height] as const);
      // Each change goes on from the last one's boxes; only the end result is written.
      let boxes = picked.map((b) => ({ ...b }));
      const apply = (c: FormBoxChange) => {
        const next = changedBoxes(boxes, c, sizes);
        boxes = boxes.map((b) => {
          const n = next.find((x) => x.page === b.page && x.id === b.id);
          return n?.next ? { ...b, item: n.next } : b;
        });
      };
      const one = ["x", "y", "width", "height", "new_name", "choices"].filter((k) => a[k] !== undefined);
      if (one.length) {
        if (a.new_name !== undefined && picked.some((b) => b.item.field === "round")) throw new InputError("A round button's name is its set's name, shared by every button in the set, so it can't be renamed here.");
        if (picked.length !== 1) {
          const sets = new Set(picked.map((b) => b.item.name));
          if (!(sets.size === 1 && picked[0].item.field === "round" && one.every((k) => k === "width" || k === "height"))) throw new InputError(`${one.join(", ")} change one box at a time: name just one (${count} picked).`);
        }
        const b = boxes[0];
        const i = b.item;
        const [pw, ph] = sizes[b.page];
        const square = i.field === "tick" || i.field === "round";
        // Tick boxes and round buttons stay square: either side sets both.
        const width = num(a.width, "width", { min: 6, max: pw, fallback: square ? num(a.height, "height", { min: 6, max: ph, fallback: i.width }) : i.width });
        const height = square ? width : num(a.height, "height", { min: 6, max: ph, fallback: i.height });
        let name = i.name;
        if (a.new_name !== undefined) {
          name = text(a.new_name, "new_name").trim();
          if (!name) throw new InputError("new_name should have some words in it.");
          if (name !== i.name && (await formFields(doc.bytes)).some((f) => f.name === name)) throw new InputError(`There's already a form box called ${JSON.stringify(name)}.`);
        }
        let choices = i.choices;
        if (a.choices !== undefined) {
          if (i.field !== "choice" && i.field !== "list") throw new InputError("Only a choice list or list box has choices.");
          if (!Array.isArray(a.choices) || !a.choices.every((c) => typeof c === "string")) throw new InputError("choices should be a list of words, e.g. [\"Day\", \"Night\"].");
          choices = choicesOf((a.choices as string[]).join("\n"));
          if (!choices.length) throw new InputError("choices should have at least one choice.");
        }
        boxes = boxes.map((x) => ({
          ...x,
          item: {
            ...x.item,
            x: picked.length === 1 ? num(a.x, "x", { min: 0, max: pw - 1, fallback: i.x }) : x.item.x,
            y: picked.length === 1 ? num(a.y, "y", { min: 0, max: ph - 1, fallback: i.y }) : x.item.y,
            width,
            height,
            name: x.item.field === "round" ? x.item.name : name,
            choices,
          },
        }));
      }
      if (a.required !== undefined) apply({ kind: "required", on: bool(a.required, "required") });
      if (a.letter_size !== undefined) {
        const size = num(a.letter_size, "letter_size", { min: 0, max: 72 });
        if (!picked.some((b) => takesSize(b.item))) throw new InputError("Only text, date and list boxes have a letter size.");
        apply({ kind: "size", size });
      }
      if (a.same_size !== undefined) apply({ kind: "sameSize", which: oneOf(a.same_size, ["width", "height", "both"] as const, "same_size") });
      if (a.line_up !== undefined) apply({ kind: "lineUp", edge: oneOf(a.line_up, ["left", "right", "top", "bottom", "middle", "centre"] as const, "line_up") });
      if (a.space_out !== undefined) {
        const way = oneOf(a.space_out, ["across", "down"] as const, "space_out");
        if (![...new Set(picked.map((b) => b.page))].some((p) => picked.filter((b) => b.page === p).length >= 3)) throw new InputError("space_out needs three or more boxes on a page.");
        apply({ kind: "spread", way });
      }
      const changes = boxes
        .map((b, n) => ({ page: b.page, id: b.id, next: b.item, was: picked[n].item }))
        .filter((c) => !sameBox(c.next, c.was))
        .map(({ page, id, next }) => ({ page, id, next }));
      if (!changes.length) return say(`Nothing needed changing: the ${picked.length === 1 ? "box is" : "boxes are"} already like that.`);
      const label = given.length === 1 && !one.length ? formChangeLabel(changeFor(given[0], a), changes.length) : `change ${plural(changes.length, "form box", "form boxes")}`;
      await change(s, (bytes) => changeItems(bytes, changes), pastTense(label));
      const moved = changes.length === 1 ? changes[0].next : null;
      return say(`Changed ${plural(changes.length, "form box", "form boxes")}${moved ? `: ${JSON.stringify(moved.name)} is now ${Math.round(moved.width)} × ${Math.round(moved.height)} points, its top-left corner ${Math.round(moved.x)} points from the left and ${Math.round(moved.y)} from the top of page ${changes[0].page + 1}` : ""}.`);
    },
  },
  {
    name: "add_picture",
    title: "Add a picture to a page",
    description:
      "Put a PNG or JPG picture from the JuraPDF folder (e.g. a signature, a stamp or a logo) onto one page. Positions and sizes are in points (72 to the inch) from the page's top-left corner as it shows.",
    inputSchema: {
      type: "object",
      properties: {
        page: { type: "number", description: "The page, from 1." },
        picture: { type: "string", description: "A PNG or JPG file in the JuraPDF folder." },
        x: { type: "number", description: "Points from the page's left edge to the picture's left side (72 if left out)." },
        y: { type: "number", description: "Points from the page's top edge to the picture's top (72 if left out)." },
        width: { type: "number", description: "Its width in points (its height keeps its shape). Its own size, up to half the page, if left out." },
      },
      required: ["page", "picture"],
    },
    async run(s, a) {
      noExtras(a, ["page", "picture", "x", "y", "width"], "add_picture");
      const doc = needDoc(s);
      const folder = needFolder(s);
      const picture = readPicture(folder, folder.pathFor(text(a.picture, "picture"), [".png", ".jpg", ".jpeg"], "picture"));
      const facts = await pageFacts(doc.bytes);
      const page = num(a.page, "page", { min: 1, max: facts.length, integer: true }) - 1;
      const { width: pw, height: ph } = facts[page];
      const px = pixelSize(picture.bytes, picture.type);
      const start = startingPictureSize(px.w, px.h, pw, ph);
      const width = num(a.width, "width", { min: 4, max: pw * 2, fallback: start.width });
      const height = (width * start.height) / start.width;
      const item = { kind: "picture" as const, page, x: num(a.x, "x", { min: -width, max: pw, fallback: 72 }), y: num(a.y, "y", { min: -height, max: ph, fallback: 72 }), width, height };
      await change(s, (bytes) => addPicture(bytes, item, picture), `added ${picture.name} to page ${page + 1}`);
      return say(`Added ${picture.name} to page ${page + 1}: ${Math.round(width)} × ${Math.round(height)} points, its top-left corner ${Math.round(item.x)} points from the left and ${Math.round(item.y)} from the top.`);
    },
  },
  {
    name: "turn_pages",
    title: "Turn pages",
    description: "Turn pages a quarter turn clockwise (right) or anticlockwise (left), or upside down (half).",
    inputSchema: { type: "object", properties: { pages: PAGES, direction: { type: "string", enum: ["right", "left", "half"] } }, required: ["pages", "direction"] },
    async run(s, a) {
      noExtras(a, ["pages", "direction"], "turn_pages");
      const doc = needDoc(s);
      const pages = pagesOf(a.pages, (await pageFacts(doc.bytes)).length, "pages");
      const direction = oneOf(a.direction, ["right", "left", "half"] as const, "direction");
      const by = direction === "right" ? 90 : direction === "left" ? -90 : 180;
      const words = direction === "half" ? "upside down" : `a quarter turn ${direction === "right" ? "clockwise" : "anticlockwise"}`;
      await change(s, (bytes) => turnPages(bytes, pages, by), `turned ${pagesLabel(pages)}`);
      return say(`Turned ${pagesLabel(pages)} ${words}.`);
    },
  },
  {
    name: "change_paper_size",
    title: "Change the paper size of pages",
    description:
      "Put pages on another paper size (e.g. make a mix of scans all A4): what's on each page is shrunk or enlarged to fit and centred, with its notes, links and form boxes. Pages already that size are left alone.",
    inputSchema: {
      type: "object",
      properties: {
        pages: PAGES,
        size: { type: "string", enum: PAPER_NAMES },
        way_round: { type: "string", enum: ["same", "portrait", "landscape"], description: '"same" (the default): each page keeps the way round it is now; "portrait" stands them all up, "landscape" lays them on their side.' },
        keep_size: { type: "boolean", description: "Keep what's on the pages its size, centred, instead of shrinking or enlarging it (smaller paper trims the edges off)." },
      },
      required: ["pages", "size"],
    },
    async run(s, a) {
      noExtras(a, ["pages", "size", "way_round", "keep_size"], "change_paper_size");
      const doc = needDoc(s);
      const pages = pagesOf(a.pages, (await pageFacts(doc.bytes)).length, "pages");
      const size = oneOf<PaperSize>(a.size, PAPER_NAMES, "size", "A4");
      const way = oneOf<"same" | "portrait" | "landscape">(a.way_round, ["same", "portrait", "landscape"], "way_round", "same");
      const turn: PaperTurn = way === "same" ? "match" : way;
      const fit: PaperFit = bool(a.keep_size, "keep_size", false) ? "keep" : "fit";
      let changed: number[] = [];
      await change(
        s,
        async (bytes) => {
          const out = await resizePages(bytes, pages, { size, turn, fit });
          if (!out.changed.length) throw new PageProblem(`${pagesLabel(pages).replace(/^p/, "P")} ${pages.length === 1 ? "is" : "are"} already ${size}${turn === "landscape" ? " on its side" : ""}.`);
          changed = out.changed;
          return out.bytes;
        },
        paperChangeLabel({ size, turn }, pagesLabel(pages)),
      );
      const left = pages.length - changed.length;
      return say(`Made ${pagesLabel(changed)} ${size}${turn === "landscape" ? " on its side" : ""}${fit === "fit" ? ", shrunk or enlarged to fit" : ", keeping what's on them its size"}.${left ? ` ${left} ${left === 1 ? "page was" : "pages were"} already that size.` : ""}`);
    },
  },
  {
    name: "trim_pages",
    title: "Trim (crop) pages",
    description:
      "Trim the edges off pages, as they show: points (72 to the inch) off the left, top, right and bottom (describe_pdf gives the page sizes). Nothing is thrown away: whole_pages: true shows all of the paper again.",
    inputSchema: {
      type: "object",
      properties: { pages: PAGES, left: { type: "number" }, top: { type: "number" }, right: { type: "number" }, bottom: { type: "number" }, whole_pages: { type: "boolean", description: "Show all of the paper again (undo earlier trims)." } },
      required: ["pages"],
    },
    async run(s, a) {
      noExtras(a, ["pages", "left", "top", "right", "bottom", "whole_pages"], "trim_pages");
      const doc = needDoc(s);
      const pages = pagesOf(a.pages, (await pageFacts(doc.bytes)).length, "pages");
      if (bool(a.whole_pages, "whole_pages", false)) {
        let done: number[] = [];
        await change(
          s,
          async (bytes) => {
            const out = await untrimPages(bytes, pages);
            if (!out.untrimmed.length) throw new PageProblem(pages.length === 1 ? `${pagesLabel(pages).replace(/^p/, "P")} isn't trimmed: it already shows all of its paper.` : "None of those pages is trimmed: they already show all of their paper.");
            done = out.untrimmed;
            return out.bytes;
          },
          `showed all of ${pagesLabel(pages)}`,
        );
        return say(`${pagesLabel(done).replace(/^p/, "P")} show${done.length === 1 ? "s" : ""} all of the paper again.`);
      }
      const m = { left: num(a.left, "left", { min: 0, fallback: 0 }), top: num(a.top, "top", { min: 0, fallback: 0 }), right: num(a.right, "right", { min: 0, fallback: 0 }), bottom: num(a.bottom, "bottom", { min: 0, fallback: 0 }) };
      if (!trims(m)) throw new InputError("Give how much to trim off at least one edge: left, top, right or bottom, in points.");
      let skipped: number[] = [];
      let trimmed: number[] = [];
      await change(
        s,
        async (bytes) => {
          const out = await trimPages(bytes, pages, m);
          if (!out.trimmed.length) throw new PageProblem(`That would leave too little of ${pagesLabel(pages)} (at least half an inch each way must stay), so nothing was trimmed.`);
          skipped = out.skipped;
          trimmed = out.trimmed;
          return out.bytes;
        },
        `trimmed ${pagesLabel(pages)}`,
      );
      return say(`Trimmed ${pagesLabel(trimmed)}: ${marginsLabel(m)}.${skipped.length ? ` Left ${pagesLabel(skipped)} as ${skipped.length === 1 ? "it was" : "they were"}: too small to trim that much.` : ""}`);
    },
  },
  {
    name: "delete_pages",
    title: "Delete pages",
    description: "Delete pages (a PDF keeps at least one page).",
    inputSchema: { type: "object", properties: { pages: PAGES }, required: ["pages"] },
    destructive: true,
    async run(s, a) {
      noExtras(a, ["pages"], "delete_pages");
      const doc = needDoc(s);
      const count = (await pageFacts(doc.bytes)).length;
      const pages = pagesOf(a.pages, count, "pages");
      await change(s, (bytes) => deletePages(bytes, pages), `deleted ${pagesLabel(pages)}`);
      return say(`Deleted ${pagesLabel(pages)}. The PDF now has ${plural(count - pages.length, "page")}.`);
    },
  },
  {
    name: "move_pages",
    title: "Move pages",
    description: 'Move pages (kept in their order) to just before another page, numbered as the pages are now — or to the "start" or the "end".',
    inputSchema: { type: "object", properties: { pages: PAGES, before: { description: 'The page they go just before (as numbered now), or "start" / "end".' } }, required: ["pages", "before"] },
    async run(s, a) {
      noExtras(a, ["pages", "before"], "move_pages");
      const doc = needDoc(s);
      const count = (await pageFacts(doc.bytes)).length;
      const pages = pagesOf(a.pages, count, "pages");
      const at = beforeOf(a.before, count);
      const order = moveTo(count, pages, at);
      if (sameOrder(order)) return say(`${pagesLabel(pages)[0].toUpperCase()}${pagesLabel(pages).slice(1)} ${pages.length === 1 ? "is" : "are"} already there: nothing changed.`);
      await change(s, (bytes) => reorderPages(bytes, order), `moved ${pagesLabel(pages)}`);
      const first = order.indexOf(pages[0]) + 1;
      return say(`Moved ${pagesLabel(pages)}: ${pages.length === 1 ? "it's" : "they're"} now page${pages.length === 1 ? ` ${first}` : `s ${first}-${first + pages.length - 1}`}.`);
    },
  },
  {
    name: "reorder_pages",
    title: "Reverse pages, or put fronts and backs together",
    description:
      'way "reverse": turn the order round, last first (the pages given, two or more, among themselves; all of them if left out). way "fronts_and_backs": double-sided pages scanned one side at a time, fronts first (the first half) then the backs, put in reading order with each back after its front; backs_last_first (true if left out) when the backs were scanned last page first, as a turned-over pile comes out.',
    inputSchema: {
      type: "object",
      properties: {
        way: { type: "string", enum: ["reverse", "fronts_and_backs"] },
        pages: { ...PAGES, description: `${PAGES.description} Only for "reverse"; all pages if left out.` },
        backs_last_first: { type: "boolean" },
      },
      required: ["way"],
    },
    async run(s, a) {
      noExtras(a, ["way", "pages", "backs_last_first"], "reorder_pages");
      const doc = needDoc(s);
      const count = (await pageFacts(doc.bytes)).length;
      const way = oneOf<"reverse" | "fronts_and_backs">(a.way, ["reverse", "fronts_and_backs"], "way", "reverse");
      if (count < 2) throw new InputError("This PDF has only one page, so its order can't change.");
      if (way === "reverse") {
        const pages = a.pages === undefined ? [] : pagesOf(a.pages, count, "pages");
        if (a.pages !== undefined && pages.length < 2) throw new InputError("Give two or more pages to reverse (or leave pages out for all of them).");
        const order = reversedOrder(count, pages);
        const what = pages.length >= 2 ? pagesLabel(pages) : "all the pages";
        await change(s, (bytes) => reorderPages(bytes, order), `reversed ${what}`);
        return say(`Reversed ${what}: they now run last first.`);
      }
      if (a.pages !== undefined) throw new InputError('pages is only for way "reverse": fronts_and_backs works on the whole PDF.');
      const reversed = bool(a.backs_last_first, "backs_last_first", true);
      const order = frontsAndBacks(count, reversed);
      await change(s, (bytes) => reorderPages(bytes, order), "put fronts and backs together");
      const fronts = Math.ceil(count / 2);
      const run = (from: number, to: number) => (from === to ? `page ${from}` : `pages ${from}-${to}`);
      return say(`Put the fronts (${run(1, fronts)}) and backs (${run(fronts + 1, count)}${reversed ? ", last first" : ""}) together: the new order is pages ${order.map((p) => p + 1).slice(0, 12).join(", ")}${count > 12 ? " …" : ""}.`);
    },
  },
  {
    name: "add_blank_pages",
    title: "Add blank pages",
    description: "Add blank pages after a page (0 = at the very start), each the size and way round of the page before it.",
    inputSchema: { type: "object", properties: { after: { description: 'The page they go after (0 = the start, "end" = after the last).' }, count: { type: "number", description: "How many, 1–100 (1 if left out)." } }, required: ["after"] },
    async run(s, a) {
      noExtras(a, ["after", "count"], "add_blank_pages");
      const doc = needDoc(s);
      const pageCount = (await pageFacts(doc.bytes)).length;
      const after = placeOf(a.after, pageCount, "after");
      const many = num(a.count, "count", { min: 1, max: 100, integer: true, fallback: 1 });
      await change(
        s,
        async (bytes) => {
          let out = bytes;
          for (let i = 0; i < many; i++) out = await addBlankPage(out, after + i);
          return out;
        },
        many === 1 ? "added a blank page" : `added ${many} blank pages`,
      );
      return say(`Added ${plural(many, "blank page")} ${after === 0 ? "at the start" : `after page ${after}`}: ${many === 1 ? `page ${after + 1}` : `pages ${after + 1}-${after + many}`}.`);
    },
  },
  {
    name: "copy_pages",
    title: "Copy pages",
    description: "Put a copy of some pages just after the last of them (e.g. to make a second copy of a form page).",
    inputSchema: { type: "object", properties: { pages: PAGES }, required: ["pages"] },
    async run(s, a) {
      noExtras(a, ["pages"], "copy_pages");
      const doc = needDoc(s);
      const pages = pagesOf(a.pages, (await pageFacts(doc.bytes)).length, "pages");
      let at = 0;
      await change(s, async (bytes) => {
        const out = await duplicatePages(bytes, pages);
        at = out.at;
        return out.bytes;
      }, `copied ${pagesLabel(pages)}`);
      return say(`Copied ${pagesLabel(pages)}: the ${pages.length === 1 ? "copy is page" : "copies are pages"} ${pages.length === 1 ? at + 1 : `${at + 1}-${at + pages.length}`}.`);
    },
  },
  {
    name: "split_pdf",
    title: "Split the PDF into several PDFs",
    description: "Save the PDF as several new PDFs in the JuraPDF folder, every so many pages (\"every\": 1 = one PDF per page) or starting at each of the given pages (\"starts\"). Named \"<filename> (01, pages 1-3).pdf\" and so on. The PDF being worked on doesn't change.",
    inputSchema: {
      type: "object",
      properties: {
        filename: { type: "string", description: "The start of each new PDF's name." },
        every: { type: "number", description: "Pages in each new PDF." },
        starts: { description: "Pages that start a new PDF, e.g. [1, 5, 12] (page 1 always starts the first)." },
        overwrite: { type: "boolean" },
      },
      required: ["filename"],
    },
    async run(s, a) {
      noExtras(a, ["filename", "every", "starts", "overwrite"], "split_pdf");
      const doc = needDoc(s);
      const folder = needFolder(s);
      const count = (await pageFacts(doc.bytes)).length;
      if ((a.every === undefined) === (a.starts === undefined)) throw new InputError("Give either every or starts (one of them).");
      const groups = a.every !== undefined ? splitEvery(count, num(a.every, "every", { min: 1, max: count, integer: true })) : splitAt(count, pagesOf(a.starts, count, "starts"));
      if (groups.length < 2) throw new InputError("That makes just one PDF, the same as this one.");
      if (groups.length > 500) throw new InputError("That would make over 500 PDFs: choose more pages in each.");
      const base = text(a.filename, "filename").replace(/\.pdf$/i, "");
      const paths = groups.map((g, i) => folder.pathFor(partName(base, i, groups.length, g), [PDF_EXTENSION], "PDF"));
      for (const p of paths) checkFree(s, p, a.overwrite);
      let parts: Uint8Array<ArrayBuffer>[];
      try {
        parts = await splitPdf(doc.bytes, groups);
      } catch (e) {
        if (e instanceof LockedPdf) throw new InputError("This PDF is locked against changes, so it can't be split.");
        throw e;
      }
      parts.forEach((bytes, i) => writeOut(s, paths[i], bytes));
      return say(`Split ${plural(count, "page")} into ${groups.length} PDFs in ${folder.root}: ${paths.map((p) => p.split(/[\\/]/).pop()).join(", ")}.`);
    },
  },
  {
    name: "bring_in_pdf",
    title: "Bring in pages from another PDF",
    description: "Put all the pages of another PDF from the JuraPDF folder after a page (0 = at the start). This is how to join PDFs.",
    inputSchema: { type: "object", properties: { filename: { type: "string" }, after: { description: 'The page they go after (0 = the start, "end" = after the last; the end if left out).' } }, required: ["filename"] },
    async run(s, a) {
      noExtras(a, ["filename", "after"], "bring_in_pdf");
      const doc = needDoc(s);
      const count = (await pageFacts(doc.bytes)).length;
      const other = readPdfFile(s, a.filename);
      const after = a.after === undefined || a.after === null ? count : placeOf(a.after, count, "after");
      let added = 0;
      await change(
        s,
        async (bytes) => {
          const out = await insertPdf(bytes, other.bytes, other.name, after);
          added = out.added;
          return out.bytes;
        },
        `brought in ${other.name}`,
      );
      return say(`Brought in ${plural(added, "page")} from ${other.name} ${after === 0 ? "at the start" : `after page ${after}`}: now ${added === 1 ? `page ${after + 1}` : `pages ${after + 1}-${after + added}`}. The PDF has ${plural(count + added, "page")}.`);
    },
  },
  {
    name: "compare_pdfs",
    title: "Compare with another PDF",
    description:
      "Find the words that differ between the PDF being worked on and another PDF in the JuraPDF folder (an older version, say): words put in, taken out and changed, with their pages. Nothing changes. In the app the user can see them coloured in with the Compare button.",
    inputSchema: { type: "object", properties: { filename: { type: "string", description: "The other PDF, in the JuraPDF folder." } }, required: ["filename"] },
    readOnly: true,
    async run(s, a) {
      noExtras(a, ["filename"], "compare_pdfs");
      const doc = needDoc(s);
      const other = readPdfFile(s, a.filename);
      const wordsOf = async (bytes: Uint8Array, name: string): Promise<WordAt[]> => {
        try {
          return (await pageBits(bytes)).flatMap((bits, page) => wordsIn(bits, page));
        } catch (e) {
          if (e instanceof LockedPdf) throw new InputError(`${name} is protected by a password, so its words can't be read.`);
          throw e;
        }
      };
      const mine = await wordsOf(doc.bytes, doc.name);
      const theirs = await wordsOf(other.bytes, other.name);
      if (!mine.length || !theirs.length) return say(`${!mine.length ? doc.name : other.name} has no words to compare (scanned pages are pictures of words).`);
      return say(`Comparing ${doc.name} (this PDF) with ${other.name}.\n${changesText(changesBetween(theirs, mine), other.name)}`);
    },
  },
  {
    name: "save_pages_as_pdf",
    title: "Save pages as a new PDF",
    description: "Save some pages as a new PDF of their own in the JuraPDF folder (the PDF being worked on doesn't change). This is how to split a PDF.",
    inputSchema: { type: "object", properties: { pages: PAGES, filename: { type: "string" }, overwrite: { type: "boolean" } }, required: ["pages", "filename"] },
    async run(s, a) {
      noExtras(a, ["pages", "filename", "overwrite"], "save_pages_as_pdf");
      const doc = needDoc(s);
      const folder = needFolder(s);
      const pages = pagesOf(a.pages, (await pageFacts(doc.bytes)).length, "pages");
      const path = folder.pathFor(text(a.filename, "filename"), [PDF_EXTENSION], "PDF");
      checkFree(s, path, a.overwrite);
      let bytes: Uint8Array<ArrayBuffer>;
      try {
        bytes = await extractPages(doc.bytes, pages);
      } catch (e) {
        if (e instanceof LockedPdf) throw new InputError("This PDF is locked against changes, so its pages can't be saved as a new PDF.");
        throw e;
      }
      writeOut(s, path, bytes);
      return say(`Saved ${pagesLabel(pages)} as ${path.split(/[\\/]/).pop()} in ${folder.root}.`);
    },
  },
  {
    name: "lock_pdf",
    title: "Save a copy locked with a password",
    description:
      "Save a copy of the PDF in the JuraPDF folder that needs a password to open (AES-256, as Acrobat and other readers use), choosing whether people may print it, copy its words or change it. The PDF being worked on doesn't change. Only do this when the user gives the password to use.",
    inputSchema: {
      type: "object",
      properties: {
        password: { type: "string", description: "At least 4 letters or numbers." },
        filename: { type: "string", description: 'Left out: the PDF\'s name with " (locked)".' },
        allow_printing: { type: "boolean", description: "true if left out." },
        allow_copying: { type: "boolean", description: "true if left out." },
        allow_changes: { type: "boolean", description: "false if left out." },
        overwrite: { type: "boolean" },
      },
      required: ["password"],
    },
    async run(s, a) {
      noExtras(a, ["password", "filename", "allow_printing", "allow_copying", "allow_changes", "overwrite"], "lock_pdf");
      const doc = needDoc(s);
      const folder = needFolder(s);
      const password = typeof a.password === "string" ? a.password : "";
      const problem = passwordProblem(password, password);
      if (problem) throw new InputError(problem);
      const choice = { password, print: bool(a.allow_printing, "allow_printing", true), copy: bool(a.allow_copying, "allow_copying", true), change: bool(a.allow_changes, "allow_changes", false) };
      const path = folder.pathFor(typeof a.filename === "string" && a.filename.trim() ? a.filename : lockedName(doc.name), [PDF_EXTENSION], "PDF");
      checkFree(s, path, a.overwrite);
      let bytes: Uint8Array<ArrayBuffer>;
      try {
        bytes = await lockPdf(doc.bytes, choice);
      } catch (e) {
        if (e instanceof LockedPdf) throw new InputError("This PDF already has a password or protection, so it can't be locked again.");
        throw e;
      }
      writeOut(s, path, bytes);
      return say(`Saved a locked copy as ${path.split(/[\\/]/).pop()} in ${folder.root}: it needs the password to open, and ${allowedText(choice)}.`);
    },
  },
  {
    name: "undo",
    title: "Undo your last change",
    description: "Take back the last change you made to the PDF (one step at a time).",
    inputSchema: { type: "object", properties: {} },
    run(s) {
      const undone = s.undo();
      if (!undone) return say(s.live?.connected ? "There's nothing of yours to undo here. (The user can undo any step in JuraPDF with its Undo button.)" : "There's nothing to undo.");
      return say(`Took back: ${undone}.`);
    },
  },
];

// Running a tool

export async function callTool(s: Session, name: string, args: unknown, signal?: AbortSignal): Promise<ToolResult> {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { content: [{ type: "text", text: `There's no tool called "${name}". The tools are: ${TOOLS.map((t) => t.name).join(", ")}.` }], isError: true };
  const run = async (): Promise<ToolResult> => {
    // Cancelled while waiting its turn: don't start.
    if (signal?.aborted) return cancelledResult();
    const snap = s.snapshot();
    s.signal = signal ?? null;
    s.wroteFile = false;
    try {
      const a = args === undefined || args === null ? {} : object(args, "The input");
      const result = await tool.run(s, a);
      // Cancelled at the very end: the change is taken back too (unless a file was already written).
      if (signal?.aborted && !s.wroteFile) {
        s.restore(snap);
        return cancelledResult();
      }
      return result;
    } catch (e) {
      s.restore(snap);
      if (e instanceof Cancelled || (signal?.aborted && !s.wroteFile)) return cancelledResult();
      if (e instanceof InputError) return { content: [{ type: "text", text: e.message }], isError: true };
      if (e instanceof LockedPdf) return { content: [{ type: "text", text: "This PDF is locked (it has a password or is protected against changes), so it can't be changed or read here." }], isError: true };
      const msg = e instanceof Error ? e.message : String(e);
      return { content: [{ type: "text", text: `Something went wrong inside JuraPDF (${msg}). The PDF wasn't changed by this. Try describe_pdf, or a different approach.` }], isError: true };
    } finally {
      s.signal = null;
    }
  };
  // One call at a time. Live: on the PDF open in the user's JuraPDF tab, with any change sent back to it.
  return s.serial(() => (s.live ? s.live.call(s, name, run, signal) : run()));
}

/** What a cancelled call says (Claude has stopped waiting, so it's mostly for logs and tests). */
export function cancelledResult(): ToolResult {
  return { content: [{ type: "text", text: "Cancelled: the call was stopped before it finished, and nothing was changed." }], isError: true };
}

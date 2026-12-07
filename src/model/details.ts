/**
 * A PDF's details (what Acrobat calls Document Properties): the title, author,
 * subject and keywords anyone can change, and facts about the file.
 */

/** The details that can be changed. */
export interface EditableDetails {
  title: string;
  author: string;
  subject: string;
  keywords: string;
}

export interface PdfDetails extends EditableDetails {
  /** The program it was made in (e.g. "Microsoft Word"). */
  creator: string;
  /** The program that wrote the PDF. */
  producer: string;
  created: Date | null;
  modified: Date | null;
}

export const DETAIL_FIELDS: { key: keyof EditableDetails; label: string; hint: string }[] = [
  { key: "title", label: "Title", hint: "Shown by other readers instead of the file's name" },
  { key: "author", label: "Author", hint: "Who wrote it" },
  { key: "subject", label: "Subject", hint: "What it's about, in a few words" },
  { key: "keywords", label: "Keywords", hint: "Words to find it by, with commas between" },
];

export const MOST_DETAIL = 1000;

/** A detail as it will be written: one line, spaces tidied, not too long. */
export function cleanDetail(v: unknown): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, MOST_DETAIL) : "";
}

export function cleanDetails(d: Partial<Record<keyof EditableDetails, unknown>>): EditableDetails {
  return { title: cleanDetail(d.title), author: cleanDetail(d.author), subject: cleanDetail(d.subject), keywords: cleanDetail(d.keywords) };
}

export function sameDetails(a: EditableDetails, b: EditableDetails): boolean {
  return DETAIL_FIELDS.every(({ key }) => cleanDetail(a[key]) === cleanDetail(b[key]));
}

/** The PDF version from the file's first line ("%PDF-1.7" → "1.7"), or "". */
export function pdfVersionOf(bytes: Uint8Array): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  return /%PDF-(\d\.\d)/.exec(head)?.[1] ?? "";
}

/** A date for the details window: "7 Dec 2026, 16:05", or "" when not known. */
export function detailDate(d: Date | null, locale?: string): string {
  if (!d || Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(locale, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

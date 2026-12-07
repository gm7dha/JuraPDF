/**
 * "Remove hidden information": the kinds of things a PDF can carry that don't
 * show on its pages (or that people forget are there), and how they're named.
 * Pure.
 */

export type HiddenKind = "details" | "attachments" | "notes" | "scripts" | "bookmarks" | "formAnswers";

export const HIDDEN_KINDS: readonly { kind: HiddenKind; name: string; hint: string }[] = [
  { kind: "details", name: "Details", hint: "The title, author, subject, keywords, the program it was made in and dates (other readers show them under Properties)" },
  { kind: "notes", name: "Notes and markings", hint: "Sticky notes and their replies, and highlights, drawings and stamps made in other readers (JuraPDF's own additions are part of the pages and stay)" },
  { kind: "attachments", name: "Attached files", hint: "Files carried inside the PDF" },
  { kind: "formAnswers", name: "Form answers", hint: "What's typed or ticked in the form boxes (the boxes stay, empty)" },
  { kind: "scripts", name: "Scripts", hint: "Small programs some readers run when the PDF opens or a box is used (date boxes keep their dates but lose their checks)" },
  { kind: "bookmarks", name: "Bookmarks", hint: "The list of headings readers show beside the pages" },
];

/** How many of each kind a PDF has (0: none). `covered`: changed words whose old words are still underneath. */
export type HiddenCounts = Record<HiddenKind, number> & { covered: number };

/** Words for a count, e.g. "3 notes", or "" for none. */
export function countLabel(kind: HiddenKind, n: number): string {
  if (!n) return "";
  switch (kind) {
    case "details":
      return n === 1 ? "1 detail" : `${n} details`;
    case "notes":
      return n === 1 ? "1 note or marking" : `${n} notes or markings`;
    case "attachments":
      return n === 1 ? "1 file" : `${n} files`;
    case "formAnswers":
      return n === 1 ? "1 box filled in" : `${n} boxes filled in`;
    case "scripts":
      return n === 1 ? "1 script" : `${n} scripts`;
    case "bookmarks":
      return n === 1 ? "1 bookmark" : `${n} bookmarks`;
  }
}

/** Words for the undo list. */
export function removedLabel(kinds: readonly HiddenKind[]): string {
  const names = HIDDEN_KINDS.filter((k) => kinds.includes(k.kind)).map((k) => k.name.toLowerCase());
  if (!names.length) return "tidy away leftovers";
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `remove ${list}`;
}

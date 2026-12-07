/**
 * Files attached to a PDF (a spreadsheet, the original Word file, photos…),
 * pure parts: names, kinds and how they're listed. The files are only ever
 * saved to the computer, never opened inside JuraPDF.
 */

/** A file carried inside the PDF. */
export interface Attachment {
  /** Its name in the PDF's list of attached files (unique). */
  key: string;
  /** Its file name. */
  name: string;
  description: string;
  /** Its size in bytes, or null if the PDF doesn't say and it can't be read. */
  size: number | null;
  modified: Date | null;
}

/** The most a file to attach may be: big PDFs get slow to change. */
export const MOST_ATTACHMENT_BYTES = 100 * 1024 * 1024;

const KINDS: Record<string, [string, string]> = {
  pdf: ["application/pdf", "PDF document"],
  txt: ["text/plain", "Text file"],
  csv: ["text/csv", "Spreadsheet (CSV)"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Excel spreadsheet"],
  xls: ["application/vnd.ms-excel", "Excel spreadsheet"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Word document"],
  doc: ["application/msword", "Word document"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "PowerPoint slides"],
  png: ["image/png", "PNG picture"],
  jpg: ["image/jpeg", "JPG picture"],
  jpeg: ["image/jpeg", "JPG picture"],
  gif: ["image/gif", "GIF picture"],
  zip: ["application/zip", "Zip file"],
  xml: ["application/xml", "XML file"],
  json: ["application/json", "JSON file"],
  dxf: ["image/vnd.dxf", "Drawing (DXF)"],
  dwg: ["image/vnd.dwg", "Drawing (DWG)"],
  stl: ["model/stl", "3D model (STL)"],
  step: ["model/step", "3D model (STEP)"],
  stp: ["model/step", "3D model (STEP)"],
  html: ["text/html", "Web page"],
  htm: ["text/html", "Web page"],
};

const extOf = (name: string) => (/\.([a-z0-9]{1,8})$/i.exec(name)?.[1] ?? "").toLowerCase();

/** The file's type for the PDF ("application/pdf"), from its name. */
export function mimeFor(name: string): string {
  return KINDS[extOf(name)]?.[0] ?? "application/octet-stream";
}

/** What kind of file it is, in words ("Excel spreadsheet"), from its name. */
export function kindOf(name: string): string {
  const ext = extOf(name);
  return KINDS[ext]?.[1] ?? (ext ? `${ext.toUpperCase()} file` : "File");
}

/** The file's own extension, for the Save window (".xlsx"), or "" if it has none. */
export function extensionOf(name: string): string {
  const ext = extOf(name);
  return ext ? `.${ext}` : "";
}

/** A file name that's safe to save with: no folders, no odd letters, never empty. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const clean = base.replace(/[\u0000-\u001f<>:"|?*]/g, "_").replace(/^\.+/, "").trim().slice(0, 200);
  return clean || "Attached file";
}

/** `name`, or "name (2).ext" and so on, so it doesn't clash with any in `taken` (any capitals). */
export function freshName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map((t) => t.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  const ext = extensionOf(name);
  const stem = ext ? name.slice(0, -ext.length) : name;
  for (let n = 2; ; n++) {
    const next = `${stem} (${n})${ext}`;
    if (!used.has(next.toLowerCase())) return next;
  }
}

/** "3 attached files" / "1 attached file". */
export function attachmentsCount(n: number): string {
  return `${n} attached ${n === 1 ? "file" : "files"}`;
}

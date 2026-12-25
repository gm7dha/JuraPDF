/**
 * Opening PDFs from the computer and saving them back.
 *
 * In Chrome and Edge this uses the browser's real Open and Save windows.
 * Other browsers (Safari, Firefox) open with the ordinary file picker and
 * save by downloading, or through the Share list on an iPad.
 */
import { isPdfName, looksLikePdf, openProblem, PDF_EXTENSION, PDF_MIME, nameFromFileName } from "../model/pdfFile";
import { useStore } from "../model/store";
import { tabWithFile } from "../model/tabs";
import { loadPdf, NeedsPassword, pageSizes } from "../pdf/pdfjs";
import { primeForEditing, sizesNow } from "../pdf/watermark";
import { blankPdf } from "../pdf/pages";
import { newPageSize, pageCount, type NewPdfChoice } from "../model/newPdf";
import { downloadFile, safeFileName } from "./download";
import { isIPadOrIPhone, shareFile } from "./shareOut";

/** From this many pages on, page sizes are read with pdf-lib when opening (see sizesNow). */
const MANY_PAGES = 300;

// The File System Access API isn't in TypeScript's built-in types yet.
interface WritableFile {
  write(data: Blob | string): Promise<void>;
  close(): Promise<void>;
}
interface FileHandle {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<WritableFile>;
}
interface PickerOptions {
  suggestedName?: string;
  types?: { description: string; accept: Record<string, string[]> }[];
  excludeAcceptAllOption?: boolean;
  multiple?: boolean;
}
type PickerWindow = Window & {
  showSaveFilePicker?: (o: PickerOptions) => Promise<FileHandle>;
  showOpenFilePicker?: (o: PickerOptions) => Promise<FileHandle[]>;
};

const PDF_TYPES = [{ description: "PDF document", accept: { [PDF_MIME]: [PDF_EXTENSION] } }];

const isCancel = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

/** Ask for a PDF and open it. */
export async function openFromFile(): Promise<void> {
  try {
    const file = await pickPdfFile();
    if (file) await openFile(file);
  } catch (e) {
    useStore.getState().showToast(`Couldn't open: ${e instanceof Error ? e.message : String(e)}`, "error");
  }
}

/** Ask for a PDF file from the computer. Null if nothing was chosen. */
export async function pickPdfFile(): Promise<File | null> {
  const w = window as PickerWindow;
  if (w.showOpenFilePicker) {
    try {
      const [handle] = await w.showOpenFilePicker({ types: PDF_TYPES });
      return handle ? await handle.getFile() : null;
    } catch (e) {
      if (isCancel(e)) return null;
      throw e;
    }
  }
  // Other browsers: the ordinary file picker. (If it's closed without a choice, nothing more happens.)
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = `${PDF_EXTENSION},${PDF_MIME}`;
    input.className = "file-input";
    input.onchange = () => {
      const file = input.files?.[0] ?? null;
      input.remove();
      resolve(file);
    };
    input.oncancel = () => {
      input.remove();
      resolve(null);
    };
    document.body.appendChild(input);
    input.click();
  });
}

/** A kind of file to save or pick: e.g. { description: "PNG picture", mime: "image/png", ext: ".png" }. */
export interface FileKind {
  description: string;
  mime: string;
  ext: string;
}

export const PDF_KIND: FileKind = { description: "PDF document", mime: PDF_MIME, ext: PDF_EXTENSION };

/**
 * Write a file to the computer: the Save window where there is one, the Share
 * list on an iPad or iPhone (shareOut.ts: OneDrive, Save to Files…), else a
 * download. Gives the name it was saved as and whether it was downloaded, or
 * null if the Save window was closed.
 */
export async function writeFile(data: Blob, suggested: string, kind: FileKind): Promise<{ name: string; downloaded: boolean } | null> {
  const w = window as PickerWindow;
  if (w.showSaveFilePicker) {
    try {
      const handle = await w.showSaveFilePicker({ suggestedName: suggested, types: [{ description: kind.description, accept: { [kind.mime]: [kind.ext] } }] });
      const out = await handle.createWritable();
      await out.write(data);
      await out.close();
      return { name: handle.name, downloaded: false };
    } catch (e) {
      if (isCancel(e)) return null;
      throw e;
    }
  }
  if (isIPadOrIPhone()) {
    const shared = await shareFile(data, suggested, kind.mime);
    if (shared === "cancelled") return null;
    if (shared === "shared") return { name: suggested, downloaded: false };
  }
  downloadFile(data, suggested, kind.mime);
  return { name: suggested, downloaded: true };
}

/** Write a PDF to the computer (see writeFile). */
export function writePdf(bytes: Uint8Array<ArrayBuffer>, suggested: string): Promise<{ name: string; downloaded: boolean } | null> {
  return writeFile(new Blob([bytes], { type: PDF_MIME }), suggested, PDF_KIND);
}

/** Ask for one or more files of these kinds. An empty list if nothing was chosen. */
export async function pickFiles(kinds: FileKind[], description: string): Promise<File[]> {
  const w = window as PickerWindow;
  if (w.showOpenFilePicker) {
    try {
      const accept: Record<string, string[]> = {};
      for (const k of kinds) accept[k.mime] = [...(accept[k.mime] ?? []), k.ext];
      const handles = await w.showOpenFilePicker({ types: [{ description, accept }], multiple: true });
      return Promise.all(handles.map((h) => h.getFile()));
    } catch (e) {
      if (isCancel(e)) return [];
      throw e;
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = kinds.flatMap((k) => [k.ext, k.mime]).join(",");
    input.className = "file-input";
    input.onchange = () => {
      const files = [...(input.files ?? [])];
      input.remove();
      resolve(files);
    };
    input.oncancel = () => {
      input.remove();
      resolve([]);
    };
    document.body.appendChild(input);
    input.click();
  });
}

/** Ask for any files at all (to attach to the PDF). An empty list if nothing was chosen. */
export async function pickAnyFiles(): Promise<File[]> {
  const w = window as PickerWindow;
  if (w.showOpenFilePicker) {
    try {
      const handles = await w.showOpenFilePicker({ multiple: true });
      return Promise.all(handles.map((h) => h.getFile()));
    } catch (e) {
      if (isCancel(e)) return [];
      throw e;
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.className = "file-input";
    input.onchange = () => {
      const files = [...(input.files ?? [])];
      input.remove();
      resolve(files);
    };
    input.oncancel = () => {
      input.remove();
      resolve([]);
    };
    document.body.appendChild(input);
    input.click();
  });
}

let opened = 0;

/** Start a new PDF of blank pages (the New PDF window) and show it. Returns true if it worked. */
export async function startNewPdf(choice: NewPdfChoice): Promise<boolean> {
  try {
    const bytes = await blankPdf(pageCount(choice.pages), newPageSize(choice.size, choice.landscape));
    const name = `${safeFileName(choice.name.replace(/\.pdf$/i, ""), "New PDF")}${PDF_EXTENSION}`;
    return await openFile(new File([bytes], name, { type: PDF_MIME }), undefined, true);
  } catch (e) {
    useStore.getState().showToast(`Couldn't start a new PDF: ${e instanceof Error ? e.message : String(e)}`, "error");
    return false;
  }
}

/** Open a PDF (from a picker, dropped on the window, double-clicked once installed, or just started). Returns true if it worked. */
export async function openFile(file: File, password?: string, fresh = false): Promise<boolean> {
  const s = useStore.getState();
  s.setOpening(file.name);
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!looksLikePdf(bytes)) {
      s.showToast(
        isPdfName(file.name) ? `${file.name} doesn't look like a PDF inside. It may be damaged.` : `${file.name} isn't a PDF. JuraPDF opens PDF files.`,
        "error",
      );
      return false;
    }
    // The same file opened again: its tab is shown (with any changes made to it since).
    const again = !password && !fresh ? tabWithFile(s.tabs, file.name, bytes.length) : undefined;
    if (again) {
      if (again.id !== s.activeTab) s.switchTab(again.id);
      s.showToast(`${nameFromFileName(file.name)} is already open`);
      return true;
    }
    const doc = await loadPdf(bytes, password);
    // Very long PDFs: their page sizes come quicker from reading the file once than from pdf.js page by page.
    const sizes = (!password && doc.numPages > MANY_PAGES ? await sizesNow(bytes) : null) ?? (await pageSizes(doc));
    s.askPassword(null);
    // Messages about files that wouldn't open are out of date once one has.
    for (const t of s.toasts) if (t.kind === "error" && /^Couldn't open|isn't a PDF|doesn't look like a PDF/.test(t.text)) s.dismissToast(t.id);
    s.setPdf({ fileName: file.name, bytes, doc, sizes, password, openId: ++opened });
    // Once the first pages are showing, get it ready for changes in the background, so the first one is quick.
    if (!password && doc.numPages <= MANY_PAGES) setTimeout(() => void primeForEditing(bytes), 1500);
    return true;
  } catch (e) {
    if (e instanceof NeedsPassword) {
      s.askPassword({ file, wrong: e.wrong });
      return false;
    }
    s.showToast(`Couldn't open ${file.name}: ${openProblem(e instanceof Error ? e.message : String(e))}`, "error");
    return false;
  } finally {
    useStore.getState().setOpening(null);
  }
}

/** Save the PDF to the computer (always asks where; Safari and Firefox download it). */
export async function saveToFile(): Promise<void> {
  const s = useStore.getState();
  const pdf = s.pdf;
  if (!pdf) return;
  const suggested = `${safeFileName(nameFromFileName(pdf.fileName), "Document")}${PDF_EXTENSION}`;
  try {
    const saved = await writePdf(pdf.bytes, suggested);
    if (!saved) return;
    s.markSaved(saved.name);
    s.showToast(saved.downloaded ? `Saved ${saved.name} to your Downloads folder` : `Saved ${saved.name}`, "success");
  } catch (e) {
    s.showToast(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`, "error");
  }
}

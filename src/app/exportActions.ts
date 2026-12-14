/**
 * Saving out: pages as pictures (PNG or JPG; several go in one .zip), and all
 * the words as a text file. The open PDF doesn't change.
 */
import { pagesLabel, targetPages } from "../model/pages";
import { nameFromFileName } from "../model/pdfFile";
import { useStore } from "../model/store";
import { documentText, pageText } from "../model/textOut";
import { makeZip } from "../model/zip";
import { partName } from "../model/pages";
import { splitPdf } from "../pdf/pages";
import { LockedPdf } from "../pdf/watermark";
import { areaPicture, pagePicture, pageTextBits } from "../pdf/pdfjs";
import type { Area } from "../model/zoomBox";
import { safeFileName } from "./download";
import { writeFile, type FileKind } from "./fileActions";

const say = (text: string, kind: "info" | "error" | "success" = "info") => useStore.getState().showToast(text, kind);

const KINDS: Record<"png" | "jpg" | "zip" | "txt", FileKind> = {
  png: { description: "PNG picture", mime: "image/png", ext: ".png" },
  jpg: { description: "JPG picture", mime: "image/jpeg", ext: ".jpg" },
  zip: { description: "Zip file", mime: "application/zip", ext: ".zip" },
  txt: { description: "Text file", mime: "text/plain", ext: ".txt" },
};

/** Pictures this many dots to the inch: sharp enough to print, small enough to send. */
export const PICTURE_DPI = 200;

let busy = false;

const baseName = () => safeFileName(nameFromFileName(useStore.getState().pdf?.fileName ?? "Document"), "Document");

function saidSaved(what: string, saved: { name: string; downloaded: boolean } | null) {
  if (saved) say(`Saved ${what} as ${saved.name}${saved.downloaded ? " to your Downloads folder" : ""}.`, "success");
}

/** Save the chosen pages as pictures: one page as a single picture, several in a .zip. */
export async function savePagesAsPictures(type: "png" | "jpg" = "png"): Promise<void> {
  const s = useStore.getState();
  if (busy || !s.pdf) return;
  busy = true;
  try {
    const pages = targetPages(s.selected, s.currentPage, s.pdf.sizes.length);
    const doc = s.pdf.doc;
    const ext = KINDS[type].ext;
    if (pages.length > 1) say(`Making ${pages.length} pictures…`);
    const files: { name: string; bytes: Uint8Array }[] = [];
    for (const p of pages) files.push({ name: `${baseName()} - page ${p + 1}${ext}`, bytes: await pagePicture(doc, p, PICTURE_DPI, type) });
    const what = pages.length === 1 ? `page ${pages[0] + 1}` : pagesLabel(pages);
    if (files.length === 1) {
      saidSaved(`${what} as a picture`, await writeFile(new Blob([files[0].bytes as Uint8Array<ArrayBuffer>], { type: KINDS[type].mime }), files[0].name, KINDS[type]));
    } else {
      saidSaved(`${what} as pictures in a zip file`, await writeFile(new Blob([makeZip(files)], { type: KINDS.zip.mime }), `${baseName()} (${what}).zip`, KINDS.zip));
    }
  } catch (e) {
    say(`Couldn't save the pictures: ${e instanceof Error ? e.message : String(e)}`, "error");
  } finally {
    busy = false;
  }
}

/** Save every word of the PDF as a text file, page by page. */
export async function saveWordsAsText(): Promise<void> {
  const s = useStore.getState();
  if (busy || !s.pdf) return;
  busy = true;
  try {
    const doc = s.pdf.doc;
    const pages: { page: number; text: string }[] = [];
    for (let p = 0; p < doc.numPages; p++) pages.push({ page: p + 1, text: pageText(await pageTextBits(doc, p)) });
    if (pages.every((p) => !p.text)) {
      say("This PDF has no words that can be picked, so there's nothing to save. If it's a scan, try Read words in pictures first.", "error");
      return;
    }
    const text = documentText(pages);
    saidSaved("the words", await writeFile(new Blob([text], { type: "text/plain;charset=utf-8" }), `${baseName()}.txt`, KINDS.txt));
  } catch (e) {
    say(`Couldn't save the words: ${e instanceof Error ? e.message : String(e)}`, "error");
  } finally {
    busy = false;
  }
}

/** Split the PDF into several PDFs (one per group of pages), saved together in a zip file. */
export async function saveSplit(groups: number[][], titles?: (string | undefined)[]): Promise<boolean> {
  const s = useStore.getState();
  if (busy || !s.pdf) return false;
  if (groups.length < 2) {
    say("That would make just one PDF, the same as this one. Choose fewer pages in each.", "info");
    return false;
  }
  busy = true;
  try {
    const parts = await splitPdf(s.pdf.bytes, groups);
    const files = parts.map((bytes, i) => ({ name: partName(baseName(), i, parts.length, groups[i], titles?.[i]), bytes }));
    const saved = await writeFile(new Blob([makeZip(files)], { type: KINDS.zip.mime }), `${baseName()} (split into ${parts.length}).zip`, KINDS.zip);
    saidSaved(`${parts.length} PDFs in a zip file`, saved);
    return !!saved;
  } catch (e) {
    say(e instanceof LockedPdf ? "This PDF is locked against changes, so it can't be split." : `Couldn't split the PDF: ${e instanceof Error ? e.message : String(e)}`, "error");
    return false;
  } finally {
    busy = false;
  }
}

/**
 * Copy a picture of part of a page, to paste into an email or a document. If the
 * browser won't put pictures on the clipboard, it's saved as a PNG instead.
 */
export function copyAreaPicture(area: Area): void {
  const s = useStore.getState();
  const doc = s.pdf?.doc;
  if (!doc) return;
  const index = area.page;
  // Made at once (a promise of the picture), while the browser still counts it as the click's doing.
  const picture = areaPicture(doc, index, area, PICTURE_DPI);
  const name = `${baseName()} - page ${index + 1} (part).png`;
  const saveInstead = async () => {
    try {
      saidSaved("that part of the page", await writeFile(await picture, name, KINDS.png));
    } catch {
      say("Sorry, that part of the page couldn't be made into a picture.", "error");
    }
  };
  if (typeof ClipboardItem !== "function" || !navigator.clipboard?.write) {
    void saveInstead();
    return;
  }
  navigator.clipboard.write([new ClipboardItem({ "image/png": picture })]).then(
    () => say(`Copied a picture of that part of page ${index + 1}: paste it into an email or a document.`, "success"),
    () => void saveInstead(),
  );
}

/**
 * Replacing words found by the search bar: each run of words with a place
 * found in it is covered over and written again with the new words (in the
 * PDF's own font where it has the letters), like changing words with the
 * pencil; words JuraPDF added are changed in place. One undo step.
 */
import { planReplace, replaceLabel } from "../model/replace";
import type { SearchHit } from "../model/search";
import { useStore } from "../model/store";
import { addItems, AddProblem, changeItems } from "../pdf/additions";
import { keptIn } from "../pdf/items";
import { drawPage, pageBitDetails, type BitDetails, type PDFDocumentProxy } from "../pdf/pdfjs";
import { LockedPdf } from "../pdf/watermark";
import type { AddItem } from "../model/additions";
import { wordsChangeFor } from "./addActions";
import { applyChange } from "./editing";

const say = (text: string, kind: "info" | "error" = "info") => useStore.getState().showToast(text, kind);

let busy = false;
export const replacing = () => busy;

/** The page drawn, to read the words' colours from (the one on show, or one drawn now at a modest size). */
async function drawnPage(doc: PDFDocumentProxy, page: number): Promise<HTMLCanvasElement | null> {
  const shown = document.querySelector<HTMLCanvasElement>(`.page[data-page="${page + 1}"] .page-canvas canvas`);
  if (shown) return shown;
  try {
    const canvas = document.createElement("canvas");
    await drawPage(await doc.getPage(page + 1), canvas, 1.5, 1).promise;
    return canvas;
  } catch {
    return null;
  }
}

/**
 * Replace the place being shown ("this") or every place found ("all") with
 * `replacement` ("" takes the words out).
 */
export async function replaceFound(which: "this" | "all", replacement: string): Promise<void> {
  const s = useStore.getState();
  const pdf = s.pdf;
  const search = s.search;
  if (!pdf || !search || busy) return;
  if (which === "all" && search.read < search.total) {
    say("Still looking through the pages: try again in a moment.");
    return;
  }
  const hits: SearchHit[] = which === "this" ? (search.current >= 0 ? [search.hits[search.current]] : []) : search.hits;
  if (!hits.length) return;
  busy = true;
  try {
    const kept = await keptIn(pdf.bytes);
    const details = new Map<number, BitDetails[]>();
    for (const page of new Set(hits.map((h) => h.page))) details.set(page, await pageBitDetails(pdf.doc, page));
    const plan = planReplace(hits, replacement, details, kept);
    const items: AddItem[] = [];
    const canvases = new Map<number, HTMLCanvasElement | null>();
    for (const { page, run, text } of plan.runs) {
      if (!canvases.has(page)) canvases.set(page, await drawnPage(pdf.doc, page));
      items.push(wordsChangeFor(run, page, text, canvases.get(page)));
    }
    const { changes, done, skipped } = plan;
    if (useStore.getState().pdf !== pdf) return;
    if (!items.length && !changes.length) {
      say(skipped ? "Those words run sideways or upside down, so they can't be replaced here yet." : "Nothing to replace.");
      return;
    }
    let bytes = pdf.bytes;
    if (changes.length) bytes = await changeItems(bytes, changes);
    if (items.length) bytes = await addItems(bytes, items);
    if (useStore.getState().pdf !== pdf) return;
    await applyChange(bytes, replaceLabel(search.query, replacement, done));
    say(`${replacement ? "Replaced" : "Took out"} ${done === 1 ? "1 place" : `${done} places`}.${skipped ? ` ${skipped} couldn't be (words that run sideways or upside down).` : ""}`);
  } catch (e) {
    say(e instanceof LockedPdf || e instanceof AddProblem ? e.message : `Couldn't replace the words: ${e instanceof Error ? e.message : String(e)}`, "error");
  } finally {
    busy = false;
  }
}

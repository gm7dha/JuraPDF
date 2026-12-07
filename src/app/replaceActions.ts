/**
 * Replacing words found by the search bar: each run of words with a place
 * found in it is covered over and written again with the new words (in the
 * PDF's own font where it has the letters), like changing words with the
 * pencil; words JuraPDF added are changed in place. One undo step.
 */
import type { Kept } from "../model/additions";
import { applyEdits, editsFor, replaceInText, replaceLabel } from "../model/replace";
import type { SearchHit } from "../model/search";
import { useStore } from "../model/store";
import { addItems, AddProblem, changeItems } from "../pdf/additions";
import { keptIn } from "../pdf/items";
import { drawPage, pageBitDetails, type BitDetails, type PDFDocumentProxy } from "../pdf/pdfjs";
import { LockedPdf } from "../pdf/watermark";
import type { AddItem, WordsItem } from "../model/additions";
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
    const items: AddItem[] = [];
    const changes: { page: number; id: number; next: AddItem }[] = [];
    let skipped = 0;
    let done = 0;
    for (const [page, bits] of editsFor(hits, replacement)) {
      const details: BitDetails[] = await pageBitDetails(pdf.doc, page);
      const onPage: Kept[] = kept[page] ?? [];
      const hitsHere = hits.filter((h) => h.page === page);
      // Words JuraPDF added: changed in place, the letters each hit matched found in their words.
      const mine = new Map<number, string[]>();
      for (const h of hitsHere) {
        const marks = h.pieces.map((p) => details[p.bit]?.mark ?? null);
        if (marks[0] === null || !marks.every((m) => m === marks[0])) continue;
        mine.set(marks[0], [...(mine.get(marks[0]) ?? []), h.pieces.map((p) => details[p.bit].str.slice(p.from, p.to)).join(" ")]);
      }
      for (const [id, matched] of mine) {
        const k = onPage.find((x) => x.id === id);
        const next = k?.item.kind === "words" ? replaceInText(k.item.text, matched, replacement) : null;
        if (!k || next === null) skipped += matched.length;
        else {
          changes.push({ page, id, next: { ...(k.item as WordsItem), text: next } });
          done += matched.length;
        }
      }
      // The page's own words: each run with a change is covered and written again.
      let canvas: HTMLCanvasElement | null | undefined;
      const counted = new Set<SearchHit>();
      for (const [bit, edits] of bits) {
        const d = details[bit];
        if (!d || d.mark !== null) continue;
        const owners = hitsHere.filter((h) => h.pieces.some((p) => p.bit === bit));
        if (!d.run) {
          for (const h of owners) if (!counted.has(h)) (counted.add(h), skipped++);
          continue;
        }
        if (canvas === undefined) canvas = await drawnPage(pdf.doc, page);
        items.push(wordsChangeFor(d.run, page, applyEdits(d.str, edits), canvas));
        for (const h of owners) if (!counted.has(h)) (counted.add(h), done++);
      }
    }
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

/**
 * Scanned PDFs: when a PDF opens, its pages are checked in the background for
 * words of their own. If most have none (a scan), the scan bar offers to read
 * the words in them. While reading, the same bar shows how far it's got and a
 * Stop button.
 */
import { create } from "zustand";

import { offerToRead, pagesWithoutWords } from "../model/ocr";
import { useStore } from "../model/store";
import { letterCounts } from "../pdf/pdfjs";
import { readWordsInPictures } from "./ocrActions";

interface ScanState {
  /** The open PDF's pages without words of their own, when it looks scanned and the offer hasn't been turned down. */
  offer: number[] | null;
  /** Which opened file the offer is for. */
  openId: number;
}

export const useScan = create<ScanState>(() => ({ offer: null, openId: -1 }));

/** The PDFs whose offer was turned down (by file name and size), so it isn't made again while JuraPDF is open. */
const declined = new Set<string>();
const keyOf = (name: string, size: number) => `${name}|${size}`;

/** Look through a newly opened PDF for pages without words. Big PDFs are checked in steps so nothing waits. */
async function checkForScans(openId: number): Promise<void> {
  const pdf = useStore.getState().pdf;
  if (!pdf || declined.has(keyOf(pdf.fileName, pdf.bytes.length))) return;
  const counts = await letterCounts(pdf.doc, () => useStore.getState().pdf?.openId !== openId);
  if (!counts || useStore.getState().pdf?.openId !== openId) return;
  useScan.setState({ offer: offerToRead(counts) ? pagesWithoutWords(counts) : null, openId });
}

/** Read the words on every page that has none of its own (all of them, if picked from the More list). */
export async function readScannedPages(): Promise<void> {
  const s = useStore.getState();
  if (!s.pdf || s.reading !== null) return;
  let pages = useScan.getState().openId === s.pdf.openId ? useScan.getState().offer : null;
  if (!pages) {
    const counts = await letterCounts(s.pdf.doc, () => false);
    pages = counts ? pagesWithoutWords(counts) : [];
  }
  useScan.setState({ offer: null });
  if (!pages.length) {
    s.showToast("Every page already has words of its own: there are no scanned pages to read.", "info");
    return;
  }
  await readWordsInPictures(pages);
}

/** "Not now": no offer for this PDF again while JuraPDF stays open. */
export function declineScanOffer(): void {
  const pdf = useStore.getState().pdf;
  if (pdf) declined.add(keyOf(pdf.fileName, pdf.bytes.length));
  useScan.setState({ offer: null });
}

// A new file opened: check it (after a moment, so opening and the first pages come first).
useStore.subscribe((s, prev) => {
  if (!s.pdf || s.pdf.openId === prev.pdf?.openId) return;
  useScan.setState({ offer: null, openId: s.pdf.openId });
  const id = s.pdf.openId;
  setTimeout(() => void checkForScans(id), 600);
});

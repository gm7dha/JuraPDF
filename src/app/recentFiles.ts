/**
 * Recent PDFs, kept in this browser (IndexedDB) so they open again with one
 * click: at the page you were reading, with any changes you hadn't saved yet.
 * Nothing leaves the computer. Settings can turn it off (and forget them all).
 */
import { useSyncExternalStore } from "react";

import { keepsRecent, recentKey, withRecent, type RecentPdf } from "../model/recent";
import { PDF_MIME } from "../model/pdfFile";
import { hasUnsavedChanges, useStore } from "../model/store";
import { tabWithFile } from "../model/tabs";
import { openFile } from "./fileActions";

const DB_NAME = "jurapdf";
const LIST = "recent";
const BYTES = "recentBytes";
const SETTING = "jurapdf.recent";

let list: RecentPdf[] = [];
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

/** The recent PDFs, newest first (updates the component when they change). */
export function useRecent(): RecentPdf[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => list,
  );
}

export function recentIsOn(): boolean {
  try {
    return keepsRecent(localStorage.getItem(SETTING));
  } catch {
    return true;
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(LIST, { keyPath: "key" });
      req.result.createObjectStore(BYTES);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function ask<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Read the list from the browser (once, at the start). */
export async function loadRecent(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const d = await db();
    const all = await ask(d.transaction(LIST).objectStore(LIST).getAll() as IDBRequest<RecentPdf[]>);
    list = all.sort((a, b) => b.at - a.at);
    tell();
  } catch {
    // Private windows in some browsers have no IndexedDB: there's simply no list.
  }
}

/** Remember a PDF (and its bytes, if given), keeping the list in bounds. */
async function remember(entry: RecentPdf, bytes: Uint8Array | null): Promise<void> {
  const { list: next, dropped } = withRecent(list, entry);
  list = next;
  tell();
  try {
    const d = await db();
    const tx = d.transaction([LIST, BYTES], "readwrite");
    const kept = next.some((r) => r.key === entry.key);
    if (kept) {
      tx.objectStore(LIST).put(entry);
      if (bytes) tx.objectStore(BYTES).put(bytes, entry.key);
    }
    for (const key of dropped) {
      tx.objectStore(LIST).delete(key);
      tx.objectStore(BYTES).delete(key);
    }
    await done(tx);
  } catch {
    // Out of room or not allowed: the PDF just isn't kept.
  }
}

/** Forget one recent PDF. */
export async function forgetRecent(key: string): Promise<void> {
  list = list.filter((r) => r.key !== key);
  tell();
  try {
    const tx = (await db()).transaction([LIST, BYTES], "readwrite");
    tx.objectStore(LIST).delete(key);
    tx.objectStore(BYTES).delete(key);
    await done(tx);
  } catch {
    /* nothing kept */
  }
}

/** Forget every recent PDF. */
export async function forgetAllRecent(): Promise<void> {
  list = [];
  tell();
  try {
    const tx = (await db()).transaction([LIST, BYTES], "readwrite");
    tx.objectStore(LIST).clear();
    tx.objectStore(BYTES).clear();
    await done(tx);
  } catch {
    /* nothing kept */
  }
}

/** Turn keeping recent PDFs on or off (off forgets them all). */
export function setRecentOn(on: boolean): void {
  try {
    localStorage.setItem(SETTING, on ? "on" : "off");
  } catch {
    /* not kept */
  }
  if (!on) void forgetAllRecent();
  else noteNow(true);
}

/** Open a recent PDF again: at the page it was at, still marked unsaved if it was. */
export async function openRecent(entry: RecentPdf): Promise<void> {
  const s = useStore.getState();
  let bytes: Uint8Array | undefined;
  try {
    bytes = await ask((await db()).transaction(BYTES).objectStore(BYTES).get(entry.key) as IDBRequest<Uint8Array | undefined>);
  } catch {
    bytes = undefined;
  }
  if (!bytes) {
    s.showToast(`${entry.name} isn't kept in this browser any more. Open it from your computer instead.`, "error");
    void forgetRecent(entry.key);
    return;
  }
  const file = new File([bytes as Uint8Array<ArrayBuffer>], entry.name, { type: PDF_MIME });
  // Already open in a tab: that tab is shown as it is.
  if (tabWithFile(s.tabs, entry.name, bytes.length)) {
    await openFile(file);
    return;
  }
  if (!(await openFile(file))) return;
  if (entry.unsaved) useStore.setState({ savedBytes: null });
  const page = Math.min(entry.page, (useStore.getState().pdf?.sizes.length ?? 1) - 1);
  if (page > 0) setTimeout(() => useStore.getState().goToPage(page), 0);
}

// Keeping the open PDF up to date in the list: its bytes after each change, and the page being read.
let timer: ReturnType<typeof setTimeout> | undefined;
let lastBytes: Uint8Array | null = null;
let lastKey: string | null = null;

function noteNow(force = false): void {
  const s = useStore.getState();
  const pdf = s.pdf;
  if (!pdf || !recentIsOn()) return;
  const key = recentKey(pdf.fileName);
  const changed = force || pdf.bytes !== lastBytes || key !== lastKey;
  const entry: RecentPdf = {
    key,
    name: pdf.fileName,
    pages: pdf.sizes.length,
    page: s.currentPage,
    at: changed ? Date.now() : (list.find((r) => r.key === key)?.at ?? Date.now()),
    size: pdf.bytes.length,
    unsaved: hasUnsavedChanges(s),
  };
  lastBytes = pdf.bytes;
  lastKey = key;
  void remember(entry, changed ? pdf.bytes : null);
}

/** Start keeping the list up to date (once, at the start). */
export function keepRecentUpToDate(): void {
  void loadRecent();
  useStore.subscribe((s, old) => {
    if (!s.pdf) return;
    const big = s.pdf !== old.pdf || s.savedBytes !== old.savedBytes || s.savedAs !== old.savedAs;
    if (!big && s.currentPage === old.currentPage) return;
    clearTimeout(timer);
    // A new file or a change is noted soon; the page being read once reading settles.
    timer = setTimeout(() => noteNow(), big ? 400 : 1500);
  });
  // Closing the tab mid-wait still notes where you were.
  window.addEventListener("pagehide", () => {
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
      noteNow();
    }
  });
}

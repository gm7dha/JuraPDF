import { create } from "zustand";

import type { PDFDocumentProxy } from "../pdf/pdfjs";
import { pickPages, type ClickKind } from "./pages";
import type { Draft, Placing } from "./additions";
import type { CompareState } from "./compare";
import type { OpenNote } from "./notes";
import type { SearchState } from "./search";
import type { Mark } from "./redact";
import { readSideWidths, type GridSize } from "./sidePanel";
import { clampZoom, type Size, type ZoomMode } from "./zoom";
import { NO_TRAIL, noteJump, stepBack, stepForward, type PageTrail } from "./pageTrail";
import { moveTab, tabAfterClosing, withTabAfter, type Tab } from "./tabs";

/** The PDF that's open. */
export interface OpenPdf {
  /** The file's name, e.g. "Report.pdf". */
  fileName: string;
  /** The file as it is now (as opened, plus any changes). */
  bytes: Uint8Array<ArrayBuffer>;
  /** Which opening of a file this is: the same through changes, new for each file opened. */
  openId: number;
  /** pdf.js's reader for it (draws the pages). */
  doc: PDFDocumentProxy;
  /** Each page's size in points, as it shows. */
  sizes: Size[];
  /** The password it was opened with, if it has one. */
  password?: string;
}

export type SidePane = "pages" | "bookmarks" | "notes" | "files" | "changes";

export type DialogName = "batch" | "compress" | "details" | "formBoxes" | "pageLabels" | "paperSize" | "scanOrder" | "sanitize" | "split" | "help" | "headers" | "lock" | "newPdf" | "overlay" | "password" | "print" | "revisions" | "sign" | "stamp" | "watermark" | "whatsNew" | "findTool" | null;

/** A version of the PDF to go back or forward to, and what changed it (for "Undo add watermark"). */
export interface Snapshot {
  pdf: OpenPdf;
  label: string;
}

export interface Toast {
  id: number;
  text: string;
  kind: "info" | "success" | "error";
}

/** A file waiting for its password. */
export interface PendingPassword {
  file: File;
  wrong: boolean;
}

/** True when the PDF has changes not yet saved to a file. */
export function hasUnsavedChanges(s: { pdf: OpenPdf | null; savedBytes: Uint8Array | null }): boolean {
  return !!s.pdf && s.pdf.bytes !== s.savedBytes;
}

/** True when any open PDF (the one on show or one in another tab) has changes not yet saved. */
export function anyUnsavedChanges(s: { pdf: OpenPdf | null; savedBytes: Uint8Array | null; tabs: readonly PdfTab[] }): boolean {
  return hasUnsavedChanges(s) || s.tabs.some((t) => t.place && hasUnsavedChanges(t.place));
}

/** Where a PDF in a tab that isn't on show had got to. */
export interface TabPlace {
  pdf: OpenPdf;
  past: Snapshot[];
  future: Snapshot[];
  savedAs: string | null;
  savedBytes: Uint8Array | null;
  currentPage: number;
  trail: PageTrail;
  zoom: ZoomMode;
}

export type PdfTab = Tab<TabPlace>;

/** Every version a place holds (to let go of them when its tab closes). */
function versionsOf(place: { pdf: OpenPdf | null; past: Snapshot[]; future: Snapshot[] }): OpenPdf[] {
  return [...(place.pdf ? [place.pdf] : []), ...place.past.map((s) => s.pdf), ...place.future.map((s) => s.pdf)];
}

interface State {
  pdf: OpenPdf | null;
  /** Every open PDF, in the order their tabs show (the one on show has no place kept). */
  tabs: PdfTab[];
  /** The tab on show. */
  activeTab: number | null;
  /** Busy opening a file (its name). */
  opening: string | null;
  zoom: ZoomMode;
  /** The zoom as it works out on screen now (set by the page view). */
  shownZoom: number;
  /** The page being read (0 = first). */
  currentPage: number;
  /** A request for the page view to scroll to a page; `n` makes repeat requests for the same page count. */
  goTo: { page: number; n: number } | null;
  /** Pages jumped from, for Back and Forward (Alt+← and Alt+→). */
  trail: PageTrail;
  sidebar: boolean;
  /** What the side panel shows: the pages, or the bookmarks. */
  sidePane: SidePane;
  /** How wide the side panel is for each pane, in CSS pixels (dragged by its edge). */
  sideWidth: Record<SidePane, number>;
  /** Show one whole page at a time (the wheel and keys flip pages), rather than pages one under another. */
  onePage: boolean;
  /** Show pages two side by side, like an open book (not with one page at a time). */
  sideBySide: boolean;
  /** Reading full screen: the bars are hidden, one page at a time. */
  fullScreen: boolean;
  /** Organize pages: the page pictures fill the window in a grid, to pick and move. */
  organize: boolean;
  /** How big the pictures are in Organize pages. */
  gridSize: GridSize;
  dialog: DialogName;
  passwordFor: PendingPassword | null;
  toasts: Toast[];
  theme: "light" | "dark";
  /** The file the PDF was last saved to, if it has been. */
  savedAs: string | null;
  /** The PDF as it was last opened or saved: anything else is unsaved changes. */
  savedBytes: Uint8Array | null;
  /** Versions to go back to (newest last), and forward to after an undo (newest last). */
  past: Snapshot[];
  future: Snapshot[];
  /** Waiting for a click on a page to put words or a picture there. */
  placing: Placing | null;
  /** Reading the words in pictures: how far along (0–1), or null when not. */
  reading: number | null;
  /** Words or a picture on a page, not yet written into the PDF. */
  draft: Draft | null;
  /** Pages picked in the page list (0 = first), and the page a Shift-click run starts from. */
  selected: number[];
  anchor: number | null;
  /** The search bar: what's being looked for and what's been found, or null when it's closed. */
  search: SearchState | null;
  /** Places marked to black out (not yet done), and the one being dragged out. Cleared by every change. */
  marks: Mark[];
  markDraft: Mark | null;
  /** The sticky note open to read or change (a new one has no id), or null. Cleared by every change. */
  note: OpenNote | null;
  /** Trimming pages: the part of a page to keep, dragged out (points from its top-left as shown), or null. */
  trimBox: Mark | null;
  /** The box being made into a link (the Link tool). */
  linkBox: Mark | null;
  /** Reading aloud: the page being read, and whether it's paused (null when not reading). */
  aloud: { page: number; paused: boolean } | null;
  /** A form's signature box being signed (the Sign window is open for it): page, and points from its top-left as shown. */
  signBox: { page: number; x: number; y: number; width: number; height: number } | null;
  /** Comparing with another PDF: its words and the differences found, or null when not comparing. Ends when another file is opened. */
  compare: CompareState | null;

  setNote(note: OpenNote | null): void;
  setCompare(compare: CompareState | null): void;
  setTrimBox(box: Mark | null): void;
  setLinkBox(box: Mark | null): void;
  setAloud(aloud: { page: number; paused: boolean } | null): void;
  /** Show a newly opened PDF, in a tab of its own (the PDFs already open stay open in theirs). */
  setPdf(pdf: OpenPdf | null): void;
  /** Show the PDF in another tab. */
  switchTab(id: number): void;
  /** Close a tab (its PDF and its changes are let go). */
  closeTab(id: number): void;
  /** Move a tab to just before another (null: to the end). */
  moveTab(id: number, before: number | null): void;
  /** A change to the PDF (labelled for Undo); `pdf` is the new version. */
  changePdf(pdf: OpenPdf, label: string): void;
  undo(): void;
  redo(): void;
  setOpening(name: string | null): void;
  setReading(reading: number | null): void;
  setPlacing(p: Placing | null): void;
  setDraft(d: Draft | null): void;
  setZoom(z: ZoomMode): void;
  setShownZoom(z: number): void;
  setCurrentPage(i: number): void;
  goToPage(i: number): void;
  /** Back to the page last jumped from (false when there's none). */
  goBack(): boolean;
  /** Forward again, after going back (false when there's none). */
  goForward(): boolean;
  toggleSidebar(): void;
  setSidePane(p: SidePane): void;
  /** Set the panel's width for a pane; `remember` keeps it on this computer (at the end of a drag). */
  setSideWidth(p: SidePane, width: number, remember?: boolean): void;
  /** One page at a time on or off; it shows the whole page on, and fits the width off. */
  setOnePage(on: boolean): void;
  /** Pages side by side on or off (remembered on this computer). */
  setSideBySide(on: boolean): void;
  setFullScreen(on: boolean): void;
  setOrganize(on: boolean): void;
  setGridSize(size: GridSize): void;
  openDialog(d: DialogName): void;
  askPassword(p: PendingPassword | null): void;
  showToast(text: string, kind?: Toast["kind"]): void;
  dismissToast(id: number): void;
  setTheme(t: "light" | "dark"): void;
  markSaved(name: string): void;
  /** A click on page `i` in the page list (goes to it, and picks pages with Ctrl/⌘ or Shift). */
  pickPage(i: number, kind: ClickKind): void;
  /** Pick exactly these pages (e.g. after they've moved). */
  setSelected(pages: number[]): void;
  /** Open, change or (null) close the search bar. */
  setSearch(search: SearchState | null): void;
  setMarks(marks: Mark[]): void;
  setMarkDraft(mark: Mark | null): void;
}

let toastId = 0;

/** "One page at a time" is remembered on this computer. */
const ONE_PAGE_KEY = "jurapdf.onePage";
const SIDE_BY_SIDE_KEY = "jurapdf.sideBySide";
/** So is which side panel shows. */
const SIDE_PANE_KEY = "jurapdf.sidePane";
const SIDE_WIDTH_KEY = "jurapdf.sideWidth";
function rememberedWidths(): Record<SidePane, number> {
  try {
    return readSideWidths(globalThis.localStorage?.getItem(SIDE_WIDTH_KEY) ?? null);
  } catch {
    return readSideWidths(null);
  }
}
function rememberedPane(): SidePane {
  try {
    const pane = globalThis.localStorage?.getItem(SIDE_PANE_KEY);
    return pane === "bookmarks" || pane === "notes" || pane === "files" ? pane : "pages";
  } catch {
    return "pages";
  }
}
const GRID_SIZE_KEY = "jurapdf.gridSize";
function rememberedGridSize(): GridSize {
  try {
    const size = globalThis.localStorage?.getItem(GRID_SIZE_KEY);
    return size === "small" || size === "large" ? size : "medium";
  } catch {
    return "medium";
  }
}
function remembered(key: string): boolean {
  try {
    return globalThis.localStorage?.getItem(key) === "1";
  } catch {
    return false;
  }
}

let tabCount = 0;

export const useStore = create<State>((set, get) => {
  /** The tabs, with the one on show's place kept (before another is shown). */
  const keepPlace = (): PdfTab[] => {
    const s = get();
    if (!s.pdf) return s.tabs;
    const place: TabPlace = { pdf: s.pdf, past: s.past, future: s.future, savedAs: s.savedAs, savedBytes: s.savedBytes, currentPage: s.currentPage, trail: s.trail, zoom: s.zoom };
    return s.tabs.map((t) => (t.id === s.activeTab ? { ...t, place } : t));
  };
  /** The fields that show a PDF (or the start screen), with everything to do with the one shown before put away. */
  const shown = (place: (Omit<TabPlace, "zoom"> & { zoom: ZoomMode | null }) | null): Partial<State> => {
    const s = get();
    const n = (s.goTo?.n ?? 0) + 1;
    return {
      pdf: place?.pdf ?? null,
      past: place?.past ?? [],
      future: place?.future ?? [],
      savedAs: place?.savedAs ?? null,
      savedBytes: place?.savedBytes ?? null,
      currentPage: place?.currentPage ?? 0,
      trail: place?.trail ?? NO_TRAIL,
      zoom: place?.zoom ?? (s.onePage ? "page" : "width"),
      goTo: place && place.currentPage > 0 ? { page: place.currentPage, n } : null,
      organize: false,
      selected: [],
      anchor: null,
      marks: [],
      markDraft: null,
      note: null,
      placing: null,
      draft: null,
      trimBox: null,
      linkBox: null,
      signBox: null,
      search: place ? s.search : null,
      compare: null,
      sidePane: s.sidePane === "changes" ? rememberedPane() : s.sidePane,
    };
  };
  return {
  pdf: null,
  tabs: [],
  activeTab: null,
  opening: null,
  zoom: remembered(ONE_PAGE_KEY) ? "page" : "width",
  shownZoom: 1,
  currentPage: 0,
  goTo: null,
  trail: NO_TRAIL,
  sidebar: true,
  sidePane: rememberedPane(),
  sideWidth: rememberedWidths(),
  onePage: remembered(ONE_PAGE_KEY),
  sideBySide: !remembered(ONE_PAGE_KEY) && remembered(SIDE_BY_SIDE_KEY),
  fullScreen: false,
  organize: false,
  gridSize: rememberedGridSize(),
  dialog: null,
  passwordFor: null,
  toasts: [],
  theme: "light",
  savedAs: null,
  savedBytes: null,
  past: [],
  future: [],
  placing: null,
  reading: null,
  draft: null,
  selected: [],
  anchor: null,
  search: null,
  marks: [],
  markDraft: null,
  note: null,
  compare: null,
  trimBox: null,
  linkBox: null,
  aloud: null,
  signBox: null,

  setNote: (note) => set({ note }),
  setTrimBox: (trimBox) => set({ trimBox }),
  setLinkBox: (linkBox) => set({ linkBox }),
  setAloud: (aloud) => set({ aloud }),
  setCompare(compare) {
    // The Changes tab goes with the comparison.
    set(compare || get().sidePane !== "changes" ? { compare } : { compare, sidePane: rememberedPane() });
  },
  setPdf(pdf) {
    const s = get();
    if (!pdf) {
      // Everything closed.
      for (const p of [...versionsOf(s), ...s.tabs.flatMap((t) => (t.place ? versionsOf(t.place) : []))]) void p.doc.destroy();
      set({ ...shown(null), tabs: [], activeTab: null });
      return;
    }
    const id = ++tabCount;
    const tab: PdfTab = { id, place: null, opened: { name: pdf.fileName, size: pdf.bytes.length } };
    set({ ...shown({ pdf, past: [], future: [], savedAs: null, savedBytes: pdf.bytes, currentPage: 0, trail: NO_TRAIL, zoom: null }), tabs: withTabAfter(keepPlace(), tab, s.activeTab), activeTab: id, goTo: null });
  },
  switchTab(id) {
    const s = get();
    const tab = s.tabs.find((t) => t.id === id);
    if (!tab?.place || id === s.activeTab) return;
    const tabs = keepPlace().map((t) => (t.id === id ? { ...t, place: null } : t));
    set({ ...shown(tab.place), tabs, activeTab: id });
  },
  closeTab(id) {
    const s = get();
    const tab = s.tabs.find((t) => t.id === id);
    if (!tab) return;
    if (id !== s.activeTab) {
      if (tab.place) for (const p of versionsOf(tab.place)) void p.doc.destroy();
      set({ tabs: s.tabs.filter((t) => t.id !== id) });
      return;
    }
    const next = tabAfterClosing(s.tabs, id, s.activeTab);
    for (const p of versionsOf(s)) void p.doc.destroy();
    const place = s.tabs.find((t) => t.id === next)?.place ?? null;
    const tabs = s.tabs.filter((t) => t.id !== id).map((t) => (t.id === next ? { ...t, place: null } : t));
    set({ ...shown(place), tabs: place ? tabs : [], activeTab: place ? next : null });
  },
  moveTab: (id, before) => set({ tabs: moveTab(get().tabs, id, before) }),
  changePdf(pdf, label) {
    const { pdf: old, past, future } = get();
    if (!old) return;
    for (const s of future) void s.pdf.doc.destroy();
    // Keep the last 20 versions to go back to.
    const kept = [...past, { pdf: old, label }];
    for (const s of kept.slice(0, -20)) void s.pdf.doc.destroy();
    set({ pdf, past: kept.slice(-20), future: [], selected: [], anchor: null, marks: [], note: null, currentPage: Math.min(get().currentPage, pdf.sizes.length - 1) });
  },
  undo() {
    const { pdf, past, future } = get();
    const back = past[past.length - 1];
    if (!pdf || !back) return;
    set({ pdf: back.pdf, past: past.slice(0, -1), future: [...future, { pdf, label: back.label }], selected: [], anchor: null, marks: [], note: null, currentPage: Math.min(get().currentPage, back.pdf.sizes.length - 1) });
    get().showToast(`Undone: ${back.label}`);
  },
  redo() {
    const { pdf, past, future } = get();
    const fwd = future[future.length - 1];
    if (!pdf || !fwd) return;
    set({ pdf: fwd.pdf, future: future.slice(0, -1), past: [...past, { pdf, label: fwd.label }], selected: [], anchor: null, marks: [], note: null, currentPage: Math.min(get().currentPage, fwd.pdf.sizes.length - 1) });
    get().showToast(`Redone: ${fwd.label}`);
  },
  setOpening: (opening) => set({ opening }),
  setPlacing: (placing) => set({ placing }),
  setReading: (reading) => set({ reading }),
  setDraft: (draft) => set({ draft }),
  setZoom: (z) => set({ zoom: typeof z === "number" ? clampZoom(z) : z }),
  setShownZoom: (shownZoom) => set({ shownZoom }),
  setCurrentPage(i) {
    if (i !== get().currentPage) set({ currentPage: i });
  },
  goToPage(i) {
    const count = get().pdf?.sizes.length ?? 0;
    if (!count) return;
    const page = Math.min(count - 1, Math.max(0, i));
    set({ goTo: { page, n: (get().goTo?.n ?? 0) + 1 }, currentPage: page, trail: noteJump(get().trail, get().currentPage, page) });
  },
  goBack() {
    const count = get().pdf?.sizes.length ?? 0;
    const to = stepBack(get().trail, get().currentPage, count);
    if (!to) return false;
    set({ goTo: { page: to.page, n: (get().goTo?.n ?? 0) + 1 }, currentPage: to.page, trail: to.trail });
    return true;
  },
  goForward() {
    const count = get().pdf?.sizes.length ?? 0;
    const to = stepForward(get().trail, get().currentPage, count);
    if (!to) return false;
    set({ goTo: { page: to.page, n: (get().goTo?.n ?? 0) + 1 }, currentPage: to.page, trail: to.trail });
    return true;
  },
  toggleSidebar: () => set({ sidebar: !get().sidebar }),
  setSidePane(sidePane) {
    try {
      // The Changes tab only shows while comparing, so it isn't remembered.
      if (sidePane !== "changes") globalThis.localStorage?.setItem(SIDE_PANE_KEY, sidePane);
    } catch {
      // Not remembered; still works now.
    }
    set({ sidePane, sidebar: true });
  },
  setSideWidth(pane, width, remember = false) {
    const sideWidth = { ...get().sideWidth, [pane]: width };
    if (width !== get().sideWidth[pane]) set({ sideWidth });
    if (remember) {
      try {
        globalThis.localStorage?.setItem(SIDE_WIDTH_KEY, JSON.stringify(sideWidth));
      } catch {
        // Not remembered; still works now.
      }
    }
  },
  setOnePage(onePage) {
    if (onePage === get().onePage) return;
    try {
      globalThis.localStorage?.setItem(ONE_PAGE_KEY, onePage ? "1" : "0");
    } catch {
      // Not remembered; still works now.
    }
    if (onePage && get().sideBySide) get().setSideBySide(false);
    set({ onePage, zoom: onePage ? "page" : "width", goTo: get().pdf ? { page: get().currentPage, n: (get().goTo?.n ?? 0) + 1 } : get().goTo });
  },
  setSideBySide(sideBySide) {
    if (sideBySide === get().sideBySide) return;
    try {
      globalThis.localStorage?.setItem(SIDE_BY_SIDE_KEY, sideBySide ? "1" : "0");
    } catch {
      // Not remembered; still works now.
    }
    if (sideBySide && get().onePage) get().setOnePage(false);
    set({ sideBySide, zoom: sideBySide ? "page" : "width", goTo: get().pdf ? { page: get().currentPage, n: (get().goTo?.n ?? 0) + 1 } : get().goTo });
  },
  setFullScreen: (fullScreen) => set({ fullScreen }),
  setOrganize: (organize) => set(organize ? { organize, sidebar: true, sidePane: "pages", fullScreen: false } : { organize }),
  setGridSize(gridSize) {
    try {
      globalThis.localStorage?.setItem(GRID_SIZE_KEY, gridSize);
    } catch {
      // Not remembered (private browsing): fine.
    }
    set({ gridSize });
  },
  openDialog: (dialog) => set({ dialog, signBox: dialog === "sign" ? get().signBox : null }),
  askPassword: (passwordFor) => set({ passwordFor, dialog: passwordFor ? "password" : null }),
  showToast(text, kind = "info") {
    const id = ++toastId;
    // A "Click on a page…" hint takes the place of an earlier one (picking tool after tool doesn't pile them up),
    // and the same words again aren't shown twice.
    const hint = (t: string) => t.startsWith("Click on a page");
    const kept = get().toasts.filter((t) => t.text !== text && !(hint(text) && hint(t.text)));
    set({ toasts: [...kept.slice(-2), { id, text, kind }] });
    setTimeout(() => get().dismissToast(id), kind === "error" ? 9000 : 4500);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  setTheme: (theme) => set({ theme }),
  markSaved: (savedAs) => set({ savedAs, savedBytes: get().pdf?.bytes ?? null }),
  pickPage(i, kind) {
    const { selected, anchor, currentPage } = get();
    // A plain click just goes to the page (and is where a Shift-click run starts from);
    // Ctrl/⌘-click starts a pick from the page being read.
    if (kind === "only") set({ selected: [], anchor: i });
    else if (kind === "toggle") set({ selected: pickPages(selected.length ? selected : [currentPage], i, "toggle", null), anchor: i });
    else set({ selected: pickPages(selected, i, "run", anchor ?? currentPage), anchor: anchor ?? currentPage });
    get().goToPage(i);
  },
  setSearch: (search) => set({ search }),
  setMarks: (marks) => set({ marks }),
  setMarkDraft: (markDraft) => set({ markDraft }),
  setSelected: (pages) => set({ selected: [...new Set(pages)].sort((a, b) => a - b), anchor: pages.length ? Math.min(...pages) : get().anchor }),
};
});

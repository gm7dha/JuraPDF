import { lazy, Suspense, useEffect, useState, type CSSProperties } from "react";

import { startZoomBox, toggleGlass } from "./viewTools";
import { Magnifier } from "./Magnifier";
import { anyUnsavedChanges, useStore } from "../model/store";
import { isPdfName, nameFromFileName, PDF_MIME } from "../model/pdfFile";
import { stepPdfTab, TabBar } from "./TabBar";
import { zoomIn, zoomOut } from "../model/zoom";
import { openFile, openFromFile, saveToFile } from "./fileActions";
import { cancelAdding, startField, deleteDraft, duplicateDraft, finishAdding, nudgeDraft, startChanging, startInk, startShape, startWords, undoDraft } from "./addActions";
import type { ShapeKind } from "../model/additions";
import { deleteChosen } from "./pageActions";
import { Icons } from "./icons";
import { PageView } from "./PageView";
import { inPopup, inTextBox } from "./popupGuard";
import { PickedWordsBar } from "./PickedWordsBar";
import { RedactBar } from "./RedactBar";
import { TrimBar } from "./TrimBar";
import { MeasureBar } from "./MeasureBar";
import { finishMeasure, startMeasuring, stopMeasuring, undoPoint } from "./measureActions";
import { LinkBar } from "./LinkBar";
import { AloudBar } from "./AloudBar";
import { ScrollBar } from "./ScrollBar";
import { changeScrollSpeed, stopAutoScroll, toggleAutoScroll, useAutoScroll } from "./autoScroll";
import { startLinking } from "./linkActions";
import { startTrimming } from "./trimActions";
import { startNoting } from "./noteActions";
import { startMarking } from "./redactActions";
import { ScanBar } from "./ScanBar";
import { SearchBar } from "./SearchBar";
import { closeSearch, openSearch, step } from "./searchActions";
import { stepChange } from "./compareActions";
import { SidePanel } from "./SidePanel";
import { TopBar } from "./TopBar";
import { useShareReady } from "./shareOut";
import { stopFullScreen, toggleFullScreen } from "./fullScreen";
import { forgetRecent, openAllAgain, openRecent, useHadOpen, useRecent } from "./recentFiles";
import { sizeLabel, whenLabel } from "../model/recent";
import { ViewBar } from "./ViewBar";
import { ToolFinder } from "./ToolFinder";
import { ContextMenu } from "./ContextMenu";

// The windows (dialogs) are fetched when first opened, so the app itself starts sooner. They're all fetched
// quietly once it has started, so an installed app has them for when it's offline.
const HelpDialog = lazy(() => import("./HelpDialog").then((m) => ({ default: m.HelpDialog })));
const NewPdfDialog = lazy(() => import("./NewPdfDialog").then((m) => ({ default: m.NewPdfDialog })));
const PasswordDialog = lazy(() => import("./PasswordDialog").then((m) => ({ default: m.PasswordDialog })));
const PrintDialog = lazy(() => import("./PrintDialog").then((m) => ({ default: m.PrintDialog })));
const WatermarkDialog = lazy(() => import("./WatermarkDialog").then((m) => ({ default: m.WatermarkDialog })));
const HeadersDialog = lazy(() => import("./HeadersDialog").then((m) => ({ default: m.HeadersDialog })));
const SignDialog = lazy(() => import("./SignDialog").then((m) => ({ default: m.SignDialog })));
const CompressDialog = lazy(() => import("./CompressDialog").then((m) => ({ default: m.CompressDialog })));
const PageLabelsDialog = lazy(() => import("./PageLabelsDialog").then((m) => ({ default: m.PageLabelsDialog })));
const BatchDialog = lazy(() => import("./BatchDialog").then((m) => ({ default: m.BatchDialog })));
const LockDialog = lazy(() => import("./LockDialog").then((m) => ({ default: m.LockDialog })));
const OverlayDialog = lazy(() => import("./OverlayDialog").then((m) => ({ default: m.OverlayDialog })));
const RevisionDialog = lazy(() => import("./RevisionDialog").then((m) => ({ default: m.RevisionDialog })));
const PaperSizeDialog = lazy(() => import("./PaperSizeDialog").then((m) => ({ default: m.PaperSizeDialog })));
const ScanOrderDialog = lazy(() => import("./ScanOrderDialog").then((m) => ({ default: m.ScanOrderDialog })));
const SanitizeDialog = lazy(() => import("./SanitizeDialog").then((m) => ({ default: m.SanitizeDialog })));
const DetailsDialog = lazy(() => import("./DetailsDialog").then((m) => ({ default: m.DetailsDialog })));
const FormBoxesDialog = lazy(() => import("./FormBoxesDialog").then((m) => ({ default: m.FormBoxesDialog })));
const SplitDialog = lazy(() => import("./SplitDialog").then((m) => ({ default: m.SplitDialog })));
const StampDialog = lazy(() => import("./StampDialog").then((m) => ({ default: m.StampDialog })));
const ShareReadyDialog = lazy(() => import("./ShareReadyDialog").then((m) => ({ default: m.ShareReadyDialog })));
const WhatsNewDialog = lazy(() => import("./WhatsNewDialog").then((m) => ({ default: m.WhatsNewDialog })));
const DIALOG_FILES = [
  () => import("./HelpDialog"),
  () => import("./NewPdfDialog"),
  () => import("./PasswordDialog"),
  () => import("./PrintDialog"),
  () => import("./WatermarkDialog"),
  () => import("./HeadersDialog"),
  () => import("./SignDialog"),
  () => import("./CompressDialog"),
  () => import("./PageLabelsDialog"),
  () => import("./BatchDialog"),
  () => import("./LockDialog"),
  () => import("./OverlayDialog"),
  () => import("./RevisionDialog"),
  () => import("./PaperSizeDialog"),
  () => import("./ScanOrderDialog"),
  () => import("./SanitizeDialog"),
  () => import("./DetailsDialog"),
  () => import("./FormBoxesDialog"),
  () => import("./SplitDialog"),
  () => import("./StampDialog"),
  () => import("./ShareReadyDialog"),
  () => import("./WhatsNewDialog"),
];
export function fetchDialogsLater(): void {
  const go = () => {
    for (const load of DIALOG_FILES) void load().catch(() => {});
  };
  if ("requestIdleCallback" in window) requestIdleCallback(go, { timeout: 5000 });
  else setTimeout(go, 3000);
}


export function App() {
  const pdf = useStore((s) => s.pdf);
  const sidebar = useStore((s) => s.sidebar);
  const pane = useStore((s) => s.sidePane);
  const sideWidth = useStore((s) => s.sideWidth[s.sidePane]);
  const dialog = useStore((s) => s.dialog);
  const fullScreen = useStore((s) => s.fullScreen && !!s.pdf);
  const organize = useStore((s) => s.organize);
  const tabbed = useStore((s) => s.tabs.length > 1);
  const shareReady = useShareReady((s) => !!s.waiting);
  const dropping = useDropToOpen();
  useShortcuts();
  useWarnBeforeLeaving();
  const fileName = pdf?.fileName;
  useEffect(() => {
    document.title = fileName ? `${nameFromFileName(fileName)} · JuraPDF` : "JuraPDF";
  }, [fileName]);

  return (
    <div className={`app${fullScreen ? " full-screen" : ""}${tabbed ? " tabbed" : ""}`}>
      <TopBar />
      <TabBar />
      <ViewBar />
      {pdf ? (
        <main className={`workspace${sidebar ? ` with-${pane}` : " no-sidebar"}${organize ? " organizing" : ""}`} style={{ "--side-width": `${sideWidth}px` } as CSSProperties}>
          {sidebar && <SidePanel />}
          <PageView />
          <SearchBar />
          <PickedWordsBar />
          {/* The bars for what's going on, one under another (never on top of each other). */}
          <div className="float-bars">
            <RedactBar />
            <TrimBar />
            <MeasureBar />
            <LinkBar />
            <AloudBar />
            <ScrollBar />
            <ScanBar />
          </div>
          {fullScreen && <FullScreenBar />}
        </main>
      ) : (
        <Welcome />
      )}
      {dropping && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-card">
            <Icons.Page size={40} />
            <span>Drop the PDF to open it</span>
          </div>
        </div>
      )}
      <Suspense fallback={null}>
      {dialog === "help" && <HelpDialog />}
      {dialog === "newPdf" && <NewPdfDialog />}
      {dialog === "password" && <PasswordDialog />}
      {dialog === "print" && <PrintDialog />}
      {dialog === "watermark" && <WatermarkDialog />}
      {dialog === "headers" && <HeadersDialog />}
      {dialog === "sign" && <SignDialog />}
      {dialog === "compress" && <CompressDialog />}
      {dialog === "details" && <DetailsDialog />}
      {dialog === "pageLabels" && <PageLabelsDialog />}
      {dialog === "paperSize" && <PaperSizeDialog />}
      {dialog === "batch" && <BatchDialog />}
      {dialog === "lock" && <LockDialog />}
      {dialog === "overlay" && <OverlayDialog />}
      {dialog === "revisions" && <RevisionDialog />}
      {dialog === "scanOrder" && <ScanOrderDialog />}
      {dialog === "sanitize" && <SanitizeDialog />}
      {dialog === "formBoxes" && <FormBoxesDialog />}
      {dialog === "split" && <SplitDialog />}
      {dialog === "stamp" && <StampDialog />}
      {dialog === "whatsNew" && <WhatsNewDialog />}
      {shareReady && <ShareReadyDialog />}
      </Suspense>
      {dialog === "findTool" && <ToolFinder />}
      <ContextMenu />
      <Toasts />
      <Magnifier />
    </div>
  );
}

/** What shows before a PDF is open. */
function Welcome() {
  const opening = useStore((s) => s.opening);
  return (
    <main className="welcome">
      <div className="welcome-card">
        <Icons.Page size={48} />
        <h1>Open a PDF to get started</h1>
        <p className="muted">Drag a PDF onto this window, choose one from your computer, or start a new one of blank pages. It stays on your computer: nothing is uploaded.</p>
        <div className="welcome-buttons">
          <button className="primary-button big" onClick={() => void openFromFile()} disabled={!!opening}>
            <Icons.Open size={18} /> {opening ? `Opening ${opening}…` : "Open a PDF"}
          </button>
          <button className="text-button big" onClick={() => useStore.getState().openDialog("newPdf")} disabled={!!opening} title="Start a PDF of blank pages">
            <Icons.AddPage size={18} /> New PDF
          </button>
          <button className="text-button big" onClick={() => useStore.getState().openDialog("batch")} disabled={!!opening} title="Watermark, stamp, make smaller or resize many PDFs at once">
            <Icons.Stack size={18} /> Many PDFs at once
          </button>
        </div>
        <p className="welcome-tips muted">
          Tips: press <kbd>/</kbd> to find any tool by name, <kbd>?</kbd> for every shortcut, and right-click a page for the tools at hand.
        </p>
      </div>
      <RecentList />
    </main>
  );
}

/** Recent PDFs on the start screen: one click opens one again where you were. */
function RecentList() {
  const recent = useRecent();
  const opening = useStore((s) => s.opening);
  const again = useHadOpen();
  if (!recent.length) return null;
  const now = Date.now();
  return (
    <section className="recent-card" aria-label="Recent PDFs">
      <h2>Recent</h2>
      {again.pdfs.length > 0 && (
        <button
          type="button"
          className="primary-button open-again"
          disabled={!!opening}
          onClick={() => void openAllAgain(again.pdfs, again.shown)}
          title={`Open ${again.pdfs.map((r) => r.name).join(", ")} again, each in its own tab, where you left off`}
        >
          <Icons.Stack size={18} /> Open the {again.pdfs.length} PDFs you had open
        </button>
      )}
      <ul className="recent-list">
        {recent.map((r) => (
          <li key={r.key}>
            <button
              type="button"
              className="recent-open"
              disabled={!!opening}
              onClick={() => void openRecent(r)}
              title={`Open ${r.name} again${r.page > 0 ? ` at page ${r.page + 1}` : ""}${r.unsaved ? ", with the changes you hadn't saved" : ""}`}
            >
              <Icons.Page size={20} />
              <span className="recent-name">{r.name}</span>
              <span className="recent-facts">
                {r.unsaved && <span className="recent-unsaved">Unsaved changes</span>}
                {r.pages} page{r.pages === 1 ? "" : "s"} · {sizeLabel(r.size)} · {whenLabel(r.at, now)}
              </span>
            </button>
            <button type="button" className="icon-button small recent-forget" onClick={() => void forgetRecent(r.key)} aria-label={`Forget ${r.name}`} title={`Take ${r.name} off this list (the file on your computer isn't touched)`}>
              <Icons.Cross size={14} />
            </button>
          </li>
        ))}
      </ul>
      <p className="dialog-hint">Kept in this browser only, so you can carry on where you left off. Turn it off in Settings.</p>
    </section>
  );
}

/** Dragging a file over the window shows a "drop to open" sign; dropping a PDF opens it. */
function useDropToOpen(): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setOver(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setOver(false);
    };
    const overFn = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      // Already taken (files dropped on the Files tab are attached to the PDF).
      const taken = e.defaultPrevented;
      e.preventDefault();
      depth = 0;
      setOver(false);
      if (taken) return;
      // Several PDFs dropped at once open one after another, each in its own tab.
      const files = [...(e.dataTransfer?.files ?? [])];
      const pdfs = files.filter((f) => isPdfName(f.name) || f.type === PDF_MIME);
      void (async () => {
        for (const file of pdfs.length > 1 ? pdfs : files.slice(0, 1)) await openFile(file);
      })();
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", overFn);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", overFn);
      window.removeEventListener("drop", drop);
    };
  }, []);
  return over;
}

/** The browser asks before closing the tab while there are unsaved changes. */
function useWarnBeforeLeaving() {
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (!anyUnsavedChanges(useStore.getState())) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, []);
}

/** Keyboard shortcuts (see the Help dialog). */
function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      // Ctrl+Tab and Ctrl+Shift+Tab go between the open PDFs (where the browser lets them through).
      if (e.ctrlKey && !e.altKey && !e.metaKey && e.key === "Tab" && s.tabs.length > 1 && !document.querySelector('[aria-modal="true"]')) {
        e.preventDefault();
        stepPdfTab(e.shiftKey ? -1 : 1);
        return;
      }
      // Open, Save and Print work everywhere except inside a dialog box.
      if (mod && !e.altKey && (key === "o" || key === "s" || key === "p")) {
        if (document.querySelector('[aria-modal="true"]')) return;
        e.preventDefault();
        if (key === "o") void openFromFile();
        else if (key === "s") void saveToFile();
        else if (s.pdf) s.openDialog("print");
        return;
      }
      // Find words: the search bar, which looks through every page (the browser's own only finds pages near the window).
      if (mod && !e.altKey && !e.shiftKey && key === "k" && s.pdf && !document.querySelector('[aria-modal="true"]')) {
        e.preventDefault();
        startLinking();
        return;
      }
      if (mod && !e.altKey && key === "f" && s.pdf) {
        if (document.querySelector('[aria-modal="true"]')) return;
        e.preventDefault();
        openSearch();
        return;
      }
      // Scroll by itself (Acrobat's key for it too).
      if (mod && !e.altKey && e.shiftKey && key === "h" && s.pdf) {
        if (document.querySelector('[aria-modal="true"]')) return;
        e.preventDefault();
        toggleAutoScroll();
        return;
      }
      if (mod && !e.altKey && key === "h" && s.pdf) {
        if (document.querySelector('[aria-modal="true"]')) return;
        e.preventDefault();
        openSearch(true);
        return;
      }
      if (s.search && (e.key === "F3" || (mod && !e.altKey && key === "g"))) {
        if (document.querySelector('[aria-modal="true"]')) return;
        e.preventDefault();
        step(e.shiftKey ? -1 : 1);
        return;
      }
      if (s.compare && e.key === "F4" && !mod && !e.altKey) {
        if (document.querySelector('[aria-modal="true"]')) return;
        e.preventDefault();
        stepChange(e.shiftKey ? -1 : 1);
        return;
      }
      // Go to a page: the page number box, ready to type in.
      if (mod && !e.altKey && !e.shiftKey && key === "g" && s.pdf && !document.querySelector('[aria-modal="true"]')) {
        const box = document.querySelector<HTMLInputElement>('input[aria-label="Page number"]');
        if (box) {
          e.preventDefault();
          box.focus();
          box.select();
          return;
        }
      }
      // Find a tool: Ctrl+/ anywhere, or / when nothing is being typed.
      if (mod && !e.altKey && e.key === "/" && !document.querySelector('[aria-modal="true"]')) {
        e.preventDefault();
        s.openDialog("findTool");
        return;
      }
      if (inPopup(e.target, document) || inTextBox(e.target)) return;
      // Back and Forward between places jumped to (as in a web browser, which would otherwise leave JuraPDF).
      if (e.altKey && !mod && !e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight") && s.pdf) {
        e.preventDefault();
        if (e.key === "ArrowLeft") s.goBack();
        else s.goForward();
        return;
      }
      if (!mod && !e.altKey && e.key === "/" && !document.querySelector('[aria-modal="true"]')) {
        e.preventDefault();
        s.openDialog("findTool");
        return;
      }
      // Something being placed or changed: Ctrl+Z steps back in it, Delete takes it off, the arrows nudge it.
      if (s.draft && !e.altKey) {
        const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        if (mod && key === "z" && !e.shiftKey && undoDraft()) {
          e.preventDefault();
          return;
        }
        if (mod && key === "d") {
          e.preventDefault();
          void duplicateDraft();
          return;
        }
        if (!mod && (e.key === "Delete" || e.key === "Backspace")) {
          e.preventDefault();
          void deleteDraft();
          return;
        }
        if (!mod && arrows[e.key]) {
          e.preventDefault();
          const [dx, dy] = arrows[e.key];
          nudgeDraft(dx * (e.shiftKey ? 10 : 1), dy * (e.shiftKey ? 10 : 1));
          return;
        }
        if (!mod && e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          void finishAdding();
          return;
        }
      }
      // One key for each tool (as in other PDF editors), when nothing is being typed.
      if (!mod && !e.altKey && !e.shiftKey && s.pdf && !document.querySelector('[aria-modal="true"]')) {
        const shapes: Record<string, ShapeKind> = { h: "highlight", r: "box", o: "oval", l: "line", a: "arrow", u: "cloud", q: "callout" };
        if (shapes[key]) {
          e.preventDefault();
          void startShape(shapes[key]);
          return;
        }
        if (key === "s") {
          e.preventDefault();
          s.openDialog("sign");
          return;
        }
        if (key === "b") {
          e.preventDefault();
          startMarking();
          return;
        }
        if (key === "c") {
          e.preventDefault();
          startTrimming();
          return;
        }
        if (key === "m") {
          e.preventDefault();
          startMeasuring();
          return;
        }
        if (key === "z") {
          e.preventDefault();
          startZoomBox();
          return;
        }
        if (key === "g") {
          e.preventDefault();
          toggleGlass();
          return;
        }
        if (key === "k") {
          e.preventDefault();
          s.openDialog("stamp");
          return;
        }
        if (key === "n") {
          e.preventDefault();
          void startNoting();
          return;
        }
        if (key === "t" || key === "p" || key === "e" || key === "f") {
          e.preventDefault();
          void (key === "t" ? startWords() : key === "p" ? startInk() : key === "f" ? startField() : startChanging());
          return;
        }
      }
      if (mod && !e.altKey) {
        if (key === "z" || key === "y") {
          e.preventDefault();
          if (key === "y" || e.shiftKey) s.redo();
          else s.undo();
        } else if (key === "=" || key === "+") {
          e.preventDefault();
          s.setZoom(zoomIn(s.shownZoom));
        } else if (key === "-" || key === "_") {
          e.preventDefault();
          s.setZoom(zoomOut(s.shownZoom));
        } else if (key === "0") {
          e.preventDefault();
          s.setZoom("width");
        } else if (key === "1") {
          e.preventDefault();
          s.setZoom(1);
        }
        return;
      }
      if (e.altKey) return;
      if (e.key === "?") {
        e.preventDefault();
        s.openDialog("help");
        return;
      }
      if (!s.pdf) return;
      if (mod && key === "l") {
        e.preventDefault();
        toggleFullScreen();
        return;
      }
      if (s.fullScreen && e.key === " ") {
        e.preventDefault();
        s.goToPage(s.currentPage + (e.shiftKey ? -1 : 1));
        return;
      }
      if (s.fullScreen && e.key === "Escape" && !s.placing && !s.draft) {
        e.preventDefault();
        stopFullScreen();
        return;
      }
      // While the pages scroll by themselves: ↑ slower, ↓ faster, Esc stops.
      if (useAutoScroll.getState().on && !mod && !s.placing && !s.draft) {
        if (e.key === "Escape") {
          e.preventDefault();
          stopAutoScroll();
          return;
        }
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          changeScrollSpeed(e.key === "ArrowUp" ? -1 : 1);
          return;
        }
      }
      const last = s.pdf.sizes.length - 1;
      if ((e.key === "Delete" || e.key === "Backspace") && s.selected.length) void deleteChosen();
      else if (s.placing?.kind === "measure" && e.key === "Enter") finishMeasure();
      else if (s.placing?.kind === "measure" && e.key === "Backspace") undoPoint();
      else if (e.key === "Escape" && s.placing?.kind === "measure") stopMeasuring();
      else if (e.key === "Escape" && (s.placing || s.draft)) cancelAdding();
      else if (e.key === "Escape" && s.organize) s.setOrganize(false);
      else if (e.key === "Escape" && s.selected.length) s.setSelected([]);
      else if (e.key === "Escape" && s.search) closeSearch();
      else if (s.onePage && ["ArrowDown", "ArrowUp", "PageDown", "PageUp"].includes(e.key)) {
        // One page at a time: these flip pages, once a zoomed-in page has scrolled as far as it goes.
        const back = e.key === "ArrowUp" || e.key === "PageUp";
        const el = document.querySelector<HTMLElement>(".page-scroller");
        const canScroll = el ? (back ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1) : false;
        if (canScroll) return;
        s.goToPage(s.currentPage + (back ? -1 : 1));
      } else if (e.key === "ArrowLeft") s.goToPage(s.currentPage - 1);
      else if (e.key === "ArrowRight") s.goToPage(s.currentPage + 1);
      else if (e.key === "Home") s.goToPage(0);
      else if (e.key === "End") s.goToPage(last);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    // A mouse's own Back and Forward buttons go back and forward between places too (not away from JuraPDF).
    const onMouse = (e: MouseEvent) => {
      if ((e.button !== 3 && e.button !== 4) || !useStore.getState().pdf) return;
      e.preventDefault();
      if (e.type === "mouseup") {
        if (e.button === 3) useStore.getState().goBack();
        else useStore.getState().goForward();
      }
    };
    window.addEventListener("mousedown", onMouse);
    window.addEventListener("mouseup", onMouse);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onMouse);
      window.removeEventListener("mouseup", onMouse);
    };
  }, []);
}

/** Reading full screen: a small bar at the bottom (it fades until the mouse moves) to flip pages and leave. */
function FullScreenBar() {
  const current = useStore((s) => s.currentPage);
  const count = useStore((s) => s.pdf?.sizes.length ?? 0);
  const [awake, setAwake] = useState(true);
  useEffect(() => {
    let timer = setTimeout(() => setAwake(false), 2500);
    const wake = () => {
      setAwake(true);
      clearTimeout(timer);
      timer = setTimeout(() => setAwake(false), 2500);
    };
    window.addEventListener("pointermove", wake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", wake);
    };
  }, []);
  const go = (n: number) => useStore.getState().goToPage(n);
  return (
    <div className={`full-screen-bar${awake ? "" : " asleep"}`} role="toolbar" aria-label="Reading full screen">
      <button type="button" className="icon-button" onClick={() => go(current - 1)} disabled={current <= 0} aria-label="Previous page" title="Previous page (← or Shift+Space)">
        <Icons.Up />
      </button>
      <span className="full-screen-page">
        {current + 1} of {count}
      </span>
      <button type="button" className="icon-button" onClick={() => go(current + 1)} disabled={current >= count - 1} aria-label="Next page" title="Next page (→ or Space)">
        <Icons.Down />
      </button>
      <button type="button" className="text-button compact" onClick={stopFullScreen} title="Leave full screen (Escape)">
        Leave full screen
      </button>
    </div>
  );
}

function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          {t.kind === "error" ? <Icons.Warning size={18} /> : t.kind === "success" ? <Icons.Tick size={18} /> : null}
          <span>{t.text}</span>
          <button className="icon-button small" onClick={() => dismiss(t.id)} aria-label="Dismiss">
            <Icons.Cross size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Find a tool: a box at the top of the window (press / or click "Find a tool")
 * where typing a few letters, or another program's word for it ("rotate",
 * "crop", "redact"), finds any of JuraPDF's tools, and Enter runs it.
 */
import { startAreaPicture, startZoomBox, toggleGlass } from "./viewTools";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { cleanRecentTools, findTools, withRecentTool } from "../model/toolFinder";
import { useStore } from "../model/store";
import { zoomIn, zoomOut } from "../model/zoom";
import { openFromFile, saveToFile } from "./fileActions";
import { startFullScreen } from "./fullScreen";
import { closePdfTab, stepPdfTab } from "./TabBar";
import { Icons } from "./icons";
import { detectPlatform, shortcut } from "./platform";
import { toggleAutoScroll, useAutoScroll } from "./autoScroll";
import { canReadAloud, startReadingAloud } from "./readAloud";
import { openSearch } from "./searchActions";
import { nightPages, resolveTheme, setNightPages, setThemeChoice, themeChoice } from "./theme";
import type { ToolItem } from "./ToolMenu";

/** The tools each bar and list offers right now, by where they live (kept up to date as the bars are drawn). */
const shared = new Map<string, ToolItem[]>();

/** A bar or list tells the finder what it offers (the name says where it lives: "Pages list"). */
export function shareTools(place: string, items: ToolItem[]): void {
  shared.set(place, items);
}

interface Found extends ToolItem {
  place: string;
}

const RECENT_KEY = "jurapdf.recentTools";

function recentTools(): string[] {
  try {
    return cleanRecentTools(JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

/** Tools that aren't in any list (the top bar's, and the view's). */
function ownTools(): Found[] {
  const s = useStore.getState();
  const platform = detectPlatform();
  const open = !!s.pdf;
  const dark = resolveTheme(themeChoice()) === "dark";
  const tools: Found[] = [
    { place: "Top bar", label: "Open a PDF", icon: <Icons.Open size={16} />, run: () => void openFromFile(), key: shortcut(platform, "O") },
    { place: "Top bar", label: "New PDF of blank pages", icon: <Icons.AddPage size={16} />, run: () => s.openDialog("newPdf") },
    { place: "Top bar", label: "Many PDFs at once (join, watermark, stamp, print…)", icon: <Icons.Stack size={16} />, run: () => s.openDialog("batch") },
    { place: "Tabs", label: "Close this PDF", icon: <Icons.Cross size={16} />, run: () => void closePdfTab(), disabled: !open, title: "Close the PDF on show (others stay open in their tabs)" },
    { place: "Tabs", label: "Next open PDF", icon: <Icons.Chevron size={16} />, run: () => stepPdfTab(1), key: "Ctrl+Tab", disabled: s.tabs.length < 2, title: "Show the PDF in the next tab" },
    { place: "Top bar", label: "Save", icon: <Icons.Save size={16} />, run: () => void saveToFile(), key: shortcut(platform, "S"), disabled: !open },
    { place: "Top bar", label: "Print", icon: <Icons.Print size={16} />, run: () => s.openDialog("print"), key: shortcut(platform, "P"), disabled: !open, title: "Print, with an Uncontrolled Document watermark and your own words if you like" },
    { place: "Top bar", label: "Undo", icon: <Icons.Undo size={16} />, run: () => s.undo(), key: shortcut(platform, "Z"), disabled: !s.past.length },
    { place: "Top bar", label: "Redo", icon: <Icons.Redo size={16} />, run: () => s.redo(), key: shortcut(platform, "Y"), disabled: !s.future.length },
    { place: "Settings", label: dark ? "Light look" : "Dark look", icon: <Icons.Settings size={16} />, run: () => setThemeChoice(dark ? "light" : "dark"), title: "Switch between the light and dark look" },
    { place: "Settings", label: nightPages() ? "Pages in their own colours" : "Dark pages for reading at night", icon: <Icons.Settings size={16} />, run: () => setNightPages(!nightPages()) },
    { place: "Help", label: "Help and shortcuts", icon: <Icons.Help size={16} />, run: () => s.openDialog("help"), key: "?" },
    { place: "Help", label: "What's new", icon: <Icons.Info size={16} />, run: () => s.openDialog("whatsNew") },
  ];
  if (open)
    tools.push(
      { place: "View", label: "Find words", icon: <Icons.Search size={16} />, run: () => openSearch(), key: shortcut(platform, "F") },
      { place: "View", label: "Find and replace words", icon: <Icons.Search size={16} />, run: () => openSearch(true), key: shortcut(platform, "H") },
      { place: "View", label: "Go to the first page", icon: <Icons.Up size={16} />, run: () => s.goToPage(0), key: "Home" },
      { place: "View", label: "Go to the last page", icon: <Icons.Down size={16} />, run: () => s.goToPage((s.pdf?.sizes.length ?? 1) - 1), key: "End" },
      { place: "View", label: "Zoom in", icon: <Icons.Plus size={16} />, run: () => s.setZoom(zoomIn(s.shownZoom)), key: shortcut(platform, "+") },
      { place: "View", label: "Zoom out", icon: <Icons.Minus size={16} />, run: () => s.setZoom(zoomOut(s.shownZoom)), key: shortcut(platform, "−") },
      { place: "View", label: "Fit the page's width", icon: <Icons.FitWidth size={16} />, run: () => s.setZoom("width"), key: shortcut(platform, "0") },
      { place: "View", label: "Fit the whole page", icon: <Icons.FitPage size={16} />, run: () => s.setZoom("page") },
      { place: "View", label: "Magnifying glass", icon: <Icons.Search size={16} />, run: () => toggleGlass(), key: "G", title: "A round glass that follows the pointer and shows what's under it three times bigger" },
      { place: "View", label: "Copy a picture of an area", icon: <Icons.SavePicture size={16} />, run: () => startAreaPicture(), title: "Drag a box round part of the page to copy it as a picture, to paste into an email or a document" },
      { place: "View", label: "Zoom into an area", icon: <Icons.ZoomArea size={16} />, run: () => startZoomBox(), key: "Z", title: "Drag a box round the part of the page to see close up" },
      { place: "View", label: "Real size (100%)", icon: <Icons.Fit size={16} />, run: () => s.setZoom(1), key: shortcut(platform, "1") },
      { place: "View", label: s.onePage ? "Pages one under another" : "One page at a time", icon: <Icons.OnePage size={16} />, run: () => s.setOnePage(!s.onePage) },
      { place: "View", label: s.sideBySide && !s.onePage ? "Pages one under another" : "Pages side by side", icon: <Icons.TwoPages size={16} />, run: () => s.setSideBySide(!(s.sideBySide && !s.onePage)) },
      { place: "View", label: useAutoScroll.getState().on ? "Stop scrolling by itself" : "Scroll by itself", icon: <Icons.AutoScroll size={16} />, run: () => toggleAutoScroll(), key: shortcut(platform, "H", { shift: true }), title: "The pages glide up the window by themselves for hands-free reading (↑ slower, ↓ faster, Esc stops)" },
      { place: "View", label: "Go to a page", icon: <Icons.Down size={16} />, run: () => document.querySelector<HTMLInputElement>('input[aria-label="Page number"]')?.focus(), key: shortcut(platform, "G") },
      { place: "View", label: "Read full screen", icon: <Icons.FullScreen size={16} />, run: () => void startFullScreen(), key: shortcut(platform, "L") },
      { place: "View", label: s.sidebar ? "Hide the page list" : "Show the page list", icon: <Icons.Sidebar size={16} />, run: () => s.toggleSidebar() },
      { place: "Side panel", label: "Bookmarks", icon: <Icons.Bookmark size={16} />, run: () => (useStore.setState({ sidebar: true }), s.setSidePane("bookmarks")) },
      { place: "Side panel", label: "Notes list", icon: <Icons.Note size={16} />, run: () => (useStore.setState({ sidebar: true }), s.setSidePane("notes")) },
      { place: "Side panel", label: "Attached files", icon: <Icons.Clip size={16} />, run: () => (useStore.setState({ sidebar: true }), s.setSidePane("files")) },
    );
  if (open && canReadAloud()) tools.push({ place: "View", label: "Read aloud", icon: <Icons.Speaker size={16} />, run: () => startReadingAloud() });
  return tools;
}

/** Every tool there is right now: the bars' and lists' first (as they're laid out), then the rest. */
function everyTool(): Found[] {
  const seen = new Set<string>();
  const all: Found[] = [];
  for (const [place, items] of shared) {
    for (const it of items) {
      if (seen.has(it.label)) continue;
      seen.add(it.label);
      all.push({ ...it, place });
    }
  }
  for (const t of ownTools()) if (!seen.has(t.label)) all.push(t);
  return all;
}

export function ToolFinder() {
  const close = () => useStore.getState().openDialog(null);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const tools = useMemo(everyTool, []);
  const recent = useMemo(recentTools, []);
  const found = useMemo(() => findTools(query, tools, recent), [query, tools, recent]);
  useEffect(() => setAt(0), [query]);
  useEffect(() => input.current?.focus(), []);
  // The highlighted tool stays in sight.
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-at="${at}"]`)?.scrollIntoView({ block: "nearest" });
  }, [at]);

  const run = (tool: Found | undefined) => {
    if (!tool || tool.disabled) return;
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(withRecentTool(recent, tool.label)));
    } catch {
      // Not remembered: that's fine.
    }
    close();
    // After this window has gone, so a tool that opens a window of its own isn't closed with it.
    setTimeout(() => tool.run(), 0);
  };

  const lately = !query.trim() ? recent.filter((l) => tools.some((t) => t.label === l)).length : 0;
  return (
    <div className="finder-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="finder" role="dialog" aria-modal="true" aria-label="Find a tool">
        <div className="finder-search">
          <Icons.Search size={18} />
          <input
            ref={input}
            value={query}
            placeholder="Find a tool: try “turn”, “crop”, “sign” or “smaller”"
            aria-label="Find a tool"
            aria-controls="finder-list"
            aria-activedescendant={found[at] ? `finder-${at}` : undefined}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                close();
              } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const n = found.length;
                if (n) setAt((a) => (e.key === "ArrowDown" ? (a + 1) % n : (a - 1 + n) % n));
              } else if (e.key === "Enter") {
                e.preventDefault();
                run(found[at]);
              }
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="finder-list" id="finder-list" role="listbox" ref={list}>
          {found.length === 0 && <p className="finder-none">No tool matches “{query}”. Try another word, like “page”, “picture” or “words”.</p>}
          {found.map((t, i) => {
            const heading: ReactNode =
              i === 0 && lately ? <div className="finder-heading">Used lately</div> : i === lately && lately ? <div className="finder-heading">Everything</div> : null;
            return (
              <div key={`${t.place}:${t.label}`}>
                {heading}
                <div
                  id={`finder-${i}`}
                  data-at={i}
                  role="option"
                  aria-selected={i === at}
                  aria-disabled={t.disabled || undefined}
                  className={`finder-item${i === at ? " at" : ""}${t.disabled ? " disabled" : ""}`}
                  title={t.title}
                  onMouseMove={() => i !== at && setAt(i)}
                  onClick={() => run(t)}
                >
                  <span className="finder-icon">{t.icon}</span>
                  <span className="finder-label">{t.label}</span>
                  <span className="finder-place">{t.place}</span>
                  {t.key && <kbd>{t.key}</kbd>}
                </div>
              </div>
            );
          })}
        </div>
        <div className="finder-foot muted">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> to choose, <kbd>Enter</kbd> to use it
          </span>
          <span>
            Open this any time with <kbd>/</kbd>
          </span>
        </div>
      </div>
    </div>
  );
}

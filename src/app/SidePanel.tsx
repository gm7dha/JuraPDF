/**
 * The panel down the left: the pages (small pictures), the bookmarks, the notes, the attached files or (while comparing) the differences, picked
 * with the tabs at its top. Drag its right edge to make it wider or narrower.
 */
import { useEffect, useState, type KeyboardEvent, type PointerEvent } from "react";

import { DEFAULT_SIDE_WIDTH, clampSideWidth, type GridSize } from "../model/sidePanel";
import { useStore, type SidePane } from "../model/store";
import { attachmentsIn } from "./attachmentActions";
import { AttachmentsList } from "./AttachmentsList";
import { Bookmarks } from "./Bookmarks";
import { Icons } from "./icons";
import { ChangesList } from "./ChangesList";
import { NotesList } from "./NotesList";
import { Thumbnails } from "./Thumbnails";

const TABS: { pane: SidePane; label: string; icon: (p: { size?: number }) => JSX.Element }[] = [
  { pane: "pages", label: "Pages", icon: Icons.Page },
  { pane: "bookmarks", label: "Bookmarks", icon: Icons.Bookmark },
  { pane: "notes", label: "Notes", icon: Icons.Note },
  { pane: "files", label: "Files", icon: Icons.Clip },
];

export function SidePanel() {
  const pane = useStore((s) => s.sidePane);
  const width = useStore((s) => s.sideWidth[s.sidePane]);
  const comparing = useStore((s) => !!s.compare);
  // The Changes tab is there only while comparing with another PDF.
  const tabs = comparing ? [...TABS, { pane: "changes" as const, label: "Changes", icon: Icons.Compare }] : TABS;
  // How many files are attached shows on the Files tab, so they're noticed.
  const bytes = useStore((s) => s.pdf?.bytes);
  const [attached, setAttached] = useState(0);
  useEffect(() => {
    if (!bytes) return;
    let stopped = false;
    void attachmentsIn(bytes).then((list) => !stopped && setAttached(list.length));
    return () => {
      stopped = true;
    };
  }, [bytes]);
  const organize = useStore((s) => s.organize);
  if (organize)
    return (
      <aside className="side-panel pages organizing">
        <OrganizeBar />
        <div className="side-pane" id="side-pane">
          <Thumbnails />
        </div>
      </aside>
    );
  return (
    <aside className={`side-panel ${pane}`}>
      <div className="side-tabs" role="tablist" aria-label="Side panel">
        {tabs.map((t) => (
          <button
            key={t.pane}
            type="button"
            role="tab"
            id={`side-tab-${t.pane}`}
            aria-selected={pane === t.pane}
            aria-controls="side-pane"
            className={`side-tab${pane === t.pane ? " active" : ""}`}
            onClick={() => useStore.getState().setSidePane(t.pane)}
            aria-label={t.pane === "files" && attached > 0 ? `${t.label} (${attached})` : t.label}
            title={t.label}
          >
            <t.icon size={15} />
            <span className="side-tab-label">{t.label}</span>
            {t.pane === "files" && attached > 0 && <span className="side-tab-count">{attached}</span>}
          </button>
        ))}
      </div>
      <div className="side-pane" id="side-pane" role="tabpanel" aria-labelledby={`side-tab-${pane}`}>
        {pane === "pages" ? <Thumbnails /> : pane === "bookmarks" ? <Bookmarks /> : pane === "changes" ? <ChangesList /> : pane === "files" ? <AttachmentsList /> : <NotesList />}
      </div>
      <ResizeEdge pane={pane} width={width} />
    </aside>
  );
}

/** The panel's right edge, which can be dragged; ← → (Shift for bigger steps) work too, and a double-click goes back to the starting width. */
function ResizeEdge({ pane, width }: { pane: SidePane; width: number }) {
  const [dragging, setDragging] = useState(false);
  const set = (w: number, remember: boolean) => useStore.getState().setSideWidth(pane, clampSideWidth(w, window.innerWidth), remember);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startWidth = width;
    setDragging(true);
    document.body.classList.add("resizing-side");
    const move = (ev: globalThis.PointerEvent) => set(startWidth + ev.clientX - startX, false);
    const up = (ev: globalThis.PointerEvent) => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      document.body.classList.remove("resizing-side");
      setDragging(false);
      set(startWidth + ev.clientX - startX, true);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 40 : 10;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") set(width + (e.key === "ArrowRight" ? step : -step), true);
    else if (e.key === "Home") set(DEFAULT_SIDE_WIDTH[pane], true);
    else return;
    e.preventDefault();
    // Not the page view's arrow keys (which turn pages).
    e.stopPropagation();
  };

  return (
    <div
      className={`side-resize${dragging ? " dragging" : ""}`}
      role="separator"
      aria-orientation="vertical"
      aria-label="Panel width"
      aria-valuenow={width}
      aria-valuemin={130}
      tabIndex={0}
      title="Drag to make the panel wider or narrower (double-click for the usual width)"
      onPointerDown={onPointerDown}
      onDoubleClick={() => set(DEFAULT_SIDE_WIDTH[pane], true)}
      onKeyDown={onKeyDown}
    />
  );
}

/** Over the page grid in Organize pages: how it works, the picture size, and Done. */
function OrganizeBar() {
  const size = useStore((s) => s.gridSize);
  const picked = useStore((s) => s.selected.length);
  const count = useStore((s) => s.pdf?.sizes.length ?? 0);
  const sizes: [GridSize, string][] = [
    ["small", "Small"],
    ["medium", "Medium"],
    ["large", "Large"],
  ];
  return (
    <div className="organize-bar">
      <strong>Organize pages</strong>
      <span className="organize-help">
        {picked > 1 ? `${picked} of ${count} pages picked. ` : ""}Click to pick (Ctrl or Shift for several), drag to move, double-click to read. The Pages list turns, copies and deletes the picked pages.
      </span>
      <div className="segmented" role="radiogroup" aria-label="Picture size">
        {sizes.map(([s, label]) => (
          <button key={s} type="button" role="radio" aria-checked={size === s} className={size === s ? "selected" : ""} onClick={() => useStore.getState().setGridSize(s)}>
            {label}
          </button>
        ))}
      </div>
      <button type="button" className="primary-button" onClick={() => useStore.getState().setOrganize(false)}>
        Done
      </button>
    </div>
  );
}

import { useState, type DragEvent, type MouseEvent } from "react";

import { nameFromFileName } from "../model/pdfFile";
import { hasUnsavedChanges, useStore, type PdfTab } from "../model/store";
import { stepTab } from "../model/tabs";
import { openFromFile } from "./fileActions";
import { Icons } from "./icons";

/** A tab's file name (the one on show is read from the store, as it is now). */
function tabName(tab: PdfTab): string {
  const s = useStore.getState();
  const pdf = tab.place?.pdf ?? (tab.id === s.activeTab ? s.pdf : null);
  return pdf?.fileName ?? tab.opened.name;
}

/** Close a PDF's tab, asking first if it has changes that haven't been saved. True when it closed. */
export function closePdfTab(id = useStore.getState().activeTab): boolean {
  const s = useStore.getState();
  const tab = s.tabs.find((t) => t.id === id);
  if (!tab) return false;
  const unsaved = tab.place ? hasUnsavedChanges(tab.place) : hasUnsavedChanges(s);
  if (unsaved && !window.confirm(`${nameFromFileName(tabName(tab))} has changes you haven't saved. Close it anyway, and lose them?`)) return false;
  s.closeTab(tab.id);
  return true;
}

/** Show the next (1) or the one before (-1) of the open PDFs. */
export function stepPdfTab(way: 1 | -1): void {
  const s = useStore.getState();
  const id = stepTab(s.tabs, s.activeTab, way);
  if (id !== null) s.switchTab(id);
}

/** A tab for each open PDF, shown once there's more than one. */
export function TabBar() {
  const tabs = useStore((s) => s.tabs);
  const active = useStore((s) => s.activeTab);
  const activeName = useStore((s) => s.pdf?.fileName);
  const activeUnsaved = useStore(hasUnsavedChanges);
  const [dragging, setDragging] = useState<number | null>(null);
  const [dropBefore, setDropBefore] = useState<number | null>(null);
  if (tabs.length < 2) return null;

  const drop = (e: DragEvent, before: number | null) => {
    if (dragging === null) return;
    e.preventDefault();
    useStore.getState().moveTab(dragging, before);
    setDragging(null);
    setDropBefore(null);
  };

  return (
    <nav className="tab-bar" aria-label="Open PDFs" onDragOver={(e) => dragging !== null && e.preventDefault()} onDrop={(e) => drop(e, null)}>
      <div className="tab-list" role="tablist">
        {tabs.map((tab, i) => {
          const on = tab.id === active;
          const name = nameFromFileName(on ? (activeName ?? tab.opened.name) : (tab.place?.pdf.fileName ?? tab.opened.name));
          const unsaved = on ? activeUnsaved : !!tab.place && hasUnsavedChanges(tab.place);
          const auxClick = (e: MouseEvent) => {
            // The middle button closes a tab, as in a web browser.
            if (e.button === 1) {
              e.preventDefault();
              closePdfTab(tab.id);
            }
          };
          return (
            <div
              key={tab.id}
              className={`pdf-tab${on ? " active" : ""}${dropBefore === tab.id ? " drop-before" : ""}`}
              role="tab"
              aria-selected={on}
              aria-label={name}
              tabIndex={on ? 0 : -1}
              data-tab={i + 1}
              draggable
              title={`${name}${unsaved ? " (unsaved changes)" : ""}`}
              onClick={() => useStore.getState().switchTab(tab.id)}
              onMouseDown={(e) => e.button === 1 && e.preventDefault()}
              onAuxClick={auxClick}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  e.preventDefault();
                  stepPdfTab(e.key === "ArrowRight" ? 1 : -1);
                  requestAnimationFrame(() => document.querySelector<HTMLElement>(".pdf-tab.active")?.focus());
                }
              }}
              onDragStart={(e) => {
                setDragging(tab.id);
                e.dataTransfer.effectAllowed = "move";
                // Something has to be carried for Firefox to start a drag.
                e.dataTransfer.setData("text/plain", name);
              }}
              onDragEnd={() => {
                setDragging(null);
                setDropBefore(null);
              }}
              onDragOver={(e) => {
                if (dragging === null) return;
                e.preventDefault();
                e.stopPropagation();
                const box = e.currentTarget.getBoundingClientRect();
                const before = e.clientX < box.left + box.width / 2 ? tab.id : (tabs[i + 1]?.id ?? null);
                setDropBefore(before);
              }}
              onDrop={(e) => {
                e.stopPropagation();
                drop(e, dropBefore);
              }}
            >
              <Icons.Page size={14} />
              <span className="pdf-tab-name">{name}</span>
              {unsaved && <span className="pdf-tab-unsaved" aria-hidden="true" />}
              <button
                type="button"
                className="pdf-tab-close"
                aria-label={`Close ${name}`}
                title={`Close ${name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  closePdfTab(tab.id);
                }}
              >
                <Icons.Cross size={12} />
              </button>
            </div>
          );
        })}
      </div>
      <button type="button" className="tab-new" onClick={() => void openFromFile()} aria-label="Open another PDF" title="Open another PDF in a new tab">
        <Icons.Plus size={14} />
      </button>
    </nav>
  );
}

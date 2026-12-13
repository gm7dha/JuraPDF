/**
 * The list that opens with a right-click (on a page, or a page in the page
 * list): the tools for what's under the pointer, so they're right at hand.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";

import type { ToolItem } from "./ToolMenu";

interface MenuState {
  open: { x: number; y: number; title: string; items: ToolItem[] } | null;
}

const useMenu = create<MenuState>(() => ({ open: null }));

/** Open a right-click list at the pointer. */
export function openContextMenu(x: number, y: number, title: string, items: ToolItem[]): void {
  useMenu.setState({ open: { x, y, title, items } });
}

export function closeContextMenu(): void {
  if (useMenu.getState().open) useMenu.setState({ open: null });
}

export function ContextMenu() {
  const open = useMenu((s) => s.open);
  const panel = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);

  // Kept inside the window: opened up or to the left of the pointer if there's no room below or to the right.
  useLayoutEffect(() => {
    const p = panel.current;
    if (!open || !p) return setAt(null);
    const r = p.getBoundingClientRect();
    const left = open.x + r.width > window.innerWidth - 8 ? Math.max(8, open.x - r.width) : open.x;
    const top = open.y + r.height > window.innerHeight - 8 ? Math.max(8, window.innerHeight - 8 - r.height) : open.y;
    setAt({ left, top });
    p.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!panel.current?.contains(e.target as Node)) closeContextMenu();
    };
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeContextMenu();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const all = [...(panel.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
        const i = all.indexOf(document.activeElement as HTMLButtonElement);
        const n = all.length;
        all[e.key === "ArrowDown" ? (i + 1) % n : (i - 1 + n) % n]?.focus();
      }
    };
    const gone = () => closeContextMenu();
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", keys, true);
    window.addEventListener("resize", gone);
    window.addEventListener("blur", gone);
    // Turning the wheel closes it (not any scroll: the page list scrolls by itself to the page picked).
    window.addEventListener("wheel", gone, { capture: true, passive: true });
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", keys, true);
      window.removeEventListener("resize", gone);
      window.removeEventListener("blur", gone);
      window.removeEventListener("wheel", gone, { capture: true });
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      ref={panel}
      className="tool-menu context-menu"
      role="menu"
      aria-label={open.title}
      style={{ left: at?.left ?? open.x, top: at?.top ?? open.y, visibility: at ? "visible" : "hidden" }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="context-menu-title">{open.title}</div>
      {open.items.map((it) => (
        <button
          key={it.label}
          type="button"
          role="menuitem"
          className={`tool-menu-item${it.active ? " active" : ""}${it.group ? " group" : ""}`}
          disabled={it.disabled}
          title={it.title}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            closeContextMenu();
            it.run();
          }}
        >
          <span className="tool-menu-icon">{it.icon}</span>
          <span className="tool-menu-label">{it.label}</span>
          {it.key && <kbd>{it.key}</kbd>}
        </button>
      ))}
    </div>
  );
}

/** A labelled button that opens a list of tools, each with its picture and its name in words. */
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Icons } from "./icons";

export interface ToolItem {
  /** Its name in words (also how it's found by screen readers and the smoke test). */
  label: string;
  icon: ReactNode;
  run: () => void;
  /** A longer explanation, shown on hover. */
  title?: string;
  /** A key that does the same, shown at the right ("T"). */
  key?: string;
  disabled?: boolean;
  active?: boolean;
  /** Starts a new group (a thin line above it). */
  group?: boolean;
}

export function ToolMenu({ label, icon, items, active, title }: { label: string; icon: ReactNode; items: ToolItem[]; active?: boolean; title: string }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        // Up and down move between the tools.
        e.preventDefault();
        const all = [...(panel.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
        const i = all.indexOf(document.activeElement as HTMLButtonElement);
        const n = all.length;
        const next = e.key === "ArrowDown" ? (i < 0 ? 0 : (i + 1) % n) : i < 0 ? n - 1 : (i - 1 + n) % n;
        all[next]?.focus();
      }
    };
    const away = () => setOpen(false);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", keys);
    window.addEventListener("resize", away);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", keys);
      window.removeEventListener("resize", away);
    };
  }, [open]);

  // Kept inside the window: moved left if it would run off the right edge.
  useEffect(() => {
    const p = panel.current;
    if (!open || !p || !at) return;
    const over = p.getBoundingClientRect().right - (window.innerWidth - 8);
    if (over > 0) setAt({ ...at, left: Math.max(8, at.left - over) });
  }, [open, at?.top]);

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`text-button compact tool-menu-button${open || active ? " active" : ""}`}
        aria-haspopup="true"
        aria-expanded={open}
        title={title}
        onClick={() => {
          const r = button.current!.getBoundingClientRect();
          setAt({ top: r.bottom + 4, left: r.left });
          setOpen(!open);
        }}
      >
        {icon}
        <span>{label}</span>
        <Icons.Chevron size={12} style={{ transform: "rotate(90deg)" }} />
      </button>
      {open && (
        <div ref={panel} className="tool-menu" role="group" aria-label={label} style={at ? { top: at.top, left: at.left } : undefined}>
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              className={`tool-menu-item${it.active ? " active" : ""}${it.group ? " group" : ""}`}
              disabled={it.disabled}
              aria-label={it.label}
              title={it.title}
              onClick={() => {
                setOpen(false);
                it.run();
              }}
            >
              <span className="tool-menu-icon">{it.icon}</span>
              <span className="tool-menu-label">{it.label}</span>
              {it.key && <kbd>{it.key}</kbd>}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

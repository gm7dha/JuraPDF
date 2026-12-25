/**
 * The small pictures of the pages down the left. Click one to go to that page;
 * Ctrl/⌘-click or Shift-click to pick several; drag them to move them.
 */
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type RefObject,
} from "react";

import { GRID_WIDTH, THUMB_EXTRA, thumbGrid, thumbLayout, thumbWidthFor } from "../model/sidePanel";
import { useStore } from "../model/store";
import { pagesInView, type Size } from "../model/zoom";
import { drawStill, isCancelled, type PDFDocumentProxy } from "../pdf/pdfjs";
import { drawQueue, keepSmall } from "./pageCanvases";
import { distanceFromWindow, LATER } from "../model/drawQueue";

/** Thumbnails wait behind every page near the main window. */
const THUMBS_AFTER = LATER;
import { thumbMenu } from "./pageMenus";
import { bringInAt, movePagesTo } from "./pageActions";
import { detectPlatform } from "./platform";
import { usePageLabels } from "./labelActions";

/** Worked out once (it's asked for by every picture in the list). */
let mac: boolean | null = null;
const isMac = () => (mac ??= detectPlatform() === "mac");

/** The pages being dragged in the list (null when nothing from the list is). */
let dragging: number[] | null = null;

export function Thumbnails() {
  const pdf = useStore((s) => s.pdf);
  const current = useStore((s) => s.currentPage);
  const selected = useStore((s) => s.selected);
  const organize = useStore((s) => s.organize);
  const gridSize = useStore((s) => s.gridSize);
  const labels = usePageLabels();
  const listWidth = useStore((s) => s.sideWidth.pages);
  // The list's pictures are drawn again only once a drag of its edge pauses; the grid's sizes are picked, so straight away.
  const listThumbWidth = useSettled(thumbWidthFor(listWidth));
  const thumbWidth = organize ? GRID_WIDTH[gridSize] : listThumbWidth;
  const list = useRef<HTMLDivElement>(null);
  // Organize pages fills the window: the grid needs to know how wide it is.
  const [areaWidth, setAreaWidth] = useState(0);
  /** Where dragged pages would land: before this page (count = at the end). */
  const [dropAt, setDropAt] = useState<number | null>(null);

  const sizes = pdf?.sizes;
  const layout = useMemo(() => {
    if (!organize || !areaWidth) return { ...thumbLayout(sizes ?? [], thumbWidth), lefts: null };
    const grid = thumbGrid(sizes ?? [], areaWidth, thumbWidth);
    return { boxes: grid.boxes, height: grid.height, lefts: grid.boxes.map((b) => b.left) };
  }, [sizes, thumbWidth, organize, areaWidth]);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  // Only the pictures near the list's window are made (a long PDF can have thousands).
  const [range, setRange] = useState<[number, number]>([0, 9]);
  const updateRange = () => {
    const el = list.current;
    if (!el) return;
    const next = pagesInView(
      layoutRef.current.boxes,
      el.scrollTop,
      el.clientHeight,
      el.clientHeight,
    );
    setRange((r) => (r[0] === next[0] && r[1] === next[1] ? r : next));
  };
  useLayoutEffect(updateRange, [layout]);
  // Measured straight away (before the first paint), so the grid never starts as one narrow column.
  useLayoutEffect(() => {
    if (list.current) setAreaWidth(list.current.clientWidth);
  }, [organize]);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      updateRange();
      setAreaWidth(el.clientWidth);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Keep the page being read in sight in the list.
  useEffect(() => {
    const el = list.current;
    const box = layoutRef.current.boxes[current];
    if (!el || !box) return;
    if (box.top < el.scrollTop) el.scrollTop = box.top - 8;
    else if (box.top + box.height > el.scrollTop + el.clientHeight)
      el.scrollTop = box.top + box.height - el.clientHeight + 8;
  }, [current]);

  if (!pdf) return null;
  const count = pdf.sizes.length;
  const picked = new Set(selected);

  const onDragOver = (e: DragEvent, i: number) => {
    // Files from the computer can be dropped between pages too (not only pages moved within the list).
    const files = !dragging && e.dataTransfer.types.includes("Files");
    if (!dragging && !files) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = files ? "copy" : "move";
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    // In the grid pages go side by side, so it's which half across.
    const before = layoutRef.current.lefts ? e.clientX < box.left + box.width / 2 : e.clientY < box.top + box.height / 2;
    const at = before ? i : i + 1;
    if (at !== dropAt) setDropAt(at);
  };
  const onDrop = (e: DragEvent) => {
    if (!dragging && dropAt !== null && e.dataTransfer.files.length) {
      // Dropped files: brought in here, not opened in a tab of their own.
      e.preventDefault();
      const at = dropAt;
      setDropAt(null);
      void bringInAt([...e.dataTransfer.files], at);
      return;
    }
    if (!dragging || dropAt === null) return;
    e.preventDefault();
    const pages = dragging;
    dragging = null;
    setDropAt(null);
    void movePagesTo(pages, dropAt);
  };

  return (
    <nav
      className={`thumbnails${layout.lefts ? " grid" : ""}`}
      ref={list}
      aria-label="Pages"
      onDragLeave={(e) => {
        if (!list.current?.contains(e.relatedTarget as Node | null))
          setDropAt(null);
      }}
      onDrop={onDrop}
      onScroll={updateRange}
    >
      <div className="thumbs-track" style={{ height: layout.height }}>
        {pdf.sizes.slice(range[0], range[1] + 1).map((size, k) => {
          const i = range[0] + k;
          return (
            <Thumb
              key={i}
              doc={pdf.doc}
              index={i}
              label={labels?.[i] ?? null}
              size={size}
              top={layout.boxes[i].top}
              left={layout.lefts?.[i] ?? null}
              width={thumbWidth}
              active={i === current}
              picked={picked.has(i)}
              dropMark={
                dropAt === i
                  ? "before"
                  : dropAt === count && i === count - 1
                    ? "after"
                    : null
              }
              root={list}
              onDragOver={onDragOver}
              onDragEnd={() => {
                dragging = null;
                setDropAt(null);
              }}
            />
          );
        })}
      </div>
      {selected.length > 1 && (
        <p className="thumbs-picked muted">
          {selected.length} pages picked.{" "}
          <button
            type="button"
            className="link-button"
            onClick={() => useStore.getState().setSelected([])}
          >
            Clear
          </button>
        </p>
      )}
    </nav>
  );
}

interface ThumbProps {
  doc: PDFDocumentProxy;
  index: number;
  /** The page's label (iii, A-2…), or null for plain page numbers. */
  label: string | null;
  size: Size;
  /** Where it sits down the list, in CSS pixels. */
  top: number;
  /** Where it sits across (Organize pages), or null to sit in the middle. */
  left: number | null;
  /** How wide it is, in CSS pixels. */
  width: number;
  active: boolean;
  picked: boolean;
  dropMark: "before" | "after" | null;
  root: RefObject<HTMLDivElement>;
  onDragOver(e: DragEvent, i: number): void;
  onDragEnd(): void;
}

const Thumb = memo(function Thumb({
  doc,
  index,
  label,
  size,
  top,
  left,
  width,
  active,
  picked,
  dropMark,
  root,
  onDragOver,
  onDragEnd,
}: ThumbProps) {
  const ref = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const scale = width / Math.max(1, size[0]);
  const height = Math.round(size[1] * scale);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setNear(true),
      { root: root.current, rootMargin: "300px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [root]);

  // Drawn once, when it first comes near: after the pages in the main window (they matter more), before pages drawn ahead.
  const topRef = useRef(top);
  topRef.current = top;
  useEffect(() => {
    if (!near) return;
    let stopped = false;
    let task: ReturnType<typeof drawStill> | null = null;
    const leave = drawQueue.add({
      distance: () => {
        const el = root.current;
        return THUMBS_AFTER + (el ? distanceFromWindow(topRef.current, height, el.scrollTop, el.clientHeight) : 0);
      },
      run: async () => {
        try {
          if (stopped || doc.loadingTask.destroyed) return;
          const page = await doc.getPage(index + 1);
          if (stopped) return;
          task = drawStill(page, scale);
          const still = await task.promise;
          if (stopped) return;
          holder.current?.replaceChildren(still);
          keepSmall(doc, index, still);
        } catch (e) {
          if (!isCancelled(e) && !stopped) console.warn(`Thumbnail ${index + 1} couldn't be drawn`, e);
        }
      },
    });
    return () => {
      stopped = true;
      leave();
      task?.cancel();
    };
  }, [near, doc, index, scale]);

  const click = (e: MouseEvent) => {
    const toggle = isMac() ? e.metaKey : e.ctrlKey;
    useStore
      .getState()
      .pickPage(index, e.shiftKey ? "run" : toggle ? "toggle" : "only");
  };

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      draggable
      className={`thumb${active ? " active" : ""}${picked ? " picked" : ""}${dropMark ? ` drop-${dropMark}` : ""}`}
      data-thumb={index + 1}
      style={{
        top,
        height: height + THUMB_EXTRA,
        width: width + 16,
        left: left ?? `calc(50% - ${(width + 16) / 2}px)`,
      }}
      aria-current={active ? "page" : undefined}
      aria-pressed={picked}
      title={`Page ${index + 1}. Click to go to it, ${isMac() ? "⌘" : "Ctrl"}-click or Shift-click to pick several, drag to move.`}
      onClick={click}
      onContextMenu={(e) => thumbMenu(e, index)}
      onDoubleClick={() => {
        // In Organize pages, a double-click opens the page to read.
        const s = useStore.getState();
        if (!s.organize) return;
        s.setOrganize(false);
        s.goToPage(index);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          useStore.getState().pickPage(index, "only");
        }
      }}
      onDragStart={(e) => {
        const { selected } = useStore.getState();
        dragging = selected.includes(index) ? selected : [index];
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData(
          "text/plain",
          `pages ${dragging.map((p) => p + 1).join(", ")}`,
        );
      }}
      onDragOver={(e) => onDragOver(e, index)}
      onDragEnd={onDragEnd}
    >
      <div className="thumb-picture" ref={holder} style={{ width, height }} />
      <span className="thumb-number" title={label === null ? undefined : `Page ${index + 1}, numbered ${label}`}>{label ?? index + 1}</span>
    </div>
  );
});

/** The value once it has stopped changing for a moment (the pictures are drawn again only when a drag pauses). */
function useSettled(value: number, ms = 200): number {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

/**
 * Moving around big pages (drawings especially): grab the view and move it
 * (hold the middle mouse button, or hold Space and drag), zoom into an area
 * by dragging a box round it (key Z), or copy a picture of an area the same way.
 */
import { useEffect, type RefObject } from "react";
import { create } from "zustand";

import { useStore } from "../model/store";
import { zoomIn, zoomOut, type PageBox } from "../model/zoom";
import { areaOn, dragBox, LEAST_BOX, spotAt, zoomForBox, type Spot } from "../model/zoomBox";
import { copyAreaPicture } from "./exportActions";

/** What the next box dragged out on the pages is for: zooming into it, or copying a picture of it. */
export const useViewTools = create<{ area: "zoom" | "picture" | null; glass: boolean }>(() => ({ area: null, glass: false }));

/** The magnifying glass: on, or off again. */
export function toggleGlass(): void {
  if (!useStore.getState().pdf && !useViewTools.getState().glass) return;
  useViewTools.setState({ glass: !useViewTools.getState().glass });
}

/** Zoom into an area: the next drag on the pages (a click zooms in one step there). */
export function startZoomBox(): void {
  if (!useStore.getState().pdf) return;
  useViewTools.setState({ area: useViewTools.getState().area === "zoom" ? null : "zoom" });
}

/** Copy a picture of an area: the next drag on the pages. */
export function startAreaPicture(): void {
  if (!useStore.getState().pdf) return;
  useViewTools.setState({ area: useViewTools.getState().area === "picture" ? null : "picture" });
  useStore.getState().showToast("Drag a box round the part of the page to copy as a picture (Esc to stop).", "info");
}

export function stopZoomBox(): void {
  useViewTools.setState({ area: null });
}

/** Typing, or a button that Space would press: Space is theirs. */
function typingIn(target: EventTarget | null): boolean {
  const el = target instanceof Element ? target : null;
  return !!el?.closest("input, textarea, select, button, a, [contenteditable=''], [contenteditable='true'], .modal, [role='menu']");
}

/** A click just after a drag isn't a click on the page. */
function swallowNextClick(): void {
  const stop = (e: Event) => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener("click", stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 0);
}

/**
 * Grabbing and zooming into areas on the scrolling view. `zoomTo` is told the
 * spot to put in the middle of the window and the zoom to show it at; `first`
 * is the page laid out first (one page at a time, the page on show).
 */
export function useViewGrab(scroller: RefObject<HTMLDivElement | null>, layout: RefObject<{ boxes: PageBox[]; width: number }>, zoom: RefObject<number>, first: RefObject<number>, zoomTo: (spot: Spot, zoom: number) => void): void {
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let spaceHeld = false;
    let spaceUsed = false;
    const stack = () => el.querySelector<HTMLElement>(".page-stack");
    const inView = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return [e.clientX - r.left + el.scrollLeft, e.clientY - r.top + el.scrollTop];
    };

    const grab = (e: PointerEvent) => {
      const x0 = e.clientX;
      const y0 = e.clientY;
      const left0 = el.scrollLeft;
      const top0 = el.scrollTop;
      let moved = false;
      el.classList.add("grabbing");
      el.setPointerCapture(e.pointerId);
      const move = (ev: PointerEvent) => {
        if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 3) moved = true;
        el.scrollLeft = left0 - (ev.clientX - x0);
        el.scrollTop = top0 - (ev.clientY - y0);
      };
      const up = () => {
        el.classList.remove("grabbing");
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
        if (moved) swallowNextClick();
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    };

    const boxOut = (e: PointerEvent) => {
      const [x1, y1] = inView(e);
      const shown = document.createElement("div");
      shown.className = "zoom-drag";
      stack()?.append(shown);
      el.setPointerCapture(e.pointerId);
      let x2 = x1;
      let y2 = y1;
      const move = (ev: PointerEvent) => {
        [x2, y2] = inView(ev);
        const b = dragBox(x1, y1, x2, y2);
        Object.assign(shown.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.width}px`, height: `${b.height}px` });
      };
      const up = (ev: PointerEvent) => {
        const mode = useViewTools.getState().area;
        shown.remove();
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
        swallowNextClick();
        stopZoomBox();
        if (ev.type === "pointercancel") return;
        const b = dragBox(x1, y1, x2, y2);
        const z = zoom.current ?? 1;
        const lay = layout.current;
        if (mode === "picture") {
          const area = lay && areaOn(lay.boxes, Math.max(el.clientWidth, lay.width), z, b);
          if (area) copyAreaPicture({ ...area, page: area.page + (first.current ?? 0) });
          return;
        }
        const small = b.width < LEAST_BOX || b.height < LEAST_BOX;
        const next = small ? (ev.altKey ? zoomOut(z) : zoomIn(z)) : zoomForBox(z, b.width, b.height, el.clientWidth, el.clientHeight);
        const spot = lay && spotAt(lay.boxes, Math.max(el.clientWidth, lay.width), z, b.x + b.width / 2, b.y + b.height / 2);
        if (spot) zoomTo(spot, next);
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    };

    const down = (e: PointerEvent) => {
      if (e.button === 1 || (e.button === 0 && spaceHeld)) {
        if (e.button === 0) spaceUsed = true;
        e.preventDefault();
        e.stopPropagation();
        grab(e);
      } else if (e.button === 0 && useViewTools.getState().area && !typingIn(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        boxOut(e);
      }
    };
    // The middle button would start the browser's own scrolling circle.
    const noCircle = (e: MouseEvent) => e.button === 1 && e.preventDefault();

    const keyDown = (e: KeyboardEvent) => {
      const s = useStore.getState();
      if (e.key === "Escape" && useViewTools.getState().area) {
        stopZoomBox();
        return;
      }
      if (e.key !== " " || e.ctrlKey || e.metaKey || e.altKey || !s.pdf || s.fullScreen || s.dialog || typingIn(e.target)) return;
      e.preventDefault();
      if (e.repeat) return;
      spaceHeld = true;
      spaceUsed = false;
      el.classList.add("grab-ready");
    };
    const keyUp = (e: KeyboardEvent) => {
      if (e.key !== " " || !spaceHeld) return;
      spaceHeld = false;
      el.classList.remove("grab-ready");
      if (spaceUsed) return;
      // A tap of Space (no drag) moves on a window's worth, as it always did (Shift+Space back).
      const s = useStore.getState();
      const way = e.shiftKey ? -1 : 1;
      const canScroll = way > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0;
      if (canScroll) el.scrollBy({ top: way * el.clientHeight * 0.9, behavior: "smooth" });
      else if (s.onePage && s.pdf) {
        const next = s.currentPage + way;
        if (next >= 0 && next < s.pdf.sizes.length) s.goToPage(next);
      }
    };
    const blur = () => {
      spaceHeld = false;
      el.classList.remove("grab-ready");
    };
    const zoomBoxShown = useViewTools.subscribe((t) => {
      el.classList.toggle("zoom-box-on", t.area === "zoom");
      el.classList.toggle("area-picture-on", t.area === "picture");
    });

    el.addEventListener("pointerdown", down, { capture: true });
    el.addEventListener("mousedown", noCircle);
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", blur);
    return () => {
      zoomBoxShown();
      el.removeEventListener("pointerdown", down, { capture: true });
      el.removeEventListener("mousedown", noCircle);
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", blur);
    };
  }, []);
}

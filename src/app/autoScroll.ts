/**
 * Scroll by itself: the pages glide up the window (or, one page at a time, turn
 * every few seconds) until the end, Esc, Stop, or another PDF. Scrolling by hand
 * meanwhile is fine: it carries on from wherever the pages were moved to.
 */
import { create } from "zustand";

import { cleanSpeed, PAGE_SECONDS, scrollBy, stepSpeed } from "../model/autoScroll";
import { useStore } from "../model/store";

const SPEED_KEY = "jurapdf.scrollSpeed";

function rememberedSpeed(): number {
  try {
    return cleanSpeed(localStorage.getItem(SPEED_KEY));
  } catch {
    return cleanSpeed(null);
  }
}

export const useAutoScroll = create<{ on: boolean; paused: boolean; speed: number }>(() => ({ on: false, paused: false, speed: rememberedSpeed() }));

let frame = 0;
/** Where the loop put the pages (to its fraction of a pixel), and what the window then said. */
let at = 0;
let set = -1;
let last = 0;
/** One page at a time: how long the page has sat at its bottom. */
let waited = 0;
let left: (() => void) | null = null;
/** The wheel (or a key) moved the pages by hand: let that glide finish before carrying on. */
let heldUntil = 0;
const hold = () => {
  heldUntil = performance.now() + 450;
};

const scroller = () => document.querySelector<HTMLElement>(".page-scroller");

export function startAutoScroll(): void {
  const s = useStore.getState();
  if (!s.pdf) return;
  if (useAutoScroll.getState().on) {
    useAutoScroll.setState({ paused: false });
    return;
  }
  useAutoScroll.setState({ on: true, paused: false });
  set = -1;
  waited = 0;
  last = performance.now();
  // Another PDF, another tab or closing: stop.
  const openId = s.pdf.openId;
  left?.();
  const unsubscribe = useStore.subscribe((now) => {
    if (now.pdf?.openId !== openId) stopAutoScroll();
  });
  window.addEventListener("wheel", hold, { passive: true });
  window.addEventListener("keydown", hold);
  left = () => {
    unsubscribe();
    window.removeEventListener("wheel", hold);
    window.removeEventListener("keydown", hold);
  };
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(tick);
}

export function stopAutoScroll(): void {
  cancelAnimationFrame(frame);
  left?.();
  left = null;
  if (useAutoScroll.getState().on) useAutoScroll.setState({ on: false, paused: false });
}

export function toggleAutoScroll(): void {
  if (useAutoScroll.getState().on) stopAutoScroll();
  else startAutoScroll();
}

export function pauseAutoScroll(): void {
  const a = useAutoScroll.getState();
  if (!a.on) return;
  useAutoScroll.setState({ paused: !a.paused });
  last = performance.now();
  set = -1;
}

/** Faster (+1) or slower (−1); remembered for next time. */
export function changeScrollSpeed(by: number): void {
  const speed = stepSpeed(useAutoScroll.getState().speed, by);
  useAutoScroll.setState({ speed });
  try {
    localStorage.setItem(SPEED_KEY, String(speed));
  } catch {
    // Not remembered; still used now.
  }
}

function tick(now: number): void {
  const ms = now - last;
  last = now;
  const a = useAutoScroll.getState();
  if (!a.on) return;
  frame = requestAnimationFrame(tick);
  const el = scroller();
  const s = useStore.getState();
  if (a.paused || !el || !s.pdf || s.placing || s.draft) return;
  if (now < heldUntil) {
    set = -1;
    return;
  }
  // Moved by hand (or a page jumped to) since the last frame: carry on from there.
  if (set < 0 || Math.abs(el.scrollTop - set) > 2) at = el.scrollTop;
  const room = el.scrollHeight - el.clientHeight;
  if (at < room - 0.5) {
    waited = 0;
    at = Math.min(room, at + scrollBy(a.speed, ms));
    el.scrollTop = at;
    set = el.scrollTop;
    return;
  }
  // At the bottom: one page at a time, wait a while, then turn the page.
  const lastPage = s.pdf.sizes.length - 1;
  if (s.onePage && s.currentPage < lastPage) {
    waited += Math.min(ms, 100);
    // A page that fits stays a while to be read; one just scrolled through turns soon.
    const wait = room < 1 ? PAGE_SECONDS[a.speed] * 1000 : 1500;
    if (waited >= wait) {
      waited = 0;
      set = -1;
      s.goToPage(s.currentPage + 1);
    }
    return;
  }
  stopAutoScroll();
  s.showToast("That's the end of the PDF.", "info");
}

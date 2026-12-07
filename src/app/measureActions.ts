/**
 * The Measure tool: click points on a page to measure a distance, a path or
 * an area at the drawing's scale, then (if wanted) draw the measurement onto
 * the page. Nothing is written until "Add to page". The scale is remembered.
 */
import { create } from "zustand";

import { cleanScale, DEFAULT_SCALE, measureItems, snapAngle, type MeasureMode, type MeasureScale } from "../model/measure";
import { useStore } from "../model/store";
import { addItems, AddProblem } from "../pdf/additions";
import { LockedPdf } from "../pdf/watermark";
import { applyChange } from "./editing";

type Pt = [number, number];

interface MeasureState {
  mode: MeasureMode;
  /** The page being measured on, and the points clicked (none yet: null and []). */
  page: number | null;
  points: Pt[];
  /** Where the pointer is (to show the next stretch), or null. */
  hover: Pt | null;
  /** The measurement is finished (the next click starts a new one). */
  done: boolean;
  scale: MeasureScale;
}

const SCALE_KEY = "jurapdf.measureScale";
function readScale(): MeasureScale {
  try {
    const raw = localStorage.getItem(SCALE_KEY);
    return raw ? cleanScale(JSON.parse(raw)) : DEFAULT_SCALE;
  } catch {
    return DEFAULT_SCALE;
  }
}

export const useMeasure = create<MeasureState>(() => ({ mode: "distance", page: null, points: [], hover: null, done: false, scale: typeof localStorage === "undefined" ? DEFAULT_SCALE : readScale() }));

const set = (patch: Partial<MeasureState>) => useMeasure.setState(patch);
const say = (text: string, kind: "info" | "error" | "success" = "info") => useStore.getState().showToast(text, kind);

export const measuring = () => useStore.getState().placing?.kind === "measure";

export function startMeasuring(): void {
  const s = useStore.getState();
  if (!s.pdf) return;
  s.setDraft(null);
  s.setPlacing({ kind: "measure" });
  window.getSelection()?.removeAllRanges();
  set({ page: null, points: [], hover: null, done: false });
}

export function stopMeasuring(): void {
  const s = useStore.getState();
  if (s.placing?.kind === "measure") s.setPlacing(null);
  set({ page: null, points: [], hover: null, done: false });
}

export function setMeasureMode(mode: MeasureMode): void {
  set({ mode, page: null, points: [], hover: null, done: false });
}

export function setMeasureScale(scale: MeasureScale): void {
  const clean = cleanScale(scale);
  set({ scale: clean });
  try {
    localStorage.setItem(SCALE_KEY, JSON.stringify(clean));
  } catch {
    // (Not remembered; it still works now.)
  }
}

/** Shift keeps the stretch from the last point to every 15°. */
function placed(x: number, y: number, shift: boolean): Pt {
  const { points } = useMeasure.getState();
  return shift && points.length ? snapAngle(points[points.length - 1], [x, y]) : [x, y];
}

/** A click on a page while measuring. */
export function measureClick(page: number, x: number, y: number, shift: boolean): void {
  const m = useMeasure.getState();
  if (m.done || m.page !== page || !m.points.length) {
    set({ page, points: [[x, y]], hover: null, done: false });
    return;
  }
  const p = placed(x, y, shift);
  const last = m.points[m.points.length - 1];
  // (A double-click's second click lands on the same spot: it isn't a new corner.)
  if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.5) return;
  const points = [...m.points, p];
  set({ points, done: m.mode === "distance" && points.length >= 2, hover: null });
}

export function measureHover(page: number, x: number, y: number, shift: boolean): void {
  const m = useMeasure.getState();
  if (m.done || m.page !== page || !m.points.length) {
    if (m.hover) set({ hover: null });
    return;
  }
  set({ hover: placed(x, y, shift) });
}

/** Finish a path or area (double-click or Enter). */
export function finishMeasure(): void {
  const m = useMeasure.getState();
  if (m.points.length >= 2) set({ done: true, hover: null });
}

/** Take back the last point (Backspace). */
export function undoPoint(): void {
  const m = useMeasure.getState();
  if (!m.points.length) return;
  const points = m.points.slice(0, -1);
  set({ points, done: false, page: points.length ? m.page : null });
}

/** Draw the measurement onto the page (one step in Undo). */
export async function addMeasureToPage(): Promise<void> {
  const s = useStore.getState();
  const m = useMeasure.getState();
  const pdf = s.pdf;
  if (!pdf || m.page === null || m.points.length < 2) return;
  const items = measureItems(m.page, m.mode, m.points, m.scale);
  try {
    const bytes = await addItems(pdf.bytes, items);
    if (useStore.getState().pdf !== pdf) return;
    await applyChange(bytes, `add a measurement to page ${m.page + 1}`);
    set({ page: null, points: [], hover: null, done: false });
    say("Added to the page. Click it later to move or change it.", "success");
  } catch (e) {
    say(e instanceof LockedPdf || e instanceof AddProblem ? e.message : `Couldn't add it: ${e instanceof Error ? e.message : String(e)}`, "error");
  }
}

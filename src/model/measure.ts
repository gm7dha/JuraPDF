/**
 * Measuring on a page (the Measure tool): lengths, paths and areas between
 * points clicked on a page, turned into real sizes by a drawing scale (1:50
 * and so on). Points are PDF points from the page's top-left as shown. Pure.
 */
import type { InkItem, ShapeItem, WordsItem } from "./additions";

export type MeasureMode = "distance" | "path" | "area";
export type LengthUnit = "mm" | "cm" | "m" | "in" | "ft";

export const MEASURE_MODES: readonly { mode: MeasureMode; name: string; hint: string }[] = [
  { mode: "distance", name: "Distance", hint: "Click two points" },
  { mode: "path", name: "Path", hint: "Click each point along the way; double-click (or Enter) to finish" },
  { mode: "area", name: "Area", hint: "Click round the shape's corners; double-click (or Enter) to finish" },
];

export const LENGTH_UNITS: readonly LengthUnit[] = ["mm", "cm", "m", "in", "ft"];
const UNIT_MM: Record<LengthUnit, number> = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };
export const MM_PER_PT = 25.4 / 72;

/** A drawing scale: `paper` of `paperUnit` on the page stands for `real` of `realUnit`. */
export interface MeasureScale {
  paper: number;
  paperUnit: LengthUnit;
  real: number;
  realUnit: LengthUnit;
}

export const DEFAULT_SCALE: MeasureScale = { paper: 1, paperUnit: "mm", real: 1, realUnit: "mm" };

/** The usual drawing scales (1 on paper to n in real life). */
export const SCALE_RATIOS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 1250, 2500];

/** A scale of 1:n, with results in `unit`. */
export function ratioScale(n: number, unit: LengthUnit): MeasureScale {
  return { paper: 1, paperUnit: "mm", real: (n * UNIT_MM.mm) / UNIT_MM[unit], realUnit: unit };
}

/** The scale as 1:n, if it's a plain ratio (else null). */
export function ratioOf(s: MeasureScale): number | null {
  const n = (s.real * UNIT_MM[s.realUnit]) / (s.paper * UNIT_MM[s.paperUnit]);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1e6) / 1e6 : null;
}

/** A scale as read back (from localStorage or Claude), made safe. */
export function cleanScale(raw: unknown): MeasureScale {
  const o = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof MeasureScale, unknown>>;
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v > 0 && v < 1e9 ? v : d);
  const unit = (v: unknown, d: LengthUnit) => (LENGTH_UNITS.includes(v as LengthUnit) ? (v as LengthUnit) : d);
  return { paper: num(o.paper, 1), paperUnit: unit(o.paperUnit, "mm"), real: num(o.real, 1), realUnit: unit(o.realUnit, "mm") };
}

/** How many real units one point on the page stands for. */
export const realPerPoint = (s: MeasureScale) => (MM_PER_PT / (s.paper * UNIT_MM[s.paperUnit])) * s.real;

type Pt = readonly [number, number];
const gap = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Length along the points, in points (back to the start too if `closed`). */
export function pathLength(points: readonly Pt[], closed = false): number {
  let n = 0;
  for (let i = 1; i < points.length; i++) n += gap(points[i - 1], points[i]);
  if (closed && points.length > 2) n += gap(points[points.length - 1], points[0]);
  return n;
}

/** The area inside the points, in square points (shoelace). */
export function polygonArea(points: readonly Pt[]): number {
  let n = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    n += x1 * y2 - x2 * y1;
  }
  return Math.abs(n) / 2;
}

/** A number for people: 3 figures or so, no trailing zeros. */
export function niceNumber(v: number): string {
  const dp = v >= 1000 ? 0 : v >= 100 ? 1 : v >= 1 ? 2 : 3;
  return v.toLocaleString("en-GB", { maximumFractionDigits: dp });
}

export const lengthLabel = (pts: number, s: MeasureScale) => `${niceNumber(pts * realPerPoint(s))} ${s.realUnit}`;
export const areaLabel = (sqPts: number, s: MeasureScale) => `${niceNumber(sqPts * realPerPoint(s) ** 2)} ${s.realUnit}²`;

/** The point `to`, kept to the nearest 15° from `from` (Shift held while measuring). */
export function snapAngle(from: Pt, to: Pt): [number, number] {
  const d = gap(from, to);
  const step = Math.PI / 12;
  const a = Math.round(Math.atan2(to[1] - from[1], to[0] - from[0]) / step) * step;
  return [from[0] + d * Math.cos(a), from[1] + d * Math.sin(a)];
}

/** What's measured, in words ("" until there's enough to measure). */
export function measureText(mode: MeasureMode, points: readonly Pt[], s: MeasureScale): string {
  if (points.length < 2) return "";
  if (mode === "area") {
    if (points.length < 3) return `${lengthLabel(pathLength(points), s)} so far`;
    return `${areaLabel(polygonArea(points), s)} (round the edge ${lengthLabel(pathLength(points, true), s)})`;
  }
  if (mode === "distance") {
    const [[x1, y1], [x2, y2]] = points;
    const across = Math.abs(x2 - x1);
    const down = Math.abs(y2 - y1);
    const both = across > 0.5 && down > 0.5;
    return `${lengthLabel(gap(points[0], points[1]), s)}${both ? ` (across ${lengthLabel(across, s)}, down ${lengthLabel(down, s)})` : ""}`;
  }
  return lengthLabel(pathLength(points), s);
}

/** The scale in words: "1:50, in m" or "1 in = 10 ft". */
export function scaleLabel(s: MeasureScale): string {
  const n = ratioOf(s);
  if (n !== null && s.paperUnit === "mm" && s.paper === 1 && SCALE_RATIOS.includes(n)) return `1:${n}, in ${s.realUnit}`;
  return `${niceNumber(s.paper)} ${s.paperUnit} = ${niceNumber(s.real)} ${s.realUnit}`;
}

export const MEASURE_COLOUR = "#d0302f";

/**
 * The measurement drawn onto the page: a line with arrows at both ends (a
 * distance), the path, or the shape's outline, and its size written beside it.
 */
export function measureItems(page: number, mode: MeasureMode, points: readonly Pt[], s: MeasureScale): (ShapeItem | InkItem | WordsItem)[] {
  if (points.length < 2) return [];
  const label = mode === "area" && points.length >= 3 ? areaLabel(polygonArea(points), s) : mode === "distance" ? lengthLabel(gap(points[0], points[1]), s) : lengthLabel(pathLength(points), s);
  const out: (ShapeItem | InkItem | WordsItem)[] = [];
  let at: Pt;
  if (mode === "distance") {
    const [a, b] = points;
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    for (const end of [a, b]) out.push({ kind: "shape", shape: "arrow", page, x1: mid[0], y1: mid[1], x2: end[0], y2: end[1], colour: MEASURE_COLOUR, thickness: 1 });
    at = mid;
  } else {
    const closed = mode === "area" && points.length >= 3;
    out.push({ kind: "ink", page, strokes: [[...points.map(([x, y]) => [x, y] as [number, number]), ...(closed ? [[points[0][0], points[0][1]] as [number, number]] : [])]], colour: MEASURE_COLOUR, thickness: 1 });
    at = closed ? [points.reduce((n, p) => n + p[0], 0) / points.length, points.reduce((n, p) => n + p[1], 0) / points.length] : points[points.length - 1];
  }
  out.push({ kind: "words", page, x: at[0] + 4, y: at[1] - 16, text: label, font: "Helvetica", size: 10, colour: MEASURE_COLOUR });
  return out;
}

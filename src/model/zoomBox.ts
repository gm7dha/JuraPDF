/**
 * Zooming into an area dragged out on the pages, and moving the view by
 * grabbing it. Everything here is in CSS pixels of the scrolling view's
 * content (its full height and width), unless it says points.
 */
import { CSS_PER_PT, clampZoom, type PageBox } from "./zoom";

/** Smaller than this (either way) and the drag counts as a click. */
export const LEAST_BOX = 8;

export interface Spot {
  /** Which page (as laid out). */
  page: number;
  /** Where on it, in points from its top-left as shown. */
  x: number;
  y: number;
}

/** Where a page's left edge is: pages sit in the middle of the view (side by side, either side of it). */
export function pageLeft(box: PageBox, stackWidth: number): number {
  return stackWidth / 2 - box.width / 2 + (box.shift ?? 0);
}

/** The page under a spot in the view, and where on it (the nearest page, if the spot is between pages). */
export function spotAt(boxes: PageBox[], stackWidth: number, zoom: number, x: number, y: number): Spot | null {
  if (!boxes.length) return null;
  let best = 0;
  let bestDistance = Infinity;
  boxes.forEach((b, i) => {
    const left = pageLeft(b, stackWidth);
    const dx = x < left ? left - x : x > left + b.width ? x - left - b.width : 0;
    const dy = y < b.top ? b.top - y : y > b.top + b.height ? y - b.top - b.height : 0;
    const d = dx * dx + dy * dy;
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  });
  const b = boxes[best];
  const k = zoom * CSS_PER_PT;
  const left = pageLeft(b, stackWidth);
  return { page: best, x: Math.min(b.width, Math.max(0, x - left)) / k, y: Math.min(b.height, Math.max(0, y - b.top)) / k };
}

/** The zoom that makes a box dragged out at `zoom` fill the window. */
export function zoomForBox(zoom: number, width: number, height: number, viewWidth: number, viewHeight: number): number {
  const fit = Math.min(viewWidth / Math.max(1, width), viewHeight / Math.max(1, height));
  return clampZoom(zoom * fit * 0.95);
}

/** How far to scroll so a spot on a page sits in the middle of the window. */
export function scrollToSpot(boxes: PageBox[], stackWidth: number, zoom: number, spot: Spot, viewWidth: number, viewHeight: number): { left: number; top: number } | null {
  const b = boxes[spot.page];
  if (!b) return null;
  const k = zoom * CSS_PER_PT;
  return {
    left: Math.max(0, pageLeft(b, stackWidth) + spot.x * k - viewWidth / 2),
    top: Math.max(0, b.top + spot.y * k - viewHeight / 2),
  };
}

/** The box between where a drag started and where it is now, whichever way it went. */
export function dragBox(x1: number, y1: number, x2: number, y2: number): { x: number; y: number; width: number; height: number } {
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
}

/** A part of one page, in points from its top-left as shown. */
export interface Area {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The part of a page a box dragged out on the view covers (the page under its middle; the rest is cut off). */
export function areaOn(boxes: PageBox[], stackWidth: number, zoom: number, box: { x: number; y: number; width: number; height: number }): Area | null {
  const middle = spotAt(boxes, stackWidth, zoom, box.x + box.width / 2, box.y + box.height / 2);
  if (!middle) return null;
  const b = boxes[middle.page];
  const k = zoom * CSS_PER_PT;
  const left = pageLeft(b, stackWidth);
  const x1 = Math.max(0, (box.x - left) / k);
  const y1 = Math.max(0, (box.y - b.top) / k);
  const x2 = Math.min(b.width / k, (box.x + box.width - left) / k);
  const y2 = Math.min(b.height / k, (box.y + box.height - b.top) / k);
  if (x2 - x1 < 1 || y2 - y1 < 1) return null;
  return { page: middle.page, x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

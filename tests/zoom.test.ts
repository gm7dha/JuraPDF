import { describe, expect, it } from "vitest";

import {
  CSS_PER_PT,
  MAX_ZOOM,
  pagesInView,
  wheelFlip,
  wheelResting,
  looksLikeTrackpad,
  pagesAhead,
  WHEEL_PAUSE,
  MIN_ZOOM,
  PAGE_GAP,
  PAGE_MARGIN_X,
  PAGE_MARGIN_Y,
  currentPageAt,
  fitPageZoom,
  fitWidthZoom,
  keepSpotInView,
  layoutPages,
  pairSizes,
  parsePageNumber,
  parseZoom,
  resolveZoom,
  zoomIn,
  zoomLabel,
  zoomOut,
  type Size,
} from "../src/model/zoom";

const A4: Size = [595.28, 841.89];

describe("zoom", () => {
  it("fits the widest page to the window's width", () => {
    const view: Size = [1000, 700];
    const z = fitWidthZoom([A4, [842, 595]], view);
    expect(842 * CSS_PER_PT * z).toBeCloseTo(1000 - 2 * PAGE_MARGIN_X, 5);
  });

  it("fits a whole page in the window", () => {
    const view: Size = [1400, 700];
    const z = fitPageZoom([A4], view);
    // Height is what limits it here.
    expect(A4[1] * CSS_PER_PT * z).toBeCloseTo(700 - 2 * PAGE_MARGIN_Y, 5);
    expect(A4[0] * CSS_PER_PT * z).toBeLessThan(1400);
  });

  it("keeps fixed zooms within limits", () => {
    expect(resolveZoom(1.5, [A4], [800, 600])).toBe(1.5);
    expect(resolveZoom(100, [A4], [800, 600])).toBe(MAX_ZOOM);
    expect(resolveZoom(0.001, [A4], [800, 600])).toBe(MIN_ZOOM);
    expect(resolveZoom("width", [A4], [10, 10])).toBe(MIN_ZOOM);
  });

  it("steps in and out through the usual levels", () => {
    expect(zoomIn(1)).toBe(1.1);
    expect(zoomOut(1)).toBe(0.9);
    expect(zoomIn(1.03)).toBe(1.1);
    expect(zoomOut(1.03)).toBe(1);
    expect(zoomIn(MAX_ZOOM)).toBe(MAX_ZOOM);
    expect(zoomOut(MIN_ZOOM)).toBe(MIN_ZOOM);
  });

  it("reads typed zooms", () => {
    expect(parseZoom("150%")).toBe(1.5);
    expect(parseZoom(" 75 ")).toBe(0.75);
    expect(parseZoom("2x")).toBe(2);
    expect(parseZoom("9000")).toBe(MAX_ZOOM);
    expect(parseZoom("big")).toBeNull();
    expect(zoomLabel(1.249)).toBe("125%");
  });

  it("reads typed page numbers", () => {
    expect(parsePageNumber("3", 10)).toBe(3);
    expect(parsePageNumber("0", 10)).toBe(1);
    expect(parsePageNumber("99", 10)).toBe(10);
    expect(parsePageNumber("2.5", 10)).toBeNull();
    expect(parsePageNumber("", 10)).toBeNull();
    expect(parsePageNumber("abc", 10)).toBeNull();
  });
});

describe("page layout", () => {
  it("stacks the pages with gaps between", () => {
    const { boxes, height } = layoutPages([A4, A4, [842, 595]], 1);
    expect(boxes[0].top).toBe(PAGE_MARGIN_Y);
    expect(boxes[1].top).toBe(boxes[0].top + boxes[0].height + PAGE_GAP);
    expect(boxes[2].width).toBe(Math.round(842 * CSS_PER_PT));
    expect(height).toBe(boxes[2].top + boxes[2].height + PAGE_MARGIN_Y);
  });

  it("knows which page is being read", () => {
    const { boxes } = layoutPages([A4, A4, A4], 1);
    expect(currentPageAt(boxes, 0, 600)).toBe(0);
    // Scrolled so page 2 fills most of the window.
    expect(currentPageAt(boxes, boxes[1].top + 50, 600)).toBe(1);
    // Right at the end.
    expect(currentPageAt(boxes, boxes[2].top + boxes[2].height - 300, 600)).toBe(2);
  });

  it("keeps the same spot in view when zooming", () => {
    const pages = [A4, A4, A4];
    const before = layoutPages(pages, 1).boxes;
    const after = layoutPages(pages, 2).boxes;
    // Halfway down page 2, at the top of the window.
    const scrollTop = before[1].top + before[1].height / 2;
    const top = keepSpotInView(before, after, scrollTop, 0);
    expect(top).toBeCloseTo(after[1].top + after[1].height / 2, 5);
    // Under the pointer, 200 px down the window.
    const top2 = keepSpotInView(before, after, scrollTop - 200, 200);
    expect(top2 + 200).toBeCloseTo(after[1].top + after[1].height / 2, 5);
  });
});

describe("one page at a time: the wheel flips pages", () => {
  it("flips once the wheel has turned far enough", () => {
    let r = wheelFlip(0, 50, false);
    expect(r).toEqual({ total: 50, flip: 0 });
    r = wheelFlip(r.total, 50, false);
    expect(r).toEqual({ total: 0, flip: 1 });
    expect(wheelFlip(0, -120, false)).toEqual({ total: 0, flip: -1 });
  });
  it("starts again when the wheel turns the other way", () => {
    expect(wheelFlip(60, -30, false)).toEqual({ total: -30, flip: 0 });
  });
  it("scrolls the page instead while it can", () => {
    expect(wheelFlip(60, 100, true)).toEqual({ total: 0, flip: 0 });
  });
  it("lets a trackpad's glide go by after a flip, but flips again at once for a fresh turn of the wheel", () => {
    // The glide: events every 16 ms carry on after the flip.
    expect(wheelResting(1100, 1350, 16)).toBe(true);
    // A fresh flick after a pause.
    expect(wheelResting(1100, 1350, WHEEL_PAUSE + 10)).toBe(false);
    // The rest is over.
    expect(wheelResting(1400, 1350, 16)).toBe(false);
  });
});

describe("pages to have on hand", () => {
  const boxes = Array.from({ length: 1000 }, (_, i) => ({ top: 10 + i * 110, height: 100 }));
  it("finds the pages near the window", () => {
    expect(pagesInView(boxes, 0, 300, 0)).toEqual([0, 2]);
    expect(pagesInView(boxes, 1100, 300, 0)).toEqual([9, 12]);
    expect(pagesInView(boxes, 1100, 300, 220)).toEqual([7, 14]);
    expect(pagesInView(boxes, 999_999, 300, 0)).toEqual([999, 999]);
    expect(pagesInView([], 0, 300, 0)).toEqual([0, -1]);
  });
  it("agrees with looking at every page", () => {
    for (const top of [0, 57, 5000, 54_321, 109_000]) {
      const want = boxes.map((b, i) => [b, i] as const).filter(([b]) => b.top + b.height >= top - 400 && b.top <= top + 800 + 400).map(([, i]) => i);
      expect(pagesInView(boxes, top, 800, 400)).toEqual([want[0], want[want.length - 1]]);
    }
  });
});

describe("pagesAhead", () => {
  it("draws three on in the way you're going, then one back", () => {
    expect(pagesAhead(5, 1, 20)).toEqual([6, 7, 8, 4]);
    expect(pagesAhead(5, -1, 20)).toEqual([4, 3, 2, 6]);
  });
  it("stays within the PDF", () => {
    expect(pagesAhead(0, -1, 3)).toEqual([1]);
    expect(pagesAhead(1, 1, 3)).toEqual([2, 0]);
  });
});

describe("pages side by side", () => {
  it("pairs pages up, two to a row", () => {
    expect(pairSizes([A4, A4, A4])).toEqual([[A4[0] * 2, A4[1]], A4]);
  });

  it("lays each pair out on one row, meeting in the middle", () => {
    const { boxes, width } = layoutPages([A4, A4, A4], 1, true);
    expect(boxes[0].top).toBe(boxes[1].top);
    expect(boxes[2].top).toBe(boxes[0].top + boxes[0].height + PAGE_GAP);
    expect(boxes[0].shift).toBeCloseTo(-(PAGE_GAP / 2 + boxes[0].width / 2));
    expect(boxes[1].shift).toBeCloseTo(PAGE_GAP / 2 + boxes[1].width / 2);
    // A page left on its own sits in the middle.
    expect(boxes[2].shift).toBeUndefined();
    expect(width).toBe(2 * boxes[0].width + PAGE_GAP + 2 * PAGE_MARGIN_X);
  });

  it("leaves room for a page on its side beside a standing one (they meet in the middle)", () => {
    const wide: Size = [A4[1], A4[0]];
    expect(pairSizes([wide, A4])).toEqual([[2 * wide[0], A4[1]]]);
    const { boxes, width } = layoutPages([wide, A4], 1, true);
    // The left page's far edge is no further from the middle than half the laid-out width.
    expect(-(boxes[0].shift ?? 0) + boxes[0].width / 2).toBeLessThanOrEqual(width / 2);
  });

  it("centres a shorter page up and down beside a taller one", () => {
    const { boxes } = layoutPages([A4, [595.28, 420]], 1, true);
    expect(boxes[1].top - boxes[0].top).toBe(Math.round((boxes[0].height - boxes[1].height) / 2));
  });

  it("fits the pair, not one page, to the window", () => {
    const view: Size = [1200, 800];
    expect(resolveZoom("width", [A4, A4], view, true)).toBeCloseTo(fitWidthZoom([[A4[0] * 2, A4[1]]], [view[0] - PAGE_GAP, view[1]]));
    expect(resolveZoom("page", [A4, A4], [900, 800], true)).toBeLessThan(resolveZoom("page", [A4, A4], [900, 800]));
  });
});

describe("looksLikeTrackpad", () => {
  it("takes a mouse wheel's notches for a mouse", () => {
    expect(looksLikeTrackpad(0, 100, 0)).toBe(false);
    expect(looksLikeTrackpad(0, -120, 0)).toBe(false);
    expect(looksLikeTrackpad(0, 3, 1)).toBe(false);
  });
  it("takes small or fractional steps for a trackpad", () => {
    expect(looksLikeTrackpad(0, 4, 0)).toBe(true);
    expect(looksLikeTrackpad(0, 102.5, 0)).toBe(true);
    expect(looksLikeTrackpad(-12, 0, 0)).toBe(true);
    expect(looksLikeTrackpad(0, 0, 0)).toBe(false);
  });
});

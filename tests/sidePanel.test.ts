import { describe, expect, it } from "vitest";

import { DEFAULT_SIDE_WIDTH, MIN_SIDE_WIDTH, clampSideWidth, readSideWidths, thumbLayout, thumbWidthFor } from "../src/model/sidePanel";

describe("side panel width", () => {
  it("stays between the smallest and most of the window", () => {
    expect(clampSideWidth(300, 1400)).toBe(300);
    expect(clampSideWidth(20, 1400)).toBe(MIN_SIDE_WIDTH);
    expect(clampSideWidth(1200, 1400)).toBe(720);
    expect(clampSideWidth(700, 800)).toBe(480);
    expect(clampSideWidth(500, 100)).toBe(MIN_SIDE_WIDTH);
    expect(clampSideWidth(NaN, 1400)).toBe(MIN_SIDE_WIDTH);
  });

  it("grows the page pictures with the panel", () => {
    expect(thumbWidthFor(168)).toBe(120);
    expect(thumbWidthFor(400)).toBe(352);
    expect(thumbWidthFor(100)).toBe(80);
  });

  it("reads remembered widths kindly", () => {
    expect(readSideWidths(null)).toEqual(DEFAULT_SIDE_WIDTH);
    expect(readSideWidths("not json")).toEqual(DEFAULT_SIDE_WIDTH);
    expect(readSideWidths('{"pages":300,"bookmarks":"wide"}')).toEqual({ pages: 300, bookmarks: 250, notes: 260, files: 260, changes: 280 });
    expect(readSideWidths('{"pages":5,"bookmarks":5000}')).toEqual({ pages: MIN_SIDE_WIDTH, bookmarks: 720, notes: 260, files: 260, changes: 280 });
  });
});

describe("page list layout", () => {
  it("stacks the pictures with room for their numbers", () => {
    const { boxes, height } = thumbLayout(
      [
        [595, 842],
        [842, 595],
      ],
      120,
    );
    expect(boxes).toEqual([
      { top: 12, height: 170 + 34 },
      { top: 12 + 204 + 4, height: 85 + 34 },
    ]);
    expect(height).toBe(12 + 204 + 4 + 119 + 12);
    expect(thumbLayout([], 120).height).toBe(24);
  });
});

describe("Organize pages grid", () => {
  it("puts as many pictures in a row as fit, centred, rows as tall as their tallest", async () => {
    const { thumbGrid, THUMB_EXTRA } = await import("../src/model/sidePanel");
    const a4: [number, number] = [595, 842];
    const wide: [number, number] = [842, 595];
    // 160 wide pictures + 16 frame = 176 cells, 14 apart, 16 in from each side: 4 fit in 800.
    const g = thumbGrid([a4, wide, a4, a4, a4], 800, 160);
    expect(g.columns).toBe(4);
    expect(g.boxes.map((b) => b.left)).toEqual([27, 217, 407, 597, 27]);
    const tall = Math.round((842 * 160) / 595) + THUMB_EXTRA;
    expect(g.boxes[1]).toEqual({ top: 16, left: 217, height: tall });
    expect(g.boxes[4].top).toBe(16 + tall + 14);
    expect(g.height).toBe(16 + tall + 14 + tall + 16);
    // Never fewer than one to a row.
    expect(thumbGrid([a4], 50, 160).columns).toBe(1);
    expect(thumbGrid([], 800, 160).height).toBe(32);
  });
});

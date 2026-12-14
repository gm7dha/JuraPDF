import { describe, expect, it } from "vitest";
import { dragBox, scrollToSpot, spotAt, zoomForBox } from "../src/model/zoomBox";
import { CSS_PER_PT, MAX_ZOOM, layoutPages } from "../src/model/zoom";

describe("zooming into an area", () => {
  const { boxes } = layoutPages([[600, 800], [600, 800]], 1);
  const stack = 1000;

  it("finds the page and the spot on it", () => {
    const left = stack / 2 - boxes[1].width / 2;
    const spot = spotAt(boxes, stack, 1, left + 100 * CSS_PER_PT, boxes[1].top + 50 * CSS_PER_PT)!;
    expect(spot.page).toBe(1);
    expect(spot.x).toBeCloseTo(100, 1);
    expect(spot.y).toBeCloseTo(50, 1);
  });

  it("takes the nearest page for a spot beside the pages", () => {
    const spot = spotAt(boxes, stack, 1, 5, boxes[0].top + 10)!;
    expect(spot.page).toBe(0);
    expect(spot.x).toBe(0);
  });

  it("zooms so the box fills the window, but no further than the most there is", () => {
    expect(zoomForBox(1, 200, 100, 1000, 800)).toBeCloseTo(4.75, 2);
    expect(zoomForBox(1, 10, 10, 1000, 800)).toBe(MAX_ZOOM);
  });

  it("puts the spot in the middle of the window", () => {
    const z = 2;
    const after = layoutPages([[600, 800], [600, 800]], z).boxes;
    const at = scrollToSpot(after, 2000, z, { page: 1, x: 300, y: 400 }, 1000, 800)!;
    expect(at.top).toBeCloseTo(after[1].top + 400 * z * CSS_PER_PT - 400, 5);
    expect(at.left).toBeCloseTo(1000 - 500, 5);
  });

  it("makes a box whichever way the drag went", () => {
    expect(dragBox(50, 60, 10, 20)).toEqual({ x: 10, y: 20, width: 40, height: 40 });
  });
});

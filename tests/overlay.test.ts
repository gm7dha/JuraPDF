import { describe, expect, it } from "vitest";

import { changedPagesText, differs, matchingPage, overlayPixels, overlayScale, overlayText } from "../src/model/overlay";

/** A w × h white picture with black pixels at the given spots. */
function picture(w: number, h: number, ink: [number, number][]): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [x, y] of ink) d.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 3);
  return d;
}

describe("laying one drawing over another", () => {
  it("colours ink on both grey, only on the older red, only on this one green", () => {
    const older = picture(4, 1, [[0, 0], [1, 0]]);
    const newer = picture(4, 1, [[1, 0], [2, 0]]);
    const out = new Uint8ClampedArray(16);
    const count = overlayPixels(older, newer, out, 4, 1);
    expect(Array.from(out.slice(0, 4))).toEqual([220, 40, 40, 255]);
    expect(Array.from(out.slice(4, 8))).toEqual([110, 110, 110, 255]);
    expect(Array.from(out.slice(8, 12))).toEqual([20, 160, 60, 255]);
    expect(Array.from(out.slice(12, 16))).toEqual([255, 255, 255, 255]);
    expect(count).toEqual({ removed: 1, added: 1, box: { x: 0, y: 0, width: 3, height: 1 } });
    overlayPixels(older, newer, out, 4, 1, true);
    expect(Array.from(out.slice(4, 8))).toEqual([215, 215, 215, 255]);
  });

  it("says when pages are the same", () => {
    const same = picture(100, 100, [[5, 5]]);
    const out = new Uint8ClampedArray(same.length);
    const count = overlayPixels(same, same, out, 100, 100);
    expect(count.box).toBeNull();
    expect(differs(count, 100, 100)).toBe(false);
    expect(overlayText(count, 100, 100)).toBe("No differences on this page.");
    const ink: [number, number][] = Array.from({ length: 50 }, (_, i) => [i, 10]);
    const added = overlayPixels(picture(100, 100, []), picture(100, 100, ink), out, 100, 100);
    expect(overlayText(added, 100, 100)).toBe("Things added on this page (green).");
  });

  it("draws both at one scale and matches pages", () => {
    expect(overlayScale([600, 800], [300, 400], 300, 300)).toBeCloseTo(0.375);
    expect(matchingPage(5, 3)).toBe(2);
    expect(matchingPage(1, 3)).toBe(1);
    expect(changedPagesText([], 4)).toBe("All 4 pages are the same.");
    expect(changedPagesText([1], 4)).toBe("Page 2 differs.");
    expect(changedPagesText([0, 2, 3], 4)).toBe("Pages 1, 3 and 4 differ.");
  });
});

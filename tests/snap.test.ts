import { describe, expect, it } from "vitest";

import { othersThan, snapMove, snapSize } from "../src/model/snap";

const a = { x: 100, y: 100, width: 180, height: 22 };

describe("lining up form boxes", () => {
  it("snaps a moved box's edges and middle to another's, with guides", () => {
    expect(snapMove({ x: 102.5, y: 140, width: 180, height: 22 }, [a])).toEqual({ x: 100, y: 140, guides: [{ axis: "x", at: 100 }] });
    // Middles line up too, and tops.
    expect(snapMove({ x: 167, y: 99, width: 50, height: 14 }, [a])).toEqual({ x: 165, y: 100, guides: [{ axis: "x", at: 190 }, { axis: "y", at: 100 }] });
    // Too far: left as it is.
    expect(snapMove({ x: 120, y: 160, width: 50, height: 14 }, [a])).toEqual({ x: 120, y: 160, guides: [] });
    expect(snapMove({ x: 120, y: 160, width: 50, height: 14 }, [])).toEqual({ x: 120, y: 160, guides: [] });
  });

  it("makes a sized box the same size as another, or lines up its far edge", () => {
    expect(snapSize({ x: 300, y: 300, width: 177, height: 24 }, [a])).toMatchObject({ width: 180, height: 22, sameWidth: true, sameHeight: true, guides: [] });
    expect(snapSize({ x: 90, y: 300, width: 188, height: 40 }, [a])).toMatchObject({ width: 190, height: 40, sameWidth: false, guides: [{ axis: "x", at: 280 }] });
  });

  it("leaves out the box being changed", () => {
    expect(othersThan([a, { x: 0, y: 0, width: 10, height: 10 }], { x: 100.5, y: 99.6, width: 180, height: 22 })).toEqual([{ x: 0, y: 0, width: 10, height: 10 }]);
    expect(othersThan([a], null)).toEqual([a]);
  });
});

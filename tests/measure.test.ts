import { describe, expect, it } from "vitest";

import { areaLabel, cleanScale, DEFAULT_SCALE, lengthLabel, measureItems, measureText, niceNumber, pathLength, polygonArea, ratioOf, ratioScale, scaleLabel, snapAngle } from "../src/model/measure";

const MM = 72 / 25.4;

describe("measuring", () => {
  it("measures lengths and areas at full size", () => {
    expect(lengthLabel(100 * MM, DEFAULT_SCALE)).toBe("100 mm");
    expect(lengthLabel(72, DEFAULT_SCALE)).toBe("25.4 mm");
    expect(pathLength([[0, 0], [30, 40], [30, 0]])).toBe(90);
    expect(pathLength([[0, 0], [30, 40], [30, 0]], true)).toBe(120);
    expect(polygonArea([[0, 0], [10, 0], [10, 20], [0, 20]])).toBe(200);
    expect(areaLabel(polygonArea([[0, 0], [10 * MM, 0], [10 * MM, 10 * MM], [0, 10 * MM]]), DEFAULT_SCALE)).toBe("100 mm²");
  });

  it("turns paper sizes into real ones by the drawing's scale", () => {
    const s = ratioScale(50, "m");
    expect(ratioOf(s)).toBe(50);
    expect(lengthLabel(100 * MM, s)).toBe("5 m");
    expect(areaLabel(100 * MM * 100 * MM, s)).toBe("25 m²");
    expect(scaleLabel(s)).toBe("1:50, in m");
    expect(scaleLabel({ paper: 1, paperUnit: "in", real: 10, realUnit: "ft" })).toBe("1 in = 10 ft");
    expect(lengthLabel(72, { paper: 1, paperUnit: "in", real: 10, realUnit: "ft" })).toBe("10 ft");
  });

  it("writes numbers for people", () => {
    expect(niceNumber(1234.5)).toBe("1,235");
    expect(niceNumber(12.345)).toBe("12.35");
    expect(niceNumber(0.12345)).toBe("0.123");
    expect(niceNumber(250)).toBe("250");
  });

  it("says what's measured, and keeps Shift lines to 15°", () => {
    expect(measureText("distance", [[0, 0]], DEFAULT_SCALE)).toBe("");
    expect(measureText("distance", [[0, 0], [30 * MM, 40 * MM]], DEFAULT_SCALE)).toBe("50 mm (across 30 mm, down 40 mm)");
    expect(measureText("distance", [[0, 0], [30 * MM, 0]], DEFAULT_SCALE)).toBe("30 mm");
    expect(measureText("area", [[0, 0], [10 * MM, 0], [10 * MM, 10 * MM], [0, 10 * MM]], DEFAULT_SCALE)).toBe("100 mm² (round the edge 40 mm)");
    const [x, y] = snapAngle([0, 0], [100, 3]);
    expect(Math.round(x)).toBe(100);
    expect(Math.abs(y)).toBeLessThan(1e-9);
  });

  it("draws the measurement onto the page", () => {
    const d = measureItems(2, "distance", [[10, 10], [110, 10]], DEFAULT_SCALE);
    expect(d.map((i) => i.kind)).toEqual(["shape", "shape", "words"]);
    expect(d[2]).toMatchObject({ page: 2, text: "35.28 mm" });
    const a = measureItems(0, "area", [[0, 0], [10, 0], [10, 10]], DEFAULT_SCALE);
    expect(a[0]).toMatchObject({ kind: "ink", strokes: [[[0, 0], [10, 0], [10, 10], [0, 0]]] });
  });

  it("reads a remembered scale safely", () => {
    expect(cleanScale({ paper: -1, paperUnit: "yd", real: 20, realUnit: "m" })).toEqual({ paper: 1, paperUnit: "mm", real: 20, realUnit: "m" });
    expect(cleanScale(null)).toEqual(DEFAULT_SCALE);
  });
});

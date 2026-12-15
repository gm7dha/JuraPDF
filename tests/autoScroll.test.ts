import { describe, expect, it } from "vitest";

import { cleanSpeed, DEFAULT_SPEED, PAGE_SECONDS, SCROLL_SPEEDS, scrollBy, speedLabel, stepSpeed } from "../src/model/autoScroll";

describe("scroll by itself", () => {
  it("keeps a remembered speed within the speeds there are", () => {
    expect(cleanSpeed(null)).toBe(DEFAULT_SPEED);
    expect(cleanSpeed("")).toBe(DEFAULT_SPEED);
    expect(cleanSpeed("abc")).toBe(DEFAULT_SPEED);
    expect(cleanSpeed("5")).toBe(5);
    expect(cleanSpeed(-3)).toBe(0);
    expect(cleanSpeed(99)).toBe(SCROLL_SPEEDS.length - 1);
    expect(cleanSpeed(2.4)).toBe(2);
  });

  it("steps faster and slower, stopping at the ends", () => {
    expect(stepSpeed(3, 1)).toBe(4);
    expect(stepSpeed(0, -1)).toBe(0);
    expect(stepSpeed(SCROLL_SPEEDS.length - 1, 1)).toBe(SCROLL_SPEEDS.length - 1);
  });

  it("moves by the speed for the time a frame took, never leaping after a pause", () => {
    expect(scrollBy(3, 1000 / 60)).toBeCloseTo(SCROLL_SPEEDS[3] / 60);
    expect(scrollBy(3, 5000)).toBeCloseTo(SCROLL_SPEEDS[3] / 10);
    expect(scrollBy(3, -20)).toBe(0);
  });

  it("goes faster and turns pages sooner at each step up", () => {
    for (let i = 1; i < SCROLL_SPEEDS.length; i++) {
      expect(SCROLL_SPEEDS[i]).toBeGreaterThan(SCROLL_SPEEDS[i - 1]);
      expect(PAGE_SECONDS[i]).toBeLessThan(PAGE_SECONDS[i - 1]);
    }
    expect(PAGE_SECONDS.length).toBe(SCROLL_SPEEDS.length);
    expect(speedLabel(0)).toBe("1 of 9");
  });
});

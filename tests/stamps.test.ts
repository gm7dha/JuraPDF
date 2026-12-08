import { describe, expect, it } from "vitest";

import { additionLabel } from "../src/model/additions";
import { cleanMyStamps, cleanStamp, DEFAULT_STAMP, isMyStamp, MOST_MY_STAMPS, myStampLabel, STAMPS, stampDate, stampLines, stampPlacingSize, stampSpotOn, withMyStamp } from "../src/model/stamps";

describe("stamps", () => {
  it("has ready-made stamps in capitals", () => {
    expect(STAMPS.length).toBeGreaterThan(8);
    for (const s of STAMPS) expect(s.words).toBe(s.words.toUpperCase());
  });

  it("writes the words and the line under them", () => {
    const now = new Date(2026, 10, 27);
    expect(stampDate(now)).toBe("27 Nov 2026");
    expect(stampLines({ words: "  approved  by qa ", colour: "#000000", date: true, name: " Kevin ", extra: "" }, now)).toEqual({ main: "APPROVED BY QA", sub: "Kevin · 27 Nov 2026" });
    expect(stampLines({ ...DEFAULT_STAMP, words: "Superseded", extra: "W/O  W245354" }, now)).toEqual({ main: "SUPERSEDED", sub: "W/O W245354 · 27 Nov 2026" });
    expect(stampLines({ ...DEFAULT_STAMP, date: false }, now)).toEqual({ main: "APPROVED", sub: "" });
  });

  it("tidies remembered settings", () => {
    expect(cleanStamp(null)).toEqual(DEFAULT_STAMP);
    expect(cleanStamp({ words: "VOID", colour: "red", date: "yes", name: 3 })).toEqual({ ...DEFAULT_STAMP, words: "VOID" });
    expect(cleanStamp({ words: "", colour: "#123456", date: false, name: "Sam" })).toEqual({ words: "APPROVED", colour: "#123456", date: false, name: "Sam", extra: "" });
  });

  it("keeps your own stamps, newest first, without repeats", () => {
    const a = { ...DEFAULT_STAMP, words: "SUPERSEDED", extra: "W245354" };
    const b = { ...DEFAULT_STAMP, words: "UNCONTROLLED" };
    let list = withMyStamp([], a);
    list = withMyStamp(list, b);
    list = withMyStamp(list, { ...a, words: "superseded" });
    expect(list.map((s) => s.words)).toEqual(["superseded", "UNCONTROLLED"]);
    expect(isMyStamp(list, b)).toBe(true);
    expect(isMyStamp(list, { ...b, date: false })).toBe(false);
    expect(myStampLabel(a)).toBe("SUPERSEDED · W245354");
    expect(cleanMyStamps([a, null, { words: "" }, a, 7]).length).toBe(1);
    expect(cleanMyStamps("x")).toEqual([]);
    const many = Array.from({ length: 30 }, (_, i) => ({ ...DEFAULT_STAMP, words: `S${i}` }));
    expect(cleanMyStamps(many).length).toBe(MOST_MY_STAMPS);
  });

  it("finds a stamp's place on every page", () => {
    expect(stampSpotOn(600, 800, 100, 40, "top-right")).toEqual({ x: 476, y: 24 });
    expect(stampSpotOn(600, 800, 100, 40, "bottom-left")).toEqual({ x: 24, y: 736 });
    expect(stampSpotOn(600, 800, 100, 40, "middle")).toEqual({ x: 250, y: 380 });
    // A stamp too big for its margin keeps to the page.
    expect(stampSpotOn(110, 800, 100, 40, "top-right")).toEqual({ x: 5, y: 5 });
  });

  it("starts 40 points tall, or 220 wide for long ones", () => {
    expect(stampPlacingSize(400, 100)).toEqual({ pixelsWide: (160 / 0.75), pixelsHigh: 40 / 0.75 });
    const long = stampPlacingSize(2000, 100);
    expect(long.pixelsWide * 0.75).toBeCloseTo(220);
  });

  it("is called a stamp in Undo", () => {
    expect(additionLabel({ kind: "picture", page: 2, x: 0, y: 0, width: 10, height: 10, stamp: "APPROVED" })).toBe("stamp “APPROVED” on page 3");
  });
});

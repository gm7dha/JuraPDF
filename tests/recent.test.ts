import { describe, expect, it } from "vitest";

import { BIGGEST_KEPT, hadOpen, keepsRecent, MOST_RECENT, MOST_RECENT_BYTES, readOpenTabs, recentKey, sizeLabel, whenLabel, withRecent, type RecentPdf } from "../src/model/recent";

const entry = (name: string, at: number, size = 1000): RecentPdf => ({ key: recentKey(name), name, pages: 3, page: 0, at, size, unsaved: false });

describe("recent PDFs", () => {
  it("puts the newest first and keeps one per name", () => {
    let list: RecentPdf[] = [];
    list = withRecent(list, entry("A.pdf", 1)).list;
    list = withRecent(list, entry("B.pdf", 2)).list;
    const { list: after, dropped } = withRecent(list, entry("a.PDF", 3));
    expect(after.map((r) => r.name)).toEqual(["a.PDF", "B.pdf"]);
    expect(dropped).toEqual([]);
  });

  it("keeps no more than MOST_RECENT, dropping the oldest", () => {
    let list: RecentPdf[] = [];
    for (let i = 0; i < MOST_RECENT; i++) list = withRecent(list, entry(`${i}.pdf`, i)).list;
    const { list: after, dropped } = withRecent(list, entry("new.pdf", 99));
    expect(after).toHaveLength(MOST_RECENT);
    expect(dropped).toEqual(["0.pdf"]);
  });

  it("keeps the total size down, dropping the oldest for it", () => {
    const big = BIGGEST_KEPT;
    let list: RecentPdf[] = [];
    for (let i = 1; i <= Math.floor(MOST_RECENT_BYTES / big); i++) list = withRecent(list, entry(`${i}.pdf`, i, big)).list;
    const { list: after, dropped } = withRecent(list, entry("new.pdf", 99, big));
    expect(after[0].name).toBe("new.pdf");
    expect(dropped).toEqual(["1.pdf"]);
    expect(after.reduce((t, r) => t + r.size, 0)).toBeLessThanOrEqual(MOST_RECENT_BYTES);
  });

  it("doesn't keep a PDF that's too big, and lets go of an older copy of it", () => {
    const list = withRecent([], entry("huge.pdf", 1)).list;
    const { list: after, dropped } = withRecent(list, entry("huge.pdf", 2, BIGGEST_KEPT + 1));
    expect(after).toEqual([]);
    expect(dropped).toEqual(["huge.pdf"]);
  });

  it("says when in plain words", () => {
    const now = new Date(2026, 11, 7, 15, 30).getTime();
    expect(whenLabel(now - 10_000, now)).toBe("just now");
    expect(whenLabel(now - 60_000, now)).toBe("1 minute ago");
    expect(whenLabel(now - 5 * 60_000, now)).toBe("5 minutes ago");
    expect(whenLabel(new Date(2026, 11, 7, 9, 5).getTime(), now)).toBe("today at 09:05");
    expect(whenLabel(new Date(2026, 11, 6, 23, 0).getTime(), now)).toBe("yesterday");
    expect(whenLabel(new Date(2026, 11, 3, 12, 0).getTime(), now)).toBe("Thursday");
    expect(whenLabel(new Date(2026, 10, 3, 12, 0).getTime(), now)).toBe("3 Nov");
    expect(whenLabel(new Date(2025, 10, 3, 12, 0).getTime(), now)).toBe("3 Nov 2025");
  });

  it("says sizes in plain words", () => {
    expect(sizeLabel(640_000)).toBe("640 KB");
    expect(sizeLabel(2_400_000)).toBe("2.4 MB");
    expect(sizeLabel(25_000_000)).toBe("25 MB");
    expect(sizeLabel(10)).toBe("1 KB");
  });

  it("is on unless turned off", () => {
    expect(keepsRecent(null)).toBe(true);
    expect(keepsRecent("off")).toBe(false);
  });
});

describe("the PDFs that were open in tabs", () => {
  const entry = (key: string): RecentPdf => ({ key, name: `${key}.pdf`, pages: 1, page: 0, at: 0, size: 10, unsaved: false });

  it("reads the note back, dropping anything odd", () => {
    expect(readOpenTabs('{"keys":["a.pdf","b.pdf","a.pdf",3],"shown":"b.pdf"}')).toEqual({ keys: ["a.pdf", "b.pdf"], shown: "b.pdf" });
    expect(readOpenTabs('{"keys":["a.pdf"],"shown":"z.pdf"}')).toEqual({ keys: ["a.pdf"], shown: null });
    expect(readOpenTabs("not json")).toEqual({ keys: [], shown: null });
    expect(readOpenTabs(null)).toEqual({ keys: [], shown: null });
  });

  it("offers the ones still kept, in tab order, when there are at least two", () => {
    const list = [entry("c"), entry("a"), entry("b")];
    expect(hadOpen({ keys: ["b", "x", "a"], shown: "a" }, list).map((r) => r.key)).toEqual(["b", "a"]);
    expect(hadOpen({ keys: ["b", "x"], shown: null }, list)).toEqual([]);
  });
});

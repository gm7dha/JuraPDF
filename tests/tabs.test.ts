import { describe, expect, it } from "vitest";

import { moveTab, stepTab, tabAfterClosing, tabWithFile, withTabAfter, type Tab } from "../src/model/tabs";

const tab = (id: number, name = `File ${id}.pdf`, size = 100): Tab<null> => ({ id, place: null, opened: { name, size } });
const ids = (tabs: Tab<null>[]) => tabs.map((t) => t.id);

describe("tabs for several open PDFs", () => {
  const three = [tab(1), tab(2), tab(3)];

  it("shows the tab to the right after closing the one on show, else the one to the left", () => {
    expect(tabAfterClosing(three, 2, 2)).toBe(3);
    expect(tabAfterClosing(three, 3, 3)).toBe(2);
    expect(tabAfterClosing([tab(1)], 1, 1)).toBeNull();
    // Closing a tab in the background leaves the one on show.
    expect(tabAfterClosing(three, 1, 3)).toBe(3);
  });

  it("steps round the tabs both ways", () => {
    expect(stepTab(three, 1, 1)).toBe(2);
    expect(stepTab(three, 3, 1)).toBe(1);
    expect(stepTab(three, 1, -1)).toBe(3);
    expect(stepTab([], null, 1)).toBeNull();
  });

  it("finds a file that's already open by its name (any capitals) and size", () => {
    const tabs = [tab(1, "Report.pdf", 500), tab(2, "Drawing.pdf", 900)];
    expect(tabWithFile(tabs, "report.PDF", 500)?.id).toBe(1);
    expect(tabWithFile(tabs, "Report.pdf", 501)).toBeUndefined();
  });

  it("puts a new tab just after the one on show", () => {
    expect(ids(withTabAfter(three, tab(4), 1))).toEqual([1, 4, 2, 3]);
    expect(ids(withTabAfter(three, tab(4), null))).toEqual([1, 2, 3, 4]);
    expect(ids(withTabAfter([], tab(4), null))).toEqual([4]);
  });

  it("moves a tab before another, or to the end", () => {
    expect(ids(moveTab(three, 3, 1))).toEqual([3, 1, 2]);
    expect(ids(moveTab(three, 1, null))).toEqual([2, 3, 1]);
    expect(ids(moveTab(three, 1, 3))).toEqual([2, 1, 3]);
    expect(ids(moveTab(three, 2, 2))).toEqual([1, 2, 3]);
  });
});

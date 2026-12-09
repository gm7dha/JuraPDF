import { describe, expect, it } from "vitest";

import { cleanTable, newRow, nextRev, tableDate, tableLabel, tableLayout } from "../src/model/revisions";

describe("revision tables", () => {
  it("works out the next revision", () => {
    expect(nextRev("A")).toBe("B");
    expect(nextRev("Z")).toBe("AA");
    expect(nextRev("AZ")).toBe("BA");
    expect(nextRev("c")).toBe("d");
    expect(nextRev("3")).toBe("4");
    expect(nextRev("P01")).toBe("P02");
    expect(nextRev("C9")).toBe("C10");
    expect(nextRev("")).toBe("");
    expect(nextRev("A-")).toBe("");
  });

  it("starts a new row from the last one", () => {
    const rows = [{ rev: "B", date: "01/01/2026", what: "Doors moved", by: "KP", checked: "JS" }];
    expect(newRow(rows, new Date(2026, 11, 9))).toEqual({ rev: "C", date: "09/12/2026", what: "", by: "KP", checked: "JS" });
    expect(newRow([], new Date(2026, 0, 2)).rev).toBe("A");
    expect(tableDate(new Date(2026, 0, 2))).toBe("02/01/2026");
  });

  it("is kept safe and laid out with the newest on top", () => {
    expect(cleanTable(null).rows).toEqual([{ rev: "A", date: "", what: "First issue", by: "", checked: "" }]);
    expect(cleanTable({ rows: [{ rev: 5, what: "x".repeat(500) }], width: 7 })).toEqual({ rows: [{ rev: "", date: "", what: "x".repeat(120), by: "", checked: "" }], newestOnTop: true, width: 300 });
    const t = cleanTable({ rows: [{ rev: "A" }, { rev: "B" }], width: 300 });
    const at = tableLayout(t);
    expect(at.height).toBe(36);
    expect(at.size).toBe(7);
    const revs = at.cells.filter((c) => c.x === 0);
    expect(revs.map((c) => c.text)).toEqual(["REV", "B", "A"]);
    expect(tableLayout({ ...t, newestOnTop: false }).cells.filter((c) => c.x === 0).map((c) => c.text)).toEqual(["REV", "A", "B"]);
    expect(tableLayout({ ...t, width: 600 }).height).toBe(72);
    expect(tableLabel(t)).toBe("revision table (rev B)");
  });
});

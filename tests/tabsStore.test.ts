import { beforeEach, describe, expect, it } from "vitest";

import { anyUnsavedChanges, useStore, type OpenPdf } from "../src/model/store";

let destroyed: string[] = [];
let n = 0;
function pdf(name: string, pages = 3): OpenPdf {
  const id = `${name}#${++n}`;
  const doc = { destroy: async () => void destroyed.push(id) } as unknown as OpenPdf["doc"];
  return { fileName: name, bytes: new Uint8Array(10 + n), doc, sizes: Array.from({ length: pages }, () => [600, 800] as [number, number]), openId: n };
}

describe("several PDFs open in tabs (the store)", () => {
  beforeEach(() => {
    useStore.getState().setPdf(null);
    destroyed = [];
  });

  it("keeps each PDF's page, changes and Undo list while another is on show", () => {
    const s = () => useStore.getState();
    const a = pdf("A.pdf");
    s().setPdf(a);
    s().goToPage(2);
    const a2 = { ...a, bytes: new Uint8Array(99) };
    s().changePdf(a2, "turn page 3");
    s().setPdf(pdf("B.pdf"));
    expect(s().tabs.length).toBe(2);
    expect(s().pdf?.fileName).toBe("B.pdf");
    expect(s().past.length).toBe(0);
    expect(s().currentPage).toBe(0);
    expect(anyUnsavedChanges(s())).toBe(true);

    s().switchTab(s().tabs[0].id);
    expect(s().pdf).toBe(a2);
    expect(s().past.map((p) => p.label)).toEqual(["turn page 3"]);
    expect(s().currentPage).toBe(2);
    expect(s().goTo?.page).toBe(2);
    s().undo();
    expect(s().pdf).toBe(a);
    expect(destroyed).toEqual([]);
  });

  it("lets go of a closed tab's versions and shows the tab beside it", () => {
    const s = () => useStore.getState();
    s().setPdf(pdf("A.pdf"));
    const b = pdf("B.pdf");
    s().setPdf(b);
    s().changePdf({ ...b, bytes: new Uint8Array(3) }, "add words");
    s().setPdf(pdf("C.pdf"));
    // New tabs go just after the one on show: A, B, C.
    expect(s().tabs.map((t) => t.opened.name)).toEqual(["A.pdf", "B.pdf", "C.pdf"]);
    s().switchTab(s().tabs[1].id);
    s().closeTab(s().activeTab!);
    expect(destroyed.length).toBe(2);
    expect(s().pdf?.fileName).toBe("C.pdf");
    // Closing one in the background leaves the one on show alone.
    s().closeTab(s().tabs[0].id);
    expect(s().pdf?.fileName).toBe("C.pdf");
    expect(s().tabs.length).toBe(1);
    s().closeTab(s().activeTab!);
    expect(s().pdf).toBeNull();
    expect(s().tabs).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";

import type { FieldItem, Kept } from "../src/model/additions";
import { changedBoxes, formBoxesIn, formChangeLabel, type FormBoxRef } from "../src/model/formBoxes";
import { addItems, changeItems } from "../src/pdf/additions";
import { keptIn } from "../src/pdf/items";

const field = (name: string, x: number, y: number, over: Partial<FieldItem> = {}): FieldItem => ({ kind: "field", field: "text", page: 0, x, y, width: 100, height: 20, name, ...over });
const ref = (id: number, item: FieldItem, page = 0): FormBoxRef => ({ page, id, item: { ...item, page } });
const A4: [number, number][] = [[595, 842], [595, 842]];

describe("changing several form boxes at once", () => {
  it("lists JuraPDF's form boxes page by page, top to bottom then left to right", () => {
    const k = (id: number, item: Kept["item"]): Kept => ({ id, item, box: { x: 0, y: 0, width: 1, height: 1 } });
    const kept: Kept[][] = [
      [k(1, field("Lower", 10, 300)), k(2, { kind: "shape", shape: "box", page: 0, x1: 0, y1: 0, x2: 9, y2: 9, colour: "#000000", thickness: 1 }), k(3, field("Right", 200, 100)), k(4, field("Left", 10, 102))],
      [k(1, field("Next page", 10, 10, { page: 1 }))],
    ];
    expect(formBoxesIn(kept).map((b) => `${b.page}:${b.item.name}`)).toEqual(["0:Left", "0:Right", "0:Lower", "1:Next page"]);
  });

  it("lines up, sizes and spaces out by the first box picked on each page", () => {
    const boxes = [ref(1, field("A", 50, 100)), ref(2, field("B", 80, 140, { width: 60 })), ref(3, field("C", 70, 400, { width: 140, height: 30 }))];
    expect(changedBoxes(boxes, { kind: "lineUp", edge: "left" }, A4).map((c) => [c.id, c.next?.x])).toEqual([[2, 50], [3, 50]]);
    expect(changedBoxes(boxes, { kind: "lineUp", edge: "right" }, A4).map((c) => c.next?.x)).toEqual([90, 10]);
    expect(changedBoxes(boxes, { kind: "sameSize", which: "width" }, A4).map((c) => [c.next?.width, c.next?.height])).toEqual([[100, 20], [100, 30]]);
    // Spaced out down the page: the first and last stay, the gaps between them made equal.
    const down = changedBoxes(boxes, { kind: "spread", way: "down" }, A4);
    expect(down.map((c) => [c.id, c.next?.y])).toEqual([[2, 250]]);
    // Kept on the page.
    expect(changedBoxes([ref(1, field("A", 500, 10)), ref(2, field("B", 10, 10, { width: 300 }))], { kind: "lineUp", edge: "left" }, A4).find((c) => c.id === 2)?.next?.x).toBe(295);
    // Tick boxes aren't stretched to a text box's size.
    expect(changedBoxes([ref(1, field("A", 0, 0)), ref(2, field("T", 0, 40, { field: "tick", width: 14, height: 14 }))], { kind: "sameSize", which: "both" }, A4)).toEqual([]);
  });

  it("turns Required on and off, sets letter sizes only where they mean something, and deletes", () => {
    const boxes = [ref(1, field("A", 0, 0, { required: true })), ref(2, field("T", 0, 40, { field: "tick", width: 14, height: 14 }))];
    expect(changedBoxes(boxes, { kind: "required", on: true }, A4).map((c) => c.id)).toEqual([2]);
    expect(changedBoxes(boxes, { kind: "required", on: false }, A4).map((c) => [c.id, c.next?.required])).toEqual([[1, undefined]]);
    expect(changedBoxes(boxes, { kind: "size", size: 12 }, A4).map((c) => [c.id, c.next?.size])).toEqual([[1, 12]]);
    expect(changedBoxes(boxes, { kind: "delete" }, A4)).toEqual([{ page: 0, id: 1, next: null }, { page: 0, id: 2, next: null }]);
    expect(formChangeLabel({ kind: "lineUp", edge: "top" }, 3)).toBe("line up 3 form boxes");
    expect(formChangeLabel({ kind: "required", on: true }, 1)).toBe("make 1 form box required");
  });

  it("writes every change as one new version", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    let bytes: Uint8Array = await doc.save();
    bytes = await addItems(bytes, [field("Name", 72, 100), field("Address", 90, 140, { width: 200 }), field("Agree", 300, 200, { field: "tick", width: 14, height: 14 })]);
    const picked = formBoxesIn(await keptIn(bytes));
    bytes = await changeItems(bytes, changedBoxes(picked.slice(0, 2), { kind: "lineUp", edge: "left" }, A4));
    bytes = await changeItems(bytes, changedBoxes(formBoxesIn(await keptIn(bytes)), { kind: "required", on: true }, A4));
    const after = formBoxesIn(await keptIn(bytes));
    expect(after.map((b) => [b.item.name, b.item.x, b.item.required])).toEqual([["Name", 72, true], ["Address", 72, true], ["Agree", 300, true]]);
    const form = (await PDFDocument.load(bytes)).getForm();
    expect(form.getFields().map((f) => [f.getName(), f.isRequired()]).sort()).toEqual([["Address", true], ["Agree", true], ["Name", true]]);
    bytes = await changeItems(bytes, changedBoxes(after.slice(1), { kind: "delete" }, A4));
    expect((await PDFDocument.load(bytes)).getForm().getFields().map((f) => f.getName())).toEqual(["Name"]);
  });
});

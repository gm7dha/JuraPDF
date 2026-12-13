import { describe, expect, it } from "vitest";

import { cleanRecentTools, findTools, fold, toolScore, withRecentTool, RECENT_TOOLS } from "../src/model/toolFinder";

const tools = [
  { label: "Turn left", place: "Pages list", title: "Turn this page a quarter turn anticlockwise" },
  { label: "Turn right", place: "Pages list" },
  { label: "Trim pages", place: "Pages list", title: "Trim (crop) pages" },
  { label: "Black out", place: "More list", title: "Black out (redact)" },
  { label: "Make smaller", place: "More list" },
  { label: "Headers and footers", place: "More list" },
  { label: "Read words in pictures", place: "More list" },
  { label: "Add words", place: "Add to a page" },
  { label: "Delete pages", place: "Pages list", disabled: true },
];
const labels = (q: string, recent: string[] = []) => findTools(q, tools, recent).map((t) => t.label);

describe("finding a tool", () => {
  it("folds capitals, accents and marks away", () => {
    expect(fold("  Café — CROP!! ")).toBe("cafe crop");
  });

  it("finds by the start of a word in the name", () => {
    expect(labels("tur")).toEqual(["Turn left", "Turn right"]);
    expect(labels("smal")[0]).toBe("Make smaller");
  });

  it("finds by other programs' words", () => {
    expect(labels("rotate").slice(0, 2)).toEqual(["Turn left", "Turn right"]);
    expect(labels("crop")[0]).toBe("Trim pages");
    expect(labels("redact")[0]).toBe("Black out");
    expect(labels("compress")[0]).toBe("Make smaller");
    expect(labels("ocr")[0]).toBe("Read words in pictures");
  });

  it("needs every word to match", () => {
    expect(labels("turn right")).toEqual(["Turn right"]);
    expect(labels("turn banana")).toEqual([]);
  });

  it("finds by initials", () => {
    expect(labels("hf")[0]).toBe("Headers and footers");
  });

  it("puts a tool that can't be used now after ones that can", () => {
    expect(toolScore("pages", tools[8])).toBeGreaterThan(0);
    expect(labels("pages").at(-1)).toBe("Delete pages");
  });

  it("shows tools used lately first when nothing is typed", () => {
    expect(labels("", ["Make smaller", "Gone away", "Black out"]).slice(0, 3)).toEqual(["Make smaller", "Black out", "Turn left"]);
    expect(labels("").length).toBe(tools.length);
  });

  it("remembers a few tools used lately, newest first", () => {
    let recent: string[] = [];
    for (let i = 0; i < 10; i++) recent = withRecentTool(recent, `tool ${i}`);
    recent = withRecentTool(recent, "tool 7");
    expect(recent[0]).toBe("tool 7");
    expect(recent.length).toBe(RECENT_TOOLS);
    expect(new Set(recent).size).toBe(recent.length);
    expect(cleanRecentTools(["a", 3, null, "b"])).toEqual(["a", "b"]);
    expect(cleanRecentTools("nope")).toEqual([]);
  });
});

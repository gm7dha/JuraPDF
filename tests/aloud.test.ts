import { describe, expect, it } from "vitest";

import { cleanRate, pageSpeech, speechPieces } from "../src/model/aloud";

describe("reading aloud", () => {
  it("joins a page's words into sentences", () => {
    expect(pageSpeech([{ str: "The pump is", hasEOL: true }, { str: "main-", hasEOL: true }, { str: "tained   weekly.", hasEOL: false }])).toBe("The pump is maintained weekly.");
    expect(pageSpeech([])).toBe("");
  });

  it("cuts long text at sentence ends", () => {
    const text = "One two three. Four five six seven. Eight nine ten eleven twelve.";
    const pieces = speechPieces(text, 40);
    expect(pieces).toEqual(["One two three. Four five six seven.", "Eight nine ten eleven twelve."]);
    expect(speechPieces("x".repeat(50), 20)).toEqual(["x".repeat(20), "x".repeat(20), "x".repeat(10)]);
    expect(cleanRate("1.5")).toBe(1.5);
    expect(cleanRate(3)).toBe(1);
  });
});

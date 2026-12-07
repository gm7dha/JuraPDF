import { describe, expect, it } from "vitest";

import { applyEdits, editsFor, hiddenBits, replaceInText, replaceLabel } from "../src/model/replace";

describe("replacing words found", () => {
  it("works out each bit's changes, with a hit across bits taken out of the later ones", () => {
    const edits = editsFor(
      [
        { page: 0, pieces: [{ bit: 1, from: 4, to: 9 }] },
        { page: 0, pieces: [{ bit: 2, from: 10, to: 12 }, { bit: 3, from: 0, to: 4 }] },
        { page: 2, pieces: [{ bit: 0, from: 0, to: 3 }] },
      ],
      "NEW",
    );
    expect([...edits.keys()]).toEqual([0, 2]);
    expect(edits.get(0)!.get(2)).toEqual([{ from: 10, to: 12, text: "NEW" }]);
    expect(edits.get(0)!.get(3)).toEqual([{ from: 0, to: 4, text: "" }]);
  });

  it("makes the changes in a bit's words", () => {
    expect(applyEdits("the cat sat on the cat", [{ from: 19, to: 22, text: "dog" }, { from: 4, to: 7, text: "dog" }])).toBe("the dog sat on the dog");
    expect(applyEdits("abcdef", [{ from: 1, to: 4, text: "X" }, { from: 2, to: 5, text: "Y" }])).toBe("aXef");
    expect(applyEdits("Order W1", [{ from: 0, to: 6, text: "" }])).toBe("W1");
  });

  it("finds the old words hidden under JuraPDF's covers", () => {
    const covers = [{ x: 10, y: 10, width: 100, height: 20 }];
    expect(
      hiddenBits(
        [
          { mark: null, box: { x: 12, y: 12, width: 40, height: 12 } },
          { mark: 3, box: { x: 12, y: 12, width: 40, height: 12 } },
          { mark: null, box: { x: 200, y: 12, width: 40, height: 12 } },
          { mark: null, box: null },
        ],
        covers,
      ),
    ).toEqual([true, false, false, false]);
  });

  it("replaces in words JuraPDF added", () => {
    expect(replaceInText("Work order W1\nSigned W1", ["W1", "W1"], "W2")).toBe("Work order W2\nSigned W2");
    expect(replaceInText("end of\nline", ["of line"], "X")).toBe("end X");
    expect(replaceInText("abc", ["zz"], "X")).toBeNull();
  });

  it("names the change for Undo", () => {
    expect(replaceLabel(" cat ", "dog", 1)).toBe("replace “cat” with “dog”");
    expect(replaceLabel("cat", "dog", 3)).toBe("replace “cat” with “dog” in 3 places");
    expect(replaceLabel("cat", "", 2)).toBe("take out “cat” in 2 places");
  });
});

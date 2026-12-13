import { describe, expect, it } from "vitest";

import { MOST_PLACES, NO_TRAIL, noteJump, stepBack, stepForward } from "../src/model/pageTrail";

describe("back and forward between places", () => {
  it("remembers big jumps but not a step to the next page", () => {
    expect(noteJump(NO_TRAIL, 3, 4)).toBe(NO_TRAIL);
    expect(noteJump(NO_TRAIL, 3, 2)).toBe(NO_TRAIL);
    expect(noteJump(NO_TRAIL, 3, 40)).toEqual({ back: [3], forward: [] });
  });

  it("goes back, then forward again", () => {
    let trail = noteJump(NO_TRAIL, 0, 10);
    trail = noteJump(trail, 10, 30);
    const b1 = stepBack(trail, 30, 50)!;
    expect(b1.page).toBe(10);
    const b2 = stepBack(b1.trail, 10, 50)!;
    expect(b2.page).toBe(0);
    expect(stepBack(b2.trail, 0, 50)).toBeNull();
    const f1 = stepForward(b2.trail, 0, 50)!;
    expect(f1.page).toBe(10);
    expect(stepForward(f1.trail, 10, 50)!.page).toBe(30);
  });

  it("a new jump forgets the way forward", () => {
    const back = stepBack(noteJump(NO_TRAIL, 0, 10), 10, 50)!;
    expect(back.trail.forward).toEqual([10]);
    expect(noteJump(back.trail, 0, 20).forward).toEqual([]);
  });

  it("skips pages that no longer exist, and the page already shown", () => {
    const trail = { back: [2, 40, 7], forward: [] };
    expect(stepBack(trail, 7, 20)!.page).toBe(2);
  });

  it("keeps a limited number of places", () => {
    let trail = NO_TRAIL;
    for (let i = 0; i < MOST_PLACES + 20; i++) trail = noteJump(trail, i * 10, i * 10 + 5);
    expect(trail.back.length).toBe(MOST_PLACES);
  });
});

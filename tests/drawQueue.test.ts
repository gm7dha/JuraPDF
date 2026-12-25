import { describe, expect, it } from "vitest";

import { DrawQueue, LATER, distanceFromWindow } from "../src/model/drawQueue";

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("DrawQueue", () => {
  it("draws only one job for later at a time, keeping a place for a page coming into the window", async () => {
    const q = new DrawQueue(2);
    const started: number[] = [];
    const finish: (() => void)[] = [];
    const job = (d: number) => ({ distance: () => d, run: () => new Promise<void>((done) => (started.push(d), finish.push(done))) });
    q.add(job(LATER));
    q.add(job(LATER + 1));
    await tick();
    expect(started).toEqual([LATER]);
    q.add(job(0));
    await tick();
    expect(started).toEqual([LATER, 0]);
    finish.shift()!();
    await tick();
    expect(started).toEqual([LATER, 0, LATER + 1]);
    // With one place only, a job for later still runs.
    const one = new DrawQueue(1);
    let ran = false;
    one.add({ distance: () => LATER, run: async () => void (ran = true) });
    await tick();
    expect(ran).toBe(true);
  });

  it("draws the nearest pages first, a couple at a time", async () => {
    const q = new DrawQueue(2);
    const order: number[] = [];
    const finish: (() => void)[] = [];
    let running = 0;
    let most = 0;
    for (const d of [500, 0, 2000, 100]) {
      q.add({
        distance: () => d,
        run: () =>
          new Promise<void>((done) => {
            order.push(d);
            most = Math.max(most, ++running);
            finish.push(() => {
              running--;
              done();
            });
          }),
      });
    }
    await tick();
    expect(order).toEqual([0, 100]);
    finish.shift()!();
    await tick();
    expect(order).toEqual([0, 100, 500]);
    while (finish.length) {
      finish.shift()!();
      await tick();
    }
    expect(order).toEqual([0, 100, 500, 2000]);
    expect(most).toBe(2);
  });

  it("lets a page leave the queue before it's drawn", async () => {
    const q = new DrawQueue(1);
    const order: string[] = [];
    let release = () => {};
    q.add({ distance: () => 0, run: () => new Promise<void>((done) => (order.push("a"), (release = done))) });
    const drop = q.add({ distance: () => 1, run: async () => void order.push("b") });
    q.add({ distance: () => 2, run: async () => void order.push("c") });
    await tick();
    drop();
    release();
    await tick();
    await tick();
    expect(order).toEqual(["a", "c"]);
    expect(q.size).toBe(0);
  });

  it("carries on after a drawing fails", async () => {
    const q = new DrawQueue(1);
    const order: string[] = [];
    q.add({
      distance: () => 0,
      run: async () => {
        throw new Error("no");
      },
    });
    q.add({ distance: () => 1, run: async () => void order.push("b") });
    await tick();
    await tick();
    expect(order).toEqual(["b"]);
  });

  it("carries on when a drawing never finishes", async () => {
    const q = new DrawQueue(1, 20);
    const order: string[] = [];
    q.add({ distance: () => 0, run: () => new Promise<void>(() => {}) });
    q.add({ distance: () => 1, run: async () => void order.push("b") });
    await tick();
    expect(order).toEqual([]);
    await new Promise((r) => setTimeout(r, 40));
    expect(order).toEqual(["b"]);
  });
});

describe("distanceFromWindow", () => {
  it("is 0 for a page in the window, otherwise the gap", () => {
    expect(distanceFromWindow(100, 500, 0, 800)).toBe(0);
    expect(distanceFromWindow(1000, 500, 0, 800)).toBe(200);
    expect(distanceFromWindow(0, 500, 900, 800)).toBe(400);
  });
});

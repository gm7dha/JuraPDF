/**
 * Pages waiting to be drawn, drawn a couple at a time, nearest first.
 *
 * When several pages come near at once (scrolling quickly, or a zoom), drawing
 * them all together makes each one take as long as all of them. Drawn in turn,
 * the page in the window shows first, then the ones you're heading towards.
 */
export interface DrawJob {
  /** How far the page is from the window (smaller = sooner); asked again each time a page is picked. */
  distance(): number;
  /** Draw it. */
  run(): Promise<void>;
}

export class DrawQueue {
  private waiting: DrawJob[] = [];
  busy = 0;

  /**
   * `longest`: after this many ms a drawing still going no longer holds its place, so the next can start. pdf.js can
   * leave a drawing waiting for ever (a page of a version let go while it was being read); without this, two of
   * those would stop every page from being drawn.
   */
  constructor(
    private readonly atOnce = 2,
    private readonly longest = 8000,
  ) {}

  /** Put a page in the queue. Returns a way to take it out again (if it hasn't started). */
  add(job: DrawJob): () => void {
    this.waiting.push(job);
    queueMicrotask(() => this.next());
    return () => {
      const i = this.waiting.indexOf(job);
      if (i >= 0) this.waiting.splice(i, 1);
    };
  }

  /** How many are waiting (not started). */
  get size(): number {
    return this.waiting.length;
  }

  private next(): void {
    while (this.busy < this.atOnce && this.waiting.length) {
      let best = 0;
      let bestDistance = Infinity;
      this.waiting.forEach((job, i) => {
        const d = job.distance();
        if (d < bestDistance) {
          bestDistance = d;
          best = i;
        }
      });
      const [job] = this.waiting.splice(best, 1);
      this.busy++;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const tooLong = new Promise<void>((done) => {
        timer = setTimeout(done, this.longest);
      });
      void Promise.race([job.run().catch(() => {}), tooLong]).finally(() => {
        clearTimeout(timer);
        this.busy--;
        this.next();
      });
    }
  }
}

/** How far a page (top and height) is from the window (scrolled to `top`, `height` tall): 0 when any of it shows. */
export function distanceFromWindow(pageTop: number, pageHeight: number, top: number, height: number): number {
  if (pageTop + pageHeight < top) return top - (pageTop + pageHeight);
  if (pageTop > top + height) return pageTop - (top + height);
  return 0;
}

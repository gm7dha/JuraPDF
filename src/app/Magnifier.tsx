/**
 * The magnifying glass (key G, or the page's right-click list): a round window
 * that follows the pointer over the pages and shows what's under it three
 * times bigger. While the pointer moves it shows the page's drawing stretched
 * (at once); when it rests, that spot is drawn again sharp.
 */
import { useEffect, useRef } from "react";

import { useStore } from "../model/store";
import { drawPart, isCancelled, type PDFDocumentProxy } from "../pdf/pdfjs";
import { useViewTools } from "./viewTools";

/** How much bigger, and how wide the glass is (CSS pixels). */
export const GLASS_POWER = 3;
const GLASS_SIZE = 260;

export function Magnifier() {
  const on = useViewTools((t) => t.glass);
  const ring = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!on) return;
    const glass = ring.current;
    const paper = canvas.current;
    if (!glass || !paper) return;
    const ratio = window.devicePixelRatio || 1;
    paper.width = paper.height = Math.round(GLASS_SIZE * ratio);
    const ctx = paper.getContext("2d");
    let sharp: { cancel(): void } | null = null;
    let timer = 0;
    let shown = false;
    const hide = () => {
      if (shown) glass.style.display = "none";
      shown = false;
    };
    const move = (e: PointerEvent) => {
      sharp?.cancel();
      clearTimeout(timer);
      const target = e.target instanceof Element ? e.target : null;
      const pageEl = target?.closest<HTMLElement>(".page");
      const s = useStore.getState();
      const index = Number(pageEl?.dataset.page) - 1;
      const size = s.pdf?.sizes[index];
      if (!pageEl || !s.pdf || !size || target?.closest(".modal, .context-menu")) return hide();
      const box = pageEl.getBoundingClientRect();
      // Where on the page, in CSS pixels as shown, and in points.
      const x = e.clientX - box.left;
      const y = e.clientY - box.top;
      const perPt = box.width / size[0];
      glass.style.display = "block";
      shown = true;
      glass.style.transform = `translate(${e.clientX - GLASS_SIZE / 2}px, ${e.clientY - GLASS_SIZE / 2}px)`;
      if (!ctx) return;
      // At once: the page's own drawing, stretched.
      const drawn = pageEl.querySelector<HTMLCanvasElement>(".page-canvas canvas, .page-quick canvas");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, paper.width, paper.height);
      if (drawn?.width) {
        const k = drawn.width / box.width;
        const half = GLASS_SIZE / 2 / GLASS_POWER;
        ctx.drawImage(drawn, (x - half) * k, (y - half) * k, 2 * half * k, 2 * half * k, 0, 0, paper.width, paper.height);
      }
      // Once the pointer rests: that spot drawn sharp.
      const doc: PDFDocumentProxy = s.pdf.doc;
      timer = window.setTimeout(async () => {
        try {
          const page = await doc.getPage(index + 1);
          const scale = perPt * GLASS_POWER * ratio;
          const centre = (GLASS_SIZE / 2) * ratio;
          const task = drawPart(page, paper, scale, (x / perPt) * scale - centre, (y / perPt) * scale - centre);
          sharp = task;
          await task.promise;
        } catch (err) {
          if (!isCancelled(err)) {
            // The stretched picture stays.
          }
        }
      }, 120);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") useViewTools.setState({ glass: false });
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("keydown", key);
    window.addEventListener("blur", hide);
    return () => {
      sharp?.cancel();
      clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", hide);
    };
  }, [on]);

  if (!on) return null;
  return (
    <div className="magnifier" ref={ring} aria-hidden="true" style={{ width: GLASS_SIZE, height: GLASS_SIZE }}>
      <canvas ref={canvas} />
    </div>
  );
}

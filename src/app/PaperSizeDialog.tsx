/**
 * The "Change paper size" window: make pages A4, Letter or another paper
 * size, with what's on them shrunk or enlarged to fit (or kept its size),
 * centred on the new paper.
 */
import { useState } from "react";

import { PAPER_ABOUT, PAPER_NAMES, type PaperSize } from "../model/newPdf";
import { pagesLabel, targetPages } from "../model/pages";
import { changesPage, cleanPaper, PAPER_TURNS, paperChangeLabel, resizeFor, sizesSummary, type PaperChoice, type PaperFit } from "../model/paperSize";
import { useStore } from "../model/store";
import { resizePages } from "../pdf/pages";
import { LockedPdf } from "../pdf/watermark";
import { applyChange } from "./editing";
import { Modal } from "./Modal";

const KEY = "jurapdf.paperSize";

function remembered(): PaperChoice {
  try {
    return cleanPaper(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return cleanPaper({});
  }
}

export function PaperSizeDialog() {
  const close = () => useStore.getState().openDialog(null);
  const pdf = useStore((s) => s.pdf);
  const selected = useStore((s) => s.selected);
  const current = useStore((s) => s.currentPage);
  const [c, setC] = useState<PaperChoice>(remembered);
  const [busy, setBusy] = useState(false);
  if (!pdf) return null;
  const set = (p: Partial<PaperChoice>) => setC({ ...c, ...p });

  const count = pdf.sizes.length;
  const some = targetPages(selected, current, count);
  const pages = c.all ? Array.from({ length: count }, (_, i) => i) : some;
  const sizes = pages.map((i) => pdf.sizes[i]);
  const changing = pages.filter((i) => changesPage(...pdf.sizes[i], resizeFor(...pdf.sizes[i], c)));
  const which = c.all ? (count === 1 ? "the page" : `all ${count} pages`) : pagesLabel(some);

  // A small picture of the first page that changes (or the first chosen): the new paper, and where what's on it lands.
  const [w, h] = pdf.sizes[changing[0] ?? pages[0]] ?? [1, 1];
  const r = resizeFor(w, h, c);
  const k = 110 / Math.max(r.width, r.height);

  const go = async () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(c));
    } catch {
      // Not remembered; it still works now.
    }
    setBusy(true);
    try {
      const out = await resizePages(pdf.bytes, changing, c);
      if (useStore.getState().pdf !== pdf) return;
      if (out.changed.length) await applyChange(out.bytes, paperChangeLabel(c, pagesLabel(out.changed)));
      close();
    } catch (e) {
      useStore.getState().showToast(e instanceof LockedPdf ? e.message : `Couldn't change the paper size: ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Change paper size"
      onClose={() => !busy && close()}
      width={520}
      footer={
        <div className="modal-actions">
          <button type="button" className="text-button" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="primary-button" onClick={() => void go()} disabled={busy || !changing.length}>
            {busy ? "Working…" : changing.length ? `Change ${pagesLabel(changing)}` : "Already that size"}
          </button>
        </div>
      }
    >
      <p className="dialog-hint">
        Put pages on another paper size, e.g. to make a mix of scans all A4 before printing. What's on each page is shrunk or enlarged to fit and centred; notes, links and
        form boxes move with it.
      </p>
      <div className="new-pdf-row">
        <div className="new-pdf-choices">
          <div className="field-label">Pages</div>
          <div className="segmented two" role="radiogroup" aria-label="Which pages">
            {(
              [
                [true, count === 1 ? "The page" : `All ${count} pages`],
                [false, selected.length ? `Picked (${pagesLabel(some)})` : `This page (${current + 1})`],
              ] as const
            ).map(([all, label]) => (
              <button type="button" key={String(all)} role="radio" aria-checked={c.all === all} className={c.all === all ? "selected" : ""} onClick={() => set({ all })} disabled={busy}>
                {label}
              </button>
            ))}
          </div>
          <p className="dialog-hint paper-now">Now: {sizesSummary(sizes)}</p>
          <label className="field">
            <span>New paper size</span>
            <select value={c.size} onChange={(e) => set({ size: e.target.value as PaperSize })} aria-label="New paper size" disabled={busy}>
              {PAPER_NAMES.map((name) => (
                <option key={name} value={name}>
                  {name} ({PAPER_ABOUT[name]})
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Which way round</span>
            <select value={c.turn} onChange={(e) => set({ turn: e.target.value as PaperChoice["turn"] })} aria-label="Which way round" disabled={busy}>
              {PAPER_TURNS.map((t) => (
                <option key={t.turn} value={t.turn}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <div className="field-label">What's on the page</div>
          <div className="segmented two" role="radiogroup" aria-label="What's on the page">
            {(
              [
                ["fit", "Shrink or enlarge to fit"],
                ["keep", "Keep its size"],
              ] as [PaperFit, string][]
            ).map(([fit, label]) => (
              <button
                type="button"
                key={fit}
                role="radio"
                aria-checked={c.fit === fit}
                className={c.fit === fit ? "selected" : ""}
                onClick={() => set({ fit })}
                disabled={busy}
                title={fit === "keep" ? "Keep everything its size, centred: smaller paper trims the edges off, bigger paper adds white round them" : undefined}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="new-pdf-preview" aria-hidden="true">
          <div className="new-pdf-page paper-preview" style={{ width: r.width * k, height: r.height * k }}>
            <div className="paper-content" style={{ left: r.dx * k, top: r.dy * k, width: w * r.scale * k, height: h * r.scale * k }} />
          </div>
        </div>
      </div>
      {!changing.length && <p className="dialog-hint">{which[0].toUpperCase() + which.slice(1)} {pages.length === 1 ? "is" : "are"} already that size.</p>}
    </Modal>
  );
}

/** The "New PDF" window: a name, a paper size, which way round and how many blank pages, then it opens ready to change. */
import { useState } from "react";

import { cleanNewPdf, DEFAULT_NEW_PDF, MOST_NEW_PAGES, newPageSize, newPdfLabel, PAPER_ABOUT, PAPER_NAMES, pageCount, type NewPdfChoice, type PaperSize } from "../model/newPdf";
import { useStore } from "../model/store";
import { startNewPdf } from "./fileActions";
import { Modal } from "./Modal";

const KEY = "jurapdf.newPdf";

function remembered(): NewPdfChoice {
  try {
    // The name starts fresh each time; the paper, way round and page count are remembered.
    return { ...cleanNewPdf(JSON.parse(localStorage.getItem(KEY) ?? "{}")), name: DEFAULT_NEW_PDF.name };
  } catch {
    return cleanNewPdf({});
  }
}

export function NewPdfDialog() {
  const close = () => useStore.getState().openDialog(null);
  const [c, setC] = useState<NewPdfChoice>(remembered);
  const [pagesText, setPagesText] = useState(String(c.pages));
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<NewPdfChoice>) => setC({ ...c, ...p });
  const [w, h] = newPageSize(c.size, c.landscape);
  const scale = 90 / Math.max(w, h);

  const go = async () => {
    const choice = { ...c, pages: pageCount(pagesText) };
    try {
      localStorage.setItem(KEY, JSON.stringify({ size: choice.size, landscape: choice.landscape, pages: choice.pages }));
    } catch {
      // Not remembered; it still works now.
    }
    setBusy(true);
    const ok = await startNewPdf(choice);
    setBusy(false);
    if (ok) close();
  };

  return (
    <Modal
      title="New PDF"
      onClose={() => !busy && close()}
      width={480}
      footer={
        <div className="modal-actions">
          <button type="button" className="text-button" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="primary-button" onClick={() => void go()} disabled={busy}>
            {busy ? "Starting…" : "Create"}
          </button>
        </div>
      }
    >
      <form
        className="new-pdf"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void go();
        }}
      >
        <p className="dialog-hint">Start a PDF of blank pages. Then add words, pictures, shapes, form boxes and more, just as you would on any PDF, and Save it when you're ready.</p>
        <label className="field">
          <span>Name</span>
          <input className="text-box" value={c.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} aria-label="Name" />
        </label>
        <div className="new-pdf-row">
          <div className="new-pdf-choices">
            <label className="field">
              <span>Paper size</span>
              <select value={c.size} onChange={(e) => set({ size: e.target.value as PaperSize })} aria-label="Paper size">
                {PAPER_NAMES.map((k) => (
                  <option key={k} value={k}>
                    {k} ({PAPER_ABOUT[k]})
                  </option>
                ))}
              </select>
            </label>
            <div className="field-label">Which way round</div>
            <div className="segmented two" role="radiogroup" aria-label="Which way round">
              {(
                [
                  [false, "Standing up"],
                  [true, "On its side"],
                ] as const
              ).map(([wide, label]) => (
                <button type="button" key={label} role="radio" aria-checked={c.landscape === wide} className={c.landscape === wide ? "selected" : ""} onClick={() => set({ landscape: wide })}>
                  {label}
                </button>
              ))}
            </div>
            <label className="field">
              <span>How many pages (1 to {MOST_NEW_PAGES})</span>
              <input
                className="text-box"
                type="number"
                min={1}
                max={MOST_NEW_PAGES}
                value={pagesText}
                aria-label="How many pages"
                onChange={(e) => setPagesText(e.target.value)}
                onBlur={() => setPagesText(String(pageCount(pagesText)))}
              />
            </label>
          </div>
          <div className="new-pdf-preview" aria-hidden="true">
            <div className="new-pdf-page" style={{ width: w * scale, height: h * scale }} />
          </div>
        </div>
        <p className="dialog-hint">You'll get {newPdfLabel({ ...c, pages: pageCount(pagesText) })}. You can add, remove and turn pages later too.</p>
      </form>
    </Modal>
  );
}

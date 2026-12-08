/**
 * The "Many PDFs at once" window: choose PDFs, a job (watermark, stamp, make
 * smaller, paper size) and go; the changed PDFs come out in one zip file.
 */
import { useRef, useState } from "react";

import { BATCH_KINDS, MOST_BATCH, type BatchJob, type BatchKind } from "../model/batch";
import { DEFAULT_SQUEEZE, SQUEEZES, type Squeeze } from "../model/compress";
import { PAPER_ABOUT, PAPER_NAMES, type PaperSize } from "../model/newPdf";
import { PAPER_TURNS, type PaperTurn } from "../model/paperSize";
import { sizeLabel } from "../model/pdfFile";
import { isMyStamp, myStampLabel, STAMP_SPOTS, type StampSettings, type StampSpot } from "../model/stamps";
import { useStore } from "../model/store";
import { runBatch } from "./batchActions";
import { PDF_KIND, pickFiles } from "./fileActions";
import { Modal } from "./Modal";
import { lastStamp, readMyStamps } from "./StampDialog";
import { remembered as rememberedWatermark } from "./WatermarkDialog";

export function BatchDialog() {
  const close = () => useStore.getState().openDialog(null);
  const [files, setFiles] = useState<File[]>([]);
  const [kind, setKind] = useState<BatchKind>("watermark");
  const [level, setLevel] = useState<Squeeze>(DEFAULT_SQUEEZE);
  const [size, setSize] = useState<PaperSize>("A4");
  const [turn, setTurn] = useState<PaperTurn>("match");
  const [stamps] = useState<StampSettings[]>(() => {
    const mine = readMyStamps();
    const last = lastStamp();
    return isMyStamp(mine, last) ? mine : [last, ...mine];
  });
  const [stampAt, setStampAt] = useState(0);
  const [spot, setSpot] = useState<StampSpot>("top-right");
  const [done, setDone] = useState<number | null>(null);
  const stop = useRef(false);
  const busy = done !== null;
  const watermark = rememberedWatermark();

  const add = (more: File[]) => {
    const pdfs = more.filter((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
    if (pdfs.length < more.length) useStore.getState().showToast("Only PDFs can be added here; the other files were left out.", "info");
    setFiles((old) => {
      const seen = new Set(old.map((f) => `${f.name}|${f.size}`));
      return [...old, ...pdfs.filter((f) => !seen.has(`${f.name}|${f.size}`))].slice(0, MOST_BATCH);
    });
  };

  const job = (): BatchJob =>
    kind === "watermark"
      ? { kind }
      : kind === "stamp"
        ? { kind, stamp: stamps[stampAt], spot }
        : kind === "smaller"
          ? { kind, level }
          : { kind, choice: { size, turn, fit: "fit" } };

  const go = async () => {
    stop.current = false;
    setDone(0);
    const results = await runBatch(files, job(), setDone, () => stop.current);
    setDone(null);
    if (results) close();
  };

  return (
    <Modal
      title="Many PDFs at once"
      onClose={() => !busy && close()}
      width={600}
      footer={
        <div className="modal-actions">
          {busy ? (
            <>
              <span className="muted" role="status">
                Done {done} of {files.length}…
              </span>
              <span className="spacer" />
              <button type="button" className="text-button" onClick={() => (stop.current = true)} title="Stop after this PDF: the ones already done are still saved">
                Stop
              </button>
            </>
          ) : (
            <>
              <span className="spacer" />
              <button type="button" className="text-button" onClick={close}>
                Cancel
              </button>
              <button type="button" className="primary-button" onClick={() => void go()} disabled={!files.length || (kind === "stamp" && !stamps.length)}>
                {files.length ? `Do ${files.length} ${files.length === 1 ? "PDF" : "PDFs"}` : "Do them"}
              </button>
            </>
          )}
        </div>
      }
    >
      <p className="dialog-hint">The same job done to every PDF chosen. The changed PDFs are saved together in a zip file; the PDFs you chose aren't touched.</p>
      <div
        className={`batch-drop${files.length ? " has-files" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!busy) add([...e.dataTransfer.files]);
        }}
      >
        {files.length ? (
          <ul className="batch-files" aria-label="PDFs chosen">
            {files.map((f, i) => (
              <li key={`${f.name}|${f.size}`}>
                <span className="batch-name">{f.name}</span>
                <span className="muted small">{sizeLabel(f.size)}</span>
                <button type="button" className="icon-button small" aria-label={`Take ${f.name} off the list`} disabled={busy} onClick={() => setFiles((old) => old.filter((_, k) => k !== i))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <span className="muted">Drop PDFs here, or choose them.</span>
        )}
        <button type="button" className="text-button" disabled={busy || files.length >= MOST_BATCH} onClick={() => void pickFiles([PDF_KIND], "PDF documents").then(add)}>
          {files.length ? "Add more PDFs…" : "Choose PDFs…"}
        </button>
      </div>
      <div className="field-label">Job</div>
      <div className="segmented four" role="radiogroup" aria-label="Job">
        {BATCH_KINDS.map((k) => (
          <button type="button" key={k.kind} role="radio" aria-checked={kind === k.kind} className={kind === k.kind ? "selected" : ""} onClick={() => setKind(k.kind)} disabled={busy} title={k.about}>
            {k.name}
          </button>
        ))}
      </div>
      <div className="batch-options">
        {kind === "watermark" && (
          <p className="dialog-hint">
            Puts your watermark on every page: {watermark.kind === "words" ? `“${watermark.text.trim() || "(no words yet)"}”` : "your picture"}. Change it in the Watermark window (with a PDF open).
          </p>
        )}
        {kind === "stamp" &&
          (stamps.length ? (
            <div className="field-row">
              <label className="field">
                <span>Stamp</span>
                <select value={stampAt} onChange={(e) => setStampAt(Number(e.target.value))} aria-label="Stamp" disabled={busy}>
                  {stamps.map((st, i) => (
                    <option key={i} value={i}>
                      {myStampLabel(st)}
                      {st.date ? " · today's date" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Where on each page</span>
                <select value={spot} onChange={(e) => setSpot(e.target.value as StampSpot)} aria-label="Where on each page" disabled={busy}>
                  {STAMP_SPOTS.map((p) => (
                    <option key={p.spot} value={p.spot}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : (
            <p className="dialog-hint">Set up a stamp first, in the Stamp window (with a PDF open), and save it to My stamps.</p>
          ))}
        {kind === "smaller" && (
          <label className="field">
            <span>How small</span>
            <select value={level} onChange={(e) => setLevel(e.target.value as Squeeze)} aria-label="How small" disabled={busy}>
              {(Object.keys(SQUEEZES) as Squeeze[]).map((k) => (
                <option key={k} value={k}>
                  {SQUEEZES[k].name}: {SQUEEZES[k].about}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind === "paper" && (
          <div className="field-row">
            <label className="field">
              <span>Paper size</span>
              <select value={size} onChange={(e) => setSize(e.target.value as PaperSize)} aria-label="Paper size" disabled={busy}>
                {PAPER_NAMES.map((n) => (
                  <option key={n} value={n}>
                    {n} ({PAPER_ABOUT[n]})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Which way round</span>
              <select value={turn} onChange={(e) => setTurn(e.target.value as PaperTurn)} aria-label="Which way round" disabled={busy}>
                {PAPER_TURNS.map((t) => (
                  <option key={t.turn} value={t.turn}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>
    </Modal>
  );
}

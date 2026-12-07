/**
 * The "Page numbering" window: how pages are numbered in the page box and page
 * list (and in other readers), e.g. i, ii, iii for the front pages and then
 * 1, 2, 3. Nothing is printed on the pages (Headers and footers does that).
 */
import { useEffect, useState } from "react";

import { cleanRanges, LABEL_STYLES, labelsChangeLabel, labelsFor, MOST_PREFIX, MOST_START, type LabelRange, type LabelStyle } from "../model/pageLabels";
import { useStore } from "../model/store";
import { readPageLabels, setPageLabels } from "../pdf/pageLabels";
import { LockedPdf } from "../pdf/watermark";
import { applyChange } from "./editing";
import { Modal } from "./Modal";

/** A row as typed (page and start as text, so they can be part-typed). */
interface Row {
  page: string;
  style: LabelStyle;
  prefix: string;
  start: string;
}

const toRow = (r: LabelRange): Row => ({ page: String(r.from + 1), style: r.style, prefix: r.prefix, start: String(r.start) });
const toRange = (r: Row): LabelRange => ({ from: Number(r.page) - 1, style: r.style, prefix: r.prefix, start: Number(r.start) || 1 });

export function PageLabelsDialog() {
  const close = () => useStore.getState().openDialog(null);
  const pdf = useStore((s) => s.pdf);
  const current = useStore((s) => s.currentPage);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [had, setHad] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!pdf) return;
    let stopped = false;
    void readPageLabels(pdf.bytes).then((ranges) => {
      if (stopped) return;
      setHad(ranges.length > 0);
      // A usual start: the front pages in i, ii, iii, and the rest from 1 at the page being read.
      setRows(
        ranges.length
          ? ranges.map(toRow)
          : current > 0
            ? [toRow({ from: 0, style: "roman", prefix: "", start: 1 }), toRow({ from: current, style: "decimal", prefix: "", start: 1 })]
            : [toRow({ from: 0, style: "decimal", prefix: "", start: 1 })],
      );
    });
    return () => {
      stopped = true;
    };
    // (Read once, when the window opens.)
  }, [pdf?.bytes]);

  if (!pdf) return null;
  const count = pdf.sizes.length;
  const ranges = rows ? cleanRanges(rows.map(toRange), count) : [];
  const labels = labelsFor(ranges, count);
  const badPage = rows?.find((r) => !/^\d+$/.test(r.page.trim()) || Number(r.page) < 1 || Number(r.page) > count);

  const write = async (next: LabelRange[]) => {
    setBusy(true);
    try {
      const bytes = await setPageLabels(pdf.bytes, next);
      if (useStore.getState().pdf !== pdf) return;
      await applyChange(bytes, labelsChangeLabel(next));
      close();
    } catch (e) {
      useStore.getState().showToast(e instanceof LockedPdf ? e.message : `Couldn't change the page numbering: ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setBusy(false);
    }
  };
  const change = (i: number, part: Partial<Row>) => setRows((rs) => rs && rs.map((r, k) => (k === i ? { ...r, ...part } : r)));
  const sample = (from: number) => {
    const next = ranges.find((r) => r.from > from)?.from ?? count;
    const shown = labels.slice(from, Math.min(next, from + 3));
    return shown.length ? `${shown.join(", ")}${next - from > 3 ? " …" : ""}` : "";
  };

  return (
    <Modal
      title="Page numbering"
      onClose={() => !busy && close()}
      width={600}
      footer={
        <div className="modal-actions">
          {had && (
            <button type="button" className="text-button" onClick={() => void write([])} disabled={busy} title="Go back to numbering the pages 1, 2, 3 from the first page">
              Take off
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="text-button" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="primary-button" onClick={() => void write(ranges)} disabled={busy || !rows || !!badPage}>
            Number the pages
          </button>
        </div>
      }
    >
      <p className="dialog-hint">
        Number the pages the way they're printed, e.g. i, ii, iii for the front pages, then 1, 2, 3. The numbers show in the page box and the page list here and in
        other readers; nothing is added to the pages themselves (Headers and footers does that).
      </p>
      <div className="labels-rows" role="list" aria-label="Numbering">
        {rows?.map((r, i) => {
          const at = Number(r.page) - 1;
          return (
            <div className="labels-row" role="listitem" key={i}>
              <label className="field">
                <span>From page</span>
                <input className="text-box" type="number" min={1} max={count} value={r.page} disabled={busy || i === 0} onChange={(e) => change(i, { page: e.target.value })} aria-label={`Range ${i + 1}: from page`} />
              </label>
              <label className="field">
                <span>Numbers</span>
                <select className="text-box" value={r.style} disabled={busy} onChange={(e) => change(i, { style: e.target.value as LabelStyle })} aria-label={`Range ${i + 1}: numbers`}>
                  {LABEL_STYLES.map((s) => (
                    <option key={s.style} value={s.style}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Words before</span>
                <input className="text-box" value={r.prefix} maxLength={MOST_PREFIX} placeholder="e.g. A-" disabled={busy} onChange={(e) => change(i, { prefix: e.target.value })} aria-label={`Range ${i + 1}: words before`} />
              </label>
              <label className="field">
                <span>Start at</span>
                <input className="text-box" type="number" min={1} max={MOST_START} value={r.start} disabled={busy || r.style === "none"} onChange={(e) => change(i, { start: e.target.value })} aria-label={`Range ${i + 1}: start at`} />
              </label>
              <span className="labels-sample muted" aria-live="polite">
                {at >= 0 && at < count ? sample(at) : ""}
              </span>
              <button
                type="button"
                className="icon-button"
                disabled={busy || i === 0}
                onClick={() => setRows((rs) => rs && rs.filter((_, k) => k !== i))}
                aria-label={`Take off range ${i + 1}`}
                title={i === 0 ? "The first range starts at page 1" : "Take this range off (its pages carry on the one before)"}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        className="text-button"
        disabled={busy || !rows || rows.length >= count}
        onClick={() => setRows((rs) => rs && [...rs, { page: String(Math.min(count, Math.max(current + 1, ...rs.map((r) => Number(r.page) + 1 || 1)))), style: "decimal", prefix: "", start: "1" }])}
      >
        + Add a range
      </button>
      {badPage && <p className="dialog-hint error-text">Each range starts at a page from 1 to {count}.</p>}
    </Modal>
  );
}

/** The "Split into several PDFs" window: every so many pages, or at each bookmark; the parts are saved in a zip file. */
import { useEffect, useState } from "react";

import type { Bookmark } from "../model/bookmarks";
import { splitAt, splitEvery } from "../model/pages";
import { useStore } from "../model/store";
import { readBookmarks } from "../pdf/bookmarks";
import { saveSplit } from "./exportActions";
import { Modal } from "./Modal";

type Way = "every" | "bookmarks";

export function SplitDialog() {
  const close = () => useStore.getState().openDialog(null);
  const pdf = useStore((s) => s.pdf);
  const [way, setWay] = useState<Way>("every");
  const [every, setEvery] = useState("1");
  const [marks, setMarks] = useState<Bookmark[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!pdf) return;
    let stopped = false;
    void readBookmarks(pdf.doc).then((tree) => {
      if (!stopped) setMarks(tree.filter((b) => b.page !== null));
    });
    return () => {
      stopped = true;
    };
  }, [pdf]);

  if (!pdf) return null;
  const count = pdf.sizes.length;
  const n = Math.max(1, Math.min(count, Math.floor(Number(every)) || 1));
  const byMarks = way === "bookmarks" && marks.length > 0;
  const starts = marks.map((b) => b.page!);
  const groups = byMarks ? splitAt(count, starts) : splitEvery(count, n);
  // Each part named after the bookmark it starts with (the first part takes the first bookmark's title).
  const titles = byMarks ? groups.map((g) => marks.find((b) => b.page === g[0])?.title ?? (g[0] === 0 ? marks[0]?.title : undefined)) : undefined;

  const go = async () => {
    setBusy(true);
    const ok = await saveSplit(groups, titles);
    setBusy(false);
    if (ok) close();
  };

  return (
    <Modal
      title="Split into several PDFs"
      onClose={() => !busy && close()}
      width={480}
      footer={
        <div className="modal-actions">
          <button type="button" className="text-button" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="primary-button" onClick={() => void go()} disabled={busy || groups.length < 2}>
            {busy ? "Working…" : `Make ${groups.length} PDFs`}
          </button>
        </div>
      }
    >
      <p className="dialog-hint">The pages are shared out into new PDFs, saved together in a zip file. This PDF doesn't change.</p>
      <div className="segmented two" role="radiogroup" aria-label="How to split">
        {(
          [
            ["every", "Every so many pages"],
            ["bookmarks", "At each bookmark"],
          ] as [Way, string][]
        ).map(([w, label]) => (
          <button type="button" key={w} role="radio" aria-checked={way === w} className={way === w ? "selected" : ""} disabled={w === "bookmarks" && !marks.length} onClick={() => setWay(w)} title={w === "bookmarks" && !marks.length ? "This PDF has no bookmarks" : undefined}>
            {label}
          </button>
        ))}
      </div>
      {way === "every" ? (
        <label className="field split-every">
          <span>Pages in each PDF</span>
          <input className="text-box" type="number" min={1} max={count} value={every} onChange={(e) => setEvery(e.target.value)} aria-label="Pages in each PDF" disabled={busy} />
        </label>
      ) : (
        <p className="dialog-hint">Each top-level bookmark starts a new PDF, named after it.</p>
      )}
      <p className="dialog-hint">
        {groups.length < 2
          ? "That makes just one PDF: choose fewer pages in each."
          : `${count} pages make ${groups.length} PDFs${!byMarks && count % n ? ` (the last one has ${count % n} page${count % n === 1 ? "" : "s"})` : ""}.`}
      </p>
    </Modal>
  );
}

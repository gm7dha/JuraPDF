/** The Print window: which pages, and the watermark to print across them. */
import { useEffect, useRef, useState } from "react";

import { hasMark, parsePageRange, PER_SHEET, type PerSheet, type PrintMark } from "../model/printMark";
import { useStore } from "../model/store";
import { Modal } from "./Modal";
import { PrintCancelled, printPages, sheetWithMarks } from "./printing";

type Which = "all" | "current" | "range";

/** The "Uncontrolled Document" tick is remembered on this computer; your own words are kept until JuraPDF closes. */
const KEY = "jurapdf.print.uncontrolled";
let lastText = "";
let lastPer: PerSheet = 1;

function rememberedUncontrolled(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** The print watermark as last set in the Print window (for printing many PDFs at once). */
export function rememberedMark(): PrintMark {
  return { uncontrolled: rememberedUncontrolled(), text: lastText };
}

/** Keep the print watermark set elsewhere (the Many PDFs window), so the Print window shows the same. */
export function rememberMark(mark: PrintMark): void {
  lastText = mark.text;
  try {
    localStorage.setItem(KEY, mark.uncontrolled ? "1" : "0");
  } catch {
    // Not remembered; still used now.
  }
}

export function PrintDialog() {
  const pdf = useStore((s) => s.pdf);
  const current = useStore((s) => s.currentPage);
  const close = () => useStore.getState().openDialog(null);
  const [which, setWhich] = useState<Which>("all");
  const [range, setRange] = useState("");
  const [mark, setMark] = useState<PrintMark>(() => ({ uncontrolled: rememberedUncontrolled(), text: lastText }));
  const [per, setPer] = useState<PerSheet>(lastPer);
  const [busy, setBusy] = useState<string | null>(null);
  const stop = useRef(false);

  useEffect(() => {
    lastText = mark.text;
    try {
      localStorage.setItem(KEY, mark.uncontrolled ? "1" : "0");
    } catch {
      // Not remembered; still used now.
    }
  }, [mark]);
  useEffect(() => {
    lastPer = per;
  }, [per]);

  if (!pdf) return null;
  const count = pdf.sizes.length;
  const chosen = which === "all" ? { pages: Array.from({ length: count }, (_, i) => i + 1) } : which === "current" ? { pages: [current + 1] } : parsePageRange(range, count);
  const pages = "pages" in chosen ? chosen.pages : [];
  const error = "error" in chosen ? chosen.error : which === "range" && range.trim() === "" ? "Type the pages to print, e.g. 1-3, 5." : null;

  const print = async () => {
    if (!pages.length || error || busy) return;
    stop.current = false;
    setBusy("Getting the pages ready…");
    try {
      await printPages(
        pdf,
        pages,
        mark,
        (done, total) => setBusy(done < total ? `Getting page ${done + 1} of ${total} ready…` : "Opening the print window…"),
        () => stop.current,
        per,
      );
      close();
    } catch (e) {
      if (!(e instanceof PrintCancelled)) useStore.getState().showToast(`Couldn't print: ${e instanceof Error ? e.message : String(e)}`, "error");
      setBusy(null);
    }
  };

  const onClose = () => {
    if (busy) stop.current = true;
    close();
  };

  return (
    <Modal
      title="Print"
      onClose={onClose}
      width={720}
      footer={
        <div className="modal-actions">
          {busy && <span className="muted print-busy">{busy}</span>}
          <button type="button" className="text-button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="primary-button" onClick={() => void print()} disabled={!pages.length || !!error || !!busy}>
            Print {pages.length > 0 && !error ? `${pages.length} ${pages.length === 1 ? "page" : "pages"}` : ""}
            {pages.length > 1 && per > 1 && !error ? ` on ${Math.ceil(pages.length / per)} ${Math.ceil(pages.length / per) === 1 ? "sheet" : "sheets"}` : ""}
          </button>
        </div>
      }
    >
      <div className="print-layout">
        <PrintPreview pages={(pages.length ? pages : [current + 1]).slice(0, per)} per={per} mark={mark} />
        <div className="print-options">
          <div className="field-label">Pages</div>
          <div className="segmented three" role="radiogroup" aria-label="Pages to print">
            {(
              [
                ["all", `All ${count}`],
                ["current", `Page ${current + 1}`],
                ["range", "Choose"],
              ] as const
            ).map(([w, label]) => (
              <button type="button" key={w} role="radio" aria-checked={which === w} className={which === w ? "selected" : ""} onClick={() => setWhich(w)}>
                {label}
              </button>
            ))}
          </div>
          {which === "range" && (
            <input
              className="text-box print-range"
              value={range}
              autoFocus
              placeholder="e.g. 1-3, 5"
              aria-label="Pages to print"
              onChange={(e) => setRange(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void print()}
            />
          )}
          {error && which === "range" && range.trim() !== "" && <p className="dialog-hint attention">{error}</p>}

          <div className="field-label settings-gap">Pages on each sheet of paper</div>
          <div className="segmented three" role="radiogroup" aria-label="Pages on each sheet">
            {PER_SHEET.map((n) => (
              <button type="button" key={n} role="radio" aria-checked={per === n} className={per === n ? "selected" : ""} onClick={() => setPer(n)}>
                {n === 1 ? "1 (as it is)" : `${n} smaller`}
              </button>
            ))}
          </div>

          <div className="field-label settings-gap">Watermark (printed across every page)</div>
          <label className="check-row">
            <input type="checkbox" checked={mark.uncontrolled} onChange={(e) => setMark({ ...mark, uncontrolled: e.target.checked })} />
            <span>
              <strong>Uncontrolled Document</strong>
            </span>
          </label>
          <label className="field">
            <span>Text</span>
            <input
              className="text-box"
              value={mark.text}
              placeholder="e.g. Work Order W245354 (leave empty for none)"
              aria-label="Text"
              maxLength={60}
              onChange={(e) => setMark({ ...mark, text: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && void print()}
            />
          </label>
          <p className="dialog-hint">
            {hasMark(mark)
              ? "The watermark is only on the printed pages. Your PDF itself isn't changed."
              : "No watermark: the pages print as they are."}
          </p>
        </div>
      </div>
    </Modal>
  );
}

/** A small picture of a page as it will print, watermark and all. */
function PrintPreview({ pages, per, mark }: { pages: number[]; per: PerSheet; mark: PrintMark }) {
  const page = pages[0];
  const key = pages.join(",");
  const pdf = useStore((s) => s.pdf);
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pdf) return;
    let stopped = false;
    const timer = setTimeout(async () => {
      try {
        const [w, h] = pdf.sizes[page - 1];
        // About 260 pixels wide, sharp on high-resolution screens.
        const sheetW = per === 2 ? h : w;
        const dpi = ((260 * (window.devicePixelRatio || 1)) / sheetW) * 72;
        const { canvas } = await sheetWithMarks(pdf, key.split(",").map(Number), per, mark, dpi);
        if (!stopped) holder.current?.replaceChildren(canvas);
      } catch {
        // No preview; printing still works.
      }
    }, 120);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [pdf, page, key, per, mark]);
  return (
    <figure className="print-preview">
      <div className="print-preview-page" ref={holder} />
      <figcaption className="muted small">{per === 1 ? `Page ${page}, as it will print` : "The first sheet, as it will print"}</figcaption>
    </figure>
  );
}

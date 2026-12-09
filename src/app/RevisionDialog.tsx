/**
 * The "Revision table" window: fill in a drawing's revisions (rev, date, what
 * changed, by, checked) once, then put the table on a page, or on every page at
 * the same spot. It goes on as a picture, like a stamp, so it can be moved,
 * resized or taken off later. The table is remembered on this computer.
 */
import { useMemo, useState } from "react";

import { cleanTable, MOST_ROWS, newRow, REVISION_COLUMNS, TABLE_WIDTHS, tableLabel, tableLayout, type RevisionKey, type RevisionTable } from "../model/revisions";
import { isStampSpot, STAMP_SPOTS, type StampSpot } from "../model/stamps";
import { useStore } from "../model/store";
import { stampEveryPage as stampPages } from "../pdf/additions";
import { LockedPdf } from "../pdf/watermark";
import { placePicture } from "./addActions";
import { applyChange } from "./editing";
import { Modal } from "./Modal";

const KEY = "jurapdf.revisions";
const SPOT = "jurapdf.revisionSpot";
/** Pixels per point the table is drawn at: sharp when printed. */
const SHARP = 4;
const FONT = "Helvetica, Arial, sans-serif";

function recall<T>(key: string, clean: (raw: unknown) => T): T {
  try {
    return clean(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return clean(null);
  }
}

function remember(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not remembered; it still works now.
  }
}

/** The table drawn as a picture: white, with black lines and words, `SHARP` pixels to the point. */
export function drawTable(t: RevisionTable): { bytes: Uint8Array; url: string; width: number; height: number } | null {
  const at = tableLayout(t);
  const c = document.createElement("canvas");
  c.width = Math.ceil(at.width * SHARP);
  c.height = Math.ceil(at.height * SHARP);
  const g = c.getContext("2d");
  if (!g) return null;
  g.scale(SHARP, SHARP);
  g.fillStyle = "#fff";
  g.fillRect(0, 0, at.width, at.height);
  g.textBaseline = "middle";
  for (const cell of at.cells) {
    if (cell.header) {
      g.fillStyle = "#e6e6e6";
      g.fillRect(cell.x, cell.y, cell.width, cell.height);
    }
    g.fillStyle = "#000";
    g.font = `${cell.header ? "bold " : ""}${at.size}px ${FONT}`;
    const room = cell.width - at.size * 0.6;
    let text = cell.text;
    while (text && g.measureText(text).width > room) text = text.slice(0, -1);
    if (text !== cell.text) text = `${text.slice(0, -1)}…`;
    g.save();
    g.beginPath();
    g.rect(cell.x, cell.y, cell.width, cell.height);
    g.clip();
    g.fillText(text, cell.x + at.size * 0.3, cell.y + cell.height / 2 + at.size * 0.05);
    g.restore();
  }
  g.strokeStyle = "#000";
  g.lineWidth = 0.5;
  for (const cell of at.cells) g.strokeRect(cell.x, cell.y, cell.width, cell.height);
  g.lineWidth = 1;
  g.strokeRect(0.5, 0.5, at.width - 1, at.height - 1);
  const data = c.toDataURL("image/png");
  const bytes = Uint8Array.from(atob(data.split(",")[1]), (ch) => ch.charCodeAt(0));
  return { bytes, url: data, width: at.width, height: at.height };
}

export function RevisionDialog() {
  const close = () => useStore.getState().openDialog(null);
  const count = useStore((st) => st.pdf?.sizes.length ?? 0);
  const [t, setT] = useState<RevisionTable>(() => recall(KEY, cleanTable));
  const [spot, setSpot] = useState<StampSpot>(() => recall(SPOT, (v) => (isStampSpot(v) ? v : "bottom-right")));
  const [busy, setBusy] = useState(false);
  const drawn = useMemo(() => drawTable(t), [t]);
  const keep = (next: RevisionTable) => {
    setT(next);
    remember(KEY, next);
  };
  const setCell = (row: number, key: RevisionKey, value: string) => keep({ ...t, rows: t.rows.map((r, i) => (i === row ? { ...r, [key]: value } : r)) });

  const onEveryPage = async () => {
    const pdf = useStore.getState().pdf;
    if (!drawn || !pdf) return;
    remember(SPOT, spot);
    setBusy(true);
    try {
      const bytes = await stampPages(pdf.bytes, { bytes: drawn.bytes, type: "png", name: "Revision table" }, drawn.width, drawn.height, spot, tableLabel(t));
      if (useStore.getState().pdf === pdf) {
        await applyChange(bytes, `add the ${tableLabel(t)} to ${pdf.sizes.length === 1 ? "the page" : `all ${pdf.sizes.length} pages`}`);
        close();
      }
    } catch (e) {
      useStore.getState().showToast(e instanceof LockedPdf ? e.message : `Couldn't add the table: ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const onOnePage = async () => {
    if (!drawn) return;
    close();
    await placePicture(
      { bytes: drawn.bytes, type: "png", name: "Revision table", url: drawn.url, stamp: tableLabel(t), pixelsWide: drawn.width / 0.75, pixelsHigh: drawn.height / 0.75 },
      "Click on a page where the revision table should go. Esc stops.",
    );
  };

  const rows = t.rows.map((r, i) => ({ r, i }));
  const shown = t.newestOnTop ? [...rows].reverse() : rows;

  return (
    <Modal
      title="Revision table"
      onClose={close}
      width={720}
      footer={
        <div className="modal-actions">
          <button type="button" className="text-button" onClick={close} disabled={busy}>
            Cancel
          </button>
          <span className="spacer" />
          <select value={spot} onChange={(e) => setSpot(e.target.value as StampSpot)} aria-label="Where on every page" disabled={busy} title="Where the table goes on every page">
            {STAMP_SPOTS.map((p) => (
              <option key={p.spot} value={p.spot}>
                {p.name}
              </option>
            ))}
          </select>
          <button type="button" className="text-button" disabled={!drawn || busy || !count} onClick={() => void onEveryPage()} title="Put the table on every page, at the spot chosen beside this button (one Undo takes them all off)">
            {busy ? "Adding…" : count === 1 ? "Put it on the page" : "Put it on every page"}
          </button>
          <button type="button" className="primary-button" disabled={!drawn || busy} onClick={() => void onOnePage()}>
            Put it on a page
          </button>
        </div>
      }
    >
      <p className="dialog-hint">Fill in the drawing's revisions. The table is remembered on this computer, so next time just add the new revision.</p>
      <table className="revision-grid">
        <thead>
          <tr>
            {REVISION_COLUMNS.map((c) => (
              <th key={c.key}>{c.name.charAt(0) + c.name.slice(1).toLowerCase()}</th>
            ))}
            <th aria-label="Take off" />
          </tr>
        </thead>
        <tbody>
          {shown.map(({ r, i }) => (
            <tr key={i}>
              {REVISION_COLUMNS.map((c) => (
                <td key={c.key} className={`col-${c.key}`}>
                  <input value={r[c.key]} aria-label={`${c.name.toLowerCase()} for row ${i + 1}`} onChange={(e) => setCell(i, c.key, e.target.value)} disabled={busy} />
                </td>
              ))}
              <td>
                <button type="button" className="icon-button small" aria-label={`Take off revision ${r.rev || i + 1}`} disabled={busy || t.rows.length === 1} onClick={() => keep({ ...t, rows: t.rows.filter((_, k) => k !== i) })}>
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="revision-options">
        <button type="button" className="text-button" disabled={busy || t.rows.length >= MOST_ROWS} onClick={() => keep({ ...t, rows: [...t.rows, newRow(t.rows, new Date())] })}>
          Add the next revision
        </button>
        <label className="check-row">
          <input type="checkbox" checked={t.newestOnTop} onChange={(e) => keep({ ...t, newestOnTop: e.target.checked })} disabled={busy} />
          <span>Newest at the top</span>
        </label>
        <label className="field inline">
          <span>Size</span>
          <select value={t.width} onChange={(e) => keep({ ...t, width: Number(e.target.value) })} aria-label="Size" disabled={busy}>
            {TABLE_WIDTHS.map((w) => (
              <option key={w.width} value={w.width}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {drawn && (
        <div className="revision-preview">
          <img src={drawn.url} alt="How the table will look" style={{ width: Math.min(640, drawn.width * 1.6) }} />
        </div>
      )}
    </Modal>
  );
}

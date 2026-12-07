/**
 * The "Change form boxes" window: every form box added in JuraPDF, with tick
 * boxes to pick several, and changes for all the picked ones at once (line
 * up, same size, space out, required, letter size, delete). Each change is
 * one step in Undo; the window stays open for the next.
 */
import { useEffect, useState } from "react";

import { FIELD_NAMES } from "../model/additions";
import { changedBoxes, formBoxesIn, formChangeLabel, LETTER_SIZES, takesSize, type FormBoxChange, type FormBoxRef } from "../model/formBoxes";
import { useStore } from "../model/store";
import { changeItems } from "../pdf/additions";
import { keptIn } from "../pdf/items";
import { applyChange } from "./editing";
import { Modal } from "./Modal";

const keyOf = (b: FormBoxRef) => `${b.page}:${b.id}`;

export function FormBoxesDialog() {
  const close = () => useStore.getState().openDialog(null);
  const pdf = useStore((s) => s.pdf);
  const [boxes, setBoxes] = useState<FormBoxRef[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!pdf) return;
    let stopped = false;
    void keptIn(pdf.bytes).then((kept) => {
      if (stopped) return;
      const found = formBoxesIn(kept);
      setBoxes(found);
      // Boxes keep their ids through changes, so what's picked stays picked.
      setPicked((was) => new Set(found.map(keyOf).filter((k) => was.has(k))));
    });
    return () => {
      stopped = true;
    };
  }, [pdf]);

  if (!pdf) return null;
  const chosen = (boxes ?? []).filter((b) => picked.has(keyOf(b)));
  const onPages = new Set(chosen.map((b) => b.page));
  const morePerPage = [...onPages].some((p) => chosen.filter((b) => b.page === p).length > 1);
  const spreadable = [...onPages].some((p) => chosen.filter((b) => b.page === p).length > 2);
  const sized = chosen.filter((b) => takesSize(b.item));

  const run = async (change: FormBoxChange) => {
    const changes = changedBoxes(chosen, change, pdf.sizes);
    if (!changes.length) {
      useStore.getState().showToast("Nothing to change: the picked form boxes are already like that.", "info");
      return;
    }
    setBusy(true);
    try {
      const bytes = await changeItems(pdf.bytes, changes);
      if (useStore.getState().pdf !== pdf) return;
      await applyChange(bytes, formChangeLabel(change, changes.length));
      if (change.kind === "delete") setPicked(new Set());
    } catch (e) {
      useStore.getState().showToast(`Couldn't change the form boxes: ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const toggle = (k: string) => {
    const next = new Set(picked);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    setPicked(next);
  };
  const off = busy || !chosen.length;

  return (
    <Modal
      title="Change form boxes"
      onClose={() => !busy && close()}
      width={600}
      footer={
        <div className="modal-actions">
          <button type="button" className="primary-button" onClick={close} disabled={busy}>
            Done
          </button>
        </div>
      }
    >
      {boxes && !boxes.length ? (
        <p className="dialog-hint">There are no form boxes added in JuraPDF to change. Add some with “Add a form box” (key F). Boxes made in other programs can be filled in but not changed here.</p>
      ) : (
        <>
          <p className="dialog-hint">
            Tick the form boxes to change, then pick what to do with them all. Lining up and sizing go by the first one ticked on each page. Each change is one step in Undo.
          </p>
          <div className="form-boxes-picker">
            <div className="form-boxes-pick-all">
              <button type="button" className="text-button" onClick={() => setPicked(new Set((boxes ?? []).map(keyOf)))} disabled={busy || !boxes}>
                Tick all
              </button>
              <button type="button" className="text-button" onClick={() => setPicked(new Set((boxes ?? []).filter((b) => b.page === useStore.getState().currentPage).map(keyOf)))} disabled={busy || !boxes}>
                Tick all on this page
              </button>
              <button type="button" className="text-button" onClick={() => setPicked(new Set())} disabled={busy || !picked.size}>
                Untick all
              </button>
              <span className="form-boxes-count">{chosen.length ? `${chosen.length} ticked` : ""}</span>
            </div>
            <ul className="form-boxes-list" aria-label="Form boxes">
              {(boxes ?? []).map((b) => (
                <li key={keyOf(b)}>
                  <label>
                    <input type="checkbox" checked={picked.has(keyOf(b))} onChange={() => toggle(keyOf(b))} disabled={busy} />
                    <span className="form-box-name">{b.item.field === "round" ? `${b.item.name} — ${b.item.option ?? ""}` : b.item.name}</span>
                    <span className="form-box-kind">
                      {FIELD_NAMES[b.item.field]}
                      {b.item.required ? ", required" : ""}
                    </span>
                  </label>
                  <button type="button" className="text-button" onClick={() => useStore.getState().goToPage(b.page)} title="Go to this page">
                    Page {b.page + 1}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="form-boxes-actions">
            <div className="form-boxes-row">
              <span>Line up</span>
              {(
                [
                  ["left", "Left edges"],
                  ["centre", "Middles across"],
                  ["right", "Right edges"],
                  ["top", "Tops"],
                  ["middle", "Middles down"],
                  ["bottom", "Bottoms"],
                ] as const
              ).map(([edge, label]) => (
                <button type="button" key={edge} className="text-button compact" disabled={off || !morePerPage} onClick={() => void run({ kind: "lineUp", edge })}>
                  {label}
                </button>
              ))}
            </div>
            <div className="form-boxes-row">
              <span>Same size</span>
              <button type="button" className="text-button compact" disabled={off || !morePerPage} onClick={() => void run({ kind: "sameSize", which: "width" })}>
                Width
              </button>
              <button type="button" className="text-button compact" disabled={off || !morePerPage} onClick={() => void run({ kind: "sameSize", which: "height" })}>
                Height
              </button>
              <button type="button" className="text-button compact" disabled={off || !morePerPage} onClick={() => void run({ kind: "sameSize", which: "both" })}>
                Both
              </button>
              <span>Space out evenly</span>
              <button type="button" className="text-button compact" disabled={off || !spreadable} onClick={() => void run({ kind: "spread", way: "across" })} title="Equal gaps from left to right (tick 3 or more on a page)">
                Across
              </button>
              <button type="button" className="text-button compact" disabled={off || !spreadable} onClick={() => void run({ kind: "spread", way: "down" })} title="Equal gaps from top to bottom (tick 3 or more on a page)">
                Down
              </button>
            </div>
            <div className="form-boxes-row">
              <span>Must be filled in</span>
              <button type="button" className="text-button compact" disabled={off} onClick={() => void run({ kind: "required", on: true })}>
                Required
              </button>
              <button type="button" className="text-button compact" disabled={off} onClick={() => void run({ kind: "required", on: false })}>
                Not required
              </button>
              <label className="form-boxes-size">
                <span>Letter size</span>
                <select
                  className="text-box"
                  value=""
                  disabled={busy || !sized.length}
                  onChange={(e) => e.target.value !== "" && void run({ kind: "size", size: Number(e.target.value) })}
                  aria-label="Letter size"
                  title={sized.length ? "Letter size for the ticked boxes that hold words" : "Tick boxes that hold words (text, date or list boxes) to set their letter size"}
                >
                  <option value="">Choose…</option>
                  {LETTER_SIZES.map((n) => (
                    <option key={n} value={n}>
                      {n ? `${n} pt` : "Fit the box"}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="form-boxes-row">
              <button type="button" className="text-button compact danger" disabled={off} onClick={() => void run({ kind: "delete" })}>
                Delete the ticked boxes
              </button>
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}

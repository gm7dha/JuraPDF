/**
 * The "Fronts and backs together" window: double-sided pages scanned one side
 * at a time (all the fronts, then the pile turned over for the backs) put
 * back in reading order, each back after its front.
 */
import { useState } from "react";

import { frontsAndBacks, orderPreview } from "../model/pages";
import { useStore } from "../model/store";
import { Modal } from "./Modal";
import { joinFrontsAndBacks } from "./pageActions";

export function ScanOrderDialog() {
  const close = () => useStore.getState().openDialog(null);
  const count = useStore((s) => s.pdf?.sizes.length ?? 0);
  const [reversed, setReversed] = useState(true);
  const [busy, setBusy] = useState(false);
  const fronts = Math.ceil(count / 2);

  const go = async () => {
    setBusy(true);
    await joinFrontsAndBacks(reversed);
    setBusy(false);
    close();
  };

  return (
    <Modal
      title="Fronts and backs together"
      onClose={() => !busy && close()}
      width={500}
      footer={
        <div className="modal-actions">
          <button type="button" className="text-button" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="primary-button" onClick={() => void go()} disabled={busy || count < 2}>
            {busy ? "Working…" : "Put in order"}
          </button>
        </div>
      }
    >
      <p className="dialog-hint">
        For double-sided pages scanned one side at a time: all the fronts first, then the pile turned over for the backs. Each back is put just after its front.
      </p>
      <p className="dialog-hint">
        Here, pages 1{fronts > 1 ? `–${fronts}` : ""} are taken as the fronts and pages {fronts + 1}
        {count > fronts + 1 ? `–${count}` : ""} as the backs.
      </p>
      <div className="field-label">The backs were scanned</div>
      <div className="segmented two" role="radiogroup" aria-label="The backs were scanned">
        {(
          [
            [true, "Last page first"],
            [false, "First page first"],
          ] as const
        ).map(([r, label]) => (
          <button
            type="button"
            key={label}
            role="radio"
            aria-checked={reversed === r}
            className={reversed === r ? "selected" : ""}
            onClick={() => setReversed(r)}
            disabled={busy}
            title={r ? "The usual way: the pile was turned over, so the last back came out first" : "The backs are in the same order as the fronts"}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="dialog-hint scan-order-preview" aria-live="polite">
        New order: pages {orderPreview(frontsAndBacks(count, reversed))}
      </p>
    </Modal>
  );
}

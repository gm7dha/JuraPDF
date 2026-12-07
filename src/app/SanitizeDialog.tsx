/**
 * The "Remove hidden information" window: what the PDF carries besides its
 * pages (details, notes, attached files, form answers, scripts, bookmarks),
 * with a tick for each kind to take out before sending it to someone.
 */
import { useEffect, useState } from "react";

import { countLabel, HIDDEN_KINDS, removedLabel, type HiddenCounts, type HiddenKind } from "../model/sanitize";
import { useStore } from "../model/store";
import { hiddenIn, removeHidden } from "../pdf/sanitize";
import { LockedPdf } from "../pdf/watermark";
import { applyChange } from "./editing";
import { Modal } from "./Modal";

export function SanitizeDialog() {
  const close = () => useStore.getState().openDialog(null);
  const pdf = useStore((s) => s.pdf);
  const [found, setFound] = useState<HiddenCounts | null>(null);
  const [picked, setPicked] = useState<Set<HiddenKind>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!pdf) return;
    let stopped = false;
    void hiddenIn(pdf.bytes).then((f) => {
      if (stopped) return;
      setFound(f);
      // Everything found is ticked, except bookmarks and form answers, which are usually wanted.
      setPicked(new Set(HIDDEN_KINDS.filter((k) => f[k.kind] > 0 && k.kind !== "bookmarks" && k.kind !== "formAnswers").map((k) => k.kind)));
    });
    return () => {
      stopped = true;
    };
  }, [pdf]);

  if (!pdf) return null;
  const go = async () => {
    setBusy(true);
    try {
      const kinds = [...picked];
      const bytes = await removeHidden(pdf.bytes, kinds);
      if (useStore.getState().pdf !== pdf) return;
      await applyChange(bytes, removedLabel(kinds));
      const s = useStore.getState();
      s.showToast(kinds.length ? "Removed. Save the PDF to keep it this way." : "Tidied away leftovers.");
      close();
    } catch (e) {
      useStore.getState().showToast(e instanceof LockedPdf ? e.message : `Couldn't remove it: ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setBusy(false);
    }
  };
  const nothing = !!found && HIDDEN_KINDS.every((k) => !found[k.kind]);

  return (
    <Modal
      title="Remove hidden information"
      onClose={() => !busy && close()}
      width={540}
      footer={
        <div className="modal-actions">
          <button type="button" className="text-button" onClick={close} disabled={busy}>
            {nothing ? "Close" : "Cancel"}
          </button>
          {!nothing && (
            <button type="button" className="primary-button" onClick={() => void go()} disabled={busy || !found || !picked.size}>
              {busy ? "Removing…" : "Remove"}
            </button>
          )}
        </div>
      }
    >
      <p className="dialog-hint">Before you send a PDF to someone, take out what it carries that doesn't show on its pages. Undo puts it back until you save.</p>
      {!found ? (
        <p className="dialog-hint">Looking through the PDF…</p>
      ) : nothing ? (
        <p className="dialog-hint">This PDF carries nothing hidden: no details, notes, attached files, form answers, scripts or bookmarks.</p>
      ) : (
        <ul className="hidden-list">
          {HIDDEN_KINDS.map(({ kind, name, hint }) => {
            const n = found[kind];
            return (
              <li key={kind} className={n ? "" : "muted"}>
                <label>
                  <input
                    type="checkbox"
                    checked={picked.has(kind)}
                    disabled={!n || busy}
                    onChange={(e) => {
                      const next = new Set(picked);
                      if (e.target.checked) next.add(kind);
                      else next.delete(kind);
                      setPicked(next);
                    }}
                  />
                  <span className="hidden-name">
                    {name}
                    <span className="hidden-count">{n ? countLabel(kind, n) : "none"}</span>
                  </span>
                </label>
                <span className="hidden-hint muted">{hint}</span>
              </li>
            );
          })}
        </ul>
      )}
      {!!found?.covered && (
        <p className="dialog-hint warning-text">
          {found.covered === 1 ? "1 place where words were changed still has" : `${found.covered} places where words were changed still have`} the old words underneath,
          out of sight. To take words out for good, use <strong>Black out</strong> on them.
        </p>
      )}
    </Modal>
  );
}

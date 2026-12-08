/**
 * The "Lock with a password" window: save a copy of the PDF that needs a
 * password to open, and that readers may print, copy from or change only as
 * chosen. The PDF open here isn't changed.
 */
import { useState } from "react";

import { allowedText, DEFAULT_LOCK, lockedName, passwordProblem, type LockChoice } from "../model/lock";
import { useStore } from "../model/store";
import { lockPdf } from "../pdf/lock";
import { LockedPdf } from "../pdf/watermark";
import { writePdf } from "./fileActions";
import { Modal } from "./Modal";

export function LockDialog() {
  const close = () => useStore.getState().openDialog(null);
  const pdf = useStore((s) => s.pdf);
  const [c, setC] = useState<LockChoice>(DEFAULT_LOCK);
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  if (!pdf) return null;
  const problem = passwordProblem(c.password, again);
  const set = (p: Partial<LockChoice>) => setC({ ...c, ...p });

  const go = async () => {
    setTried(true);
    if (problem) return;
    setBusy(true);
    try {
      const bytes = await lockPdf(pdf.bytes, c);
      const saved = await writePdf(bytes, lockedName(pdf.fileName));
      if (saved) {
        useStore.getState().showToast(`Saved a locked copy as ${saved.name}${saved.downloaded ? " in your Downloads folder" : ""}. It needs the password to open. The PDF open here is unchanged.`, "success");
        close();
      }
    } catch (e) {
      useStore.getState().showToast(e instanceof LockedPdf ? "This PDF already has a password or protection, so it can't be locked again here." : `Couldn't lock the PDF: ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Lock with a password"
      onClose={() => !busy && close()}
      width={480}
      footer={
        <div className="modal-actions">
          <span className="spacer" />
          <button type="button" className="text-button" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="primary-button" onClick={() => void go()} disabled={busy}>
            {busy ? "Locking…" : "Save a locked copy"}
          </button>
        </div>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void go();
        }}
      >
        <p className="dialog-hint">
          Saves a copy that asks for the password before it opens, in Acrobat, Preview, browsers and other readers. Its pages, words and details are scrambled without it.
          The PDF open here stays as it is.
        </p>
        <label className="field">
          <span>Password</span>
          <input className="text-box" type={show ? "text" : "password"} value={c.password} autoComplete="new-password" aria-label="Password" onChange={(e) => set({ password: e.target.value })} autoFocus />
        </label>
        <label className="field">
          <span>Type it again</span>
          <input className="text-box" type={show ? "text" : "password"} value={again} autoComplete="new-password" aria-label="Password again" onChange={(e) => setAgain(e.target.value)} />
        </label>
        <label className="check-row">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
          Show the password
        </label>
        <div className="field-label">Once it's open, people may</div>
        <label className="check-row">
          <input type="checkbox" checked={c.print} onChange={(e) => set({ print: e.target.checked })} />
          Print it
        </label>
        <label className="check-row">
          <input type="checkbox" checked={c.copy} onChange={(e) => set({ copy: e.target.checked })} />
          Copy its words
        </label>
        <label className="check-row">
          <input type="checkbox" checked={c.change} onChange={(e) => set({ change: e.target.checked })} />
          Change it (pages, notes, form boxes)
        </label>
        <p className="dialog-hint">
          The copy {allowedText(c)}. Keep the password safe: nobody, JuraPDF included, can open the copy without it. Keep this PDF too, to change it later.
        </p>
        {tried && problem && (
          <p className="dialog-hint error-text" role="alert">
            {problem}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

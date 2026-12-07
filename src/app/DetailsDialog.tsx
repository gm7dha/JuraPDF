/** The "PDF details" window: its title, author, subject and keywords to change, and facts about the file. */
import { useEffect, useState } from "react";

import { cleanDetails, DETAIL_FIELDS, detailDate, MOST_DETAIL, pdfVersionOf, sameDetails, type EditableDetails, type PdfDetails } from "../model/details";
import { paperName, sizeLabel } from "../model/pdfFile";
import { useStore } from "../model/store";
import { readDetails, writeDetails } from "../pdf/details";
import { LockedPdf } from "../pdf/watermark";
import { applyChange } from "./editing";
import { Modal } from "./Modal";

export function DetailsDialog() {
  const close = () => useStore.getState().openDialog(null);
  const pdf = useStore((s) => s.pdf);
  const [read, setRead] = useState<PdfDetails | null>(null);
  const [typed, setTyped] = useState<EditableDetails>({ title: "", author: "", subject: "", keywords: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!pdf) return;
    let stopped = false;
    void readDetails(pdf.bytes).then((d) => {
      if (stopped) return;
      setRead(d);
      setTyped({ title: d.title, author: d.author, subject: d.subject, keywords: d.keywords });
    });
    return () => {
      stopped = true;
    };
  }, [pdf]);

  if (!pdf) return null;
  const changed = !!read && !sameDetails(read, typed);
  const save = async () => {
    if (!changed) {
      close();
      return;
    }
    setBusy(true);
    try {
      const bytes = await writeDetails(pdf.bytes, cleanDetails(typed));
      if (useStore.getState().pdf !== pdf) return;
      await applyChange(bytes, "change the PDF's details");
      close();
    } catch (e) {
      useStore.getState().showToast(e instanceof LockedPdf ? e.message : `Couldn't change the details: ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const sizes = new Set(pdf.sizes.map(([w, h]) => paperName(w, h)));
  const facts: [string, string][] = [
    ["File", pdf.fileName],
    ["Size", sizeLabel(pdf.bytes.length)],
    ["Pages", `${pdf.sizes.length}${sizes.size === 1 ? `, ${[...sizes][0]}` : ", of different sizes"}`],
    ["Made in", read?.creator ?? ""],
    ["Written by", read?.producer ?? ""],
    ["Made on", detailDate(read?.created ?? null)],
    ["Last changed", detailDate(read?.modified ?? null)],
    ["PDF version", pdfVersionOf(pdf.bytes)],
  ];

  return (
    <Modal
      title="PDF details"
      onClose={() => !busy && close()}
      width={520}
      footer={
        <div className="modal-actions">
          <button type="button" className="text-button" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="primary-button" onClick={() => void save()} disabled={busy || !read}>
            {changed ? "Save details" : "Done"}
          </button>
        </div>
      }
    >
      <form
        className="details-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {DETAIL_FIELDS.map(({ key, label, hint }) => (
          <label className="field" key={key}>
            <span>{label}</span>
            <input
              className="text-box"
              value={typed[key]}
              maxLength={MOST_DETAIL}
              placeholder={hint}
              disabled={!read || busy}
              onChange={(e) => setTyped({ ...typed, [key]: e.target.value })}
              aria-label={label}
            />
          </label>
        ))}
        <button type="submit" hidden />
      </form>
      <dl className="details-facts">
        {facts
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
      </dl>
      <p className="dialog-hint">The details are saved inside the PDF, and other readers show them under Properties or Info. Undo puts them back.</p>
    </Modal>
  );
}

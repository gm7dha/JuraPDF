/** The Files tab of the side panel: the files attached to the PDF, each to save or take off, and a button to attach more. */
import { useEffect, useState, type DragEvent, type ReactNode } from "react";

import {
  attachmentsCount,
  kindOf,
  type Attachment,
} from "../model/attachments";
import { sizeLabel } from "../model/pdfFile";
import { useStore } from "../model/store";
import {
  attachFiles,
  attachmentsIn,
  removeAttached,
  saveAttachment,
} from "./attachmentActions";
import { Icons } from "./icons";

export function AttachmentsList() {
  const bytes = useStore((s) => s.pdf?.bytes);
  const [files, setFiles] = useState<Attachment[] | null>(null);

  useEffect(() => {
    if (!bytes) return;
    let stopped = false;
    void attachmentsIn(bytes).then((all) => {
      if (!stopped) setFiles(all);
    });
    return () => {
      stopped = true;
    };
  }, [bytes]);

  const attach = (
    <button
      type="button"
      className="text-button"
      onClick={() => void attachFiles()}
    >
      <Icons.Clip size={16} /> Attach a file
    </button>
  );
  if (!files) return <p className="notes-empty">Looking for attached files…</p>;
  if (!files.length)
    return (
      <DropFiles>
        <div className="notes-empty">
          <p>No files are attached to this PDF.</p>
          <p>
            A PDF can carry other files inside it, such as the spreadsheet or
            drawing it was made from. You can also drop files here.
          </p>
          <p>{attach}</p>
        </div>
      </DropFiles>
    );
  return (
    <DropFiles>
      <div className="notes-empty files-head" aria-live="polite">
        <span>{attachmentsCount(files.length)}</span>
        {attach}
      </div>
      <ul className="files-list" aria-label="Attached files">
        {files.map((f) => (
          <li key={f.key}>
            <div className="file-facts">
              <span className="file-name" title={f.name}>
                {f.name}
              </span>
              <span className="note-by">
                {[
                  kindOf(f.name),
                  f.size !== null ? sizeLabel(f.size) : "",
                  f.modified
                    ? f.modified.toLocaleDateString(undefined, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })
                    : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {f.description && (
                <span className="note-by">{f.description}</span>
              )}
            </div>
            <button
              type="button"
              className="icon-button small"
              onClick={() => void saveAttachment(f)}
              aria-label={`Save ${f.name}`}
              title="Save it on this computer"
            >
              <Icons.Save size={16} />
            </button>
            <button
              type="button"
              className="icon-button small"
              onClick={() => void removeAttached(f)}
              aria-label={`Take off ${f.name}`}
              title="Take it off the PDF (Undo puts it back)"
            >
              <Icons.Bin size={16} />
            </button>
          </li>
        ))}
      </ul>
    </DropFiles>
  );
}

/** Files dropped on the Files tab are attached (not opened in place of the PDF). */
function DropFiles({ children }: { children: ReactNode }) {
  const [over, setOver] = useState(false);
  const has = (e: DragEvent) => [...e.dataTransfer.types].includes("Files");
  return (
    <div
      className={`files-pane${over ? " drop-here" : ""}`}
      onDragOver={(e) => {
        if (!has(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!has(e)) return;
        e.preventDefault();
        setOver(false);
        const files = [...e.dataTransfer.files];
        if (files.length) void attachFiles(files);
      }}
    >
      {children}
    </div>
  );
}

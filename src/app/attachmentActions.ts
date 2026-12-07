/**
 * Files attached to the PDF, in the app: the list for each version (read once
 * per version), saving one to the computer, attaching more, and taking one
 * off (each its own step in Undo). Attached files are only ever saved, never
 * opened inside JuraPDF, so nothing in them can run here.
 */
import { extensionOf, freshName, kindOf, MOST_ATTACHMENT_BYTES, mimeFor, safeFileName, type Attachment } from "../model/attachments";
import { sizeLabel } from "../model/pdfFile";
import { useStore } from "../model/store";
import { addAttachment, attachmentBytes, listAttachments, removeAttachment } from "../pdf/attachments";
import { LockedPdf } from "../pdf/watermark";
import { applyChange } from "./editing";
import { pickAnyFiles, writeFile } from "./fileActions";

const say = (text: string, kind: "info" | "error" | "success" = "info") => useStore.getState().showToast(text, kind);

const read = new WeakMap<Uint8Array, Promise<Attachment[]>>();

/** The files attached to this version of the PDF. */
export function attachmentsIn(bytes: Uint8Array): Promise<Attachment[]> {
  let found = read.get(bytes);
  if (!found) {
    found = listAttachments(bytes);
    read.set(bytes, found);
  }
  return found;
}

const problem = (e: unknown, doing: string) => say(e instanceof LockedPdf ? e.message : `Couldn't ${doing}: ${e instanceof Error ? e.message : String(e)}`, "error");

/** Save an attached file to the computer. */
export async function saveAttachment(a: Attachment): Promise<void> {
  const pdf = useStore.getState().pdf;
  if (!pdf) return;
  const bytes = await attachmentBytes(pdf.bytes, a.key);
  if (!bytes) return say(`“${a.name}” couldn't be unpacked from the PDF: it may be damaged.`, "error");
  const name = safeFileName(a.name);
  const ext = extensionOf(name);
  try {
    const saved = await writeFile(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mimeFor(name) }), name, { description: kindOf(name), mime: mimeFor(name), ext: ext || ".bin" });
    if (saved) say(saved.downloaded ? `“${saved.name}” is in your Downloads folder.` : `Saved “${saved.name}”.`, "success");
  } catch (e) {
    problem(e, "save it");
  }
}

let busy = false;

/** Ask for files and attach them all to the PDF (one step in Undo). */
export async function attachFiles(given?: File[]): Promise<void> {
  const pdf = useStore.getState().pdf;
  if (!pdf || busy) return;
  const files = given ?? (await pickAnyFiles());
  if (!files.length) return;
  const big = files.find((f) => f.size > MOST_ATTACHMENT_BYTES);
  if (big) return say(`“${big.name}” is ${sizeLabel(big.size)}: files up to ${sizeLabel(MOST_ATTACHMENT_BYTES)} can be attached.`, "error");
  busy = true;
  try {
    const taken = (await attachmentsIn(pdf.bytes)).map((a) => a.key);
    let bytes: Uint8Array = pdf.bytes;
    const names: string[] = [];
    for (const f of files) {
      const name = freshName(safeFileName(f.name), taken);
      taken.push(name);
      names.push(name);
      bytes = await addAttachment(bytes, { name, bytes: new Uint8Array(await f.arrayBuffer()), modified: new Date(f.lastModified || Date.now()) });
    }
    if (useStore.getState().pdf !== pdf) return;
    await applyChange(bytes as Uint8Array<ArrayBuffer>, names.length === 1 ? `attach “${names[0]}”` : `attach ${names.length} files`);
    useStore.getState().setSidePane("files");
    say(names.length === 1 ? `Attached “${names[0]}”. It's saved inside the PDF when you save.` : `Attached ${names.length} files. They're saved inside the PDF when you save.`, "success");
  } catch (e) {
    problem(e, "attach it");
  } finally {
    busy = false;
  }
}

/** Take an attached file off the PDF (Undo puts it back). */
export async function removeAttached(a: Attachment): Promise<void> {
  const pdf = useStore.getState().pdf;
  if (!pdf || busy) return;
  busy = true;
  try {
    const bytes = await removeAttachment(pdf.bytes, a.key);
    if (useStore.getState().pdf !== pdf) return;
    await applyChange(bytes, `take off “${a.name}”`);
  } catch (e) {
    problem(e, "take it off");
  } finally {
    busy = false;
  }
}

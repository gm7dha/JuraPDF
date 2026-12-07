/** Reading and writing a PDF's details (title, author, subject, keywords). */
import { PDFDict, PDFName } from "pdf-lib";

import { cleanDetails, type EditableDetails, type PdfDetails } from "../model/details";
import { loadForEditing, peekForReading, saveEdited } from "./watermark";

const safe = <T>(read: () => T): T | undefined => {
  try {
    return read();
  } catch {
    return undefined;
  }
};

/** The PDF's details (empty ones as ""). */
export async function readDetails(bytes: Uint8Array): Promise<PdfDetails> {
  const doc = await peekForReading(bytes);
  return {
    title: (doc && safe(() => doc.getTitle())) ?? "",
    author: (doc && safe(() => doc.getAuthor())) ?? "",
    subject: (doc && safe(() => doc.getSubject())) ?? "",
    keywords: (doc && safe(() => doc.getKeywords())) ?? "",
    creator: (doc && safe(() => doc.getCreator())) ?? "",
    producer: (doc && safe(() => doc.getProducer())) ?? "",
    created: (doc && safe(() => doc.getCreationDate())) ?? null,
    modified: (doc && safe(() => doc.getModificationDate())) ?? null,
  };
}

/**
 * The PDF with these details. Empty ones are taken out. A PDF can also carry
 * its details a second way (an XMP "Metadata" stream, which Acrobat reads
 * first), so that's taken out too, or the old title would still show there.
 */
export async function writeDetails(bytes: Uint8Array, given: EditableDetails, now = new Date()): Promise<Uint8Array<ArrayBuffer>> {
  const d = cleanDetails(given);
  const doc = await loadForEditing(bytes);
  const keys: [keyof EditableDetails, string][] = [["title", "Title"], ["author", "Author"], ["subject", "Subject"], ["keywords", "Keywords"]];
  for (const [k, name] of keys) {
    if (d[k]) {
      if (k === "title") doc.setTitle(d.title);
      else if (k === "author") doc.setAuthor(d.author);
      else if (k === "subject") doc.setSubject(d.subject);
      else doc.setKeywords([d.keywords]);
    } else {
      const info = doc.context.lookup(doc.context.trailerInfo.Info);
      if (info instanceof PDFDict) info.delete(PDFName.of(name));
    }
  }
  doc.setModificationDate(now);
  doc.catalog.delete(PDFName.of("Metadata"));
  return saveEdited(doc);
}

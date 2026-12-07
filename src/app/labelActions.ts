/** Page labels in the app: read once per version with pdf.js, shown in the page box and page list. */
import { useEffect, useState } from "react";

import { arePlain } from "../model/pageLabels";
import { useStore } from "../model/store";
import { pageLabelsOf, type PDFDocumentProxy } from "../pdf/pdfjs";

const known = new WeakMap<PDFDocumentProxy, string[] | null>();

/** This version's labels, or null when they're just 1, 2, 3 (or not read yet). */
export async function labelsOf(doc: PDFDocumentProxy): Promise<string[] | null> {
  if (known.has(doc)) return known.get(doc) ?? null;
  const read = await pageLabelsOf(doc);
  const labels = read && read.length === doc.numPages && !arePlain(read) ? read : null;
  known.set(doc, labels);
  return labels;
}

/** The open PDF's page labels (null: plain page numbers). */
export function usePageLabels(): string[] | null {
  const doc = useStore((s) => s.pdf?.doc ?? null);
  const [labels, setLabels] = useState<{ doc: PDFDocumentProxy | null; labels: string[] | null }>({ doc: null, labels: null });
  useEffect(() => {
    if (!doc) return;
    let stopped = false;
    void labelsOf(doc).then((l) => !stopped && setLabels({ doc, labels: l }));
    return () => {
      stopped = true;
    };
  }, [doc]);
  // (Until this version's are read, the last version's are shown if they fit: most changes keep them.)
  return doc && labels.labels?.length === doc.numPages ? labels.labels : null;
}

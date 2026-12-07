/**
 * Files attached to a PDF: the ones in its list of attached files (the
 * catalog's /Names /EmbeddedFiles name tree, which Acrobat's Attachments
 * panel shows). Read, added (replacing one of the same name) and taken off.
 */
import { decodePDFRawStream, PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, PDFString, type PDFDocument, type PDFObject } from "pdf-lib";

import { mimeFor, type Attachment } from "../model/attachments";
import { loadForEditing, peekForReading, saveEdited } from "./watermark";

type Pair = { key: string; spec: PDFObject };

const textOf = (o: PDFObject | undefined): string | null => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : null);

/** Every name and file in the tree (Kids followed, at most a few levels and a few thousand). */
function pairsIn(doc: PDFDocument): Pair[] {
  const names = doc.catalog.lookupMaybe(PDFName.of("Names"), PDFDict);
  const root = names?.lookupMaybe(PDFName.of("EmbeddedFiles"), PDFDict);
  const out: Pair[] = [];
  const walk = (node: PDFDict, depth: number) => {
    if (depth > 8 || out.length > 5000) return;
    const list = node.lookupMaybe(PDFName.of("Names"), PDFArray);
    if (list) {
      for (let i = 0; i + 1 < list.size(); i += 2) {
        const key = textOf(list.lookup(i));
        if (key !== null) out.push({ key, spec: list.get(i + 1) });
      }
    }
    const kids = node.lookupMaybe(PDFName.of("Kids"), PDFArray);
    if (kids) for (let i = 0; i < kids.size(); i++) {
      const kid = kids.lookup(i);
      if (kid instanceof PDFDict) walk(kid, depth + 1);
    }
  };
  if (root) walk(root, 0);
  return out;
}

function specOf(doc: PDFDocument, p: Pair): PDFDict | null {
  const spec = p.spec instanceof PDFRef ? doc.context.lookup(p.spec) : p.spec;
  return spec instanceof PDFDict ? spec : null;
}

function streamOf(doc: PDFDocument, spec: PDFDict): PDFStream | null {
  const ef = spec.lookupMaybe(PDFName.of("EF"), PDFDict);
  const s = ef && (ef.lookup(PDFName.of("UF")) ?? ef.lookup(PDFName.of("F")));
  const stream = s instanceof PDFRef ? doc.context.lookup(s) : s;
  return stream instanceof PDFStream ? stream : null;
}

function dateOf(o: PDFObject | undefined): Date | null {
  const t = textOf(o);
  const m = t && /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/.exec(t);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +(m[2] ?? 1) - 1, +(m[3] ?? 1), +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)));
  return Number.isNaN(d.getTime()) ? null : d;
}

function describe(doc: PDFDocument, p: Pair): Attachment | null {
  const spec = specOf(doc, p);
  if (!spec) return null;
  const name = textOf(spec.lookup(PDFName.of("UF"))) || textOf(spec.lookup(PDFName.of("F"))) || p.key;
  const stream = streamOf(doc, spec);
  const params = stream?.dict.lookupMaybe(PDFName.of("Params"), PDFDict);
  const size = params?.lookup(PDFName.of("Size"));
  return {
    key: p.key,
    name,
    description: textOf(spec.lookup(PDFName.of("Desc"))) ?? "",
    size: size instanceof PDFNumber ? size.asNumber() : stream instanceof PDFRawStream && !stream.dict.has(PDFName.of("Filter")) ? stream.contents.length : null,
    modified: dateOf(params?.lookup(PDFName.of("ModDate"))),
  };
}

/** The files attached to the PDF, as listed (empty if none, or it can't be read). */
export async function listAttachments(bytes: Uint8Array): Promise<Attachment[]> {
  const doc = await peekForReading(bytes);
  if (!doc) return [];
  try {
    return pairsIn(doc)
      .map((p) => describe(doc, p))
      .filter((a): a is Attachment => !!a);
  } catch {
    return [];
  }
}

/** One attached file's bytes, or null if it isn't there or can't be unpacked. */
export async function attachmentBytes(bytes: Uint8Array, key: string): Promise<Uint8Array | null> {
  const doc = await peekForReading(bytes);
  const p = doc && pairsIn(doc).find((q) => q.key === key);
  const spec = p && specOf(doc, p);
  const stream = spec && streamOf(doc, spec);
  if (!stream) return null;
  try {
    if (stream instanceof PDFRawStream) return decodePDFRawStream(stream).decode();
    return stream.getContents();
  } catch {
    return null;
  }
}

/** Write the tree afresh as one sorted list (as readers expect), or take it away when empty. */
function writePairs(doc: PDFDocument, pairs: Pair[]): void {
  let names = doc.catalog.lookupMaybe(PDFName.of("Names"), PDFDict);
  if (!pairs.length) {
    names?.delete(PDFName.of("EmbeddedFiles"));
    if (names && names.keys().length === 0) doc.catalog.delete(PDFName.of("Names"));
    return;
  }
  if (!names) {
    names = doc.context.obj({});
    doc.catalog.set(PDFName.of("Names"), names);
  }
  const sorted = [...pairs].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const list = doc.context.obj([]);
  for (const p of sorted) {
    list.push(PDFHexString.fromText(p.key));
    list.push(p.spec);
  }
  names.set(PDFName.of("EmbeddedFiles"), doc.context.obj({ Names: list }));
}

/** The PDF with this file attached (one already attached with the same name is replaced). */
export async function addAttachment(bytes: Uint8Array, file: { name: string; bytes: Uint8Array; description?: string; modified?: Date }): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await loadForEditing(bytes);
  const when = file.modified ?? new Date();
  const stream = doc.context.flateStream(file.bytes, {
    Type: "EmbeddedFile",
    Subtype: mimeFor(file.name),
    Params: { Size: file.bytes.length, ModDate: PDFString.fromDate(when), CreationDate: PDFString.fromDate(new Date()) },
  });
  const ref = doc.context.register(stream);
  const spec = doc.context.obj({
    Type: "Filespec",
    F: PDFHexString.fromText(file.name),
    UF: PDFHexString.fromText(file.name),
    EF: { F: ref, UF: ref },
    ...(file.description ? { Desc: PDFHexString.fromText(file.description) } : {}),
  });
  const pairs = pairsIn(doc).filter((p) => p.key !== file.name);
  pairs.push({ key: file.name, spec: doc.context.register(spec) });
  writePairs(doc, pairs);
  return saveEdited(doc);
}

/** The PDF without the attached file `key`. */
export async function removeAttachment(bytes: Uint8Array, key: string): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await loadForEditing(bytes);
  const pairs = pairsIn(doc);
  const rest = pairs.filter((p) => p.key !== key);
  if (rest.length === pairs.length) throw new Error("That file isn't attached any more.");
  writePairs(doc, rest);
  return saveEdited(doc);
}

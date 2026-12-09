/**
 * The "Compare drawings" window: a page of this PDF laid over the same page of
 * another (an older revision, say), drawn at one scale. What's on both shows
 * grey, what was taken away red, what was added green. Every page can be
 * checked in one go, and the overlay saved as a PDF. Nothing is changed.
 */
import { useEffect, useRef, useState } from "react";

import { changedPagesText, differs, matchingPage, overlayPixels, overlayScale, overlayText, type OverlayCount } from "../model/overlay";
import { useStore } from "../model/store";
import { picturesPdf } from "../pdf/pages";
import { drawPage, loadPdf, NeedsPassword, type PDFDocumentProxy } from "../pdf/pdfjs";
import { pickPdfFile, writePdf } from "./fileActions";
import { Modal } from "./Modal";

/** The shown picture's largest side, in pixels, at "Fit" and "Close up". */
const FIT_PIXELS = 1400;
const CLOSE_PIXELS = 3200;
/** Pixels per point when checking every page (quick) and when saving (sharp, 150 dpi). */
const CHECK_SCALE = 0.75;
const SAVE_SCALE = 150 / 72;

interface Other {
  name: string;
  doc: PDFDocumentProxy;
}

/** Draw a page at `scale` pixels per point onto a white `w` × `h` canvas, from its top-left corner. */
async function drawn(doc: PDFDocumentProxy, index: number, scale: number, w: number, h: number): Promise<ImageData> {
  const page = await doc.getPage(index + 1);
  const pageCanvas = document.createElement("canvas");
  await drawPage(page, pageCanvas, scale, 1).promise;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser couldn't draw the page.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(pageCanvas, 0, 0);
  return ctx.getImageData(0, 0, w, h);
}

const sizeOf = async (doc: PDFDocumentProxy, index: number): Promise<[number, number]> => {
  const v = (await doc.getPage(index + 1)).getViewport({ scale: 1 });
  return [v.width, v.height];
};

/** This PDF's page `mine` laid over the other's page `theirs`, at `scale` (or fitted into `fit` pixels). */
async function overlay(mineDoc: PDFDocumentProxy, mine: number, theirsDoc: PDFDocumentProxy, theirs: number, how: { scale?: number; fit?: number }, fade: boolean): Promise<{ image: ImageData; count: OverlayCount; size: [number, number]; scale: number }> {
  const a = await sizeOf(theirsDoc, theirs);
  const b = await sizeOf(mineDoc, mine);
  const size: [number, number] = [Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  const scale = how.scale ?? overlayScale(a, b, how.fit!, how.fit!);
  const w = Math.max(1, Math.ceil(size[0] * scale));
  const h = Math.max(1, Math.ceil(size[1] * scale));
  const older = await drawn(theirsDoc, theirs, scale, w, h);
  const newer = await drawn(mineDoc, mine, scale, w, h);
  const image = new ImageData(w, h);
  const count = overlayPixels(older.data, newer.data, image.data, w, h, fade);
  return { image, count, size, scale };
}

const toPng = (image: ImageData) =>
  new Promise<Uint8Array>((resolve, reject) => {
    const c = document.createElement("canvas");
    c.width = image.width;
    c.height = image.height;
    c.getContext("2d")?.putImageData(image, 0, 0);
    c.toBlob((b) => (b ? void b.arrayBuffer().then((x) => resolve(new Uint8Array(x))) : reject(new Error("This browser couldn't make the picture."))), "image/png");
  });

export function OverlayDialog() {
  const pdf = useStore((s) => s.pdf);
  const current = useStore((s) => s.currentPage);
  const close = () => useStore.getState().openDialog(null);
  const say = useStore.getState().showToast;
  const [other, setOther] = useState<Other | null>(null);
  const [mine, setMine] = useState(current);
  const [theirs, setTheirs] = useState(current);
  const [fade, setFade] = useState(false);
  const [closeUp, setCloseUp] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [changed, setChanged] = useState<{ pages: number[]; checked: number } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stop = useRef(false);
  const otherRef = useRef<Other | null>(null);

  // Let the other PDF go when the window closes.
  useEffect(
    () => () => {
      stop.current = true;
      void otherRef.current?.doc.destroy();
    },
    [],
  );

  const choose = async () => {
    let file: File | null;
    try {
      file = await pickPdfFile();
    } catch (e) {
      say(`Couldn't open it: ${e instanceof Error ? e.message : String(e)}`, "error");
      return;
    }
    if (file) await takeFile(file);
  };

  const takeFile = async (file: File) => {
    try {
      const doc = await loadPdf(new Uint8Array(await file.arrayBuffer()));
      void otherRef.current?.doc.destroy();
      otherRef.current = { name: file.name, doc };
      setOther(otherRef.current);
      setTheirs(matchingPage(mine, doc.numPages));
      setChanged(null);
    } catch (e) {
      if (e instanceof NeedsPassword) say(`${file.name} is protected by a password, so it can't be compared. Open it, save a copy without the password, and compare with that.`, "error");
      else say(`Couldn't read ${file.name}: ${e instanceof Error ? e.message : String(e)}`, "error");
    }
  };

  // Draw the overlay whenever the pages or the look change.
  useEffect(() => {
    if (!pdf || !other) return;
    let gone = false;
    void (async () => {
      try {
        const out = await overlay(pdf.doc, mine, other.doc, theirs, { fit: closeUp ? CLOSE_PIXELS : FIT_PIXELS }, fade);
        const c = canvas.current;
        if (gone || !c) return;
        c.width = out.image.width;
        c.height = out.image.height;
        c.getContext("2d")?.putImageData(out.image, 0, 0);
        setText(overlayText(out.count, out.image.width, out.image.height));
      } catch (e) {
        if (!gone) setText(`Couldn't draw the pages: ${e instanceof Error ? e.message : String(e)}`);
      }
    })();
    return () => {
      gone = true;
    };
  }, [pdf, other, mine, theirs, fade, closeUp]);

  if (!pdf) return null;
  const pages = pdf.sizes.length;
  const otherPages = other?.doc.numPages ?? 0;

  const checkAll = async () => {
    if (!other) return;
    stop.current = false;
    const found: number[] = [];
    const count = Math.min(pages, otherPages);
    for (let i = 0; i < count; i++) {
      if (stop.current) break;
      setBusy(`Checking page ${i + 1} of ${count}…`);
      const out = await overlay(pdf.doc, i, other.doc, i, { scale: CHECK_SCALE }, false);
      if (differs(out.count, out.image.width, out.image.height)) found.push(i);
    }
    setBusy(null);
    if (stop.current) return;
    setChanged({ pages: found, checked: count });
    if (found.length) {
      setMine(found[0]);
      setTheirs(found[0]);
    }
  };

  const save = async () => {
    if (!other) return;
    stop.current = false;
    const count = Math.min(pages, otherPages);
    const pictures: { png: Uint8Array; width: number; height: number }[] = [];
    for (let i = 0; i < count; i++) {
      if (stop.current) {
        setBusy(null);
        return;
      }
      setBusy(`Making page ${i + 1} of ${count}…`);
      const out = await overlay(pdf.doc, i, other.doc, i, { scale: SAVE_SCALE }, fade);
      pictures.push({ png: await toPng(out.image), width: out.size[0], height: out.size[1] });
    }
    setBusy("Saving…");
    try {
      const base = pdf.fileName.replace(/\.pdf$/i, "");
      const saved = await writePdf(await picturesPdf(pictures), `${base} compared.pdf`);
      if (saved) say(`Saved the compared pages as ${saved.name}${saved.downloaded ? " in your Downloads folder" : ""}.`, "success");
    } catch (e) {
      say(`Couldn't save them: ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setBusy(null);
    }
  };

  const step = (by: number) => {
    const to = Math.max(0, Math.min(pages - 1, mine + by));
    setMine(to);
    if (other) setTheirs(matchingPage(to, otherPages));
  };

  return (
    <Modal
      title="Compare drawings"
      onClose={() => {
        stop.current = true;
        close();
      }}
      width={960}
      footer={
        <div className="modal-actions">
          {busy ? (
            <>
              <span className="muted" role="status">
                {busy}
              </span>
              <span className="spacer" />
              <button type="button" className="text-button" onClick={() => (stop.current = true)}>
                Stop
              </button>
            </>
          ) : (
            <>
              <button type="button" className="text-button" onClick={() => void checkAll()} disabled={!other} title="Go through every page and list the ones that differ">
                Check every page
              </button>
              <button type="button" className="text-button" onClick={() => void save()} disabled={!other} title="Save every page laid over the other PDF's, in colour, as a new PDF">
                Save as a PDF…
              </button>
              <span className="spacer" />
              <button type="button" className="primary-button" onClick={close}>
                Done
              </button>
            </>
          )}
        </div>
      }
    >
      <p className="dialog-hint">
        Lays this PDF over another one, such as the last revision of a drawing, to show what moved. <span className="overlay-key same">Grey</span> is on both,{" "}
        <span className="overlay-key removed">red</span> was taken away, and <span className="overlay-key added">green</span> was added. Nothing is changed.
      </p>
      <div className="overlay-pickers">
        <div className="field">
          <span>Compare with</span>
          <div className="overlay-file">
            <span className="batch-name">{other ? other.name : "No PDF chosen yet"}</span>
            <button type="button" className="text-button" onClick={() => void choose()} disabled={!!busy}>
              {other ? "Choose another…" : "Choose the other PDF…"}
            </button>
          </div>
        </div>
        <label className="field">
          <span>This PDF's page</span>
          <div className="overlay-step">
            <button type="button" className="icon-button small" aria-label="Page before" onClick={() => step(-1)} disabled={mine === 0 || !!busy}>
              ‹
            </button>
            <input type="number" min={1} max={pages} value={mine + 1} aria-label="This PDF's page" disabled={!!busy} onChange={(e) => setMine(Math.max(0, Math.min(pages - 1, Number(e.target.value) - 1)))} />
            <button type="button" className="icon-button small" aria-label="Page after" onClick={() => step(1)} disabled={mine >= pages - 1 || !!busy}>
              ›
            </button>
          </div>
        </label>
        <label className="field">
          <span>The other PDF's page</span>
          <input type="number" min={1} max={Math.max(1, otherPages)} value={theirs + 1} aria-label="The other PDF's page" disabled={!other || !!busy} onChange={(e) => setTheirs(Math.max(0, Math.min(otherPages - 1, Number(e.target.value) - 1)))} />
        </label>
      </div>
      <div className="overlay-options">
        <label className="check-row">
          <input type="checkbox" checked={fade} onChange={(e) => setFade(e.target.checked)} />
          <span>Fade what's the same</span>
        </label>
        <label className="check-row">
          <input type="checkbox" checked={closeUp} onChange={(e) => setCloseUp(e.target.checked)} />
          <span>Close up (scroll around)</span>
        </label>
        {other && (
          <span className="muted" role="status" aria-label="What differs">
            {text}
          </span>
        )}
      </div>
      {changed && (
        <div className="overlay-changed">
          <span>{changedPagesText(changed.pages, changed.checked)}</span>
          {changed.pages.slice(0, 40).map((p) => (
            <button
              type="button"
              key={p}
              className={`text-button small${p === mine ? " selected" : ""}`}
              onClick={() => {
                setMine(p);
                setTheirs(matchingPage(p, otherPages));
              }}
            >
              {p + 1}
            </button>
          ))}
        </div>
      )}
      <div className={`overlay-view${closeUp ? " close-up" : ""}`}>
        {other ? (
          <canvas ref={canvas} aria-label="The two pages laid over each other" />
        ) : (
          <div
            className="overlay-empty muted"
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const f = e.dataTransfer.files[0];
              if (f) void takeFile(f);
            }}
          >
            Choose the PDF to compare with, or drop it here.
          </div>
        )}
      </div>
    </Modal>
  );
}

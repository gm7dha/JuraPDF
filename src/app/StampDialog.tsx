/**
 * The Stamp window: a ready-made stamp ("APPROVED", "RECEIVED"…) or your own
 * words, in a colour, with a name and the date under them if wanted; then put
 * on a page like a picture (moved and sized there, changeable afterwards).
 */
import { useMemo, useState } from "react";

import {
  cleanMyStamps,
  cleanStamp,
  isMyStamp,
  isStampSpot,
  myStampLabel,
  STAMP_COLOURS,
  STAMP_MOST,
  STAMP_SPOTS,
  STAMPS,
  stampLines,
  stampPlacingSize,
  withMyStamp,
  type StampSettings,
  type StampSpot,
} from "../model/stamps";
import { dataUrlBytes } from "../model/signature";
import { useStore } from "../model/store";
import { stampEveryPage as stampPages } from "../pdf/additions";
import { LockedPdf } from "../pdf/watermark";
import { placePicture } from "./addActions";
import { applyChange } from "./editing";
import { Modal } from "./Modal";

const KEY = "jurapdf.stamp";
const MINE = "jurapdf.myStamps";
const SPOT = "jurapdf.stampSpot";

function remember(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not remembered; it still works now.
  }
}

function recall<T>(key: string, clean: (raw: unknown) => T): T {
  try {
    return clean(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return clean(null);
  }
}
const FONT = 'bold {size}px "Helvetica Neue", Helvetica, Arial, sans-serif';

function readSettings(): StampSettings {
  try {
    return cleanStamp(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return cleanStamp(null);
  }
}

/** The stamp drawn as a picture with a see-through background (a PNG data link and its size), large enough to print sharply. */
export function drawStamp(s: StampSettings, now = new Date()): { png: string; width: number; height: number } | null {
  const { main, sub } = stampLines(s, now);
  if (!main) return null;
  const big = 96;
  const small = 40;
  const pad = 34;
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) return null;
  measure.font = FONT.replace("{size}", String(big));
  const mainW = measure.measureText(main).width;
  measure.font = FONT.replace("{size}", String(small));
  const subW = sub ? measure.measureText(sub).width : 0;
  const width = Math.ceil(Math.max(mainW, subW) + pad * 2);
  const height = Math.ceil(pad * 2 + big * 0.78 + (sub ? small * 1.35 : 0));
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const g = c.getContext("2d");
  if (!g) return null;
  g.globalAlpha = 0.88;
  g.strokeStyle = g.fillStyle = s.colour;
  // A thick frame with a thin one inside, round-cornered, as rubber stamps are.
  const frame = (inset: number, line: number, radius: number) => {
    g.lineWidth = line;
    g.beginPath();
    g.roundRect(inset, inset, width - inset * 2, height - inset * 2, radius);
    g.stroke();
  };
  frame(6, 10, 22);
  frame(17, 3, 14);
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  g.font = FONT.replace("{size}", String(big));
  g.fillText(main, width / 2, pad + big * 0.78);
  if (sub) {
    g.font = FONT.replace("{size}", String(small));
    g.fillText(sub, width / 2, pad + big * 0.78 + small * 1.2);
  }
  return { png: c.toDataURL("image/png"), width, height };
}

/** A PDF's bytes with the stamp (drawn already) on every page at `spot`. Also used by batch jobs. */
export function stampBytes(bytes: Uint8Array, s: StampSettings, drawn: { png: string; width: number; height: number }, spot: StampSpot): Promise<Uint8Array<ArrayBuffer>> {
  const { pixelsWide, pixelsHigh } = stampPlacingSize(drawn.width, drawn.height);
  return stampPages(bytes, { bytes: dataUrlBytes(drawn.png), type: "png", name: "Stamp" }, pixelsWide * 0.75, pixelsHigh * 0.75, spot, stampLines(s, new Date()).main);
}

/** Put the stamp on every page at the same spot: one undo step, the picture kept in the file once. */
async function stampEveryPage(s: StampSettings, drawn: { png: string; width: number; height: number }, spot: StampSpot): Promise<boolean> {
  const store = useStore.getState();
  const pdf = store.pdf;
  if (!pdf) return false;
  const words = stampLines(s, new Date()).main;
  try {
    const bytes = await stampBytes(pdf.bytes, s, drawn, spot);
    if (useStore.getState().pdf !== pdf) return false;
    await applyChange(bytes, `stamp “${words}” on ${pdf.sizes.length === 1 ? "the page" : `all ${pdf.sizes.length} pages`}`);
    return true;
  } catch (e) {
    store.showToast(e instanceof LockedPdf ? e.message : `Couldn't stamp the pages: ${e instanceof Error ? e.message : String(e)}`, "error");
    return false;
  }
}

export function readMyStamps(): StampSettings[] {
  return recall(MINE, cleanMyStamps);
}

export function lastStamp(): StampSettings {
  return readSettings();
}

export function StampDialog() {
  const close = () => useStore.getState().openDialog(null);
  const count = useStore((st) => st.pdf?.sizes.length ?? 0);
  const [s, setS] = useState<StampSettings>(readSettings);
  const [mine, setMine] = useState<StampSettings[]>(() => recall(MINE, cleanMyStamps));
  const [spot, setSpot] = useState<StampSpot>(() => recall(SPOT, (v) => (isStampSpot(v) ? v : "top-right")));
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<StampSettings>) => setS((old) => ({ ...old, ...change }));
  const drawn = useMemo(() => drawStamp(s), [s]);
  const saved = isMyStamp(mine, s);
  const keepMine = (list: StampSettings[]) => {
    setMine(list);
    remember(MINE, list);
  };

  const everyPage = async () => {
    if (!drawn) return;
    remember(KEY, s);
    remember(SPOT, spot);
    setBusy(true);
    const ok = await stampEveryPage(s, drawn, spot);
    setBusy(false);
    if (ok) close();
  };

  const use = async () => {
    if (!drawn) return;
    remember(KEY, s);
    const bytes = dataUrlBytes(drawn.png);
    const url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
    close();
    await placePicture(
      { bytes, type: "png", name: "Stamp", url, stamp: stampLines(s, new Date()).main, ...stampPlacingSize(drawn.width, drawn.height) },
      "Click on a page where the stamp should go. Esc stops.",
    );
  };

  return (
    <Modal
      title="Stamp"
      onClose={close}
      width={600}
      footer={
        <div className="modal-actions">
          <button type="button" className="text-button" onClick={close} disabled={busy}>
            Cancel
          </button>
          <span className="spacer" />
          <select value={spot} onChange={(e) => setSpot(e.target.value as StampSpot)} aria-label="Where on every page" disabled={busy} title="Where the stamp goes on every page">
            {STAMP_SPOTS.map((p) => (
              <option key={p.spot} value={p.spot}>
                {p.name}
              </option>
            ))}
          </select>
          <button type="button" className="text-button" disabled={!drawn || busy || !count} onClick={() => void everyPage()} title="Put the stamp on every page, at the spot chosen beside this button (one Undo takes them all off)">
            {busy ? "Stamping…" : count === 1 ? "Stamp the page" : "Stamp every page"}
          </button>
          <button type="button" className="primary-button" disabled={!drawn || busy} onClick={() => void use()}>
            Put it on a page
          </button>
        </div>
      }
    >
      {mine.length > 0 && (
        <>
          <div className="field-label">My stamps</div>
          <div className="stamp-choices my-stamps" role="list" aria-label="My stamps">
            {mine.map((st, i) => (
              <span key={i} className="my-stamp" role="listitem">
                <button
                  type="button"
                  className={`stamp-choice${isMyStamp([st], s) ? " selected" : ""}`}
                  style={{ color: st.colour, borderColor: st.colour }}
                  onClick={() => setS(st)}
                  title={`Use this stamp${st.date ? " (with today's date)" : ""}`}
                >
                  {myStampLabel(st)}
                </button>
                <button type="button" className="icon-button small" aria-label={`Forget ${myStampLabel(st)}`} title="Take it off My stamps" onClick={() => keepMine(mine.filter((_, k) => k !== i))}>
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="field-label">Ready-made</div>
        </>
      )}
      <div className="stamp-choices" role="list" aria-label="Ready-made stamps">
        {STAMPS.map((st) => (
          <button
            key={st.words}
            type="button"
            role="listitem"
            className={`stamp-choice${s.words.trim().toUpperCase() === st.words ? " selected" : ""}`}
            style={{ color: st.colour, borderColor: st.colour }}
            onClick={() => set({ words: st.words, colour: st.colour })}
          >
            {st.words}
          </button>
        ))}
      </div>
      <div className="field-row">
        <label className="field">
          <span>Words</span>
          <input className="text-box" value={s.words} maxLength={STAMP_MOST} aria-label="Stamp words" onChange={(e) => set({ words: e.target.value })} />
        </label>
        <label className="field">
          <span>Name (if wanted)</span>
          <input className="text-box" value={s.name} maxLength={STAMP_MOST} aria-label="Name on the stamp" placeholder="e.g. Kevin Pugh" onChange={(e) => set({ name: e.target.value })} />
        </label>
      </div>
      <label className="field">
        <span>More words under it (if wanted)</span>
        <input className="text-box" value={s.extra} maxLength={STAMP_MOST} aria-label="More words on the stamp" placeholder="e.g. Work order W245354" onChange={(e) => set({ extra: e.target.value })} />
      </label>
      <div className="stamp-options">
        <div className="swatches">
          {STAMP_COLOURS.map((c) => (
            <button key={c.hex} type="button" className={`swatch${s.colour === c.hex ? " selected" : ""}`} style={{ background: c.hex }} aria-label={`${c.name} stamp`} title={c.name} onClick={() => set({ colour: c.hex })} />
          ))}
        </div>
        <label className="check-row">
          <input type="checkbox" checked={s.date} onChange={(e) => set({ date: e.target.checked })} />
          Today's date under the words
        </label>
      </div>
      <div className="stamp-save">
        <button type="button" className="link-button" disabled={!drawn || saved} onClick={() => keepMine(withMyStamp(mine, s))} title="Keep this stamp (its words, colour, name and more words) in My stamps, ready to use in one click">
          {saved ? "In My stamps" : "Save to My stamps"}
        </button>
      </div>
      <div className="stamp-preview">{drawn ? <img src={drawn.png} alt="How the stamp looks" /> : <span className="muted">Type the stamp's words.</span>}</div>
    </Modal>
  );
}

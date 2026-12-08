/**
 * Batch jobs: the same job done to many PDFs at once (watermark, stamp, make
 * smaller, paper size). Each comes out changed in one zip file; the PDFs
 * themselves aren't touched, and the PDF open (if any) doesn't change.
 */
import { batchNames, batchSummary, batchZipName, type BatchJob, type BatchResult } from "../model/batch";
import { looksLikePdf } from "../model/pdfFile";
import { stampLines } from "../model/stamps";
import { useStore } from "../model/store";
import { makeZip } from "../model/zip";
import { squeeze } from "../pdf/compress";
import { resizePages } from "../pdf/pages";
import { addWatermark, LockedPdf, loadForEditing, WatermarkProblem } from "../pdf/watermark";
import { painter } from "./compressActions";
import { writeFile, type FileKind } from "./fileActions";
import { drawStamp, stampBytes } from "./StampDialog";
import { lastWatermarkPicture, remembered as rememberedWatermark } from "./WatermarkDialog";

const ZIP: FileKind = { description: "Zip file", mime: "application/zip", ext: ".zip" };

/** Something about the job itself is missing (no watermark words, say): nothing was done. */
export class BatchProblem extends Error {}

/** Do `job` to one PDF's bytes: the new bytes, or null with a note when it's left as it was. */
async function doOne(bytes: Uint8Array, job: BatchJob, stamp: { png: string; width: number; height: number } | null): Promise<{ bytes: Uint8Array | null; note?: string }> {
  switch (job.kind) {
    case "watermark": {
      const s = rememberedWatermark();
      const count = (await loadForEditing(bytes)).getPageCount();
      const out = await addWatermark(bytes, s, lastWatermarkPicture(), Array.from({ length: count }, (_, i) => i + 1));
      return { bytes: out.bytes };
    }
    case "stamp":
      return { bytes: await stampBytes(bytes, job.stamp, stamp!, job.spot) };
    case "smaller": {
      const out = await squeeze(bytes, job.level, painter, () => {});
      return out.bytes.length < bytes.length * 0.99 ? { bytes: out.bytes } : { bytes, note: "couldn't be made any smaller (kept as it was)" };
    }
    case "paper": {
      const count = (await loadForEditing(bytes)).getPageCount();
      const out = await resizePages(bytes, Array.from({ length: count }, (_, i) => i), job.choice);
      return { bytes: out.bytes, note: out.changed.length ? undefined : "already that size" };
    }
  }
}

/** Check the job can be done before reading any files. */
function ready(job: BatchJob): { png: string; width: number; height: number } | null {
  if (job.kind === "watermark") {
    const s = rememberedWatermark();
    if (s.kind === "words" && !s.text.trim()) throw new BatchProblem("Set up the watermark's words first, in the Watermark window.");
    if (s.kind === "picture" && !lastWatermarkPicture()) throw new BatchProblem("Your watermark is a picture: choose it again in the Watermark window first.");
  }
  if (job.kind === "stamp") {
    if (!stampLines(job.stamp, new Date()).main) throw new BatchProblem("Type the stamp's words first.");
    const drawn = drawStamp(job.stamp);
    if (!drawn) throw new BatchProblem("This browser couldn't draw the stamp.");
    return drawn;
  }
  return null;
}

/**
 * Do the job to every file, then save the changed PDFs in one zip. `progress`
 * hears how many files are done. Gives what happened to each (null if stopped by a problem with the job).
 */
export async function runBatch(files: File[], job: BatchJob, progress: (done: number) => void, stopped: () => boolean): Promise<BatchResult[] | null> {
  const say = useStore.getState().showToast;
  let stamp;
  try {
    stamp = ready(job);
  } catch (e) {
    say(e instanceof Error ? e.message : String(e), "error");
    return null;
  }
  const names = batchNames(files.map((f) => f.name));
  const results: BatchResult[] = [];
  for (const [i, file] of files.entries()) {
    if (stopped()) break;
    const name = names[i];
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!looksLikePdf(bytes)) results.push({ name, bytes: null, note: "isn't a PDF" });
      else {
        const out = await doOne(bytes, job, stamp);
        results.push({ name, ...out });
      }
    } catch (e) {
      const why = e instanceof LockedPdf ? "it's locked against changes" : e instanceof WatermarkProblem ? e.message : `couldn't be changed (${e instanceof Error ? e.message : String(e)})`;
      results.push({ name, bytes: null, note: why });
    }
    progress(i + 1);
    // Let the window catch up between files.
    await new Promise((r) => setTimeout(r, 0));
  }
  const done = results.filter((r): r is BatchResult & { bytes: Uint8Array } => !!r.bytes);
  if (!done.length) {
    say(`Nothing to save. ${batchSummary(results)}`, "error");
    return results;
  }
  const saved = await writeFile(new Blob([makeZip(done.map((r) => ({ name: r.name, bytes: r.bytes })))], { type: ZIP.mime }), batchZipName(job.kind, done.length), ZIP);
  if (saved) say(`${batchSummary(results)} Saved them in ${saved.name}${saved.downloaded ? " in your Downloads folder" : ""}.`, done.length === results.length ? "success" : "info");
  return results;
}

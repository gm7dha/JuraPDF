/**
 * Doing the same job to many PDFs at once (pure): the jobs, the names of the
 * PDFs that come out (in a zip file), and what to say afterwards.
 */
import type { Squeeze } from "./compress";
import type { PaperChoice } from "./paperSize";
import type { StampSettings, StampSpot } from "./stamps";

export type BatchKind = "watermark" | "stamp" | "smaller" | "paper";

export const BATCH_KINDS: { kind: BatchKind; name: string; about: string }[] = [
  { kind: "watermark", name: "Watermark", about: "Your watermark from the Watermark window, on every page." },
  { kind: "stamp", name: "Stamp", about: "A stamp on every page, at the spot you choose." },
  { kind: "smaller", name: "Make smaller", about: "Shrink the big pictures (scans, photos), for email." },
  { kind: "paper", name: "Paper size", about: "Put every page on the same paper size, shrunk or enlarged to fit." },
];

export type BatchJob =
  | { kind: "watermark" }
  | { kind: "stamp"; stamp: StampSettings; spot: StampSpot }
  | { kind: "smaller"; level: Squeeze }
  | { kind: "paper"; choice: Pick<PaperChoice, "size" | "turn" | "fit"> };

/** The most PDFs in one go. */
export const MOST_BATCH = 200;

/** How one PDF went. */
export interface BatchResult {
  name: string;
  /** The new file, or null when it was left out. */
  bytes: Uint8Array | null;
  /** Why it was left out, or a note ("already that size"). */
  note?: string;
}

/** Names for the PDFs in the zip: each different ("Report.pdf", "Report (2).pdf"), ending in .pdf. */
export function batchNames(names: readonly string[]): string[] {
  const used = new Set<string>();
  return names.map((raw) => {
    const base = (raw.replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|]+/g, "-").trim() || "PDF").slice(0, 120);
    let name = `${base}.pdf`;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n}).pdf`;
    used.add(name.toLowerCase());
    return name;
  });
}

/** The zip's name: "12 PDFs watermarked.zip". */
export function batchZipName(job: BatchKind, count: number): string {
  const did = { watermark: "watermarked", stamp: "stamped", smaller: "made smaller", paper: "resized" }[job];
  return `${count} ${count === 1 ? "PDF" : "PDFs"} ${did}.zip`;
}

/** What to say once it's done: how many were done and which were left out, and why. */
export function batchSummary(results: readonly BatchResult[]): string {
  const done = results.filter((r) => r.bytes);
  const left = results.filter((r) => !r.bytes);
  const parts = [`Done ${done.length} of ${results.length} ${results.length === 1 ? "PDF" : "PDFs"}.`];
  for (const r of left.slice(0, 3)) parts.push(`${r.name}: ${r.note ?? "left out"}.`);
  if (left.length > 3) parts.push(`${left.length - 3} more left out.`);
  return parts.join(" ");
}

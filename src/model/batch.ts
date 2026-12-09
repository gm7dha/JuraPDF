/**
 * Doing the same job to many PDFs at once (pure): the jobs, the names of the
 * PDFs that come out (in a zip file), and what to say afterwards.
 */
import type { Squeeze } from "./compress";
import type { PrintMark } from "./printMark";
import type { PaperChoice } from "./paperSize";
import type { StampSettings, StampSpot } from "./stamps";

export type BatchKind = "watermark" | "stamp" | "smaller" | "paper" | "join" | "print";

export const BATCH_KINDS: { kind: BatchKind; name: string; about: string }[] = [
  { kind: "watermark", name: "Watermark", about: "Your watermark from the Watermark window, on every page." },
  { kind: "stamp", name: "Stamp", about: "A stamp on every page, at the spot you choose." },
  { kind: "smaller", name: "Make smaller", about: "Shrink the big pictures (scans, photos), for email." },
  { kind: "paper", name: "Paper size", about: "Put every page on the same paper size, shrunk or enlarged to fit." },
  { kind: "join", name: "Join", about: "Join them into one PDF, in the order listed, with a bookmark for each." },
  { kind: "print", name: "Print", about: "Print them all in one go, with the print watermark if you like." },
];

export type BatchJob =
  | { kind: "watermark" }
  | { kind: "stamp"; stamp: StampSettings; spot: StampSpot }
  | { kind: "smaller"; level: Squeeze }
  | { kind: "paper"; choice: Pick<PaperChoice, "size" | "turn" | "fit"> }
  | { kind: "join" }
  | { kind: "print"; mark: PrintMark };

/** Jobs whose PDFs come out as one (joined, or printed) rather than one each in a zip. */
export const isAllInOne = (kind: BatchKind): kind is "join" | "print" => kind === "join" || kind === "print";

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
export function batchZipName(job: Exclude<BatchKind, "join" | "print">, count: number): string {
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

/** The joined PDF's name: the first one's name and how many more ("Plan A and 3 more.pdf"). */
export function joinedName(names: readonly string[]): string {
  const [first] = batchNames(names.slice(0, 1));
  if (!first) return "Joined.pdf";
  const base = first.replace(/\.pdf$/, "");
  return names.length > 1 ? `${base} and ${names.length - 1} more.pdf` : `${base} (joined).pdf`;
}

/** Where each joined PDF starts (0 = first page), from how many pages each has. */
export function joinStarts(counts: readonly number[]): number[] {
  let at = 0;
  return counts.map((n) => {
    const start = at;
    at += n;
    return start;
  });
}

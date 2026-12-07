/**
 * Reading a page aloud: its words as sentences, cut into pieces short enough
 * for the browser's speech (some voices stop after about 15 seconds).
 */

export const ALOUD_RATES = [0.75, 1, 1.25, 1.5, 2] as const;
export type AloudRate = (typeof ALOUD_RATES)[number];

export function cleanRate(v: unknown): AloudRate {
  const n = Number(v);
  return (ALOUD_RATES as readonly number[]).includes(n) ? (n as AloudRate) : 1;
}

/** A page's words (pdf.js text bits) as one run of text: words joined across lines, a hyphen at a line end joins the halves. */
export function pageSpeech(bits: readonly { str: string; hasEOL: boolean }[]): string {
  let out = "";
  for (const b of bits) {
    out += b.str;
    if (b.hasEOL) {
      if (/[A-Za-z]-$/.test(out)) out = out.slice(0, -1);
      else out += " ";
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

/** Text cut into pieces of at most `most` letters, at sentence ends where it can, else at spaces. */
export function speechPieces(text: string, most = 220): string[] {
  const pieces: string[] = [];
  let rest = text.trim();
  while (rest.length > most) {
    const head = rest.slice(0, most + 1);
    let cut = Math.max(head.lastIndexOf(". "), head.lastIndexOf("? "), head.lastIndexOf("! "), head.lastIndexOf("; "));
    if (cut < most / 3) cut = head.lastIndexOf(", ");
    if (cut < most / 3) cut = head.lastIndexOf(" ");
    if (cut <= 0) cut = most;
    else cut += 1;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

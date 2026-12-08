/**
 * Locking a PDF with a password (pure): what readers are still allowed to do,
 * the permission number written in the PDF, and checking the password typed.
 */

export interface LockChoice {
  /** Needed to open the PDF. */
  password: string;
  /** Readers may print it. */
  print: boolean;
  /** Readers may copy its words. */
  copy: boolean;
  /** Readers may change it (pages, notes, form boxes). */
  change: boolean;
}

export const DEFAULT_LOCK: LockChoice = { password: "", print: true, copy: true, change: false };

/** The fewest letters a password should have. */
export const LEAST_PASSWORD = 4;
/** The most a PDF password can hold (in UTF-8 bytes). */
export const MOST_PASSWORD_BYTES = 127;

/**
 * The PDF's permission number (/P, a signed 32-bit number): bits 1–2 off,
 * bits 7–8 and 13–32 on; print = 3 and 12, change = 4, 6 (notes), 9 (forms)
 * and 11 (pages), copy = 5 and 10.
 */
export function permissionBits(c: Pick<LockChoice, "print" | "copy" | "change">): number {
  let p = 0xfffff0c0;
  if (c.print) p |= (1 << 2) | (1 << 11);
  if (c.change) p |= (1 << 3) | (1 << 5) | (1 << 8) | (1 << 10);
  if (c.copy) p |= (1 << 4) | (1 << 9);
  return p | 0;
}

/** What's wrong with the passwords typed, or null when they'll do. */
export function passwordProblem(password: string, again: string): string | null {
  if (!password) return "Type a password.";
  if (password.length < LEAST_PASSWORD) return `Use at least ${LEAST_PASSWORD} letters or numbers.`;
  if (new TextEncoder().encode(password).length > MOST_PASSWORD_BYTES) return "That password is too long.";
  if (password !== again) return "The two passwords aren't the same.";
  return null;
}

/** "can be printed and copied from, but not changed". */
export function allowedText(c: Pick<LockChoice, "print" | "copy" | "change">): string {
  const yes = [c.print && "printed", c.copy && "copied from", c.change && "changed"].filter(Boolean) as string[];
  const no = [!c.print && "printed", !c.copy && "copied from", !c.change && "changed"].filter(Boolean) as string[];
  const join = (l: string[]) => (l.length <= 1 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
  if (!no.length) return "can be printed, copied from and changed";
  if (!yes.length) return `can't be ${join(no).replace(" and ", " or ")}`;
  return `can be ${join(yes)}, but not ${join(no).replace(" and ", " or ")}`;
}

/** The locked copy's name: "Report (locked).pdf". */
export function lockedName(fileName: string): string {
  return `${fileName.replace(/\.pdf$/i, "")} (locked).pdf`;
}

/**
 * Saving on an iPad or iPhone. Browsers there have no Save window, and an
 * ordinary download only goes to the Downloads folder (or, installed on the
 * Home Screen, to a page there's no way back from). So the file is handed to
 * the iPad's own Share list instead, which offers Save to Files, OneDrive and
 * the other apps on it.
 */
import { create } from "zustand";

interface NavigatorLike {
  platform?: string;
  userAgent?: string;
  maxTouchPoints?: number;
}

/** True on an iPad or iPhone. (An iPad says it's a Mac, but no Mac has a touch screen.) */
export function isIPadOrIPhone(nav: NavigatorLike | undefined = globalThis.navigator as NavigatorLike | undefined): boolean {
  if (!nav) return false;
  return /ipad|iphone|ipod/i.test(`${nav.platform ?? ""} ${nav.userAgent ?? ""}`) || (/^mac/i.test(nav.platform ?? "") && (nav.maxTouchPoints ?? 0) > 1);
}

/** What became of a file handed to the Share list. "unavailable": it can't be shared here, so download it. */
export type ShareResult = "shared" | "cancelled" | "unavailable";

interface Waiting {
  file: File;
  done: (r: ShareResult) => void;
}

/** A file that's ready but needs a fresh tap before the iPad will show its Share list (ShareReadyDialog asks for it). */
export const useShareReady = create<{ waiting: Waiting | null }>(() => ({ waiting: null }));

const errorName = (e: unknown) => (e instanceof DOMException ? e.name : "");

/** Show the Share list. "needsTap": too long has passed since the last tap for the iPad to allow it. */
async function tryShare(file: File): Promise<ShareResult | "needsTap"> {
  try {
    // Only the file: with a title or words as well, Save to Files saves those as a second file.
    await navigator.share({ files: [file] });
    return "shared";
  } catch (e) {
    const name = errorName(e);
    if (name === "AbortError") return "cancelled";
    return name === "NotAllowedError" ? "needsTap" : "unavailable";
  }
}

/** Offer the file in the iPad's Share list, asking for one more tap first if making the file took a while. */
export async function shareFile(data: Blob, name: string, type: string): Promise<ShareResult> {
  const file = new File([data], name, { type });
  if (!navigator.canShare?.({ files: [file] })) return "unavailable";
  const r = await tryShare(file);
  if (r !== "needsTap") return r;
  // Anything still waiting from before gives way to this one.
  useShareReady.getState().waiting?.done("cancelled");
  return new Promise((resolve) => {
    const waiting: Waiting = {
      file,
      done: (result) => {
        if (useShareReady.getState().waiting === waiting) useShareReady.setState({ waiting: null });
        resolve(result);
      },
    };
    useShareReady.setState({ waiting });
  });
}

/** The "Choose where to save" button: a fresh tap, so the Share list may show. Closing the list leaves the window open to try again. */
export async function shareWaiting(): Promise<void> {
  const { waiting } = useShareReady.getState();
  if (!waiting) return;
  const r = await tryShare(waiting.file);
  if (r === "cancelled") return;
  waiting.done(r === "needsTap" ? "unavailable" : r);
}

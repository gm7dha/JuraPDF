/**
 * Read aloud: the browser's own speech reads the page being read, then the
 * next, turning the pages as it goes, until the end, Stop, or another PDF.
 */
import { cleanRate, pageSpeech, speechPieces, type AloudRate } from "../model/aloud";
import { useStore } from "../model/store";
import { pageTextBits } from "../pdf/pdfjs";

const RATE_KEY = "jurapdf.aloudRate";
/** Pages in a row with no words before reading stops (a scanned PDF). */
const MOST_EMPTY = 5;

export const canReadAloud = (): boolean => typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";

export function aloudRate(): AloudRate {
  try {
    return cleanRate(localStorage.getItem(RATE_KEY) ?? 1);
  } catch {
    return 1;
  }
}

/** Each start (or stop) gets a new number, so speech from an earlier one is let go. */
let run = 0;

export function setAloudRate(rate: AloudRate): void {
  try {
    localStorage.setItem(RATE_KEY, String(rate));
  } catch {
    // Not remembered; still used now.
  }
  // Start the page again at the new speed.
  const a = useStore.getState().aloud;
  if (a && !a.paused) void readFrom(a.page);
}

const say = (text: string, kind: "info" | "error" = "info") => useStore.getState().showToast(text, kind);

export function startReadingAloud(): void {
  if (!canReadAloud()) {
    say("This browser can't read aloud.", "error");
    return;
  }
  const s = useStore.getState();
  if (!s.pdf) return;
  void readFrom(s.currentPage);
}

export function stopReadingAloud(): void {
  run++;
  if (canReadAloud()) window.speechSynthesis.cancel();
  useStore.getState().setAloud(null);
}

export function pauseReadingAloud(): void {
  const a = useStore.getState().aloud;
  if (!a || !canReadAloud()) return;
  if (a.paused) window.speechSynthesis.resume();
  else window.speechSynthesis.pause();
  useStore.getState().setAloud({ ...a, paused: !a.paused });
}

/** Speak one piece; resolves when it's done (false if it was stopped). */
function speak(text: string, mine: number): Promise<boolean> {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = aloudRate();
    u.lang = document.documentElement.lang || navigator.language;
    u.onend = () => resolve(run === mine);
    u.onerror = (e) => {
      // Stopping or starting again cancels speech; anything else (no voice on this computer) stops reading.
      if (run === mine && e.error !== "interrupted" && e.error !== "canceled") {
        stopReadingAloud();
        console.warn("Read aloud stopped:", e.error);
        say(
          e.error === "not-allowed"
            ? "The browser didn't let JuraPDF speak just then. Click Read aloud again."
            : "Couldn't read aloud: this computer may have no voices for speech. Check its speech or accessibility settings.",
          "error",
        );
      }
      resolve(false);
    };
    window.speechSynthesis.speak(u);
  });
}

async function readFrom(page: number): Promise<void> {
  const mine = ++run;
  window.speechSynthesis.cancel();
  let empty = 0;
  for (let p = page; ; p++) {
    const s = useStore.getState();
    if (run !== mine || !s.pdf || p >= s.pdf.sizes.length) break;
    s.setAloud({ page: p, paused: false });
    if (s.currentPage !== p) s.goToPage(p);
    let text = "";
    try {
      text = pageSpeech(await pageTextBits(s.pdf.doc, p));
    } catch {
      // A page that can't be read is passed over.
    }
    if (run !== mine) return;
    if (!text) {
      if (++empty >= MOST_EMPTY) {
        say("There are no words to read on these pages. If they're scans, “Read words in pictures” in the More list can find them first.");
        break;
      }
      continue;
    }
    empty = 0;
    for (const piece of speechPieces(text)) if (!(await speak(piece, mine))) return;
  }
  if (run === mine) useStore.getState().setAloud(null);
}

// Another PDF opened: stop.
useStore.subscribe((s, prev) => {
  if (s.aloud && s.pdf?.openId !== prev.pdf?.openId) stopReadingAloud();
});

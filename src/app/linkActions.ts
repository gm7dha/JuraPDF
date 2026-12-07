/**
 * Adding links: drag a box on a page (or pick words with the mouse and click
 * Link), then type where it goes: a page number or a web address. Links in a
 * box can be taken off too. Each is one step in Undo.
 */
import { linkTarget, targetLabel } from "../model/links";
import { markFrom, type Mark } from "../model/redact";
import { useStore } from "../model/store";
import { addLink, LinkProblem, removeLinksIn } from "../pdf/links";
import { LockedPdf } from "../pdf/watermark";
import { pickedWordBoxes } from "./addActions";
import { applyChange } from "./editing";

const say = (text: string, kind: "info" | "error" | "success" = "info") => useStore.getState().showToast(text, kind);
const HINT = "Drag a box over what should be the link";

export function startLinking(box: Mark | null = null): void {
  const s = useStore.getState();
  if (!s.pdf) return;
  s.setDraft(null);
  s.setPlacing({ kind: "link" });
  s.setLinkBox(box);
  if (!box) say(`${HINT}, then type where it goes.`, "info");
}

export function stopLinking(): void {
  const s = useStore.getState();
  if (s.placing?.kind === "link") s.setPlacing(null);
  s.setLinkBox(null);
  for (const t of s.toasts) if (t.text.startsWith(HINT)) s.dismissToast(t.id);
}

/** Make the words picked with the mouse into a link (one box round them, on the first page they're on). */
export function linkPicked(): void {
  const [first] = pickedWordBoxes();
  if (!first) return;
  const [page, rects] = first;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const box = { page, x: x - 1, y: y - 1, width: Math.max(...rects.map((r) => r.x + r.width)) - x + 2, height: Math.max(...rects.map((r) => r.y + r.height)) - y + 2 };
  window.getSelection()?.removeAllRanges();
  startLinking(box);
}

let from: { page: number; x: number; y: number } | null = null;

export function startLinkAt(page: number, x: number, y: number): void {
  from = { page, x, y };
}

export function linkDragTo(x: number, y: number): void {
  const s = useStore.getState();
  const size = s.pdf?.sizes[from?.page ?? -1];
  if (!from || !size) return;
  const box = markFrom(from.page, from.x, from.y, x, y, size[0], size[1]);
  if (box) s.setLinkBox(box);
}

export function endLinkDrag(): void {
  from = null;
}

let busy = false;

/** Make the box a link to what was typed. False (with a message) if that can't be done. */
export async function addTypedLink(typed: string): Promise<boolean> {
  const s = useStore.getState();
  const pdf = s.pdf;
  const box = s.linkBox;
  if (busy || !pdf || !box) return false;
  const target = linkTarget(typed, pdf.sizes.length);
  if ("problem" in target) {
    say(target.problem, "error");
    return false;
  }
  busy = true;
  try {
    const bytes = await addLink(pdf.bytes, box, target);
    if (useStore.getState().pdf !== pdf) return false;
    stopLinking();
    await applyChange(bytes, `link on page ${box.page + 1} to ${targetLabel(target)}`);
    say(`Added a link to ${targetLabel(target)}. Rest the pointer on it to see where it goes.`, "success");
    return true;
  } catch (e) {
    say(e instanceof LockedPdf || e instanceof LinkProblem ? e.message : `Couldn't add the link: ${e instanceof Error ? e.message : String(e)}`, "error");
    return false;
  } finally {
    busy = false;
  }
}

/** Take off the links inside the box. */
export async function removeBoxedLinks(): Promise<void> {
  const s = useStore.getState();
  const pdf = s.pdf;
  const box = s.linkBox;
  if (busy || !pdf || !box) return;
  busy = true;
  try {
    const out = await removeLinksIn(pdf.bytes, box);
    if (useStore.getState().pdf !== pdf) return;
    if (!out.removed) {
      say("There are no links in that box. Drag the box over a link to take it off.", "info");
      return;
    }
    stopLinking();
    await applyChange(out.bytes, `take off ${out.removed === 1 ? "a link" : `${out.removed} links`} on page ${box.page + 1}`);
    say(`Took off ${out.removed === 1 ? "the link" : `${out.removed} links`}.`, "success");
  } catch (e) {
    say(e instanceof LockedPdf ? e.message : `Couldn't take the link off: ${e instanceof Error ? e.message : String(e)}`, "error");
  } finally {
    busy = false;
  }
}

// The box goes when the tool is put down, or the PDF changes under it.
useStore.subscribe((s, prev) => {
  if (s.linkBox && (s.placing?.kind !== "link" || s.pdf?.doc !== prev.pdf?.doc)) s.setLinkBox(null);
});

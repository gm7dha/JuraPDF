/**
 * Tidy tips for the buttons: shown quickly (and at once while moving along a
 * bar), styled like the rest of JuraPDF, instead of the browser's own slow,
 * plain ones. The explanations stay where screen readers find them.
 */

/** How long the pointer rests before the first tip shows; after that, moving to the next button shows its tip at once. */
const FIRST_WAIT = 450;
const WARM_FOR = 600;

let tip: HTMLDivElement | null = null;
let over: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let lastHidden = 0;

/** The explanation for an element (its title, kept as data-tip so the browser doesn't show its own as well). */
function tipFor(el: HTMLElement): string {
  const title = el.getAttribute("title");
  if (title) {
    el.dataset.tip = title;
    el.removeAttribute("title");
    // Still read out: as its name when it has no other, otherwise as its description.
    if (!el.getAttribute("aria-label") && !el.textContent?.trim()) el.setAttribute("aria-label", title);
    else if (el.getAttribute("aria-label") !== title && el.textContent?.trim() !== title) el.setAttribute("aria-description", title);
  }
  return el.dataset.tip ?? "";
}

function hide(): void {
  clearTimeout(timer);
  if (tip?.classList.contains("shown")) lastHidden = performance.now();
  tip?.classList.remove("shown");
  over = null;
}

function show(el: HTMLElement): void {
  const text = tipFor(el);
  if (!text || !el.isConnected) return;
  if (!tip) {
    tip = document.createElement("div");
    tip.className = "tip";
    tip.setAttribute("role", "presentation");
    tip.setAttribute("aria-hidden", "true");
    document.body.appendChild(tip);
  }
  // A key at the end, "(T)" or "(Ctrl+K)", shows as a key.
  const key = text.match(/^([\s\S]*?)\s*\(((?:Ctrl|⌘|Alt|Shift|Option)\+[^()]{1,10}|[A-Z0-9]|Esc|Del|Delete|Home|End|F\d{1,2}|[←→↑↓+−?/])\)\s*$/);
  if (key) {
    const kbd = document.createElement("kbd");
    kbd.textContent = key[2];
    tip.replaceChildren(document.createTextNode(key[1]), kbd);
  } else tip.textContent = text;
  tip.classList.add("shown");
  // Under the button, or above it when there's no room; kept inside the window.
  const r = el.getBoundingClientRect();
  const t = tip.getBoundingClientRect();
  const left = Math.max(8, Math.min(window.innerWidth - t.width - 8, r.left + r.width / 2 - t.width / 2));
  const below = r.bottom + 8;
  const top = below + t.height > window.innerHeight - 8 ? Math.max(8, r.top - 8 - t.height) : below;
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

/** Where tips are tidied: the bars, lists and side panel (the pages themselves keep the browser's own). */
function wanted(el: HTMLElement): boolean {
  return !el.closest(".page-stack, .modal, input, textarea, select");
}

export function installTooltips(): void {
  if (typeof window === "undefined" || !window.matchMedia?.("(hover: hover)").matches) return;
  document.addEventListener(
    "pointerover",
    (e) => {
      if (e.pointerType !== "mouse") return;
      const el = (e.target as Element).closest?.<HTMLElement>("[title], [data-tip]");
      if (el === over) return;
      hide();
      if (!el || !wanted(el)) return;
      over = el;
      tipFor(el);
      const warm = performance.now() - lastHidden < WARM_FOR;
      timer = setTimeout(() => over === el && show(el), warm ? 0 : FIRST_WAIT);
    },
    true,
  );
  document.addEventListener(
    "pointerout",
    (e) => {
      if (over && !over.contains(e.relatedTarget as Node | null)) hide();
    },
    true,
  );
  for (const type of ["pointerdown", "keydown", "wheel", "blur"] as const) window.addEventListener(type, hide, { capture: true, passive: true });
}

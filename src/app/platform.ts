/**
 * Which kind of computer JuraPDF is running on, so shortcuts can be shown
 * the way that computer's keyboard labels them (⌘ Cmd on a Mac, Ctrl on Windows).
 */
export type Platform = "mac" | "windows";

interface NavigatorLike {
  platform?: string;
  userAgent?: string;
  userAgentData?: { platform?: string };
}

/** Mac (including iPad) or Windows-style (Windows, Linux, ChromeOS…). */
export function detectPlatform(nav: NavigatorLike | undefined = globalThis.navigator as NavigatorLike | undefined): Platform {
  if (!nav) return "windows";
  const hint = nav.userAgentData?.platform || nav.platform || nav.userAgent || "";
  return /mac|iphone|ipad|ipod/i.test(hint) ? "mac" : "windows";
}

export interface KeyNames {
  /** The main shortcut key: "⌘ Cmd" or "Ctrl". */
  mod: string;
  shift: string;
  /** The key that deletes things. */
  del: string;
}

export function keyNames(p: Platform): KeyNames {
  return p === "mac" ? { mod: "⌘ Cmd", shift: "⇧ Shift", del: "Delete ⌫" } : { mod: "Ctrl", shift: "Shift", del: "Delete" };
}

/** Short label for tooltips, e.g. "⌘Z" or "Ctrl+Z". */
export function shortcut(p: Platform, key: string, opts: { shift?: boolean } = {}): string {
  if (p === "mac") return `${opts.shift ? "⇧" : ""}⌘${key}`;
  return `Ctrl+${opts.shift ? "Shift+" : ""}${key}`;
}

/** Mouse and keyboard help rows for the Help dialog, worded for this kind of computer. */
export function helpRows(p: Platform) {
  const k = keyNames(p);
  const mac = p === "mac";
  const mouse: [string, string][] = [
    ["Scroll through the pages", "Scroll wheel, trackpad, or drag the scroll bar"],
    ["One whole page at a time", "The one-page button at the top: then scrolling, the arrow keys and Page Up / Down flip pages"],
    ["Zoom (towards the pointer)", mac ? `${k.mod} + scroll, or pinch on a trackpad` : `${k.mod} + scroll, or pinch on a trackpad`],
    ["Move round a big page", "Hold the middle mouse button (the wheel) and drag, or hold Space and drag"],
    ["Zoom into an area", "Press Z (or right-click the page), then drag a box round it; a click zooms in a step, Alt-click out"],
    ["Copy a picture of part of a page", "Right-click the page, pick “Copy a picture of an area”, then drag a box round it"],
    ["Go to a page", "Click it in the page list on the left, or type its number in the box at the top"],
    ["Pick several pages", `${k.mod}-click them in the page list, or click one and Shift-click another for all those between`],
    ["Move pages", "Drag them up or down the page list, or use the move buttons at the top"],
    ["Turn, delete or add pages", "The page buttons at the top work on the picked pages, or the page you're on if none are picked"],
    ["Select and copy words", `Drag across them, then ${k.mod} + C`],
    ["Highlight, underline or cross out words", "Drag across them, then use the little bar that appears by them"],
    ["Change something you added", "Click it (the pointer shows a hand over it): drag it, its round handles, or use its bar"],
    ["Put another PDF's pages in", "Drop the PDF (or a picture) onto the page list, between the pages where it should go"],
    ["Open a PDF", "Drag it onto the window (drop several to open them all, each in its own tab)"],
    ["Right-click a page", "A short list of what you can do there (with words picked: copy, highlight, link, black out)"],
    ["Back to where you were", "Your mouse's back and forward buttons, or the “Back to page” chip after a jump"],
  ];
  const keys: [string, string][] = [
    ["← / →", "Previous / next page"],
    ["Home / End", "First / last page"],
    ["Delete", "Delete the picked pages (Undo brings them back)"],
    ["Esc", "Stop picking pages"],
    ["Page Up / Page Down", "Scroll up / down a screenful (the previous / next page when showing one page at a time)"],
    [`${k.mod} + + / −`, "Zoom in / out"],
    [`${k.mod} + 0`, "Fit the page's width to the window"],
    [`${k.mod} + 1`, "Real size (100%)"],
    [`${k.mod} + K`, "Add a link (drag a box, then type a page number or web address)"],
    [`${k.mod} + L`, "Read full screen (Space / Shift + Space flip pages, Esc leaves)"],
    [`${k.mod} + F`, "Find words anywhere in the PDF (then Enter for the next place found, Shift + Enter for the one before)"],
    [`${k.mod} + G`, "Go to a page: type its number (with words found, the next place found instead)"],
    ["F3", "Next place found (with Shift: the one before)"],
    [`${k.mod} + ${k.shift} + H`, "Scroll by itself, for hands-free reading (↑ slower, ↓ faster, Esc stops)"],
    [`${k.mod} + O`, "Open a PDF (in a new tab when one is open already)"],
    [mac ? "Control + Tab" : "Ctrl + Tab", "Next open PDF (with Shift: the one before). In a browser tab, click the PDF's tab instead"],
    [mac ? "⌥ + ← / →" : "Alt + ← / →", "Back to the page you jumped from / forward again"],
    [`${k.mod} + S`, "Save the PDF to your computer"],
    [`${k.mod} + Z`, "Undo (e.g. take a watermark off again)"],
    [mac ? `${k.mod} + ${k.shift} + Z  or  ${k.mod} + Y` : `${k.mod} + Y  or  ${k.mod} + ${k.shift} + Z`, "Redo"],
    [`${k.mod} + P`, "Print (with an Uncontrolled Document watermark and your own words if you like)"],
    ["T / H / R / O / L / A / P / F / S / B / E", "Add words / highlight / box / oval / line / arrow / draw with the pen / form box / sign / black out / change what's on a page"],
    ["Arrow keys", "Nudge what's picked (with Shift: further)"],
    ["Delete", "Take what's picked off the page"],
    [`${k.mod} + D`, "Copy what's picked"],
    [`${k.mod} + Z (while placing)`, "Take back the last move or change to what's being placed"],
    ["Enter / Esc", "Put what's picked on the page / leave it as it was"],
    ["Z", "Zoom into an area (drag a box round it)"],
    ["G", "Magnifying glass on or off: what's under the pointer, three times bigger"],
    ["Space (held)", "Drag to move the page round (a tap scrolls down a screenful, Shift + Space up)"],
    ["/", "Find any tool by name"],
    ["?", "Show this help"],
  ];
  return { mouse, keys };
}

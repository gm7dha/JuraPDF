/**
 * What the right-click lists offer: on picked words, on something JuraPDF
 * added, anywhere else on a page, and on a page in the page list.
 */
import { startAreaPicture, startZoomBox, toggleGlass } from "./viewTools";
import { createElement } from "react";

import { keptAt } from "../model/additions";
import { pagesLabel } from "../model/pages";
import { useStore } from "../model/store";
import { keptIn, keptKnown } from "../pdf/items";
import { toggleAutoScroll, useAutoScroll } from "./autoScroll";
import { clickPage, deleteDraft, duplicateDraft, highlightPicked, placeAt, startWords } from "./addActions";
import { openContextMenu } from "./ContextMenu";
import { savePagesAsPictures } from "./exportActions";
import { Icons } from "./icons";
import { linkPicked } from "./linkActions";
import { placeNote } from "./noteActions";
import { addBlank, chosenPages, deleteChosen, duplicateChosen, saveChosenAsNew, turnChosen } from "./pageActions";
import { detectPlatform, shortcut } from "./platform";
import { markPicked } from "./redactActions";
import { openSearch, setQuery } from "./searchActions";
import type { ToolItem } from "./ToolMenu";

const icon = (I: (p: { size?: number }) => JSX.Element) => createElement(I, { size: 16 });

/** Copy words to the clipboard, saying how it went. */
function copyWords(words: string): void {
  const s = useStore.getState();
  void navigator.clipboard?.writeText(words).then(
    () => s.showToast("Copied.", "info"),
    () => s.showToast(`Couldn't copy: press ${shortcut(detectPlatform(), "C")} instead.`, "error"),
  );
}

/** The words picked with the mouse on the pages, if any. */
function pickedWords(): string {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed) return "";
  const node = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
  return node?.closest(".page") ? sel.toString() : "";
}

/** The page tools, for `page` (or all the picked pages, if it's one of them). */
function pageTools(page: number): ToolItem[] {
  const s = useStore.getState();
  const count = s.pdf?.sizes.length ?? 0;
  // A page that isn't picked becomes the page the tools work on (the picked ones are let go).
  if (!s.selected.includes(page)) {
    if (s.selected.length) s.setSelected([]);
    s.setCurrentPage(page);
  }
  const pages = chosenPages();
  const which = pagesLabel(pages);
  const these = pages.length === 1 ? "this page" : `these ${pages.length} pages`;
  return [
    { label: "Turn left", icon: icon(Icons.TurnLeft), run: () => void turnChosen(-90), group: true, title: `Turn ${which} a quarter turn anticlockwise` },
    { label: "Turn right", icon: icon(Icons.TurnRight), run: () => void turnChosen(90), title: `Turn ${which} a quarter turn clockwise` },
    { label: pages.length === 1 ? "Copy this page" : "Copy these pages", icon: icon(Icons.Copy), run: () => void duplicateChosen(), title: `Put a copy of ${which} just after ${pages.length === 1 ? "it" : "them"}` },
    { label: "Add a blank page after", icon: icon(Icons.AddPage), run: () => void addBlank(), title: `Add a blank page after ${which}` },
    { label: `Save ${these} as a new PDF`, icon: icon(Icons.SaveOut), run: () => void saveChosenAsNew(), group: true },
    { label: `Save ${these} as ${pages.length === 1 ? "a picture" : "pictures"}`, icon: icon(Icons.SavePicture), run: () => void savePagesAsPictures() },
    {
      label: pages.length === 1 ? "Delete this page" : "Delete these pages",
      icon: icon(Icons.Bin),
      run: () => void deleteChosen(),
      disabled: pages.length >= count,
      group: true,
      title: pages.length >= count ? "A PDF needs at least one page" : `Delete ${which} (Undo brings ${pages.length === 1 ? "it" : "them"} back)`,
    },
  ];
}

/** A right-click on page `page` at (x, y) points: the list for what's there. */
export function pageMenu(e: { clientX: number; clientY: number; preventDefault(): void }, page: number, x: number, y: number): void {
  const s = useStore.getState();
  if (!s.pdf || s.placing) return;
  const words = pickedWords();
  if (words) {
    e.preventDefault();
    const short = words.trim().replace(/\s+/g, " ");
    openContextMenu(e.clientX, e.clientY, `“${short.length > 28 ? `${short.slice(0, 27)}…` : short}”`, [
      { label: "Copy", icon: icon(Icons.Copy), run: () => copyWords(words), key: shortcut(detectPlatform(), "C") },
      { label: "Highlight", icon: icon(Icons.Highlight), run: () => void highlightPicked(), group: true },
      { label: "Underline", icon: icon(Icons.Underline), run: () => void highlightPicked("underline") },
      { label: "Cross out", icon: icon(Icons.CrossOut), run: () => void highlightPicked("crossout") },
      { label: "Make a link", icon: icon(Icons.Link), run: linkPicked },
      { label: "Black out", icon: icon(Icons.BlackOut), run: markPicked, title: "Mark the picked words to black out (for good, once you click “Black out for good”)" },
      {
        label: "Find these words",
        icon: icon(Icons.Search),
        group: true,
        run: () => {
          openSearch();
          setQuery(short);
        },
      },
    ]);
    return;
  }
  if (s.draft || s.note) return;
  e.preventDefault();
  const known = keptKnown(s.pdf.bytes);
  if (!known) void keptIn(s.pdf.bytes);
  const hit = known ? keptAt(known[page] ?? [], x, y, false) : null;
  const mine: ToolItem[] = hit
    ? [
        { label: "Change it", icon: icon(Icons.Pencil), run: () => void clickPage(page, x, y), title: "Open it to move, resize, restyle or retype it" },
        {
          label: "Make a copy",
          icon: icon(Icons.Copy),
          run: () => void clickPage(page, x, y).then((opened) => (opened ? duplicateDraft() : undefined)),
          key: shortcut(detectPlatform(), "D"),
        },
        { label: "Delete it", icon: icon(Icons.Bin), run: () => void clickPage(page, x, y).then((opened) => (opened ? deleteDraft() : undefined)), key: "Del" },
      ]
    : [
        {
          label: "Add words here",
          icon: icon(Icons.Words),
          run: () => void startWords().then(() => placeAt(page, x, y)),
          key: "T",
        },
        { label: "Add a note here", icon: icon(Icons.Note), run: () => placeNote(page, x, y), key: "N" },
        { label: "Zoom into an area", icon: icon(Icons.ZoomArea), run: startZoomBox, key: "Z", title: "Drag a box round the part of the page to see close up" },
        { label: "Magnifying glass", icon: icon(Icons.Search), run: toggleGlass, key: "G", title: "A round glass that follows the pointer and shows what's under it three times bigger (Esc or G puts it away)" },
        { label: "Copy a picture of an area", icon: icon(Icons.SavePicture), run: startAreaPicture, title: "Drag a box round part of the page to copy it as a picture, to paste into an email or a document" },
        { label: useAutoScroll.getState().on ? "Stop scrolling by itself" : "Scroll by itself", icon: icon(Icons.AutoScroll), run: toggleAutoScroll, group: true, title: "The pages glide up the window by themselves for hands-free reading (↑ slower, ↓ faster, Esc stops)" },
      ];
  openContextMenu(e.clientX, e.clientY, hit ? "What you added" : `Page ${page + 1}`, [...mine, ...pageTools(page)]);
}

/** A right-click on a page in the page list. */
export function thumbMenu(e: { clientX: number; clientY: number; preventDefault(): void }, page: number): void {
  if (!useStore.getState().pdf) return;
  e.preventDefault();
  const items = pageTools(page);
  const pages = chosenPages();
  openContextMenu(e.clientX, e.clientY, pages.length === 1 ? `Page ${page + 1}` : `${pages.length} pages picked`, items);
}

/**
 * Showing JuraPDF's carried fonts (public/fonts) on screen while words are
 * typed, so they look as they'll be written. Each is added to the browser
 * the first time it's picked.
 */
import { useEffect, useState } from "react";

import { fontFile, isLookAlike, partsOf, screenName, type WordsFont } from "../model/lookAlikes";

const added = new Map<string, Promise<void>>();

function addToBrowser(font: WordsFont): Promise<void> | null {
  if (!isLookAlike(font) || typeof FontFace === "undefined") return null;
  let p = added.get(font);
  if (!p) {
    const { bold, italic } = partsOf(font);
    const face = new FontFace(screenName(font), `url(${new URL(`${import.meta.env.BASE_URL}fonts/${fontFile(font)}`, document.baseURI).href})`, {
      weight: bold ? "700" : "400",
      style: italic ? "italic" : "normal",
    });
    p = face.load().then(
      (f) => void document.fonts.add(f),
      () => void added.delete(font),
    );
    added.set(font, p);
  }
  return p;
}

/** Make sure a carried font shows on screen; gives a number that changes once it has arrived (to measure again). */
export function useScreenFont(font: WordsFont): number {
  const [ready, setReady] = useState(0);
  useEffect(() => {
    let stop = false;
    void addToBrowser(font)?.then(() => !stop && setReady((n) => n + 1));
    return () => {
      stop = true;
    };
  }, [font]);
  return ready;
}

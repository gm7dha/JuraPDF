/**
 * Pack fonts on screen: loaded into the browser (from the same file the PDF
 * gets) the first time they're chosen, so typed words show in the very font
 * they'll be written in. Their heights are set from the font's own numbers,
 * so every browser places the words the same way (see packBaseline).
 */
import { useEffect, useState } from "react";

import { packFont, type PackFont } from "../model/fontPack";
import type { FontChoice } from "../model/watermark";
import { packFontFile } from "../pdf/packFonts";

const loading = new Map<string, Promise<boolean>>();
const ready = new Set<string>();

/** Load a pack font for the screen (once). True once it can be used. */
export function loadScreenFont(f: PackFont): Promise<boolean> {
  let p = loading.get(f.id);
  if (!p) {
    p = packFontFile(f)
      .then(async (bytes) => {
        const face = new FontFace(f.cssName, bytes.slice().buffer, {
          ascentOverride: `${f.family.ascent * 100}%`,
          descentOverride: `${f.family.descent * 100}%`,
          lineGapOverride: "0%",
        });
        await face.load();
        document.fonts.add(face);
        ready.add(f.id);
        return true;
      })
      .catch(() => {
        loading.delete(f.id);
        return false;
      });
    loading.set(f.id, p);
  }
  return p;
}

/** Whether a font choice can be shown on screen now (built-in ones always can); loads a pack font if needed. */
export function useScreenFont(choice: FontChoice): boolean {
  const pack = packFont(choice);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!pack || ready.has(pack.id)) return;
    let stop = false;
    void loadScreenFont(pack).then(() => !stop && setTick((t) => t + 1));
    return () => {
      stop = true;
    };
  }, [pack?.id]);
  return !pack || ready.has(pack.id);
}

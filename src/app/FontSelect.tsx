import type { ReactNode } from "react";

import { PACK_GROUPS, packFontsIn } from "../model/fontPack";
import { FONT_NAMES, type FontChoice } from "../model/watermark";

/** A list of fonts: the built-in ones every PDF reader has, then the font pack's, by kind. */
export function FontSelect({ value, onChange, label = "Font", extra }: { value: string; onChange: (f: FontChoice | string) => void; label?: string; extra?: ReactNode }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className="font-select">
      {extra}
      <optgroup label="Built into every PDF reader">
        {Object.entries(FONT_NAMES).map(([k, name]) => (
          <option key={k} value={k}>
            {name}
          </option>
        ))}
      </optgroup>
      {PACK_GROUPS.map((g) => (
        <optgroup key={g} label={`Font pack: ${g.toLowerCase()}`}>
          {packFontsIn(g).map((f) => (
            <option key={f.id} value={f.id} title={f.family.about}>
              {f.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

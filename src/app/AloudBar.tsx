/** While reading aloud: which page, pause or carry on, how fast, and stop. */
import { useState } from "react";

import { ALOUD_RATES, cleanRate, type AloudRate } from "../model/aloud";
import { useStore } from "../model/store";
import { Icons } from "./icons";
import { aloudRate, pauseReadingAloud, setAloudRate, stopReadingAloud } from "./readAloud";

export function AloudBar() {
  const aloud = useStore((s) => s.aloud);
  const [rate, setRate] = useState<AloudRate>(aloudRate);
  if (!aloud) return null;
  return (
    <div className="redact-bar aloud-bar" role="toolbar" aria-label="Reading aloud">
      <Icons.Speaker size={16} />
      <span className="redact-count">
        {aloud.paused ? "Paused on" : "Reading"} page {aloud.page + 1}
        {aloud.paused ? "" : " aloud"}
      </span>
      <label className="aloud-rate">
        <span className="muted small">Speed</span>
        <select
          value={rate}
          aria-label="Speed"
          onChange={(e) => {
            const r = cleanRate(e.target.value);
            setRate(r);
            setAloudRate(r);
          }}
        >
          {ALOUD_RATES.map((r) => (
            <option key={r} value={r}>
              {r === 1 ? "Normal" : `${r}×`}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="text-button" onClick={pauseReadingAloud}>
        {aloud.paused ? "Carry on" : "Pause"}
      </button>
      <button type="button" className="primary-button" onClick={stopReadingAloud}>
        Stop
      </button>
    </div>
  );
}

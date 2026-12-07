/**
 * The Measure tool's bar (what's measured, the kind of measuring and the
 * drawing's scale) and the measurement drawn over the page being measured.
 */
import { useState } from "react";

import { LENGTH_UNITS, MEASURE_COLOUR, MEASURE_MODES, measureText, ratioOf, ratioScale, SCALE_RATIOS, type LengthUnit, type MeasureMode } from "../model/measure";
import { useStore } from "../model/store";
import { Icons } from "./icons";
import { addMeasureToPage, finishMeasure, setMeasureMode, setMeasureScale, stopMeasuring, useMeasure } from "./measureActions";

export function MeasureBar() {
  const on = useStore((s) => s.placing?.kind === "measure");
  const m = useMeasure();
  const [custom, setCustom] = useState(false);
  if (!on) return null;
  const shown = m.hover && !m.done ? [...m.points, m.hover] : m.points;
  const result = measureText(m.mode, shown, m.scale);
  const hint = MEASURE_MODES.find((x) => x.mode === m.mode)!.hint;
  const ratio = ratioOf(m.scale);
  const preset = !custom && ratio !== null && m.scale.paperUnit === "mm" && m.scale.paper === 1 && SCALE_RATIOS.includes(ratio) ? String(ratio) : "custom";
  const canFinish = m.mode !== "distance" && !m.done && m.points.length >= (m.mode === "area" ? 3 : 2);
  return (
    <div className="redact-bar measure-bar" role="toolbar" aria-label="Measure">
      <Icons.Ruler size={16} />
      <div className="segmented three" role="radiogroup" aria-label="What to measure">
        {MEASURE_MODES.map(({ mode, name }) => (
          <button type="button" key={mode} role="radio" aria-checked={m.mode === mode} className={m.mode === mode ? "selected" : ""} onClick={() => setMeasureMode(mode as MeasureMode)}>
            {name}
          </button>
        ))}
      </div>
      <span className="redact-count measure-result" role="status" aria-live="polite">
        {result || (m.points.length ? hint.replace(/^Click two points$/, "Click the second point") : hint)}
      </span>
      <label className="measure-scale" title="The drawing's scale: 1:50 means 1 mm on the paper is 50 mm in real life">
        <span>Scale</span>
        <select
          className="text-box"
          value={preset}
          aria-label="Scale"
          onChange={(e) => {
            if (e.target.value === "custom") setCustom(true);
            else {
              setCustom(false);
              setMeasureScale(ratioScale(Number(e.target.value), m.scale.realUnit));
            }
          }}
        >
          {SCALE_RATIOS.map((n) => (
            <option key={n} value={n}>
              1:{n}
            </option>
          ))}
          <option value="custom">Your own…</option>
        </select>
      </label>
      {preset === "custom" && (
        <span className="measure-custom">
          <input className="text-box" type="number" min={0} step="any" value={m.scale.paper} aria-label="On the paper" onChange={(e) => setMeasureScale({ ...m.scale, paper: Number(e.target.value) })} />
          <select className="text-box" value={m.scale.paperUnit} aria-label="Paper unit" onChange={(e) => setMeasureScale({ ...m.scale, paperUnit: e.target.value as LengthUnit })}>
            {LENGTH_UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
          <span>=</span>
          <input className="text-box" type="number" min={0} step="any" value={m.scale.real} aria-label="In real life" onChange={(e) => setMeasureScale({ ...m.scale, real: Number(e.target.value) })} />
        </span>
      )}
      <select
        className="text-box measure-unit"
        value={m.scale.realUnit}
        aria-label="Measure in"
        title="The unit to measure in"
        onChange={(e) => {
          const unit = e.target.value as LengthUnit;
          setMeasureScale(preset === "custom" ? { ...m.scale, realUnit: unit } : ratioScale(ratio ?? 1, unit));
        }}
      >
        {LENGTH_UNITS.map((u) => (
          <option key={u}>{u}</option>
        ))}
      </select>
      {canFinish && (
        <button type="button" className="text-button" onClick={finishMeasure} title="Finish (or double-click the last point, or press Enter)">
          Finish
        </button>
      )}
      <button type="button" className="text-button" disabled={!m.done} onClick={() => void addMeasureToPage()} title="Draw this measurement onto the page, in red (it can be moved or changed later)">
        Add to page
      </button>
      <button type="button" className="primary-button" onClick={stopMeasuring}>
        Done
      </button>
    </div>
  );
}

/** The points, lines and size being measured, over the page. */
export function MeasureLayer({ index, scale }: { index: number; scale: number }) {
  const m = useMeasure();
  const on = useStore((s) => s.placing?.kind === "measure");
  const size = useStore((s) => s.pdf?.sizes[index]);
  if (!on || m.page !== index || !m.points.length || !size) return null;
  const pts = m.hover && !m.done ? [...m.points, m.hover] : m.points;
  const closed = m.mode === "area" && pts.length >= 3;
  const path = pts.map(([x, y], i) => `${i ? "L" : "M"}${x * scale} ${y * scale}`).join(" ") + (closed ? " Z" : "");
  const label = measureText(m.mode, pts, m.scale).replace(/ \(.*\)$/, "");
  const at = pts[pts.length - 1];
  return (
    <svg className="measure-layer" width={size[0] * scale} height={size[1] * scale} aria-hidden="true">
      {closed && <path d={path} fill={MEASURE_COLOUR} fillOpacity={0.12} stroke="none" />}
      <path d={path} fill="none" stroke={MEASURE_COLOUR} strokeWidth={1.5} strokeDasharray={m.done ? undefined : "5 3"} />
      {m.points.map(([x, y], i) => (
        <circle key={i} cx={x * scale} cy={y * scale} r={3.5} fill="#fff" stroke={MEASURE_COLOUR} strokeWidth={1.5} />
      ))}
      {label && (
        <text x={at[0] * scale + 8} y={at[1] * scale - 8} className="measure-label">
          {label}
        </text>
      )}
    </svg>
  );
}

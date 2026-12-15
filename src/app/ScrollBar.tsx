/** While the pages scroll by themselves: slower, faster, pause or carry on, and stop. */
import { speedLabel } from "../model/autoScroll";
import { useStore } from "../model/store";
import { changeScrollSpeed, pauseAutoScroll, stopAutoScroll, useAutoScroll } from "./autoScroll";
import { Icons } from "./icons";

export function ScrollBar() {
  const { on, paused, speed } = useAutoScroll();
  const onePage = useStore((s) => s.onePage);
  if (!on) return null;
  return (
    <div className="redact-bar scroll-bar" role="toolbar" aria-label="Scrolling by itself">
      <Icons.AutoScroll size={16} />
      <span className="redact-count">{paused ? "Paused" : onePage ? "Turning the pages by themselves" : "Scrolling by itself"}</span>
      <button type="button" className="icon-button small" onClick={() => changeScrollSpeed(-1)} aria-label="Slower" title="Slower (↑)">
        <Icons.Minus size={16} />
      </button>
      <span className="muted small scroll-speed" aria-live="polite">
        Speed {speedLabel(speed)}
      </span>
      <button type="button" className="icon-button small" onClick={() => changeScrollSpeed(1)} aria-label="Faster" title="Faster (↓)">
        <Icons.Plus size={16} />
      </button>
      <button type="button" className="text-button" onClick={pauseAutoScroll}>
        {paused ? "Carry on" : "Pause"}
      </button>
      <button type="button" className="primary-button" onClick={stopAutoScroll} title="Stop (Esc)">
        Stop
      </button>
    </div>
  );
}

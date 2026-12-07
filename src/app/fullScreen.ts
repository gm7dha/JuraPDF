/**
 * Reading full screen: the bars and page list go, the screen is filled, and
 * pages show one whole page at a time (the wheel, arrows or Space flip them).
 * Escape (or the Leave button) puts everything back as it was.
 */
import { useStore } from "../model/store";

let before: { onePage: boolean; sideBySide: boolean; sidebar: boolean } | null = null;

export async function startFullScreen(): Promise<void> {
  const s = useStore.getState();
  if (!s.pdf || s.fullScreen) return;
  before = { onePage: s.onePage, sideBySide: s.sideBySide, sidebar: s.sidebar };
  if (s.sidebar) s.toggleSidebar();
  if (!s.onePage) s.setOnePage(true);
  s.setFullScreen(true);
  try {
    await document.documentElement.requestFullscreen?.();
  } catch {
    // The browser said no (or can't): the bars are still hidden, which is most of it.
  }
}

export function stopFullScreen(): void {
  const s = useStore.getState();
  if (!s.fullScreen) return;
  s.setFullScreen(false);
  if (before) {
    if (before.sideBySide) s.setSideBySide(true);
    else if (!before.onePage) s.setOnePage(false);
    if (before.sidebar && !useStore.getState().sidebar) s.toggleSidebar();
  }
  before = null;
  if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
}

export const toggleFullScreen = () => (useStore.getState().fullScreen ? stopFullScreen() : void startFullScreen());

// Leaving the browser's full screen (Escape, F11) leaves reading full screen too.
if (typeof document !== "undefined")
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && useStore.getState().fullScreen) stopFullScreen();
  });

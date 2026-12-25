import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App, fetchDialogsLater } from "./app/App";
import "./app/styles.css";
import { useStore } from "./model/store";
import { initNightPages, initTheme } from "./app/theme";
import { keepRecentUpToDate } from "./app/recentFiles";
import { isInstalledApp } from "./app/install";
import { PACK_FONTS } from "./model/fontPack";
import { warmFontkit } from "./pdf/packFonts";
import { warmReader } from "./pdf/pdfjs";
import { installTooltips } from "./app/tooltips";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

// Keep a copy of the app on this computer so it works offline (live site only).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // Offline use just isn't available; everything else works.
    });
  });
}

// The browser smoke test (opened with ?smoke) reaches the store to check what's open.
if (new URLSearchParams(window.location.search).has("smoke")) {
  (window as unknown as { jurapdfStore: typeof useStore }).jurapdfStore = useStore;
}

// Light or dark, before the first paint.
initTheme();
initNightPages();
installTooltips();

// Installed as an app: fetch the font pack (and what writes it) once in the background, so every font works offline.
if (import.meta.env.PROD && isInstalledApp()) {
  window.addEventListener("load", () => {
    setTimeout(async () => {
      await warmFontkit();
      for (const f of PACK_FONTS) await fetch(`${import.meta.env.BASE_URL}${f.path}`).catch(() => undefined);
    }, 8000);
  });
}

// The windows (dialogs) are fetched once the app has started (they're left out of the first download).
// So do the PDF reader's helpers (they run beside the window), ready for the first PDF opened.
window.addEventListener("load", () => {
  fetchDialogsLater();
  if ("requestIdleCallback" in window) requestIdleCallback(() => warmReader(), { timeout: 1500 });
  else setTimeout(warmReader, 300);
});

// Recent PDFs (kept in this browser) for the start screen.
keepRecentUpToDate();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

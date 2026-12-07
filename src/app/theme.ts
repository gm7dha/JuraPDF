/**
 * Light or dark appearance. A choice for this computer (kept in the
 * browser, not in designs): light, dark, or the same as the computer.
 */
import { useStore } from "../model/store";

export type ThemeChoice = "light" | "dark" | "system";

// Where the choice is kept in this browser.
const KEY = "jurapdf.theme";

export function themeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

const systemDark = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-color-scheme: dark)").matches;

/** Light or dark, for a choice. */
export function resolveTheme(choice: ThemeChoice, prefersDark = systemDark()): "light" | "dark" {
  return choice === "system" ? (prefersDark ? "dark" : "light") : choice;
}

function apply() {
  const theme = resolveTheme(themeChoice());
  document.documentElement.dataset.theme = theme;
  useStore.getState().setTheme(theme);
}

export function setThemeChoice(choice: ThemeChoice): void {
  try {
    if (choice === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // Not kept for next time; still applied now.
  }
  const theme = choice === "system" ? resolveTheme("system") : choice;
  document.documentElement.dataset.theme = theme;
  useStore.getState().setTheme(theme);
}

/** Apply the saved choice, and follow the computer when that's the choice. */
export function initTheme(): void {
  apply();
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", () => {
    if (themeChoice() === "system") apply();
  });
}

// Night reading: the pages shown dark with light words (only on screen; printing and saving are untouched).
const NIGHT_KEY = "jurapdf.nightPages";

export function nightPages(): boolean {
  try {
    return localStorage.getItem(NIGHT_KEY) === "1";
  } catch {
    return false;
  }
}

export function setNightPages(on: boolean): void {
  try {
    localStorage.setItem(NIGHT_KEY, on ? "1" : "0");
  } catch {
    // Not kept for next time; still applied now.
  }
  if (on) document.documentElement.dataset.nightPages = "";
  else delete document.documentElement.dataset.nightPages;
}

/** Apply the saved night-reading choice (at the start). */
export function initNightPages(): void {
  if (nightPages()) document.documentElement.dataset.nightPages = "";
}

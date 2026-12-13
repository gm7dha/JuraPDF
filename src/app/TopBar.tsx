import { useEffect, useState } from "react";

import { nameFromFileName } from "../model/pdfFile";
import { hasUnsavedChanges, useStore } from "../model/store";
import { SHORT_VERSION } from "../version";
import { openFromFile, saveToFile } from "./fileActions";
import { Icons } from "./icons";
import { browserKind, installApp, installSteps, isInstalledApp, useCanInstall } from "./install";
import { LiveButton } from "./LiveButton";
import { Modal } from "./Modal";
import { detectPlatform, shortcut } from "./platform";
import { nightPages, setNightPages, setThemeChoice, themeChoice, type ThemeChoice } from "./theme";
import { versionIsNew } from "./WhatsNewDialog";
import { forgetAllRecent, recentIsOn, setRecentOn, useRecent } from "./recentFiles";

export function TopBar() {
  const pdf = useStore((s) => s.pdf);
  const savedAs = useStore((s) => s.savedAs);
  const unsaved = useStore(hasUnsavedChanges);
  const undoLabel = useStore((s) => s.past[s.past.length - 1]?.label);
  const redoLabel = useStore((s) => s.future[s.future.length - 1]?.label);
  const openDialog = useStore((s) => s.openDialog);
  const platform = detectPlatform();
  const canInstall = useCanInstall();
  const [installHelp, setInstallHelp] = useState(false);
  const installed = isInstalledApp();
  const [fresh, setFresh] = useState(versionIsNew);

  return (
    <header className="topbar">
      <div className="brand" title="JuraPDF">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={24} height={24} />
        <span>JuraPDF</span>
      </div>
      {pdf && (
        <span className="doc-title" title={pdf.fileName}>
          {nameFromFileName(pdf.fileName)}
        </span>
      )}
      {unsaved ? (
        <span className="save-state unsaved" title="You've changed this PDF. Click Save to keep the changes in a file on your computer.">
          Unsaved changes
        </span>
      ) : (
        savedAs && <span className="save-state">Saved · {savedAs}</span>
      )}
      <button
        type="button"
        className={`phase-badge${fresh ? " fresh" : ""}`}
        onClick={() => {
          setFresh(false);
          openDialog("whatsNew");
        }}
        title="Your JuraPDF version: click to see what's new"
      >
        {SHORT_VERSION}
        <span className="badge-extra"> preview</span>
        {fresh && <span className="badge-dot" aria-label="(new)" />}
      </button>
      <div className="topbar-spacer" />
      <button type="button" className="finder-button" onClick={() => openDialog("findTool")} title="Find any tool by name: type a few letters, or the word another PDF program uses (rotate, crop, redact…)">
        <Icons.Search size={16} />
        <span className="button-label">Find a tool</span>
        <kbd>/</kbd>
      </button>
      {!installed && (
        <button
          className="text-button"
          onClick={() => (canInstall ? void installApp() : setInstallHelp(true))}
          title="Install JuraPDF as an app on this computer. It then opens in its own window, works offline, and can open PDFs you double-click."
        >
          <Icons.Export size={18} style={{ transform: "rotate(180deg)" }} /> <span className="button-label minor">Install</span>
        </button>
      )}
      <button className="text-button" onClick={() => openDialog("newPdf")} title="Start a new PDF of blank pages (choose the paper size, which way round and how many)">
        <Icons.AddPage size={18} /> <span className="button-label minor later">New</span>
      </button>
      <button className="text-button" onClick={() => openDialog("batch")} title="Many PDFs at once: watermark, stamp, make smaller or resize a whole set of PDFs in one go (they come out in a zip file)">
        <Icons.Stack size={18} /> <span className="button-label minor later">Many</span>
      </button>
      <button className="text-button" onClick={() => void openFromFile()} title={`Open a PDF (${shortcut(platform, "O")}). You can also drag one onto the window.`}>
        <Icons.Open size={18} /> <span className="button-label minor later">Open</span>
      </button>
      {pdf && (
        <>
          <button className="icon-button" onClick={() => useStore.getState().undo()} disabled={!undoLabel} aria-label="Undo" title={undoLabel ? `Undo ${undoLabel} (${shortcut(platform, "Z")})` : "Nothing to undo"}>
            <Icons.Undo />
          </button>
          <button className="icon-button" onClick={() => useStore.getState().redo()} disabled={!redoLabel} aria-label="Redo" title={redoLabel ? `Redo ${redoLabel} (${shortcut(platform, "Y")})` : "Nothing to redo"}>
            <Icons.Redo />
          </button>
        </>
      )}
      {pdf && <LiveButton />}
      <button className="text-button topbar-watermark" onClick={() => openDialog("watermark")} disabled={!pdf} title="Add a watermark (words or a picture) to the pages, saved into the PDF">
        <Icons.Stamp size={18} /> <span className="button-label">Watermark</span>
      </button>
      <button className="text-button" onClick={() => openDialog("print")} disabled={!pdf} title={`Print, with an "Uncontrolled Document" and your own words as a watermark if you like (${shortcut(platform, "P")})`}>
        <Icons.Print size={18} /> <span className="button-label">Print</span>
      </button>
      <button className="primary-button" onClick={() => void saveToFile()} disabled={!pdf} title={`Save the PDF to your computer (${shortcut(platform, "S")})`}>
        <Icons.Save size={18} /> <span className="button-label">Save</span>
      </button>
      <SettingsMenu />
      <button className="icon-button" onClick={() => openDialog("help")} aria-label="Help and shortcuts" title="Help and shortcuts (?)">
        <Icons.Help />
      </button>
      {installHelp && (
        <Modal title="Install JuraPDF as an app" onClose={() => setInstallHelp(false)} width={480}>
          <p>Installed, JuraPDF opens in its own window, has its own icon, works without an internet connection, and can open PDFs you double-click.</p>
          <ol className="install-steps">
            {installSteps(browserKind()).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </Modal>
      )}
    </header>
  );
}

/** Settings: appearance (kept on this computer). */
function SettingsMenu() {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<ThemeChoice>(themeChoice);
  const [keep, setKeep] = useState(recentIsOn);
  const [night, setNight] = useState(nightPages);
  const recent = useRecent();
  // The menu is placed on the page itself (fixed), so the top bar's edge can't cut it off.
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.(".settings-menu, .settings-button")) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className="settings-wrap">
      <button
        className={`icon-button settings-button${open ? " active" : ""}`}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
          setOpen(!open);
        }}
        aria-label="Settings"
        aria-expanded={open}
        title="Settings: light or dark, night reading, recent PDFs"
      >
        <Icons.Settings />
      </button>
      {open && (
        <div className="settings-menu" role="dialog" aria-label="Settings" style={at ? { top: at.top, right: at.right } : undefined}>
          <div className="field-label">Appearance (this computer)</div>
          <div className="segmented three" role="radiogroup" aria-label="Appearance">
            {(
              [
                ["light", "Light"],
                ["dark", "Dark"],
                ["system", "Automatic"],
              ] as const
            ).map(([c, label]) => (
              <button
                type="button"
                key={c}
                role="radio"
                aria-checked={choice === c}
                className={choice === c ? "selected" : ""}
                title={c === "system" ? "Follow your computer's light or dark setting" : undefined}
                onClick={() => {
                  setThemeChoice(c);
                  setChoice(c);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="tick-line" title="Show the pages dark with light words, easier on the eyes at night. Only on screen: printing and saving are just as before.">
            <input
              type="checkbox"
              checked={night}
              onChange={(e) => {
                setNightPages(e.target.checked);
                setNight(e.target.checked);
              }}
            />
            Dark pages for reading at night
          </label>
          <p className="dialog-hint">Printing and saving always use the pages' own colours.</p>
          <div className="field-label">Recent PDFs</div>
          <label className="tick-line" title="Keep a copy of the PDFs you open in this browser, so the start screen can open them again where you left off, even with changes you hadn't saved">
            <input
              type="checkbox"
              checked={keep}
              onChange={(e) => {
                setRecentOn(e.target.checked);
                setKeep(e.target.checked);
              }}
            />
            Remember recent PDFs in this browser
          </label>
          {recent.length > 0 && (
            <button type="button" className="text-button small" onClick={() => void forgetAllRecent()} title="Take every PDF off the Recent list (the files on your computer aren't touched)">
              Forget {recent.length} recent PDF{recent.length === 1 ? "" : "s"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

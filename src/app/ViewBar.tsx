/** The bar under the top bar: the page list, which page you're on, the zoom, and the page buttons. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { pagesLabel, targetPages } from "../model/pages";
import { pageBoxText, pageFromTyped } from "../model/pageLabels";
import { usePageLabels } from "./labelActions";
import { useStore } from "../model/store";
import { paperName, sizeLabel } from "../model/pdfFile";
import { parseZoom, zoomIn, zoomLabel, zoomOut } from "../model/zoom";
import { SHAPE_NAMES, type ShapeKind } from "../model/additions";
import { cancelAdding, startChanging, startField, startInk, startPicture, startShape, startWords } from "./addActions";
import { Icons } from "./icons";
import { ToolMenu } from "./ToolMenu";
import { startMeasuring } from "./measureActions";
import { startFullScreen } from "./fullScreen";
import { canReadAloud, startReadingAloud, stopReadingAloud } from "./readAloud";
import { savePagesAsPictures, saveWordsAsText } from "./exportActions";
import { readWordsInPictures } from "./ocrActions";
import { readScannedPages } from "./scanActions";
import { emptyForm, fixAnswers, hasForm, setFormTabOrder } from "./formActions";
import { startComparing } from "./compareActions";
import { startTrimming, stopTrimming } from "./trimActions";
import { startLinking, stopLinking } from "./linkActions";
import { startNoting } from "./noteActions";
import { startMarking, stopMarking } from "./redactActions";
import { addBlank, deleteChosen, duplicateChosen, insertFromFile, moveChosen, reverseChosen, saveChosenAsNew, turnChosen } from "./pageActions";
import { detectPlatform, shortcut } from "./platform";
import { closeSearch, openSearch } from "./searchActions";

const SHAPES: { shape: ShapeKind; icon: (p: { size?: number }) => JSX.Element; tip: string; key: string }[] = [
  { shape: "highlight", icon: Icons.Highlight, tip: "Highlight: drag across words to colour them in, see-through so they still show (H)", key: "H" },
  { shape: "box", icon: Icons.Box, tip: "Draw a box: drag from one corner to the other; it can be filled in too (R)", key: "R" },
  { shape: "oval", icon: Icons.Oval, tip: "Draw an oval: drag across where it should go; it can be filled in too (O)", key: "O" },
  { shape: "line", icon: Icons.Line, tip: "Draw a line: drag from one end to the other (L)", key: "L" },
  { shape: "arrow", icon: Icons.Arrow, tip: "Draw an arrow: drag from its tail to where it points (A)", key: "A" },
  { shape: "callout", icon: Icons.Callout, tip: "Add a callout: words in a box with an arrow. Press on what it points at and drag to where the words go (Q)", key: "Q" },
  { shape: "cloud", icon: Icons.Cloud, tip: "Draw a revision cloud round something that changed: drag from one corner to the other (U)", key: "U" },
];

export function ViewBar() {
  const pdf = useStore((s) => s.pdf);
  const current = useStore((s) => s.currentPage);
  const zoom = useStore((s) => s.zoom);
  const shown = useStore((s) => s.shownZoom);
  const sidebar = useStore((s) => s.sidebar);
  const organizing = useStore((s) => s.organize);
  const placing = useStore((s) => s.placing?.kind ?? null);
  const draftKind = useStore((s) => s.draft?.kind ?? null);
  const placingShape = useStore((s) => (s.placing?.kind === "shape" ? s.placing.shape : null));
  const draftShape = useStore((s) => (s.draft?.kind === "shape" ? s.draft.shape : null));
  const reading = useStore((s) => s.reading);
  const changing = useStore((s) => s.placing?.kind === "change" || s.draft?.kind === "existing" || (s.draft?.kind === "words" && !!s.draft.cover) || (!!s.draft && "id" in s.draft && s.draft.id !== undefined));
  const fielding = useStore((s) => s.placing?.kind === "field" || (s.draft?.kind === "field" && s.draft.id === undefined));
  const marking = useStore((s) => s.placing?.kind === "redact");
  const comparing = useStore((s) => !!s.compare);
  const trimming = useStore((s) => s.placing?.kind === "trim");
  const measuringNow = useStore((s) => s.placing?.kind === "measure");
  const linking = useStore((s) => s.placing?.kind === "link");
  const aloud = useStore((s) => !!s.aloud);
  const noting = useStore((s) => s.placing?.kind === "note");
  const inking = useStore((s) => s.placing?.kind === "ink" || (s.draft?.kind === "ink" && s.draft.id === undefined));
  const selected = useStore((s) => s.selected);
  const onePage = useStore((s) => s.onePage);
  const sideBySide = useStore((s) => s.sideBySide);
  const searching = useStore((s) => !!s.search);
  const s = useStore.getState;
  const count = pdf?.sizes.length ?? 0;
  const platform = detectPlatform();

  const labels = usePageLabels();
  const box = pageBoxText(labels, current, count);
  const [pageText, setPageText] = useState(box.typed);
  useEffect(() => setPageText(box.typed), [box.typed, pdf]);
  // Whether this version has a form to fill in (for the form's own buttons).
  const [form, setForm] = useState(false);
  useEffect(() => {
    let stopped = false;
    if (!pdf) setForm(false);
    else void hasForm(pdf.doc).then((has) => !stopped && setForm(has));
    return () => {
      stopped = true;
    };
  }, [pdf?.doc]);
  const [zoomText, setZoomText] = useState(zoomLabel(shown));
  useEffect(() => setZoomText(zoomLabel(shown)), [shown]);

  // The tools for adding to a page. Those the bar has no room for (a narrower window) go in an "Add" list after it.
  const quickRef = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState(99);
  useLayoutEffect(() => {
    const el = quickRef.current;
    if (!el) return;
    const measure = () => {
      const right = el.clientWidth + 1;
      const buttons = [...el.children] as HTMLElement[];
      const n = buttons.findIndex((b) => b.offsetLeft - el.offsetLeft + b.offsetWidth > right);
      setFits(n < 0 ? buttons.length : n);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [!!pdf]);
  const quick: { label: string; Icon: (p: { size?: number }) => JSX.Element; run: () => void; title: string; active: boolean; key?: string }[] = [
    {
      label: "Change what's on a page",
      Icon: Icons.Pencil,
      run: () => (changing ? cancelAdding() : void startChanging()),
      title: "Change what's already on a page: click anything you added, a picture or some words to move, resize, restyle or delete it (E). Things you added can also be clicked any time.",
      active: changing,
      key: "E",
    },
    {
      label: "Add words",
      Icon: Icons.Words,
      run: () => (placing === "words" ? cancelAdding() : void startWords()),
      title: "Add words to a page: click where they should go, then type (T)",
      active: placing === "words" || (draftKind === "words" && !changing),
      key: "T",
    },
    {
      label: "Add a picture",
      Icon: Icons.Picture,
      run: () => (placing === "picture" ? cancelAdding() : void startPicture()),
      title: "Add a picture (PNG or JPG) to a page: choose it, then click where it should go",
      active: placing === "picture" || draftKind === "picture",
    },
    ...SHAPES.map(({ shape, icon, tip, key }) => {
      const on = placingShape === shape || draftShape === shape;
      return {
        label: shape === "highlight" ? "Highlight" : shape === "callout" ? "Add a callout" : `Draw ${shape === "oval" || shape === "arrow" ? "an" : "a"} ${SHAPE_NAMES[shape].toLowerCase()}`,
        Icon: icon,
        run: () => (on ? cancelAdding() : void startShape(shape)),
        title: tip,
        active: on,
        key,
      };
    }),
    {
      label: "Draw freehand",
      Icon: Icons.Pen,
      run: () => (inking ? cancelAdding() : void startInk()),
      title: "Draw freehand, like a pen: drag on a page, as many strokes as you like, then Done (P)",
      active: inking,
      key: "P",
    },
    {
      label: "Add a note",
      Icon: Icons.Note,
      run: () => (noting ? cancelAdding() : void startNoting()),
      title: "Add a sticky note: click where it goes and type a comment, which other PDF readers show too (N)",
      active: noting,
      key: "N",
    },
    { label: "Sign", Icon: Icons.Sign, run: () => s().openDialog("sign"), title: "Sign: draw, type or bring in your signature, then click where it goes (S)", active: false, key: "S" },
    {
      label: "Stamp",
      Icon: Icons.RubberStamp,
      run: () => s().openDialog("stamp"),
      title: "Stamp: APPROVED, RECEIVED, CONFIDENTIAL or your own words, with a name and the date if wanted (K)",
      active: false,
      key: "K",
    },
  ];

  if (!pdf) return null;
  const size = pdf.sizes[current];
  const pages = targetPages(selected, current, count);
  const which = pagesLabel(pages);
  const these = selected.length ? `the picked ${pages.length === 1 ? "page" : "pages"} (${which})` : `this page (${which})`;

  return (
    <div className="viewbar" role="toolbar" aria-label="Pages and zoom">
      <button
        type="button"
        className={`icon-button${sidebar ? " active" : ""}`}
        onClick={() => s().toggleSidebar()}
        aria-pressed={sidebar}
        aria-label="Page list"
        title={sidebar ? "Hide the pages and bookmarks" : "Show the pages and bookmarks"}
      >
        <Icons.Sidebar />
      </button>
      <span className="viewbar-divider" />
      <button type="button" className="icon-button" onClick={() => s().goToPage(current - 1)} disabled={current <= 0} aria-label="Previous page" title="Previous page (←)">
        <Icons.Up />
      </button>
      <button type="button" className="icon-button" onClick={() => s().goToPage(current + 1)} disabled={current >= count - 1} aria-label="Next page" title="Next page (→)">
        <Icons.Down />
      </button>
      <label className="page-number" title={labels ? "Type a page number (as printed on the page, like iii, or counting from the first page) and press Enter" : "Type a page number and press Enter"}>
        <span className="visually-hidden">Page</span>
        <input
          className="small-box"
          inputMode={labels ? "text" : "numeric"}
          style={labels ? { width: `${Math.min(10, Math.max(3, pageText.length + 1))}ch` } : undefined}
          value={pageText}
          aria-label="Page number"
          onChange={(e) => setPageText(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={() => setPageText(pageBoxText(labels, useStore.getState().currentPage, count).typed)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              const n = pageFromTyped(pageText, labels, count);
              if (n) s().goToPage(n - 1);
              (e.target as HTMLInputElement).blur();
            }
            if (e.key === "Escape") (e.target as HTMLInputElement).blur();
          }}
        />
        <span className="muted">{box.after}</span>
      </label>
      <button
        type="button"
        className={`icon-button${searching ? " active" : ""}`}
        onClick={() => (searching ? closeSearch() : openSearch())}
        aria-pressed={searching}
        aria-label="Find words"
        title={`Find words anywhere in the PDF (${shortcut(platform, "F")})`}
      >
        <Icons.Search />
      </button>
      <span className="viewbar-divider" />
      <button type="button" className="icon-button" onClick={() => s().setZoom(zoomOut(shown))} aria-label="Zoom out" title={`Zoom out (${shortcut(platform, "−")})`}>
        <Icons.Minus />
      </button>
      <input
        className="small-box zoom-box"
        value={zoomText}
        aria-label="Zoom"
        title="Type a zoom, e.g. 150%, and press Enter"
        onChange={(e) => setZoomText(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={() => setZoomText(zoomLabel(useStore.getState().shownZoom))}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            const z = parseZoom(zoomText);
            if (z) s().setZoom(z);
            (e.target as HTMLInputElement).blur();
          }
          if (e.key === "Escape") (e.target as HTMLInputElement).blur();
        }}
      />
      <button type="button" className="icon-button" onClick={() => s().setZoom(zoomIn(shown))} aria-label="Zoom in" title={`Zoom in (${shortcut(platform, "+")})`}>
        <Icons.Plus />
      </button>
      <button
        type="button"
        className={`icon-button${zoom === "width" ? " active" : ""}`}
        onClick={() => s().setZoom("width")}
        aria-pressed={zoom === "width"}
        aria-label="Fit to width"
        title={`Fit the page's width to the window (${shortcut(platform, "0")})`}
      >
        <Icons.FitWidth />
      </button>
      <button
        type="button"
        className={`icon-button${zoom === "page" ? " active" : ""}`}
        onClick={() => s().setZoom("page")}
        aria-pressed={zoom === "page"}
        aria-label="Fit whole page"
        title="Show the whole page"
      >
        <Icons.FitPage />
      </button>
      <button
        type="button"
        className={`icon-button${onePage ? " active" : ""}`}
        onClick={() => s().setOnePage(!onePage)}
        aria-pressed={onePage}
        aria-label="One page at a time"
        title={onePage ? "Show the pages one under another again" : "Show one whole page at a time: scrolling or the arrow keys flip to the next or previous page"}
      >
        <Icons.OnePage />
      </button>
      <button
        type="button"
        className={`icon-button${sideBySide && !onePage ? " active" : ""}`}
        onClick={() => s().setSideBySide(!(sideBySide && !onePage))}
        aria-pressed={sideBySide && !onePage}
        aria-label="Pages side by side"
        title={sideBySide && !onePage ? "Show the pages one under another again" : "Show the pages two side by side, like an open book"}
      >
        <Icons.TwoPages />
      </button>
      <button type="button" className="icon-button" onClick={() => void startFullScreen()} aria-label="Read full screen" title={`Read full screen: just the pages, one at a time (${shortcut(platform, "L")}; Escape to leave)`}>
        <Icons.FullScreen />
      </button>
      {canReadAloud() && (
        <button
          type="button"
          className={`icon-button${aloud ? " active" : ""}`}
          onClick={() => (aloud ? stopReadingAloud() : startReadingAloud())}
          aria-pressed={aloud}
          aria-label="Read aloud"
          title={aloud ? "Stop reading aloud" : "Read aloud: the page you're on, then the next, turning the pages as it goes"}
        >
          <Icons.Speaker />
        </button>
      )}
      <button type="button" className={`text-button compact${zoom === 1 ? " active" : ""}`} onClick={() => s().setZoom(1)} title={`Real size (${shortcut(platform, "1")})`}>
        100%
      </button>
      <span className="viewbar-divider" />
      <div className="quick-tools" role="group" aria-label="Add to a page" ref={quickRef}>
        {quick.map((t, i) => (
          <button
            key={t.label}
            type="button"
            className={`icon-button${t.active ? " active" : ""}`}
            onClick={t.run}
            aria-label={t.label}
            title={t.title}
            tabIndex={i < fits ? undefined : -1}
            aria-hidden={i < fits ? undefined : true}
          >
            <t.Icon />
          </button>
        ))}
      </div>
      {fits < quick.length && (
        <ToolMenu
          label="Add"
          icon={<Icons.Plus size={16} />}
          active={quick.slice(fits).some((t) => t.active)}
          title="More things to add to a page: the ones there isn't room for on this bar (a wider window shows them all)"
          items={quick.slice(fits).map((t) => ({ label: t.label, icon: <t.Icon size={16} />, run: t.run, title: t.title, active: t.active, key: t.key }))}
        />
      )}
      <span className="viewbar-divider" />
      <ToolMenu
        label="Pages"
        icon={<Icons.AddPage size={16} />}
        active={trimming || organizing}
        title={`Turn, move, delete, add, trim or save ${these}`}
        items={[
          {
            label: "Organize pages",
            icon: <Icons.Grid size={16} />,
            run: () => s().setOrganize(!s().organize),
            active: organizing,
            title: "See all the pages side by side in a grid, big enough to pick and drag into a new order",
          },
          { label: "Turn left", icon: <Icons.TurnLeft size={16} />, run: () => void turnChosen(-90), group: true, title: `Turn ${these} a quarter turn anticlockwise` },
          { label: "Turn right", icon: <Icons.TurnRight size={16} />, run: () => void turnChosen(90), title: `Turn ${these} a quarter turn clockwise` },
          { label: "Move up", icon: <Icons.MoveUp size={16} />, run: () => void moveChosen(-1), disabled: pages[0] === 0, title: `Move ${these} one place earlier (or drag pages in the page list)` },
          { label: "Move down", icon: <Icons.MoveDown size={16} />, run: () => void moveChosen(1), disabled: pages[pages.length - 1] === count - 1, title: `Move ${these} one place later (or drag pages in the page list)` },
          {
            label: "Delete pages",
            icon: <Icons.Bin size={16} />,
            run: () => void deleteChosen(),
            disabled: pages.length >= count,
            key: "Del",
            title: pages.length >= count ? "A PDF needs at least one page" : `Delete ${these} (Delete key when pages are picked)`,
          },
          {
            label: "Reverse page order",
            icon: <Icons.Reverse size={16} />,
            run: () => void reverseChosen(),
            disabled: count < 2,
            title: selected.length >= 2 ? `Turn the order of the picked pages (${which}) round, last first` : "Turn the order of all the pages round, last first (pick two or more pages to reverse just those)",
          },
          {
            label: "Fronts and backs together",
            icon: <Icons.Shuffle size={16} />,
            run: () => s().openDialog("scanOrder"),
            disabled: count < 2,
            title: "Double-sided pages scanned one side at a time (all the fronts, then all the backs)? This puts each back just after its front",
          },
          { label: "Copy pages", icon: <Icons.Copy size={16} />, run: () => void duplicateChosen(), title: `Put a copy of ${these} just after ${pages.length === 1 ? "it" : "them"}` },
          { label: "Add a blank page", icon: <Icons.AddPage size={16} />, run: () => void addBlank(), group: true, title: `Add a blank page after ${which}` },
          { label: "Bring in pages from another PDF or pictures", icon: <Icons.BringIn size={16} />, run: () => void insertFromFile(), title: `Bring in all the pages of another PDF, or pictures (PNG or JPG) as new pages, after ${which}` },
          {
            label: "Trim pages",
            icon: <Icons.Trim size={16} />,
            run: () => (trimming ? stopTrimming() : startTrimming()),
            active: trimming,
            key: "C",
            title: "Trim (crop) pages: drag a box round the part to keep, and the edges outside it are trimmed off this page or all of them",
          },
          {
            label: "Change paper size",
            icon: <Icons.PaperSize size={16} />,
            run: () => s().openDialog("paperSize"),
            title: "Make pages A4, Letter or another paper size: what's on them is shrunk or enlarged to fit, e.g. to make a mix of scans all the same size",
          },
          {
            label: "Page numbering",
            icon: <Icons.PageNumbers size={16} />,
            run: () => s().openDialog("pageLabels"),
            title: "Number the pages the way they're printed (e.g. i, ii, iii, then 1, 2, 3), in the page box and page list here and in other readers",
          },
          { label: "Save pages as a new PDF", icon: <Icons.SaveOut size={16} />, run: () => void saveChosenAsNew(), group: true, title: `Save ${these} as a new PDF` },
          { label: "Split into several PDFs", icon: <Icons.Split size={16} />, run: () => s().openDialog("split"), title: "Split this PDF into several PDFs: every so many pages, or at each bookmark (saved in a zip file)" },
          { label: "Save pages as pictures", icon: <Icons.SavePicture size={16} />, run: () => void savePagesAsPictures(), title: `Save ${these} as pictures (PNG; several pages come in a zip file)` },
        ]}
      />
      <ToolMenu
        label="More"
        icon={<Icons.Form size={16} />}
        active={fielding || marking || comparing || linking || measuringNow || reading !== null}
        title="Form boxes, headers and page numbers, black out, make smaller, compare and more"
        items={[
          {
            label: "Add a form box",
            icon: <Icons.Form size={16} />,
            run: () => (fielding ? cancelAdding() : void startField()),
            active: fielding,
            key: "F",
            title: "Add a form box: a box to type in, a tick box or a list to choose from, that Acrobat, Preview and other readers can fill in",
          },
          ...(form
            ? [
                {
                  label: "Change form boxes",
                  icon: <Icons.Form size={16} />,
                  run: () => s().openDialog("formBoxes"),
                  title: "Change several form boxes at once: line them up, make them the same size, space them out, make them required, or delete them",
                },
                { label: "Empty the form", icon: <Icons.Eraser size={16} />, run: () => void emptyForm(), title: "Empty the form: take out everything typed, ticked or picked in its boxes (Undo brings it back)" },
                { label: "Tab order: across, then down", icon: <Icons.Words size={16} />, run: () => void setFormTabOrder("rows"), title: "Tab goes along each row of form boxes, left to right, then down to the next row (like reading)" },
                { label: "Tab order: down, then across", icon: <Icons.Down size={16} />, run: () => void setFormTabOrder("columns"), title: "Tab goes down each column of form boxes, then across to the next column" },
                {
                  label: "Make the answers part of the pages",
                  icon: <Icons.Lock size={16} />,
                  run: () => void fixAnswers(),
                  title: "Make the answers part of the pages: what's filled in stays where it is, but the form boxes go, so nobody can change the answers (Undo brings them back)",
                },
              ]
            : []),
          {
            label: "Add a link",
            icon: <Icons.Link size={16} />,
            run: () => (linking ? stopLinking() : startLinking()),
            active: linking,
            group: true,
            key: shortcut(detectPlatform(), "K"),
            title: "Add a link: drag a box over words or a picture, then type a page number or web address for it to go to",
          },
          { label: "Headers and footers", icon: <Icons.PageNumbers size={16} />, run: () => s().openDialog("headers"), group: true, title: "Headers, footers and page numbers: words or numbers along the top and bottom of the pages (Bates numbers too)" },
          { label: "Watermark", icon: <Icons.Stamp size={16} />, run: () => s().openDialog("watermark"), title: "Add a watermark (words or a picture) to the pages, saved into the PDF" },
          {
            label: "Black out",
            icon: <Icons.BlackOut size={16} />,
            run: () => (marking ? stopMarking() : startMarking()),
            active: marking,
            key: "B",
            title: "Black out (redact): drag over words or pictures to hide them for good, so they can't be read, copied or found",
          },
          {
            label: "Read words in pictures",
            icon: <Icons.ReadWords size={16} />,
            run: () => void readWordsInPictures(),
            disabled: reading !== null,
            group: true,
            title: `Find the words in the pictures on ${which} (a scan or a photo), so they can be picked, copied and found`,
          },
          {
            label: "Read words on all scanned pages",
            icon: <Icons.ReadWords size={16} />,
            run: () => void readScannedPages(),
            disabled: reading !== null,
            title: "Find the words in every page that has none of its own (scans and photos), so the whole PDF can be searched",
          },
          { label: "Compare with another PDF", icon: <Icons.Compare size={16} />, run: () => (comparing ? s().setSidePane("changes") : void startComparing()), active: comparing, title: "Compare: find the words that differ between this PDF and another one (an older version, say)" },
          { label: "Revision table", icon: <Icons.Grid size={16} />, run: () => s().openDialog("revisions"), title: "Revision table: fill in a drawing's revisions (rev, date, what changed, by, checked) and put the table on a page or every page" },
          { label: "Compare drawings", icon: <Icons.Overlay size={16} />, run: () => s().openDialog("overlay"), title: "Compare drawings: lay this PDF over another (an older revision, say) to see what was added and taken away, in colour" },
          { label: "Measure", icon: <Icons.Ruler size={16} />, run: () => startMeasuring(), active: measuringNow, key: "M", title: "Measure distances, paths and areas on a drawing, at its scale (1:50 and so on)" },
          { label: "PDF details", icon: <Icons.Info size={16} />, run: () => s().openDialog("details"), title: "PDF details: the title, author, subject and keywords saved in the PDF, and facts about the file" },
          { label: "Lock with a password", icon: <Icons.Lock size={16} />, run: () => s().openDialog("lock"), title: "Save a copy that needs a password to open, and choose whether people may print it, copy from it or change it" },
          { label: "Remove hidden information", icon: <Icons.Eraser size={16} />, run: () => s().openDialog("sanitize"), title: "Before sending the PDF to someone: take out details, notes, attached files, form answers, scripts or bookmarks" },
          { label: "Make smaller", icon: <Icons.Squeeze size={16} />, run: () => s().openDialog("compress"), title: "Make smaller: shrink the PDF's big pictures and tidy it, for email or the web" },
          { label: "Save the words as text", icon: <Icons.SaveText size={16} />, run: () => void saveWordsAsText(), title: "Save all the words in this PDF as a text file" },
        ]}
      />
      <div className="topbar-spacer" />
      <span className="doc-facts muted" title="This page's paper size, how many pages the PDF has, and its file size">
        {size ? paperName(size[0], size[1]) : ""} · {count} {count === 1 ? "page" : "pages"} · {sizeLabel(pdf.bytes.length)}
      </span>
    </div>
  );
}

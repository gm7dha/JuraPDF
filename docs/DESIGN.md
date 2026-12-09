# JuraPDF — Design

JuraPDF is a free, open-source, browser-based **PDF viewer and editor**. It is the sister program of JuraCAD, JuraCUT
and JuraDAW: the same stack, look, install flow and ways of working.

**Who it's for:** someone who wants to read PDFs and make everyday changes to them (watermark them, add or take out
pages, fix a word, swap a picture, print) without paying for Acrobat or uploading private files to a website. Every
trade-off favours being easy to find your way round over professional depth.

## Goals

- Open any PDF and show it faithfully and quickly, however long it is.
- Make changes that are saved into a normal PDF that opens anywhere.
- Never upload anything: all the work happens in the browser. Works offline once installed.

**Not goals (for now):** filling in forms inside JuraPDF itself, digital signatures, optical character recognition (reading words
from scanned pages), real-time collaboration or cloud storage.

## Key decisions

| Area | Decision | Why |
| --- | --- | --- |
| Language and build | TypeScript, Vite | As the sister apps |
| UI | React + Zustand | As the sister apps |
| Reading and drawing PDFs | Mozilla's pdf.js (`pdfjs-dist`, Apache 2.0) in a worker | The most faithful free PDF renderer for browsers; writing one is not realistic |
| Writing PDFs (from v0.3) | `pdf-lib` (MIT) | Adds pages, words, pictures and drawing to existing PDFs in the browser |
| Reading words in pictures (from v0.6.4) | Tesseract (`tesseract.js` and its English data, Apache 2.0) in a worker | Kevin chose it (2026-11-25): the standard free reader; its ~7 MB of files ship with the app under `ocr/` and are fetched only when first used, then work offline |
| Edits | Kept as a list of changes, applied to the original file when saving | The original is never damaged; edits can be undone |
| Units | PDF points (1/72 in); 100% zoom = real size (96 CSS px per inch) | As Chrome's and Adobe's viewers |
| Delivery | PWA on GitHub Pages; opens `.pdf` files once installed | Installs on Windows and macOS, offline, free |
| Licence | MIT | Simple |

## Architecture

```
src/model      zoom.ts (zoom and page layout maths), pdfFile.ts (recognising and naming PDFs), printMark.ts (print watermark layout, page ranges), pages.ts (picking pages, new page orders), store.ts
src/model      watermark.ts (watermark choices and where each copy goes, turned pages included)
src/pdf        pdfjs.ts (loading, drawing pages and their words with pdf.js), watermark.ts (writing watermarks with pdf-lib), pages.ts (page changes with pdf-lib)
src/mcp        the Claude extension: server.ts, tools.ts, reading.ts (pdf.js in Node), session, live.ts, websocket.ts, files.ts
src/live       Live with Claude, shared by the app and the extension (protocol, client, Safari's link window)
src/app        React: TopBar (+ LiveButton, liveLink.ts), ViewBar (+ pageActions.ts), Thumbnails, PageView, PrintDialog (+ printing.ts), HelpDialog, PasswordDialog, App
tests          Vitest, pure code only;  scripts/smoke-test.mjs drives the built app in headless Chromium
```

## Roadmap

- **v0.1 (done)** — the viewer: open (button, drag and drop, double-click once installed), password-protected PDFs,
  page list, page numbers, zoom (fit width, whole page, real size, Ctrl + scroll), selectable words, save, install,
  light/dark.
- **v0.2 (done)** — **printing with a watermark** (the owner's first need, brought forward): all / current / chosen
  pages, each on paper of its own size; tick "Uncontrolled Document" and/or type your own Text (e.g. a work order number), written
  see-through red corner to corner across every printed page (pages are printed as 150 dpi pictures with the mark drawn
  on, as Firefox's viewer prints). Only the printout is marked.
- **v0.3 (done)** — **watermarks saved into the PDF**, with Undo/Redo: words or a picture (PNG/JPG, e.g. a logo); font, size, colour, see-through amount, angle
  (diagonal by default), position (nine spots, or tiled across the page), which pages (all, odd, even, a range), in
  front of or behind the page; live preview on the real pages; saved presets. An option to turn each page into a
  picture so the watermark can't be lifted off (says plainly that the words then can't be selected).
- **v0.4 (done)** — **pages**: pick pages in the page list (Ctrl/⌘-click, Shift-click), add blank pages, delete, drag
  to reorder or move up/down, turn, bring in pages from another PDF (joining), save chosen pages as a new PDF
  (splitting). Undo and redo for everything.
- **v0.5 (done)** — **JuraPDF with Claude** (asked for by the owner, as JuraCAD's and JuraDAW's): an extension for
  the Claude desktop app with tools to read, watermark and change pages of PDFs in a chosen folder, and Live with
  Claude on the PDF open in the tab.
- **v0.5.1 (done)** — **bookmarks** (asked for by the owner): a Bookmarks tab beside Pages in the side panel showing
  the PDF's outline (folding, the bookmark for the page being read marked); add one for the page being read, rename,
  delete, point at this page, move up/down/in/out. Written into the PDF's outline with pdf-lib, an undo step each.
- **v0.6 (done)** — **add words and pictures**: click on a page to place typed words (font, size, colour, several
  lines) or a PNG/JPG picture (drag to move, corner to size), Done writes them into the page; Claude's add_words and
  add_picture tools.
- **v0.6.2–v0.6.4 (done)** — shapes and highlights (v0.6.2); quicker one-page flips and Highlight for words picked
  with the mouse (v0.6.3); reading the words in pictures (scans, photos) so they can be picked and copied (v0.6.4).
- **v0.6.5 (done)** — **change what's already on a page**: move, resize, swap or delete pictures already on a page; fix
  words already on a page (the old words are covered with white and the new ones written in the closest matching font;
  short fixes only, as PDFs don't reflow).
- **v0.7 (done)** — **bring in and save out**: pictures (JPG/PNG) to new pages; pages to PNG (several in a zip); all the
  words out as text.
- **v0.7.1 (done)** — scanned pages unpacked by the browser (about ten times quicker), and one page at a time
  reads three pages ahead in the direction you're flicking.
- **v0.7.2 (done)** — **find words** (asked for by the owner): a search bar (Ctrl+F) that looks through every page,
  colours in each place found, counts them and goes to the next / previous one on any page; capitals and accents
  don't matter unless asked; looks again after every change; points out pages with no words (scans) and offers to
  read them.
- **v0.8 (done)** — **better editing** (asked for by the owner, "like Acrobat or Preview"): everything JuraPDF adds
  stays changeable (marked in the page and remembered, see CLAUDE.md); fixed words keep the PDF's own font, size and
  colour; filled and see-through shapes; freehand pen; underline and cross out picked words; colour swatches; tool
  shortcuts; nudge, copy, delete; Ctrl+Z within what's being placed.
- **v0.9 (done)** — **fillable forms** (asked for by the owner, as in Tungsten PDF): add text boxes, tick boxes and
  choice lists as real form fields that Acrobat and other readers can fill in; changeable like other additions.
- **v0.10 (done)** — **filling in forms** (asked for by the owner, as in Tungsten PDF): any PDF's form boxes (text, tick,
  round buttons, drop-down lists, lists) filled in on the page, each answer an undo step; empty the form; make the answers
  part of the pages (flatten); Claude's read_form and fill_form.
- **v0.11 (done)** — **headers, footers and page numbers** (Tungsten-style): six spots, {page}/{pages}/{date}/{file},
  start number, Bates numbers, page range, preview; replaceable and removable; Claude's add_headers.
- **v0.12 (done)** — **black out (redaction)**: mark by dragging, picked words or everything found; the marked pages
  are redrawn as pictures with black boxes (nothing underneath survives), their other words written back invisibly.
- **v0.13 (done)** — **sign**: draw, type (system handwriting fonts) or bring in a signature picture (paper made
  see-through), kept in localStorage, placed as a picture.
- **v0.14 (done)** — **sticky notes**: PDF Text notes (any reader's, with replies) shown as icons; add with a click,
  read, change (words, colour, name), drag to move, delete; a Notes tab in the side panel; Claude's read_notes,
  add_note, delete_note.
- **v0.15 (done)** — **make smaller**: pictures over what the largest page needs at 200/150/96 dpi are redrawn smaller
  in the browser (JPGs saved again; others kept lossless unless "as small as possible"), unused objects dropped,
  object streams; Claude's tidy_pdf (tidying only).
- **v0.16 (done)** — **stamps**: ready-made and own words, colour, name and date, drawn by the browser as a PNG
  and placed like a signature (changeable picture, "stamp “X” on page N").
- **v0.17 (done)** — **compare two PDFs**: both files' words read with pdf.js, compared word by word (Myers; since
  v0.23.1 long files are split at landmarks first, words or runs of words found once in
  each file in the same order, so any size compares), listed in a Changes tab (which scrolls on its own, the summary and buttons staying at the top; its colour key filters to put in, changed or taken out), coloured in on the pages, and marked for good as green highlights and
  red sticky notes (one undo step); Claude's compare_pdfs.
- **v0.18 (done)** — **trim pages** (crop): a dragged box becomes margins as shown, applied to the chosen pages as
  their crop box (the rest stays in the file; "Show whole pages" sets it back to the media box); JuraPDF's remembered
  additions move with the new corner; Claude's trim_pages.
- **v0.19 (done)** — **round buttons and date boxes**: round buttons are options of a radio group (pdf-lib `/Opt`),
  joined by set name; changing one rebuilds its set from the remembered options. Date boxes are text fields with
  Acrobat's `AFDate_FormatEx` / `AFDate_KeystrokeEx` actions, read back by JuraPDF (pdf.js `actions`, pdf-lib `AA`).
- **v0.20 (done)** — **list boxes and needed boxes**: list boxes are pdf-lib option lists (multi-select when "Pick
  several"); any form box can carry the Required flag (`required`, read by pdf.js and pdf-lib), shown in the fill-in
  layer with a red edge while empty.
- **v0.21 (done)** — **signature boxes**: an unsigned `/FT /Sig` field (made as a pdf-lib text field, then retyped, so
  turned pages place it right; no background, so a signature drawn on the page shows through). In the fill-in layer a
  click opens the Sign window for that box (`signBox` in the store) and the signature lands fitted in it (`fitInBox`).
- **v0.22 (done)** — **form boxes line up**: while a form box draft is dragged or sized, `snapMove` / `snapSize`
  (src/model/snap.ts) snap its edges and middle to the page's other form boxes (pdf.js `formBoxesOn`, less the box being
  changed) within `SNAP_POINTS` 4 pt, and its size to theirs, with pink guide lines; Alt turns it off.
- **v0.24 (done)** — **new PDF**: the New PDF window (TopBar "New", and the start screen) makes blank pages
  (`blankPdf` in src/pdf/pages.ts; sizes in src/model/newPdf.ts, shared with Claude's new_pdf) and opens them like a file.
- **v0.25 (done)** — **recent PDFs**: the start screen lists recent PDFs (IndexedDB, `src/app/recentFiles.ts`; rules in
  `src/model/recent.ts`), each kept with its bytes as they are now, the page being read and whether it has unsaved
  changes, so closing the tab loses nothing. Settings turns it off or forgets them.
- **v0.26 (done)** — **font pack**: 16 OFL families from Google Fonts in `public/fonts/` (static TTFs), listed in
  `src/model/fontPack.ts`; a font choice is a built-in font or "pack:<File>-<Style>". Written with pdf-lib + fontkit,
  subset; shown while typing via FontFace with the font's hhea heights as overrides (so `packBaseline` is right in every
  browser). Used by words, watermarks, headers and typed signatures. Claude's tools keep to the built-in fonts for now.
- **v0.27 (done)** — **tidier tools**: the ViewBar keeps the everyday adding tools as icons (`.quick-tools`, scrolls
  rather than being cut off) and moves the rest into two labelled lists (`ToolMenu.tsx`): Pages and More.
- **v0.28 (done)** — **reading comfort**: pages side by side (`layoutPages(…, sideBySide)` gives each page a `shift`
  from the middle; `resolveZoom` fits pairs, `pairSizes`), full screen reading (`fullScreen.ts`: bars hidden, one page
  at a time, the view put back on leaving) and dark pages at night (a CSS filter on the page pictures only).
- **v0.29 (done)** — **replies to notes**: `replyToNote` (src/pdf/notes.ts) writes a Text note with IRT → the note and
  RT /R on the same Rect, as Acrobat does; the note window has a reply box and a cross per reply (`removeNote` on the
  reply's id). Claude's reply_to_note.
- **v0.30 (done)** — **form Tab order**: `setTabOrder` (src/pdf/forms.ts) sorts each page's widgets within their
  /Annots slots by where they show (`tabOrder` rows or columns) and sets /Tabs /R or /C; FormLayer follows the page's
  /Tabs (`tabWaysIn`). More list: "Tab order: across, then down" / "down, then across".
- **v0.31 (done)** — **Claude and the font pack**: the extension carries public/fonts (with the OFL licences) and
  reads them from disk (`setPackFontSource`); add_words, add_watermark and add_headers take pack:<File>-<Style>.
- **v0.32 (done)** — **links work**: `pageLinks` (pdfjs.ts) reads a page's Link annotations (`linkBoxesFrom`, src/model/links.ts:
  safe web addresses only, `safeUrl`; GoTo destinations through `pageOf` from bookmarks.ts; Named next/previous/first/last);
  `LinksLayer.tsx` lays an `<a>` over each (new tab for web, `goToPage` for pages), hidden while a tool is in use.
- **v0.33 (done)** — **make links**: `addLink`/`removeLinksIn` (src/pdf/links.ts: a /Link with no border, Rect from the
  shown box through `toPageSpace`, /Dest [page /XYZ null null null] or a URI action); `linkTarget` reads what's typed;
  `linkActions.ts` + `LinkBar.tsx` (placing {kind: "link"}, `linkBox` in the store, Ctrl+K, picked words → `linkPicked`).
  Claude's add_link (take_off: true removes).
- **v0.34 (done)** — **PDF details**: `DetailsDialog.tsx` (More list); `readDetails`/`writeDetails` (src/pdf/details.ts: the
  Info dictionary, empty ones deleted, ModDate set, the catalog's XMP /Metadata taken out so Acrobat doesn't show the old
  title); `src/model/details.ts` pure. Claude's pdf_details.
- **v0.35 (done)** — **copy pages and split**: `duplicatePages` / `splitPdf` (src/pdf/pages.ts), `splitEvery` / `splitAt` /
  `partName` (src/model/pages.ts), `SplitDialog.tsx` (every N pages or at each top-level bookmark; a zip via `saveSplit`).
  Claude's copy_pages and split_pdf.
- **v0.36 (done)** — **read aloud**: `readAloud.ts` (the browser's speechSynthesis; `pageSpeech`/`speechPieces` in
  src/model/aloud.ts cut each page into short pieces; `aloud` in the store; `AloudBar.tsx`; speed in localStorage
  `jurapdf.aloudRate`; stops when another PDF opens).
- **v0.37 (done)** — **several pages on a sheet**: `sheetSize`/`sheetPlaces`/`sheetsOf` (src/model/printMark.ts), `sheetWithMarks`
  (printing.ts) draws each page at the size it takes on the sheet; the Print window's "Pages on each sheet" (1/2/4).
- **v0.38 (done)** — **Claude marks words to black out**: live only. mark_for_black_out finds words (`pageBoxes` in
  src/mcp/reading.ts + `findOnPage`/`lettersBox`) or takes boxes and sends them as a `marks` message (protocol.ts);
  the tab adds them to the black-out marks (`showMarks` in liveLink.ts) and replies `marked`. The user checks them and
  clicks "Black out for good" themselves, so a person stays in charge of a change that can't be taken back.
- **v0.39 (done)** — **change several form boxes at once**: `FormBoxesDialog.tsx` (More list, dialog "formBoxes") lists
  JuraPDF's form boxes (`formBoxesIn`, src/model/formBoxes.ts) with tick boxes; `changedBoxes` works out line up / same
  size / space out / required / letter size / delete by the first ticked on each page, and `changeItems`
  (src/pdf/additions.ts) writes them all in one version.
- **v0.40 (done)** — **attached files**: `src/pdf/attachments.ts` reads the catalog's /Names /EmbeddedFiles tree (Kids followed),
  unpacks a file (`attachmentBytes`), and writes the tree afresh as one sorted /Names list (`addAttachment` replaces one of
  the same name; `removeAttachment`); the side panel's Files tab (`AttachmentsList.tsx`, `attachmentActions.ts`, drop files
  on it to attach). Files are only saved out, never opened. Claude's attached_files and attach_file.
- **v0.41 (done)** — **Organize pages**: `organize` in the store (not remembered; `gridSize` is, localStorage
  `jurapdf.gridSize`); the side panel covers the workspace (`.workspace.organizing`) with `OrganizeBar` over the
  Thumbnails list laid out by `thumbGrid` (src/model/sidePanel.ts); drops go before/after by which half across;
  double-click reads a page. The page view stays laid out underneath.
- **v0.42 (done)** — **Claude changes form boxes**: change_form_boxes (src/mcp/tools.ts) picks JuraPDF's form boxes by
  name (a round-button set by its name) or page, runs the v0.39 changes through `changedBoxes` in turn (and, for one box,
  x/y/width/height/new_name/choices), and writes the result with `changeItems`; read_form gives where JuraPDF's boxes
  sit. `changeOn` (src/pdf/additions.ts) now puts a box's answer back after changing it (`answerIn`/`putBack` in
  src/pdf/forms.ts), so typed words and ticks survive in the app's window too. `sameBox` compares items whatever
  their key order.
- **v0.43 (done)** — **page labels**: `src/model/pageLabels.ts` pure (`LabelRange` from/style/prefix/start, `cleanRanges`,
  `labelsFor`, `romanOf`, `lettersOf`, `pageFromTyped`, `pageBoxText`); `src/pdf/pageLabels.ts` reads and writes the
  catalog's /PageLabels number tree (Kids followed). The app shows pdf.js's `getPageLabels()` (`usePageLabels` in
  `labelActions.ts`, per version) in the ViewBar page box and the page list; `PageLabelsDialog.tsx` (Pages list) changes
  them. Claude's number_pages; describe_pdf mentions them. Ranges stay by page position when pages move.
- **v0.44 (done)** — **find and replace**: the search bar's Replace row (`replace` in `SearchState`, Ctrl+H).
  `replaceFound` (src/app/replaceActions.ts) turns hits into per-bit edits (`editsFor`/`applyEdits`, src/model/replace.ts);
  `pageBitDetails` (pdfjs.ts) gives each bit its run, box and JuraPDF mark (marked content). Page words: each changed run
  becomes a covered words item (`wordsChangeFor` in addActions.ts, shared with the pencil); JuraPDF's own words are changed
  in place (`replaceInText`). One version: `changeItems` then `addItems`. Search leaves out bits under JuraPDF's covers
  (`hiddenBits`, read via `keptKnown`, or `keptIn` in the background and then looked through again, so the first search
  stays quick). Claude's replace_words shares `planReplace`/`changedWords` (black on white: Node can't read colours).
- **v0.45 (done)** — **remove hidden information**: `src/model/sanitize.ts` (kinds, labels), `src/pdf/sanitize.ts`
  (`hiddenIn` counts details/Info + XMP, notes = annotations other than links/form boxes/popups, attached files incl.
  FileAttachment notes, form answers via `answerIn`, scripts (Names/JavaScript, JS OpenAction, every AA, JS link actions),
  bookmarks, and covered words; `removeHidden` takes the chosen kinds out and always `dropUnused`). `SanitizeDialog.tsx`
  (More list, dialog "sanitize"). Claude's remove_hidden_info.
- **v0.46 (done)** — **measure**: `src/model/measure.ts` pure (scales, `realPerPoint`, `pathLength`, `polygonArea`,
  `measureText`, `snapAngle`, `measureItems` for Add to page); `src/app/measureActions.ts` (its own small zustand store
  `useMeasure`, scale in localStorage `jurapdf.measureScale`), `MeasureBar.tsx` (bar + `MeasureLayer` SVG over the page),
  `placing` {kind: "measure"}; PageView sends clicks, moves and double-clicks; key M, Enter, Backspace, Esc.
- **v0.47 (done)** — **change paper size**: `src/model/paperSize.ts` pure (`paperFor`, `resizeFor` scale-to-fit or keep,
  centred; `resizeItem`, `paperName`, `sizesSummary`, `cleanPaper` for localStorage `jurapdf.paperSize`); `resizePages` in
  src/pdf/pages.ts wraps the page's drawing in `q s 0 0 s ox oy cm … Q`, sets the media and crop boxes, moves annotation
  Rect/QuadPoints/Vertices/L/InkList and `/JuraPDFItems`. `PaperSizeDialog.tsx` (Pages list, dialog "paperSize"). Claude's
  change_paper_size.
- **v0.48 (done)** — **reverse pages / fronts and backs together**: `reversedOrder`, `frontsAndBacks`, `orderPreview` in
  src/model/pages.ts; `reverseChosen`/`joinFrontsAndBacks` in pageActions.ts; `ScanOrderDialog.tsx` (dialog "scanOrder").
  Claude's reorder_pages.
- **v0.49 (done)** — **scans made searchable**: `letterCounts` (pdfjs.ts), `pagesWithoutWords`/`offerToRead`/`scanOfferText`
  (src/model/ocr.ts), `scanActions.ts` (checks each newly opened PDF in the background, `useScan` store, `readScannedPages`,
  `declineScanOffer`), `ScanBar.tsx` (the offer, then progress with Stop: `stopReadingWords` in ocrActions.ts, which now
  takes a page list). More list "Read words on all scanned pages".
- **v0.50 (done)** — **my stamps, stamp every page**: `StampSettings.extra`; `cleanMyStamps`/`withMyStamp`/`isMyStamp`/
  `myStampLabel` (localStorage `jurapdf.myStamps`), `STAMP_SPOTS`/`stampSpotOn` (localStorage `jurapdf.stampSpot`) in
  src/model/stamps.ts; `stampEveryPage` in StampDialog.tsx (one `addItems` call; `drawItem` embeds a new picture once per call).
- **v0.51 (done)** — **many PDFs at once**: `src/model/batch.ts` pure (`BATCH_KINDS`, `BatchJob`, `batchNames`, `batchZipName`,
  `batchSummary`); `src/app/batchActions.ts` `runBatch` (watermark from the Watermark window's remembered settings, stamp via
  `stampBytes`, `squeeze` with the browser `painter`, `resizePages`); `BatchDialog.tsx` (dialog "batch", TopBar "Many", start screen).
- **v0.52 (done)** — **lock with a password**: `src/pdf/lock.ts` `lockPdf` (standard security handler V5/R6, AES-256: every
  string and stream encrypted with a random file key via WebCrypto (Node too), `hashR6` = ISO 32000-2 algorithm 2.B, random owner
  password, /Perms; saved without object streams), `src/model/lock.ts` pure (`permissionBits`, `passwordProblem`, `allowedText`,
  `lockedName`), `LockDialog.tsx` (More list, dialog "lock"; saves a copy, the open PDF unchanged). Claude's lock_pdf.
- **v0.53 (done)** — **join or print many PDFs**: batch kinds "join" and "print" (`isAllInOne`, `joinedName`, `joinStarts`);
  `joinPdfs` in src/pdf/pages.ts; batchActions `allInOne` (join → `writeBookmarks` one per PDF → save; print → pdf.js →
  `printPages` with the print watermark, shared with the Print window by `rememberedMark`/`rememberMark`). The list can be reordered.
- **v0.54 (done)** — **compare drawings (overlay)**: `src/model/overlay.ts` pure (`overlayPixels`: ink on both grey, only the other
  PDF red, only this one green; `differs`, `overlayText`, `overlayScale`, `matchingPage`, `changedPagesText`); `OverlayDialog.tsx`
  (More list, dialog "overlay": both pages drawn by pdf.js at one scale from their top-left, Check every page at 0.75 px/pt, Save
  as a PDF at 150 dpi through `picturesPdf` in src/pdf/pages.ts).
- **v0.55 (done)** — **revision clouds**: `ShapeKind` "cloud" (key U); `cloudPath`/`cloudArc` in src/model/additions.ts give the
  outline as an SVG path (y down) for ShapeDraft and for pdf-lib's `drawSvgPath`; can be filled; picked by its edge like a box.
- **v0.56 (done)** — **callouts**: `ShapeKind` "callout" (key Q) with `text`/`size` on ShapeItem; `calloutLayout` (pure: box centred
  on (x2, y2) sized by a `widthOf`, arrow from the box's edge to (x1, y1), `covers` for picking) used by ShapeDraft (canvas-measured
  Helvetica/Arial, a textarea in its bar) and `drawCallout` in src/pdf/additions.ts (Helvetica, through `toPageSpace`). Claude: add_shape text/size.
- **v0.57 (done)** — **revision table**: `src/model/revisions.ts` pure (`cleanTable` for localStorage `jurapdf.revisions`, `nextRev`,
  `newRow`, `tableDate`, `tableLayout`, `tableLabel`); `RevisionDialog.tsx` (More list, dialog "revisions") draws it on a canvas
  at 4 px/pt (`drawTable`) and places it like a stamp: `placePicture`, or `stampEveryPage` at a `STAMP_SPOTS` spot (localStorage `jurapdf.revisionSpot`).
- **Next (Tungsten-style)** — more form tools.
- **Later** — more Tungsten-style form tools.

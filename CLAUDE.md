# Notes for Claude working on JuraPDF

- The owner is a hobbyist with no coding background who directs the work. Explain changes in plain English
  in pull requests, and keep the app's wording friendly and jargon-free ("page", "words", "picture", "see-through",
  never "annotation", "XObject", "opacity" or "flatten" without saying what it means).
- The owner has said to merge PRs without asking once CI passes (squash merge), then tell them what changed so
  they can try it on the live site.
- JuraPDF is the sister app of JuraCAD, JuraCUT and JuraDAW (github.com/gm7dha/…): the same stack, look, install
  flow and ways of working. When something exists in JuraCUT (a dialog, a helper, a test pattern), copy how it's done
  there: `styles.css`, `Modal`, `TopBar`'s settings menu, `popupGuard.ts`, `theme.ts`, `install.ts`, `download.ts`,
  `platform.ts`, `easterEgg.ts` and the smoke test all began as JuraCUT's. Design and roadmap: `docs/DESIGN.md`.
- Stack: TypeScript (strict, no unused locals or parameters), React 18, Vite 5, Zustand 5. PDFs are read and drawn by
  `pdfjs-dist` (pinned; `src/pdf/pdfjs.ts` is the only file that talks to it, besides the page-drawing worker `src/pdf/drawWorker.ts`). Writing PDFs (watermarks and every edit
  after) uses `pdf-lib` (MIT, pinned), only in `src/pdf/`. Reading words in pictures uses `tesseract.js` 5.1.1 with
  `@tesseract.js-data/eng` (Apache 2.0, pinned; Kevin chose it), only in `src/pdf/ocr.ts`, loaded on first use. Pack fonts are
  written with `@pdf-lib/fontkit` (MIT, pinned; Kevin asked for font packs), only in `src/pdf/packFonts.ts`, imported on first use
  (v0.34.1: it was over a third of the first download; `warmFontkit` fetches it for installed apps). No other runtime
  dependencies, no CDNs: everything works offline.
- pdf.js's character maps and standard fonts are served from `node_modules` in dev and copied to `dist/pdfjs/` by the
  plugin in `vite.config.ts`. The worker comes from `virtual:pdfjs-worker-url` (`pdfjsWorker` in vite.config.ts): pdf.js's
  worker with JPGs carrying EXIF sent to pdf.js's own decoder, so `isImageDecoderSupported: true` (the browser unpacks
  other JPGs, ~10× quicker) can't turn photos; the build fails if the patched spot moves. The smoke test checks it.
- Units: page sizes are PDF points (72 to the inch), as pdf.js gives them (already turned for rotated pages). At 100%
  a page shows at real size: `CSS_PER_PT` = 96 / 72 CSS pixels per point (`src/model/zoom.ts`).
- The page view (`src/app/PageView.tsx`) lays every page out from `layoutPages` (pure) but only puts pages within 2.5
  windows on the page (`pagesInView`, found by halving), and only draws those within 1.5 (IntersectionObserver), letting
  far ones go (v0.57.3: drawn one or two at a time, nearest the window first, by `drawQueue` (src/model/drawQueue.ts) in pageCanvases.ts;
  `drawStill` hands each finished drawing to a "bitmaprenderer" canvas, so scrolling never re-copies it: read one with `pixelsOf`,
  or `window.readable` in the smoke test; the words layer waits until the page is drawn and the browser is idle; the wheel
  listener is passive unless one page at a time, Ctrl/⌘ held or a trackpad seen (`looksLikeTrackpad`); `npm run bench:scroll`).
  v0.65: `drawStill` hands pages to two page-drawing workers (`src/pdf/drawWorker.ts`, pdf.js again, each with its own reader worker; `drawOffThread.ts`
  sends each version's bytes on first draw (≤ 80 MB), fonts via the worker's `self.fonts`, a stand-in `ownerDocument`); a failure draws that version in the
  window (`drawHere`), three (or no worker fonts) draw everything there; localStorage `jurapdf.drawHere` (HERE=1 in bench:flick and bench) turns it off.
  v0.73.1: `warmReader` (pdfjs.ts, from main.tsx at idle after load) starts pdf.js's reader worker early (open ~440 → ~370 ms on 500 pages; starting
  the drawing workers early too gained nothing). `drawQueue` jobs at or past `LATER` (thumbnails, drawAhead, warmAround) share one place, so
  the other is free for pages near the window; pages one under another also `drawAhead` the next three pages when `currentPage` changes.
  Reading pdf-lib's sizes alongside pdf.js's open gained nothing (both need the main thread). Bench noise here is ±80 ms: compare medians of repeats.
  v0.71: a version is sent to every worker on its first draw and drawn in the window until one answers `opened`; workers keep 4 versions and say
  `closed` when they let one go (a draw that finds it gone fails `notOpen`: that page only is drawn in the window). `jurapdf.drawers` (DRAWERS=n) sets how many.
  v0.58: `drawStill` draws on an OffscreenCanvas and hands it over with `transferToImageBitmap` (falls back to a canvas once if that fails);
  kept drawings share a pixel budget (`MOST_PIXELS`, at least 8 for the version on show); a page not yet drawn shows `quickPicture`
  (another kept drawing or the thumbnail, `keepSmall`) in `.page-quick` with class `preview`; `drawAhead` goes by distance from
  `readingPage` and skips pages over 4 away; `npm run bench:flick` (ONE=1 one page at a time, SCANS=1 photo pages, GAP ms between flips).
  The page list does the same (`thumbLayout`, absolutely placed pictures). Speed (`npm run bench`, a
  2,000-page PDF): edits keep the pdf-lib document they saved (`saveEdited`/`loadForEditing` in src/pdf/watermark.ts,
  keyed by the saved bytes; pdf-lib's page list is refreshed as removePage leaves it stale), load and save in one go,
  and `keptSizes` gives the new sizes; a newly opened PDF is primed in the background (`primeForEditing`), or for
  more than 300 pages read with pdf-lib for its sizes (`sizesNow`). On a zoom change the old canvas is stretched until the new one is
  drawn (a short delay), and `keepSpotInView` keeps the same spot under the pointer / at the top. The words layer is
  pdf.js's `TextLayer`, built once per page at scale 1 and resized by the `--scale-factor` CSS variable.
- Everything outside `src/app` and `src/pdf` is pure and tested in Node (`tests/*.test.ts`). `scripts/smoke-test.mjs`
  builds a small PDF itself, drops it on the built app in headless Chromium and checks drawing, words, page moves, zoom,
  save, help and dark mode; it fails on any console error. `?smoke` exposes the store as `window.jurapdfStore`.
- Printing (`src/app/printing.ts`): chosen pages drawn at 150 dpi, the print watermark (`src/model/printMark.ts`:
  "UNCONTROLLED DOCUMENT" and/or the "Text" box's words, printed as typed, see-through red, corner to corner) drawn on, then shown as pictures in
  a hidden iframe with one `@page` size per page and printed. v0.37: 2 or 4 pages to a sheet (`sheetWithMarks`, `sheetPlaces` in printMark.ts). The owner asked for these two options on the Print
  window (the box is called "Text" so it can hold a work order number or anything else); keep that wording.
- Edits: each change makes a new version of the whole file (`applyChange` in `src/app/editing.ts` → `changePdf` in the
  store, which keeps up to 20 earlier versions for Undo/Redo, each with its own pdf.js document on one shared worker).
  `savedBytes` marks the version last opened or saved; anything else is "Unsaved changes". `openId` changes only when a
  new file is opened (the page view goes back to the top only then).
- Watermarks (`src/model/watermark.ts` pure layout, `src/pdf/watermark.ts` writing): positions are worked out "as
  shown" (y up, after the page's own turn) and turned into the page's space by `toPageSpace`; text is written with the
  14 standard fonts (WinAnsi letters only, explained kindly otherwise). In front: the page's own drawing is wrapped in
  q/Q first; behind: the watermark's stream goes first. Locked (encrypted) PDFs are turned away with `LockedPdf`.
  `tests/watermark.test.ts` reads the result back with pdf.js (legacy build) to check where the words landed.
- One page at a time (`onePage` in the store, remembered in localStorage `jurapdf.onePage`): PageView lays out only
  the page being read (fitted on its own, zoom "page"); the wheel flips pages through `wheelFlip` (zoom.ts) once a
  zoomed-in page can't scroll further (`wheelResting`: a glide is let go by after a flip, a fresh flick after a pause isn't), the pages
  ahead are drawn early (`pagesAhead` in zoom.ts: three on in the flick direction, one back; `drawAhead` in `src/app/pageCanvases.ts`, which keeps the last 8 drawings per version for any slot), and App's shortcuts flip with ↑/↓/Page Up/Page Down.
- Pages (`src/model/pages.ts` pure: picking and new orders; `src/pdf/pages.ts` writing): the page tools in the
  ViewBar's Pages list (v0.27: `ToolMenu.tsx`; the smoke test and bench open lists with `toolButton`; less-used tools are in its More list) (`src/app/pageActions.ts`) work on the picked pages (`selected` in the store, cleared by every change, plain
  click = just go to the page) or else the page being read. Thumbnails are drag sources and drop targets for moving.
- Bookmarks (`src/model/bookmarks.ts` pure tree changes by path; `src/pdf/bookmarks.ts` reads them from a pdf.js
  document it's given and writes the whole outline with pdf-lib): the side panel (`SidePanel.tsx`, `sidePane` in the
  store, remembered in localStorage `jurapdf.sidePane`) has Pages and Bookmarks tabs. Its width (`sideWidth` per pane, localStorage `jurapdf.sideWidth`, rules in
  `src/model/sidePanel.ts`) is dragged by its right edge; thumbnails are drawn at `thumbWidthFor` once a drag pauses.
  v0.41 Organize pages (`organize`/`gridSize` in the store, Pages list): the panel covers the workspace, Thumbnails laid out by
  `thumbGrid` (left/right halves for drops), `OrganizeBar` in SidePanel.tsx; Esc or a double-click leaves. `bookmarkActions.ts` keeps each
  version's tree (with folding) in a WeakMap by pdf.js document; every change writes a new version (one undo step).
  pdf-lib keeps page objects when pages move, so bookmarks follow them; ones to deleted pages show as going nowhere.
- Adding words and pictures (`src/model/additions.ts` pure: positions in points "as shown" from the top-left, line
  starts using `BASELINE` per font so the PDF words land where the screen font showed them; `src/pdf/additions.ts`
  writes them through `toPageSpace`, in front, wrapped like a watermark): `addActions.ts` runs placing (`placing` in
  the store: the next click on a page) and the `draft` (`DraftBox.tsx`, drawn inside the page at `cssScale`), Done
  writes one undo step. Live with Claude is busy while either is open. Claude tools: add_words, add_picture, add_shape (with fill and see_through), add_form_box. Shapes (`ShapeItem`:
  highlight, box, oval, line, arrow, cloud (v0.55, revision cloud: `cloudPath` SVG bumps, key U), callout (v0.56, key Q: `text`/`size`, `calloutLayout` box round (x2,y2), arrow to (x1,y1), `drawCallout`) from (x1,y1) to (x2,y2); `addShape`, a highlight see-through with Multiply) are drawn by
  dragging on the page (PageView's pointerdown while `placing` is a shape) and changed in `ShapeDraft.tsx` (an SVG over the page). Words picked with the mouse get `PickedWordsBar` (Highlight, Copy):
  `pickedWordBoxes` reads the selection's boxes from the words layers, `highlightsFor` joins them per line, `addShapes` writes them as one step.
- Everything JuraPDF adds stays changeable (v0.8, `src/pdf/items.ts`): `addItems` draws each addition between
  `/JuraPDF<id> BMC … EMC` and remembers it (`Kept`: id, item, box) as JSON in the page's `/JuraPDFItems`; `changeItem`
  cuts the marked span out (`removeMarked`) and draws it again on top (pictures reuse their image by name). `keptIn`
  reads them per version (WeakMap by bytes, filled by `noteKept` after each write); `keptAt`/`hits` (model) pick one by a
  click: a plain click on the page (`clickPage`) or the pencil opens it as a draft with `id`, and `Underneath`
  (DraftBox) shows the page without it (`pageWithout`, a one-page copy). Drafts: `markDraft`/`undoDraft` (Ctrl+Z inside
  a draft), `nudgeDraft`, `duplicateDraft`, `deleteDraft`; a click away from a draft is Done; after a write the draft stays
  on show until the page is redrawn (`landed`). `arrange` doesn't wrap a page it already wrapped (per-PDF sets), so
  nesting stays shallow. Shapes have `fill` and `seeThrough`; `InkItem` is the pen (`InkDraft.tsx`, `thinStroke`).
- Form boxes (v0.9, `FieldItem` kind "field": text / tick / choice, and (v0.19) round (`option`; a set of round buttons shares
  `name`, a radio group with `/Opt`; `changeItem` takes the whole set off and puts its other remembered buttons back; `dropWidgets`
  takes just one by `optionOf`) / list (v0.20, an option list, `several` = multi-select; `hasChoices`) / signature (v0.21, a text field retyped `/FT /Sig`,
  no background; FormLayer's `SignBox` → `signInto` sets `signBox` in the store and opens the Sign window, whose signature lands
  in the box via `signInBox`/`fitInBox`) / date (`dateFormat`, a text field with Acrobat's AFDate_FormatEx/KeystrokeEx actions; `dateFormatIn`,
  `writeDate`, `readDate`, `dateForBox` in src/model/forms.ts; FormLayer adds a calendar and writes typed dates the box's way); any kind can be `required` (v0.20: the Required flag; FormLayer gives an empty one a red edge, `.needed`); `FieldDraft.tsx` (v0.22: drags and sizes snap to the page's other form boxes, `snapMove`/`snapSize`/`othersThan` in src/model/snap.ts, pink `.snap-guide` lines, Alt to place freely; `dragFrom` passes the pointer event and calls `end`), `startField`/`fieldDragTo` in addActions.ts,
  key F): written as real AcroForm fields by pdf-lib (`addField` in src/pdf/additions.ts, grey border, white inside), remembered
  in `/JuraPDFItems` like other additions but found by field name, not by a marked span: `removeField` takes the widgets off
  every page and then the field; `pageWithout` drops the widgets (`dropWidgets`). A plain click on one fills it in; the pencil changes it.
  v0.39: several at once in the "Change form boxes" window (`FormBoxesDialog.tsx`, `src/model/formBoxes.ts` pure, `changeItems`
  writes a list of changes in one go; ids stay the same through changes, and `changeOn` puts each box's answer back with `answerIn`/`putBack` from src/pdf/forms.ts).
- Filling in forms (v0.10): `FormLayer.tsx` (in each PageSlot while near) lays an input / textarea / tick button / select over each
  box `formBoxes` (pdfjs.ts → `formBoxesFrom`, src/model/forms.ts) finds with pdf.js, tinted blue, its words see-through unless focused
  or just typed (the canvas draws the PDF's own appearance). Keys are name + count so focus survives each new version. Leaving a box
  → `fillIn` (`src/app/formActions.ts`, one at a time) → `fillForm` (`src/pdf/forms.ts`, pdf-lib; round buttons may be given by their
  "on" name as pdf.js knows them; several-line boxes get a size that fits, `fitLines`; if pdf-lib can't draw a box, NeedAppearances).
  `clearForm` / `flattenForm` (More list, shown when `hasForm`); v0.30 `setTabOrder` / `tabWaysIn` (src/pdf/forms.ts: widgets sorted
  in /Annots by `tabOrder` rows/columns, /Tabs /R or /C; FormLayer follows it via `tabWayOn`). Claude: read_form, fill_form (`answerFor`).
- Headers, footers and page numbers (v0.11, `HeadersDialog.tsx`, ViewBar button "Headers and footers"; `src/model/headers.ts`
  pure: six `SLOTS`, codes {page} {pages} {date} {file}, `startAt`, `digits` for Bates numbers, `linesFor`; `src/pdf/headers.ts`):
  drawn between `/JuraPDFHeaders BMC … EMC` (taken off with `removeMarked(page, tag)` before writing again, or by
  `removeHeaders`), settings remembered as JSON in the catalog's `/JuraPDFHeaders` (`headersIn`). Claude: add_headers.
- Black out / redaction (v0.12, `src/app/redactActions.ts`, `MarksLayer.tsx`, `RedactBar.tsx`, key B, `placing` {kind: "redact"},
  `marks`/`markDraft` in the store, cleared by every change; `src/model/redact.ts` pure; `src/pdf/redact.ts` `blackOut`): each
  marked page is drawn by pdf.js at 200 dpi without annotations (`pageBlackedOut`), black boxes painted on, and the page's
  Resources and Contents replaced by that JPG (placed via `toPageSpace`, turn kept); its words outside the marks
  (`wordsOutside`, letter by letter) go back invisibly (`writeHiddenWords`); annotations under a mark go, and form fields with
  them. Marks come from dragging, `markPicked` (picked words) or `markFound` (search hits → `pageTextBoxes` → `lettersBox`). Words that
  aren't level (turned pages) carry `along` (baseline start, turn, length, size; `textBoxFrom`/`runBox` in redact.ts), so their
  letters are boxed where they show and they're written back turned; mirrored words (`usable` false) are left out.
  Browser only (needs a canvas), so Claude only marks (v0.38, mark_for_black_out, live only): a `marks` message (protocol.ts,
  `LiveBridge.showMarks`, the app's `showMarks` in liveLink.ts, answered `marked`) adds them to `marks` for the user to check
  and black out for good themselves.
- Signatures (v0.13, `SignDialog.tsx`, key S, ViewBar "Sign"; `src/model/signature.ts` pure: `inkBounds`, `clearPaper`, `placingSize`,
  kept list in localStorage `jurapdf.signatures` as PNG data links): the PNG (cut to its ink) is placed through `placePicture`
  (addActions) as a ChosenPicture named "Signature"; the PictureItem gets `signature: true` (Undo label "sign page N").
- Sticky notes (v0.14, `src/model/notes.ts` pure: `withReplies` joins IRT replies onto the top note, `readPdfDate`/`pdfDate`,
  `NOTE_SIZE` 22 as pdf.js draws them; `src/pdf/notes.ts` pdf-lib: `listNotes` (any reader's /Text notes, id = object number
  "12R", place from the Rect's top-left via `fromPageSpace`, the icon stays upright), `addNote`/`addNotes`, `changeNote`, `removeNote`
  (with replies and /Popup windows)): `noteActions.ts` (`notesIn` per version via `peekForReading`, `note` in the store is the
  open one, `placing` {kind: "note"}, key N), `NotesLayer.tsx` (icons, drag to move, `NoteWindow`; a click away saves via
  `whileOpen`), `NotesList.tsx` (side panel tab "notes"). Replies (v0.29): `replyToNote` (IRT + RT /R, same Rect), `replyNote`/`deleteReply`
  in noteActions.ts (the note is opened again in the new version). Claude: read_notes, add_note, reply_to_note, delete_note.
- Stamps (v0.16, `StampDialog.tsx`, key K, ViewBar "Stamp"; `src/model/stamps.ts` pure: `STAMPS`, `STAMP_COLOURS`, `stampLines`,
  `cleanStamp` (localStorage `jurapdf.stamp`), `stampPlacingSize`): `drawStamp` draws it on a canvas (PNG, see-through) and it's
  placed like a signature through `placePicture`, the ChosenPicture carrying `stamp` (its words) → PictureItem `stamp` (Undo label
  "stamp “APPROVED” on page N"). Browser only, so Claude has no stamp tool (add_words and add_shape do the same job).
  v0.50: `extra` line (work order), My stamps (`cleanMyStamps`/`withMyStamp`, localStorage `jurapdf.myStamps`), Stamp every page
  (`stampSpotOn`, `stampEveryPage`; `addItems` embeds one picture once for all pages).
  v0.57 Revision table (`RevisionDialog.tsx`, More list, dialog "revisions"; `src/model/revisions.ts` pure, localStorage `jurapdf.revisions`):
  drawn on a canvas (`drawTable`) and placed the same way as a stamp (picture, `stamp` = `tableLabel`).
- Trim pages (v0.18, `TrimBar.tsx` with `TrimLayer`, `src/app/trimActions.ts`, key C, `placing` {kind: "trim"}, `trimBox` in the store;
  `src/model/trim.ts` pure: `marginsFor`, `keptBox` (at least `LEAST_LEFT` 36 pt stays), `ownBox`, `marginsLabel`): `trimPages` /
  `untrimPages` in src/pdf/pages.ts set the crop box (`reframe`, which also moves `/JuraPDFItems` positions by the shift of the
  shown top-left, so kept additions don't jump). Sizes as shown come from the crop box within the media box (pdf.js, `keptSizes`,
  and `pageFacts` in reading.ts). Claude: trim_pages (whole_pages: true to untrim).
- Compare two PDFs (v0.17, ViewBar "Compare with another PDF", `src/app/compareActions.ts`, `ChangesList.tsx` (side panel tab
  "changes", shown only while `compare` is set in the store, not remembered; v0.57.1: `.changes-list` scrolls itself, `.side-pane` scrolls
  other lists, `.workspace` has one `minmax(0, 1fr)` row so the panel never stretches past the window; v0.57.2: the key's kinds are toggles, `only` in CompareState via `filterKind`, pure `toggleKind`/`kindShows`/`shownChanges`/`stepAmong`; stepping, the colours and Mark follow it), `CompareLayer.tsx`; `src/model/compare.ts` pure:
  `wordsIn` (words from pdf.js bits, with where each sits), `compareLists` (Myers on stretches of up to `EXACT_UP_TO` words; longer ones split at `landmarks`, runs of 1/3/8 words found once in each, kept in order by `longestInOrder` (patience); no landmarks → `inWindows`; a stretch with over `MOST_DIFFERENCES` shown as one change; never gives up),
  `changesBetween` (other → this: added / removed / changed), `changesText`): `pageTextBoxes` gives both files' bits (with
  `hasEOL`); boxes use measured letter widths (`shareAt`) and turned words get a turned box (`PlaceBox.turn`). Worked out again
  after every change (WeakMap of words per pdf.js document). `markChanges`: `highlightsFor` (green) + `addNotes` (red, "Compare"),
  one undo step. F4 / Shift+F4 step through. Claude: compare_pdfs (`pageBits` in reading.ts).
  v0.54 Compare drawings (`OverlayDialog.tsx`, More list, dialog "overlay"; `src/model/overlay.ts` pure `overlayPixels`): pages
  laid over each other as pictures (grey both, red only the other PDF, green only this one); `picturesPdf` saves them.
- Make smaller (v0.15, `CompressDialog.tsx`, ViewBar "Make smaller"; `src/model/compress.ts` pure: `SQUEEZES` light/medium/strong
  (dpi, JPG quality, `photosToJpg`), `shrunkSize`, `undoPredictor`, `toRgba`, `hasCameraNotes`; `src/pdf/compress.ts` `squeeze`):
  `dropUnused` drops objects nothing reaches from the trailer; each image (not SMasks, ImageMasks, colour-key Masks, Decode,
  CMYK, JPX/CCITT/JBIG2) is decoded (JPG as is; Flate etc. by pdf-lib's `decodePDFRawStream` + predictors, gray/RGB/ICC/Indexed)
  and redrawn by a `Painter` (the browser's canvas in `compressActions.ts`; Node has none, so Claude's tidy_pdf only tidies),
  kept only if under 90% of the old size; saved with object streams.
- Changed words keep the PDF's own font (`src/pdf/fonts.ts` `pageFont`: simple fonts by ToUnicode or WinAnsi and their
  Widths, Type0 Identity-H by ToUnicode and W; `src/model/fontCodes.ts` pure), found by the name pdf.js gives
  (`RunFont` in `wordRuns`, via `page.commonObjs`); typed in the font pdf.js loaded into the browser (`own.screen`);
  when a letter's missing the nearest built-in font is used (`nearestFont`, 12 fonts incl. slanted). Colours come
  from the drawing (`coloursIn`: paper = commonest colour, ink = furthest from it).
- Changing what's on a page (pencil, `placing` {kind: "change"}, `startChanging`/`pickToChange` in addActions.ts): a click picks a
  run of words (`wordRuns` in pdfjs.ts; draft = words with `cover`, written by `addWords` as a white box then the words) or a
  picture (`src/pdf/pictures.ts`: `parseContent` (src/model/contentStream.ts) walks the page's instructions tracking q/Q/cm to find
  each image `Do`; `changePicture` replaces just that command with `q M cm /Name Do Q` (`moveMatrix`/`placeMatrix` in
  src/model/pictures.ts) or nothing; draft kind "existing" with a canvas-cropped preview). Pictures inside forms aren't found.
- Reading comfort (v0.28): `sideBySide` in the store (localStorage `jurapdf.sideBySide`, not with `onePage`): `layoutPages(sizes, zoom, true)`
  pairs pages (1–2, 3–4) with `PageBox.shift` from the middle, `resolveZoom(…, true)` fits a pair. `fullScreen` in the store +
  `src/app/fullScreen.ts` (requestFullscreen, bars hidden by `.app.full-screen`, one page at a time, put back on leaving; Ctrl+L,
  Space flips; `FullScreenBar` in App.tsx). Night pages: `setNightPages` (theme.ts, localStorage `jurapdf.nightPages`,
  `data-night-pages` on the root) inverts only page canvases.
- Recent PDFs (v0.25, `src/app/recentFiles.ts`, IndexedDB "jurapdf": stores `recent` (`RecentPdf`, key = lower-case file name)
  and `recentBytes`; `src/model/recent.ts` pure: `withRecent` keeps `MOST_RECENT` 12 under `MOST_RECENT_BYTES`, `whenLabel`):
  `keepRecentUpToDate` (main.tsx) notes the open PDF's bytes after each change and its page as reading settles; the start
  screen's `RecentList` opens one with `openRecent` (unsaved → `savedBytes: null`, then `goToPage`). Settings: localStorage
  `jurapdf.recent` "off" stops it and forgets them.
- Font pack (v0.26, `public/fonts/<folder>/` TTFs + OFL.txt; `src/model/fontPack.ts` pure: `PACK` (family, folder, file, group,
  styles, hhea `ascent`/`descent`), `PACK_FONTS`, ids "pack:Lato-Bold"): `FontChoice` = `StandardFont` | `PackId` (`isFontChoice`,
  `fontLabel` in watermark.ts; `baselineOf`/`screenFontOf` in additions.ts). `embedFontChoice` / `lettersMissing` (src/pdf/packFonts.ts,
  fontkit, subset; `setPackFontSource` for tests) write them; `screenFonts.ts` loads them as FontFaces (overrides = hhea, so
  `packBaseline` matches); `FontSelect.tsx` is the font list everywhere. Typed signatures (`HANDWRITING`) use pack fonts.
  Installed apps fetch the whole pack once for offline (main.tsx). Claude's tools take them too (v0.31: `FONT_CHOICES` in tools.ts; the extension carries `fonts/`, read from disk by `packFontsFromDisk` in server.ts).
- New PDF (v0.24, `NewPdfDialog.tsx`, TopBar "New" and the start screen; `src/model/newPdf.ts` pure: `PAPER_SIZES`, `newPageSize`,
  `pageCount`, `cleanNewPdf` (localStorage `jurapdf.newPdf`, name not kept); `blankPdf` in src/pdf/pages.ts, also used by Claude's
  new_pdf): `startNewPdf` (fileActions.ts) asks before losing unsaved changes, then opens the bytes through `openFile`.
- Bring in and save out: Bring in (`insertFromFile` → `bringIn` in pageActions.ts, `pickFiles` in fileActions.ts) takes PDFs and
  PNG/JPG (`insertPictures` in src/pdf/pages.ts: one page each, sized like its neighbours, turned to suit). v0.68: files dropped on the page list
  go in at the drop line (`bringInAt`; Thumbnails' onDrop prevents the default so App's window drop leaves them alone). `exportActions.ts`:
  `savePagesAsPictures` (`pagePicture` in pdfjs.ts at `PICTURE_DPI` 200; several pages in a zip from `makeZip`, src/model/zip.ts,
  stored not squeezed), `saveSplit` (v0.35, `SplitDialog.tsx`; `duplicatePages`/`splitPdf` in src/pdf/pages.ts) and `saveWordsAsText` (`pageText`/`documentText`, src/model/textOut.ts). Saving goes through `writeFile`.
- Phone photos (v0.23): every PNG/JPG goes into a PDF through `embedPicture` (src/pdf/embedPicture.ts). A JPG whose camera
  note (EXIF Orientation, `jpgOrientation` in src/model/exif.ts) says "turn me" is wrapped in a 1 × 1 Form XObject
  (`/JuraPDFUpright`, with the shown Width/Height) that draws it through `uprightMatrix`, so it's drawn like any picture and
  `picturesOn` still finds it; `drawPicture` stands in for pdf-lib's drawImage (which only takes a PDFImage).
- Reading words in pictures (`src/app/ocrActions.ts`, button "Read words in pictures"): `pageForReading` (pdfjs.ts) draws the page at
  300 dpi with pale colours turned white (`inkOnly`) and lists the page's own level words; `readPicture` (src/pdf/ocr.ts) runs
  Tesseract from `ocr/` (worker, core, eng.traineddata.gz, copied by `ocrFiles` in vite.config.ts); `wordsToAdd` (src/model/ocr.ts)
  keeps sure words not already on the page; `addHiddenWords` writes them invisibly (render mode 3, squeezed to the word's width).
  v0.49: `scanActions.ts` checks each newly opened PDF for pages without words (`letterCounts`, `offerToRead`) and `ScanBar.tsx`
  offers to read them, then shows progress with Stop (`stopReadingWords`); More list "Read words on all scanned pages".
- Links (v0.32): `pageLinks` (pdfjs.ts) → `linkBoxesFrom`/`safeUrl`/`namedPage` (src/model/links.ts); `LinksLayer.tsx` (per PageSlot while
  near, `linksOn` WeakMap per version) puts an `<a>` over each; web links open in a new tab, others call `goToPage`.
  Making links (v0.33): `src/pdf/links.ts` `addLink`/`removeLinksIn`, `linkTarget` (model), `linkActions.ts`/`LinkBar.tsx` (placing {kind: "link"},
  `linkBox` in the store, Ctrl+K, `linkPicked` from PickedWordsBar). Claude: add_link.
- Read aloud (v0.36): `src/app/readAloud.ts` (speechSynthesis, one run number so a stop lets earlier speech go; turns pages with
  `goToPage`), `AloudBar.tsx`, `aloud` in the store, `src/model/aloud.ts` pure (`pageSpeech`, `speechPieces`, `ALOUD_RATES`).
- Attached files (v0.40): `src/pdf/attachments.ts` (the /EmbeddedFiles name tree, written back as one sorted list), side panel tab
  "files" (`AttachmentsList.tsx`, `attachmentActions.ts`; files dropped on it are attached: App's window drop skips an event
  already `defaultPrevented`), `src/model/attachments.ts` pure. Only saved out, never opened. Claude: attached_files, attach_file.
- Page numbering (v0.43, page labels): `src/model/pageLabels.ts` pure, `src/pdf/pageLabels.ts` (/PageLabels, read and written
  with pdf-lib), `PageLabelsDialog.tsx` (Pages list, dialog "pageLabels"); the page box and page list show pdf.js's labels
  (`usePageLabels`, `labelActions.ts`) and the page box takes a label typed in. Claude: number_pages.
- Change paper size (v0.47): `src/model/paperSize.ts` pure (`resizeFor`: shown size → new paper, scale and centring; `resizeItem`),
  `resizePages` in src/pdf/pages.ts (drawing wrapped in a scaling `cm`, boxes reset, annotations and `/JuraPDFItems` moved),
  `PaperSizeDialog.tsx` (Pages list, dialog "paperSize", choices in localStorage `jurapdf.paperSize`). Claude: change_paper_size.
- Reverse pages and fronts and backs together (v0.48): `reversedOrder`/`frontsAndBacks` (src/model/pages.ts), Pages list,
  `ScanOrderDialog.tsx` (dialog "scanOrder"). Claude: reorder_pages.
- Many PDFs at once (v0.51): `BatchDialog.tsx` (dialog "batch", TopBar "Many", start screen), `batchActions.ts` `runBatch`,
  `src/model/batch.ts` pure. Jobs: watermark (remembered settings), stamp, make smaller, paper size; output one zip via `writeFile`.
  v0.53: Join (`joinPdfs` in src/pdf/pages.ts, a bookmark per PDF) and Print (`printPages` with the Print window's watermark,
  `rememberedMark`/`rememberMark` in PrintDialog.tsx); `printPages` takes any {doc, sizes, fileName}.
- Lock with a password (v0.52): `src/pdf/lock.ts` `lockPdf` (AES-256, V5/R6, written by hand since pdf-lib can't encrypt: all
  strings/streams sealed with WebCrypto AES-CBC, `hashR6`, random owner password; no object streams), `src/model/lock.ts` pure,
  `LockDialog.tsx` (More list, dialog "lock"; saves a "(locked)" copy). pdf.js and pypdf both open the result. Claude: lock_pdf.
- Measure (v0.46, key M, More list): `src/model/measure.ts` pure, `measureActions.ts` (`useMeasure`, its own zustand store; scale in
  localStorage `jurapdf.measureScale`), `MeasureBar.tsx` (+ `MeasureLayer`), `placing` {kind: "measure"}. Add to page = arrows/ink + words.
- Remove hidden information (v0.45): `src/pdf/sanitize.ts` (`hiddenIn`, `removeHidden`), `src/model/sanitize.ts`, `SanitizeDialog.tsx`
  (More list, dialog "sanitize"). Claude: remove_hidden_info.
- PDF details (v0.34): `DetailsDialog.tsx` (More list, dialog "details"), `src/pdf/details.ts` (Info dict; XMP /Metadata dropped on write),
  `src/model/details.ts`. Claude: pdf_details.
- Find words (`SearchBar.tsx`, `searchActions.ts`, `SearchHits.tsx`; `search` in the store, null when closed): `src/model/search.ts`
  (pure) folds each page's pdf.js text bits (capitals and accents unless Match capitals, curly quotes, dashes, spaces, line
  ends) keeping which bit and letters each folded letter came from, so a hit is a list of pieces (bit, from, to). The words
  layer has one span per bit in the same order (`spans()` from `drawTextLayer`), so `SearchHits` colours them in from
  Range rects, kept as shares of the page so they follow the zoom. `lookThrough` reads pages from the one being read on, then
  from the start, 24 at a time, keeping each version's words (WeakMap by pdf.js document); it runs again by itself whenever
  `pdf.doc` changes. Words under JuraPDF's covers (changed words) are left out (`readBits`, `hiddenBits`). v0.44 Replace row
  (`replace` in SearchState, Ctrl+H): `replaceFound` in `replaceActions.ts` (`pageBitDetails` in pdfjs.ts, `wordsChangeFor` in addActions.ts; pure `bitDetailsFrom`, `planReplace`, `changedWords` in src/model/replace.ts, shared with Claude's replace_words via `bitDetails` in src/mcp/reading.ts, which loads fonts with getOperatorList so their names are known). `showHit` scrolls to a hit already drawn, or else goes to its page and sets `scrollTo` for SearchHits.
- JuraPDF for Claude (`src/mcp/`, `src/live/`, `claude-extension/manifest.json`): JuraDAW's extension and live link
  (which are JuraCAD's) with the names changed, so a fix in one belongs in the others. Ports **47655–47664** (JuraCAD
  47615–47624, JuraDAW 47635–47644), path `/jurapdf-live`, sub-protocol `jurapdf-live.1`, `JURAPDF_LIVE_DEV=1` lets in
  pages served on this computer (the smoke test). The PDF travels as base64 (`src/model/base64.ts`) with its file name
  (`name` on hello/doc/change); `MAX_MESSAGE_BYTES` 150 MB. The session holds a `PdfDoc` {name, bytes}, Claude's own
  undo list and a `label` per change ("turned page 2") that becomes the tab's undo step ("Claude: turned page 2",
  `describeChange`). `tools.ts`: format_guide, live_status, describe_pdf, read_words, list_pdfs, open_pdf, new_pdf,
  save_pdf, number_pages, change_paper_size, replace_words, remove_hidden_info, add_watermark, add_words, add_picture, add_shape, add_form_box, change_form_boxes (JuraPDF's own boxes, by name; one box can also move/size/rename), read_form, fill_form, add_headers, read_notes, add_note, reply_to_note, delete_note, tidy_pdf, compare_pdfs, turn_pages, trim_pages, delete_pages, move_pages, reorder_pages, add_blank_pages, bring_in_pdf, save_pages_as_pdf, lock_pdf, copy_pages, split_pdf, add_link, pdf_details, attached_files, attach_file, mark_for_black_out, undo —
  page numbers from 1 (`pagesOf`), changes through `src/pdf/pages.ts` and `watermark.ts`. `reading.ts` reads words with
  pdf.js's legacy build in Node (the worker imported into the bundle as `globalThis.pdfjsWorker`). `quietStdout.ts` is
  imported first by server.ts so nothing pdf.js prints reaches stdout. In the app: `LiveButton` in the TopBar (with a
  PDF open), `liveLink.ts` (busy while the Watermark/Print/password window is open), `applyClaudeChange` in editing.ts
  (async: the client handles one message at a time). CI builds, packs (`dist/jurapdf-claude.mcpb`, linked from Help)
  and checks it (`scripts/check-claude-extension.mjs`); the smoke test drives it live. Tests: liveProtocol,
  liveRelay, liveLink, mcpTools.
- Download (v0.69): `manualChunks` in vite.config.ts puts pdf-lib (+pako, fonts, upng), pdfjs-dist and react/zustand in chunks of their own
  (stable between releases); App.tsx loads every dialog with `lazy` (`DIALOG_FILES`, fetched at idle by `fetchDialogsLater` from main.tsx so
  they work offline). Smoke steps must wait for a dialog's own element before poking it with `querySelector`.
- App icons: edit `public/favicon.svg`, then `npm run icons` (set `CHROMIUM_PATH` if Playwright's own browser isn't
  installed).
- Find a tool (v0.59, `ToolFinder.tsx`, dialog "findTool", key / or Ctrl+/, TopBar "Find a tool"): the ViewBar shares its quick tools and the
  Pages and More lists' `ToolItem`s with `shareTools` (so a new tool in those lists is found by itself); top bar, view and
  side panel tools are listed in `ownTools`. `src/model/toolFinder.ts` pure: `findTools`, `OTHER_WORDS` (other programs' words,
  add to it for a new tool), used lately in localStorage `jurapdf.recentTools`. styles.css must keep its braces balanced: an
  unclosed @media once hid every style after it on wide windows (fixed in v0.59).
- Right-click lists (v0.60): `ContextMenu.tsx` (`openContextMenu(x, y, title, ToolItem[])`, its own zustand store, closes on a
  press elsewhere, Esc or the wheel: not on scroll, as the page list scrolls by itself), built by `src/app/pageMenus.ts`: `pageMenu`
  (PageView's onContextMenu: picked words → copy/highlight/link/black out/find; a kept item → change/copy/delete via `clickPage`;
  else add words/note here + `pageTools`) and `thumbMenu`. A page that isn't picked becomes the current page (picks let go).
  `PageBadge` in PageView ("Page 3 of 12", sticky at the scroller's bottom) shows for a moment when `currentPage` changes.
- Moving round big pages (v0.66, `src/app/viewTools.ts`, used by PageView): middle-button drag or Space + drag grabs the view (a Space tap
  scrolls a screenful); Zoom into an area (`useViewTools.zoomBox`, key Z, page right-click list, Find a tool) drags a box, `src/model/zoomBox.ts`
  pure (`spotAt`, `zoomForBox`, `scrollToSpot`), and PageView's zoom layout effect scrolls the spot to the middle (`zoomSpot`).
  v0.67 Copy a picture of an area (`area: "picture"`, right-click list, Find a tool): `areaOn` → `copyAreaPicture` (exportActions.ts,
  `areaPicture` in pdfjs.ts at `PICTURE_DPI`; ClipboardItem given the picture's promise at once, else saved as PNG). Smoke: grant clipboard
  permissions only inside that step (granting some refuses the rest, which broke the Connect to Claude advice).
  v0.70 Magnifying glass (`Magnifier.tsx` in App, `useViewTools.glass`, `toggleGlass`, key G): the page's own canvas stretched while moving,
  then `drawPart` (pdfjs.ts) sharp after 120 ms at rest.
- Scroll by itself (v0.72, `src/app/autoScroll.ts`, own zustand store `useAutoScroll`; `src/model/autoScroll.ts` pure: `SCROLL_SPEEDS`,
  `PAGE_SECONDS`, `scrollBy`; speed in localStorage `jurapdf.scrollSpeed`): a rAF loop moves `.page-scroller` (a hand scroll, a wheel or
  a key holds it 450 ms, then it carries on from there); one page at a time it turns pages. `ScrollBar.tsx` in float-bars; Ctrl+Shift+H,
  right-click list, Find a tool; while on, ↑/↓ change speed and Esc stops (App's shortcuts). Ctrl+G focuses the page number box.
- Saving on an iPad (v0.73, `src/app/shareOut.ts`, `ShareReadyDialog.tsx`): `writeFile` hands the file to `navigator.share` on an iPad or
  iPhone (`isIPadOrIPhone`; an iPad says it's a Mac, with touch), so OneDrive and Save to Files are offered. A share needs a recent tap: when making the
  file took too long (NotAllowedError) `useShareReady` shows "Ready to save" (outside `dialog`, as another window may be open). Can't share → download.
  Opening goes through the iPad's own file list; OneDrive missing there is an iPad setting (steps are in Help).
- Back and Forward (v0.61): `trail` in the store (`src/model/pageTrail.ts` pure: `noteJump` remembers jumps of more than a page made
  through `goToPage`; `stepBack`/`stepForward`), `goBack`/`goForward`; Alt+←/→ and mouse buttons 3/4 in App's shortcuts;
  `BackChip` in PageView shows for 8 s after a jump.
- Tips (v0.62, `src/app/tooltips.ts`, `installTooltips` in main.tsx): a hovered `title` outside `.page-stack`/`.modal` moves to
  `data-tip` (and to aria-label when the element has no name, else aria-description) and shows in `.tip`; "(T)" at the end
  becomes a kbd. Thumbnails draw through `drawQueue` after the main pages (`THUMBS_AFTER`).
  `warmAround` (pageCanvases.ts, from PageView 200 ms after the page changes) draws small pictures of pages 8 ahead / 3 back
  into the `small` map (at most `MOST_SMALL` per PDF) after everything else; localStorage `jurapdf.noWarm` turns it off (`NOWARM=1` in bench:flick).
- Tabs (v0.63): several PDFs open at once. `tabs`/`activeTab` in the store (`src/model/tabs.ts` pure: `tabAfterClosing`, `stepTab`,
  `tabWithFile`, `withTabAfter`, `moveTab`). Only the tab on show lives in the store's own fields; the others keep a `TabPlace` (pdf,
  past, future, savedAs, savedBytes, currentPage, trail, zoom). `setPdf` opens a new tab (null closes all), `switchTab`, `closeTab`
  (destroys that tab's pdf.js documents), `moveTab`; `anyUnsavedChanges` for leaving. `TabBar.tsx` (shown with 2+ tabs, `.app.tabbed`
  adds a grid row; `closePdfTab` asks before losing changes, `stepPdfTab`). openFile shows the tab of a file already open (same name
  and size as opened). v0.64: recentFiles.ts notes the open tabs' recent keys in localStorage `jurapdf.openTabs` (`readOpenTabs`/`hadOpen`
  in src/model/recent.ts); the start screen's `.open-again` button (`useHadOpen`, `openAllAgain`) opens them all. Smoke tests should count pages from `pdf.sizes`, not `.page` elements (the tab bar makes the window shorter).
- Versions: `package.json` holds the version (shown as e.g. "v0.1" in the top bar); add each version's notes to the top
  of `CHANGELOG.md` in plain English (`## vX.Y — title` then `- ` lines). Clicking the version opens `WhatsNewDialog.tsx`
  (JuraCAD's), which reads CHANGELOG.md into the app (`?raw`, parsed by `src/model/changelog.ts`); a dot shows until
  this version's notes are seen (localStorage `jurapdf.seenVersion`). `tests/changelog.test.ts` checks this version has notes.

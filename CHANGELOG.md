# JuraPDF versions

Each version is a safe point to go back to. To roll back, ask for "go back to vX.Y": the change is made as a pull
request that undoes everything after that point. Your PDFs are ordinary files and aren't touched.

The point in the history for each version is the commit shown (see https://github.com/gm7dha/JuraPDF/commits/main).

## v0.73.1 — Opens sooner, and the page in the window always comes first

- **The first PDF you open shows sooner** (about a sixth sooner in our test with a 500-page PDF). The part of
  JuraPDF that reads PDFs now gets ready while the start screen is sitting there, instead of when you open one.
- **The page you're looking at is always drawn first.** The little pictures in the page list, and pages drawn
  ahead of time, now take only one of the two drawing places, so a page coming into the window never waits behind
  them. Jumping to a far page right after opening is quicker too.
- **Stepping through with the arrow keys** (with the pages one under another) now draws the next few pages ahead,
  as one page at a time already did, so they're ready when you get there.
- Checked: while a PDF just sits open, JuraPDF does no work at all, so it doesn't run your battery down.

## v0.73 — Save to OneDrive on an iPad

- **On an iPad or iPhone, Save now asks where to put the PDF**: OneDrive, Save to Files, or any other app that takes
  PDFs. Before, it could only go to the Downloads folder. Everything else that saves a file (some pages as a new
  PDF, pictures, a locked copy and so on) does the same. If a file takes a while to make, a small "Ready to save"
  window asks for one more tap first, as the iPad insists on it.
- **Help has a new part for iPads**: how to open PDFs from OneDrive, and what to do when OneDrive is missing from
  the list or its folders won't open (those are settings on the iPad, which JuraPDF can't change).

## v0.72 — Pages that scroll by themselves

- **Scroll by itself**, for hands-free reading: right-click a page and pick "Scroll by itself" (or press Ctrl+Shift+H,
  or find it with /). The pages glide slowly up the window; ↑ makes it slower, ↓ faster (nine speeds, remembered),
  and Esc or Stop ends it. A small bar shows the speed with Pause and Stop buttons. You can still scroll by hand while
  it runs: it carries on from wherever you moved to.
- With **one page at a time** (or full screen) it turns the pages for you every few seconds instead, quicker at
  higher speeds. A zoomed-in page is scrolled down first, then turned.
- **Ctrl+G goes to a page**: the page number box is ready to type in. (With words found in the search bar, Ctrl+G
  still goes to the next place found.)

## v0.71 — The first page shows sooner

- **Opening a PDF shows its first page sooner** (about a sixth of a second sooner on a 500-page PDF in our test). The
  first pages of a PDF just opened, or just changed, are now drawn straight away while the background painters read
  it, and they take over from there.
- **Fixed:** after a lot of changes and Undo, the background painters could stop helping, so flicking slowed down
  again until JuraPDF was reloaded.

## v0.70 — A magnifying glass

- **Look closer without zooming.** Press G (or right-click a page and pick "Magnifying glass") and a round glass
  follows the pointer, showing what's under it three times bigger: small writing on a drawing, a part number, a
  signature. It's sharp once the pointer rests for a moment. Press G or Esc to put it away. Clicks go straight through
  it, so you can keep working with it on.

## v0.69 — Quicker to start and to update

- **Updates download much less.** JuraPDF is now in separate parts: the big pieces that read, draw and write PDFs
  (which hardly ever change), and JuraPDF's own part. After an update your browser keeps the big pieces it already
  has and only fetches the new part, about a third of what it fetched before.
- **It starts a little sooner.** The windows (Print, Watermark, Help and the rest) aren't in the first download any
  more. They're fetched quietly just after JuraPDF starts, so they still open at once and still work offline.

## v0.68 — Drop a PDF just where its pages should go

- **Drag a PDF onto the page list to put its pages in.** Drag a PDF (or a PNG or JPG picture) from your computer onto
  the page list on the left: a line shows where its pages will go, between the pages you're over. Let go and they're
  put in right there, picked so you can see them, as one step that Undo takes back. Dropping a PDF anywhere else still
  opens it in a tab of its own.

## v0.67 — Copy a picture of part of a page

- **Copy just the part you need.** Right-click a page and pick "Copy a picture of an area" (or find it with the /
  key), then drag a box round a detail of a drawing, a table or a signature. A sharp picture of exactly that part is
  copied, ready to paste into an email, a report or a chat. If your browser won't copy pictures, it's saved as a PNG
  picture instead.

## v0.66 — Move round big pages

- **Grab the page and move it.** Hold down the middle mouse button (the wheel) and drag, and the page follows your
  hand, as in CAD programs. Or hold Space and drag with the left button. A quick tap of Space still scrolls down a
  screenful (Shift + Space up), and with one page at a time it turns to the next page at the bottom.
- **Zoom into an area.** Press Z (or right-click a page and pick "Zoom into an area"), then drag a box round the part
  you want to see close up: it fills the window. A plain click zooms in one step right there, Alt + click zooms out.
  Esc leaves without zooming.

## v0.65 — Flicking through scans without the wait

- **Pages are now painted in the background.** Until now, the window itself painted every page, and a big scanned
  page could keep it busy for a tenth of a second, so the wheel and arrow keys had to wait. Now two helpers working
  beside the window paint the pages and hand each one over ready to show, so the window is always free to move.
- **Flicking quickly through a scanned PDF is much smoother.** In our test (a page every tenth of a second), the
  slowest pages used to take about 140 thousandths of a second to appear and about one look in eight found a blank
  page; now they appear in about 20 and none are blank.
- If your browser can't paint pages in the background (some older ones), JuraPDF quietly paints them the old way.

## v0.64 — Pick up where you left off, with all your PDFs

- **The PDFs you had open come back together.** If you had two or more PDFs open in tabs when you closed JuraPDF,
  the start screen now has a button: "Open the 3 PDFs you had open". One click opens them all again, each in its
  own tab, at the page you were on and with any changes you hadn't saved, showing the one you were looking at.
- Opening a recent PDF that's already open in a tab now just shows that tab.
- Fixed: after some page changes followed by Undo, pages could now and then stop being drawn (left blank) until
  JuraPDF was reloaded. A drawing that never finishes no longer holds up the others.

## v0.63 — Several PDFs open at once, in tabs

- **Open as many PDFs as you like, each in its own tab.** Opening another PDF (Open, dropping it on the window,
  a recent PDF or New) no longer closes the one you had: a row of tabs shows under the top bar, one for each PDF.
  Click a tab and its PDF is back just where you left it, at the same page, with its own Undo and Redo.
- Drop several PDFs on the window at once and they all open, each in a tab.
- A dot on a tab shows that PDF has changes you haven't saved. Click a tab's × (or the middle mouse button) to
  close it; JuraPDF asks first if it has unsaved changes. Closing the browser tab warns you about every open PDF.
- Drag tabs to put them in another order. The + at the end opens another PDF. In the installed app, Ctrl+Tab
  and Ctrl+Shift+Tab go between them, and Find a tool (/) has "Next open PDF" and "Close this PDF".
- Opening a PDF that's already open shows its tab instead of opening it twice.
- Help lists the newer shortcuts too: Alt+← / → for Back and Forward, / for Find a tool, and right-click lists.

## v0.62 — Tidier tips, and smoother flicking with the page list open

- **Button tips show sooner and read better.** Rest the mouse on a button and its explanation appears in a neat
  dark box in about half a second (the browser's own took a second or more), with its shortcut key shown as a key.
  Moving along the bar, each next tip shows straight away.
- **Flicking with the page list open is quicker.** The page list's little pictures used to be drawn at the same
  time as the pages you're reading, slowing both. Now they wait until the pages in the main window are drawn.
- **Pages just ahead are ready sooner.** Once things are quiet, JuraPDF draws small pictures of the next few pages
  (and the last few) in the background, so a page you flick to shows straight away while its sharp drawing follows.
- Windows open with a short, gentle zoom instead of popping up, and the start screen has a few tips. (With
  "reduce motion" turned on in your computer's settings, nothing moves.)

## v0.61 — Back to where you were

- **Back and Forward, like a web browser.** After a jump to another part of the PDF (a link, a bookmark, a search
  result, the page list, Home or End), press **Alt+←** to go back to the page you were on, and **Alt+→** to go
  forward again. The Back and Forward buttons on the side of a mouse do the same.
- For a few seconds after a jump, a **"Back to page 7"** button shows at the bottom left, for one-click return.
- Before, Alt+← or a mouse's Back button made the browser leave JuraPDF altogether.

## v0.60 — Right-click for the tools at hand

- **Right-click on a page** for the tools that fit where you clicked: add words or a note right there, turn,
  copy, save or delete the page, or add a blank page after it.
- **Right-click on words you've picked** to copy, highlight, underline or cross them out, make them a link, black
  them out, or find them elsewhere in the PDF.
- **Right-click on something you added** (words, a shape, a picture) to change it, make a copy or delete it.
- **Right-click on a page in the page list** for the same page tools. With several pages picked, they work on all
  of them.
- **"Page 3 of 12"** shows at the bottom for a moment whenever you scroll or flick to another page, so you
  always know where you are without looking up at the bar.
- **Fixed: a locked copy could refuse its own password.** About one in every few hundred copies made with Lock with
  a password came out with its key worked out slightly differently from how Acrobat and other readers work it out,
  so the right password was turned down (or the pages showed blank). Every copy now opens with its password. If
  you have a locked copy that won't open, lock the original again.

## v0.59 — Find a tool

- **Find any tool by typing.** JuraPDF has a lot of tools now, tucked into the Pages and More lists. Press **/**
  (or click "Find a tool" at the top), type a few letters, and press Enter to use the one you want. It knows the
  words other PDF programs use too: "rotate" finds Turn, "crop" finds Trim, "redact" finds Black out, "compress"
  finds Make smaller, "merge" finds Bring in, and so on.
- The tools you used lately come first, so the ones you reach for most are always one key and Enter away.
- **Fixed: some windows and bars had lost their tidy look.** A missing bracket in JuraPDF's style sheet meant the
  look of everything added since v0.46 (the Measure bar, Many PDFs at once, Lock with a password, Compare drawings,
  the revision table and more) only applied on phone-sized windows. They now look as they were meant to.
- When two of the bars near the top show at once (measuring on a scanned PDF, say), they now sit one under the
  other instead of on top of each other.

## v0.58 — Quicker flicking through pages

- **Something shows straight away.** When you flick to a page that isn't drawn yet, JuraPDF now shows a quick,
  slightly soft picture of it at once (from the page list's picture, or from an earlier drawing at another zoom),
  and swaps in the sharp page a moment later. Before, the page stayed blank with just its number.
- **Flicking back is instant for longer.** JuraPDF now keeps the drawings of the last few dozen pages you've seen
  (as many as fit in a sensible amount of memory) instead of only the last eight.
- **Flicking quickly doesn't fall behind.** With one page at a time, the pages drawn ahead of time now follow the
  page you're on: ones you've already flicked past are skipped instead of being drawn first.
- Pages are drawn off the screen and handed over without being copied, which takes a little work off the computer
  for every page.

## v0.57.3 — Smoother scrolling with the mouse wheel

- **The mouse wheel scrolls straight away.** Before, each notch of the wheel waited until JuraPDF had finished
  drawing whatever page it was busy with, which is what made scrolling feel notchy. Now the browser scrolls at
  once and the drawing carries on behind. (On a trackpad, pinching to zoom still works as before.)
- **Finished pages cost nothing to scroll past.** Each page, once drawn, is now handed to the browser as a still
  picture. Before, the browser copied every page on show again for each step of a scroll. With a busy PDF this
  cut the work done while scrolling to about a quarter.
- **The page you're looking at is drawn first.** When several pages come into view at once (a fast scroll, a
  jump or a zoom), they're drawn in turn, nearest first, two at a time, instead of all together and all slowly.
- The invisible words on each page (the ones you select, copy and find) are laid out once the page is showing
  and the computer has a moment, so they never hold up the drawing.

## v0.57.2 — Show only one kind of difference

- When comparing two PDFs, the colour key at the top of the Changes tab (put in, changed, taken out) is now made
  of buttons, each with how many there are. Press one to list and colour in only that kind of difference; press
  another to add it, and press it again to stop. "Show all" brings everything back.
- Next and Before (and F4) step only through the differences showing.
- "Mark them on this PDF" marks only the differences showing.

## v0.57.1 — The Changes list scrolls again

- When comparing two PDFs, a long list of differences in the side panel ran off the bottom of the window and
  couldn't be scrolled, and the whole panel went out of shape. The list now scrolls on its own, with the summary
  and buttons staying put at the top.
- Next and Before keep the difference you're on in view in the list.
- The buttons at the top of the Changes tab are a little smaller, so more of the list shows.
- Long lists of notes and attached files scroll inside the side panel too.

## v0.57 — Revision table
- New in the More list: **Revision table**. Fill in a drawing's revisions (rev, date, what changed, by, checked)
  and put the table on a page, or on every page at the same spot, as with stamps.
- **Add the next revision** fills in the next letter or number (A → B, P01 → P02), today's date and the same
  people, so you only type what changed.
- The table is remembered on this computer. Choose small, medium or large, and whether the newest revision goes
  at the top. Once on the page it can be moved, resized or taken off like a stamp.

## v0.56 — Callouts
- A new tool beside the shapes: **callouts**, words in a box with an arrow pointing at something on a drawing.
  Pick it (or press **Q**), press on what it should point at and drag to where the words should go, then type them.
- Choose the letter size, the colour and the line thickness, or fill the box with a colour. Drag the round handles
  to move the arrow's point or the box. Click it later to change the words or move it.
- Claude can add them too (add_shape with "callout" and its words).

## v0.55 — Revision clouds
- A new drawing tool: the **revision cloud**, the bumpy outline drawn round a change on a drawing. Pick it beside
  the box, oval, line and arrow (or press **U**) and drag from one corner to the other.
- Like the other shapes, choose its colour and line thickness, fill it in or make it see-through. Click it later
  to move, resize or delete it.
- Claude can draw them too (add_shape with "cloud").

## v0.54 — Compare drawings
- New in the More list: **Compare drawings**. Choose another PDF, such as the last revision of a drawing, and
  JuraPDF lays its page over yours. Lines on both show **grey**, anything taken away shows **red**, and anything
  added shows **green**, so a moved door or a changed dimension stands out at a glance.
- **Check every page** lists the pages that differ, so you can jump to them. **Save as a PDF** keeps the coloured
  pages to send on or print. **Fade what's the same** makes the changes stand out more, and **Close up** lets you
  look around a big sheet.
- Nothing in either PDF is changed. (Compare with another PDF is still there for comparing the words.)

## v0.53 — Join or print many PDFs at once
- The **Many** window has two new jobs. **Join** puts the PDFs together into one, in the order listed. Each one gets a
  bookmark where it starts, so a pack of drawings or work orders is easy to find your way around.
- **Print** prints them all in one go. It can add the same watermark as the Print window: **Uncontrolled Document**
  and/or your own **Text**, such as a work order number. Each page prints on paper of its own size.
- Change the order with the ↑ button beside each PDF, or by dragging one onto another.

## v0.52 — Lock with a password
- New in the More list: **Lock with a password**. It saves a copy of the PDF that asks for a password before it
  opens, in Acrobat, Preview, browsers and other readers. Without the password its pages, words and details are
  scrambled (AES-256, the strongest kind PDFs have).
- Choose whether people who open it may **print** it, **copy its words** or **change** it.
- The PDF open in JuraPDF isn't changed, so you keep an unlocked one to work on. Sign it first, then lock it.
- Claude can do it too, with the new **lock_pdf** tool (only with a password you give it).

## v0.51 — Many PDFs at once
- New **Many** button on the top bar (and **Many PDFs at once** on the start screen): do the same job to a whole set
  of PDFs in one go. Drop them on the window or choose them, pick a job, and the changed PDFs come out together in
  one zip file. The PDFs you chose aren't touched.
- Jobs: **Watermark** (the one set up in the Watermark window, on every page), **Stamp** (one of My stamps, on every
  page at the spot you choose), **Make smaller**, and **Paper size**.
- It shows how far it has got, with **Stop**. A PDF that can't be done (locked, say) is left out and you're told why.

## v0.50 — My stamps, and a stamp on every page
- The Stamp window (key K) can now keep **your own stamps**: set one up, e.g. SUPERSEDED with "W/O W245354" under it,
  and click **Save to My stamps**. Next time it's at the top of the window, ready in one click (× forgets it).
- New line on a stamp: **More words under it**, for a work order number or a reference.
- **Stamp every page** puts the stamp on every page at once, top right, top left, bottom right, bottom left or in the
  middle. One Undo takes them all off, and the stamp is kept in the file only once, so it stays small.
- New ready-made stamps: UNCONTROLLED, CONTROLLED COPY, SUPERSEDED and FOR CONSTRUCTION.

## v0.49 — Scans made searchable
- Open a scanned PDF and JuraPDF now notices: a bar offers to **Read the words**, so they can be found with Ctrl+F,
  picked and copied. The pages look just the same. Click **Not now** if you don't need it.
- New in the More list: **Read words on all scanned pages**, which reads every page that has no words of its own,
  in one go.
- While it reads, a bar shows how far it has got, with a **Stop** button. The words found so far are kept.

## v0.48 — Reverse pages, and fronts and backs together
- New in the Pages list: **Reverse page order**. It turns the pages round, last first. Pick two or more pages first
  to reverse just those, in their places.
- Also new: **Fronts and backs together**, for double-sided pages scanned one side at a time on a scanner that only
  does one side: scan all the fronts, turn the pile over, scan all the backs, then this puts each back just after its
  front. It shows the new order before you click, and copes with backs scanned either way round.
- Claude can do both, with the new **reorder_pages** tool.

## v0.47 — Change paper size
- New in the Pages list: **Change paper size**. Make every page (or just the picked ones) A4, A3, A5, Letter or Legal,
  e.g. to tidy a mix of scanned pages so they all print the same. What's on each page is shrunk or enlarged to fit
  and centred, or kept its size if you'd rather (smaller paper then trims the edges off). A small picture shows how
  it will sit on the new paper.
- Notes, links and form boxes move with the page, and anything added with JuraPDF can still be changed afterwards.
- Pages already that size are left alone. Undo puts them back.
- Claude can do it too, with the new **change_paper_size** tool.

## v0.46 — Measure
- New in the More list: **Measure** (or press M). Click two points on a page to measure the distance between them,
  click along a route for a **Path**, or round a shape for its **Area** (double-click or Enter to finish). Like
  Acrobat's Measure tool.
- Set the drawing's scale (1:1, 1:50, 1:100 and so on, or your own, such as 1 in = 10 ft) and the unit to measure
  in (mm, cm, m, in or ft). Both are remembered.
- Hold Shift to keep a line straight across, up and down, or at 15° steps. Backspace takes back the last point.
- **Add to page** draws the measurement onto the page in red, with its size written beside it. It can be moved or
  changed later like anything else you add.

## v0.45.2 — Fits smaller windows
- On a narrow window or a tablet, the bar under the top bar now goes onto two rows, so the **Pages** and **More** lists
  are always in reach (before, they were pushed off the right-hand edge). On a phone-sized window the top bar does
  the same, so **Save** and **Help** don't disappear.
- The **Replace with** box in the search bar has a shorter hint that isn't cut off (rest the pointer on it for more).
- **Help** now explains Organize pages, Page numbering, the Files tab, Remove hidden information and the Add list.

## v0.45.1 — Fixes from a look round
- On a narrower window (a laptop, or JuraPDF beside another window) the drawing tools that don't fit on the bar now go
  in an **Add** list beside it. Before, the line, arrow, pen, note, sign and stamp buttons simply vanished.
- The pages no longer go blank after **Organize pages** closes. (They're also not drawn again small behind it, so it
  opens quicker on a big PDF.)
- The "Click on a page…" messages at the bottom no longer get in the way: a click on one lands on the page under it,
  and picking one tool after another shows just the latest message, not a pile of them.
- **New** and **Open** at the top keep their words on more window sizes, so they're easier to find.
- Tidied a stray line at the top of the Pages list.
- **Pages side by side** with a page on its side (landscape) beside a standing one: the wide page no longer runs off
  the left of the window, and going to a page shows the top of both pages in its row.
- The bar over a new form box no longer squashes its lists to nothing when the box is small.
- A plainer message if your computer can't read aloud.
- A plainer message when a PDF is damaged (instead of "Invalid PDF structure"), and messages about files that
  wouldn't open go away once a PDF does.
## v0.45 — Remove hidden information
- New in the More list: **Remove hidden information**. Before you send a PDF to someone, see what it carries that
  doesn't show on its pages, and tick what to take out: its details (title, author, the program it was made in,
  dates), notes and markings, attached files, form answers, scripts and bookmarks. Like Acrobat's "Remove hidden
  information" and Tungsten's "Sanitize".
- Leftover bits of earlier versions of the file go too, so it often gets smaller.
- It warns you if words you changed still have the old words underneath (Black out takes those out for good).
- JuraPDF for Claude can do it too (remove_hidden_info).

## v0.44 — Find and replace
- The search bar can now replace words: click the pencil beside it (or press Ctrl+H), type the new words, and click
  **Replace** (or press Enter) for the place shown, or **Replace all** for every place at once (one Undo puts them all back).
- The new words go where the old ones were, in the PDF's own font, size and colour where it has the letters (like
  changing words with the pencil). Leave the box empty to take the words out.
- Words you've changed or replaced are no longer found by the search: only the words you can see are.
- JuraPDF for Claude can replace words too (replace_words): ask "replace W245354 with W245400 everywhere".

## v0.43 — Page numbering (i, ii, iii, then 1, 2, 3)
- New in the Pages list: **Page numbering**. Number the pages the way they're printed: for example i, ii, iii for the
  front pages, then 1, 2, 3 from where the real page 1 is, or A-1, A-2 for an appendix. Like Acrobat's page labels.
- The page box at the top and the page list show those numbers (with the real count too, e.g. "iii (3 of 20)"), and
  you can type one ("iii") to go there. Other readers (Acrobat, Preview, browsers) show them too.
- Nothing is printed on the pages (Headers and footers does that). Undo puts the numbering back.
- JuraPDF for Claude can number the pages too: ask "number the first four pages i to iv and the rest from 1".

## v0.42 — Claude changes form boxes
- JuraPDF for Claude can now change the form boxes JuraPDF added: move or resize one, rename it, change a list's
  choices, or line several up, make them the same size, space them out evenly, make them required, set their letter
  size or take them off. Ask Claude something like "line up the boxes down the right side and make them the same width".
- Claude's "read the form" now says where each of JuraPDF's boxes sits, so it can put things in the right place.
- Fixed: changing a form box (here or in the "Change form boxes" window) no longer empties what was typed or ticked
  in it.

## v0.41 — Organize pages
- New at the top of the Pages list: **Organize pages**. All the pages fill the window in a grid, big enough to see,
  like Acrobat's Organize Pages. Click to pick (Ctrl or Shift for several), drag to put them in a new order, and use the
  Pages list to turn, copy, delete or save the picked ones.
- Small, Medium or Large pictures (remembered). Double-click a page to read it, or click Done (or press Esc) to go back.

## v0.40 — Files attached to a PDF
- A new **Files** tab in the side panel shows the files a PDF carries inside it (such as the spreadsheet, drawing or
  Word file it was made from), with how many on the tab. Save any of them to your computer, or take one off.
- **Attach a file** (or drop files on the Files tab) to carry them inside the PDF. Acrobat, Preview and other readers
  list them as attachments. Each change is one step in Undo.
- Claude can list, save and attach files too.
- Tidier side panel tabs: each has a little picture, and when the panel is narrow only the open tab spells out its
  name (hover over the others to see theirs), so the names aren't cut short.

## v0.39 — Change several form boxes at once
- New in the More list (when the PDF has a form): **Change form boxes**. It lists every form box added in JuraPDF, with
  a tick box for each, so you can pick several and change them all together.
- Line them up (left, right, top, bottom or middles), make them the same width or height, space them out evenly,
  make them required (or not), set the letter size, or delete them. Each change is one step in Undo, and the window
  stays open for the next.

## v0.38 — Claude can mark words to black out
- Ask Claude, live, to black out a name, a number or anything else wherever it appears ("black out every mention of
  John Smith"). Claude finds them and marks them in JuraPDF, with a note saying what it marked.
- Nothing is blacked out until you've checked the marks and clicked **Black out for good** yourself, because blacking
  out can't be taken back once the PDF is saved. Drop a mark with its ×, or drag to add more.

## v0.37 — Print 2 or 4 pages on a sheet
- The Print window has **Pages on each sheet of paper**: 1 (as it is), 2 smaller (side by side, the paper turned the
  other way) or 4 smaller (two by two). Saves paper for drafts and handouts. The watermark is still on every page,
  and the preview shows the first sheet as it will print.

## v0.36 — Read aloud
- The speaker button (by Read full screen) reads the PDF aloud, from the page you're on, turning the pages as it
  goes. Pause, carry on, change the speed (from 0.75× to 2×) or stop from the bar that shows while it reads.
- It uses your computer's own voices, so it works offline too. Scanned pages have no words to read until
  “Read words in pictures” finds them.

## v0.35 — Copy pages, and split a PDF
- **Copy pages** (in the Pages list): puts a copy of the page you're on, or the pages you've picked, just after
  them. Handy for a second copy of a form page.
- **Split into several PDFs** (in the Pages list): every so many pages (1 makes a PDF of each page), or at each
  bookmark, with each new PDF named after its bookmark. They're saved together in a zip file; this PDF doesn't change.
- Claude can copy pages and split PDFs too.

## v0.34.1 — Quicker to start
- JuraPDF's first download is 40% smaller (about 460 KB instead of 790 KB), so it opens quicker, especially on a
  slow connection. The part that writes font-pack fonts is now only fetched the first time you use one (installed
  apps still fetch it in the background, so everything works offline).

## v0.34 — PDF details
- **PDF details** (in the More list): change the PDF's title, author, subject and keywords, the details other readers
  show under Properties or Info (and use as the window's name instead of the file's name). It also shows facts about
  the file: its size, pages, the program it was made in, and when it was made and last changed.
- Claude can read and change the details too.

## v0.33 — Make your own links
- **Add a link** (in the More list, or Ctrl+K): drag a box over words or a picture, then type a page number, a web
  address or an email address. Clicking there then goes to that page or opens the address, in JuraPDF and in every
  other PDF reader.
- Pick words with the mouse and the bar by them has a link button too.
- **Take links off** on the same bar takes off any links inside the box you drag.
- Claude can add links too ("make the contents page link to each chapter").

## v0.32 — Links work
- Links in a PDF can now be clicked: a link to another page takes you there, and a link to a web address or email
  address opens it in a new tab. Rest the pointer on a link to see where it goes.
- Only ordinary web and email links are opened, so a PDF can't use a link to do anything sneaky.

## v0.31 — Claude can use the font pack
- JuraPDF for Claude now carries the font pack, so you can ask Claude to write words, watermarks, headers and footers
  in any of its 16 fonts: "sign it in Great Vibes", "a heading in Bebas Neue" and so on.
- Reinstall JuraPDF for Claude (Help → JuraPDF for Claude) to get it.

## v0.30 — Tab order for forms
- For forms: the **More** list has **Tab order: across, then down** and **Tab order: down, then across**. Pick one and
  pressing Tab in the form goes from box to box that way, in JuraPDF and in Acrobat, Preview and other readers too.
- Handy for forms laid out in two columns, where Tab used to jump back and forth across the page.

## v0.29 — Replies to notes
- Open a sticky note and there's now a **Write a reply** box under it: type and press Enter, and your reply shows
  under the note with your name and the time, like a conversation.
- Replies are written the way Acrobat writes them, so Acrobat, Preview and other readers show them as replies to
  the note too, and replies made in those readers show in JuraPDF.
- The little cross beside a reply takes it off (Undo brings it back). Deleting a note takes its replies with it.
- Claude can reply to notes too (reply_to_note).

## v0.28 — Reading comfort
- **Pages side by side**: a new button beside the zoom shows the pages two at a time, like an open book. The zoom
  buttons fit both pages to the window.
- **Read full screen** (the four-corners button, or Ctrl + L): just the pages, filling the screen, one whole page at
  a time. Space or the arrow keys flip pages, a small bar at the bottom shows the page number, and Escape puts
  everything back as it was.
- **Dark pages for reading at night**: tick it in Settings (the cog) and the pages show dark with light words, easier
  on the eyes. It's only on screen: printing and saving use the pages' own colours.

## v0.27 — Tidier tools
- The bar under the top bar is much tidier. The tools you use most (change, words, picture, highlight, shapes, pen,
  note, sign, stamp) stay one click away; the rest are in two lists with their names written out:
  - **Pages**: turn, move, delete, add a blank page, bring in pages, trim, and save pages as a new PDF or pictures.
  - **More**: form boxes, headers and footers, watermark, black out, read words in pictures, compare, make smaller
    and save the words as text.
- Nothing is cut off any more in a smaller window: every tool can always be reached.
- In a smaller window the PDF's name keeps its room in the top bar (Install, New and Open show just their pictures).
- The lists open with a click and can be used with the arrow keys; Escape closes them.

## v0.26 — Font pack
- 16 free fonts now come with JuraPDF, 35 styles in all: everyday ones (Lato, Atkinson Hyperlegible, Comic Neue), a
  book font (Crimson Text), a nicer typewriter (Courier Prime), six handwriting fonts (Kalam, Indie Flower, Great
  Vibes, Sacramento, Alex Brush, Pacifico) and five for headings (Bebas Neue, Anton, Archivo Black, Abril Fatface,
  Lobster).
- Pick them wherever you choose letters: adding words, watermarks, and headers and footers. The words show in the
  real font as you type, and land on the page exactly where you typed them.
- The new fonts are carried inside the PDF (just the letters used, so files stay small), so it looks the same in
  any PDF reader on any computer.
- Lato has many more letters than the built-in fonts, such as Polish, Czech, Greek and Russian. If a font hasn't got a
  letter you typed, JuraPDF says which one, and suggests one that has.
- Typed signatures now use six handwriting styles from the pack, so they look the same on every computer.
- The fonts are free to use and share (SIL Open Font License). They're loaded the first time you use one; once
  JuraPDF is installed as an app, they're all kept on your computer to work offline.

## v0.25 — Recent PDFs
- The start screen now lists the PDFs you've opened lately. One click opens one again, at the page you were
  reading.
- Changes you hadn't saved aren't lost if you close the tab or the browser: the PDF comes back from the Recent list
  with them still in, marked "Unsaved changes", ready to save.
- Everything is kept in this browser on this computer only, never uploaded. Up to 12 PDFs are kept (the oldest
  drop off). The cross beside one takes it off the list; Settings can forget them all or stop keeping them.

## v0.24 — Start a new PDF
- New button in the top bar (and "New PDF" on the start screen): start a PDF of blank pages instead of opening one.
  Give it a name, pick the paper size (A4, A3, A5, Letter or Legal), standing up or on its side, and how many pages
  (1 to 200). A little picture shows the page's shape as you choose.
- The new PDF opens straight away, ready for words, pictures, shapes, form boxes, stamps and everything else, just
  like any PDF. Save keeps it on your computer.
- The window remembers your paper size, which way round and number of pages for next time.
- If the PDF you have open has changes you haven't saved, JuraPDF asks before starting the new one.

## v0.23.1 — Compare big PDFs
- Comparing two long PDFs no longer stops with "too different to compare word by word". JuraPDF now first finds
  words and phrases that appear just once in each file and uses them as signposts to line the two files up, then
  compares the bits in between word by word. Files of thousands of pages compare in a second or two.
- Where a whole stretch really is different, it shows as one change instead of stopping the comparison.
- While a long comparison is being worked out, the Changes tab says "Comparing the words…".

## v0.23 — Photos stay the right way up
- Photos from a phone no longer turn on their side once you press Done. Phones save many photos sideways with a note
  saying which way up they go; JuraPDF now follows that note when it puts the photo into the PDF, so it stays just as
  you saw it while placing it.
- The same goes for photos brought in as new pages, used as a watermark, or swapped in for another picture, and for
  pictures Claude adds.

## v0.22 — Form boxes line up

- Dragging a form box near another one on the page now lines it up with it: left edges, right edges, middles, tops
  and bottoms snap together, and a pink line shows what it lined up with.
- Sizing a form box by its corner makes it the same size as the others when it's close, so a column of boxes comes
  out neat and even.
- Hold Alt while dragging to place a box freely, without lining up.

## v0.21 — Signature boxes

- A new kind of form box, the **signature box** (form box tool, F, then "Signature box"): a place on a form for
  someone to sign.
- Click a signature box (it says "Sign here" when you point at it) and the Sign window opens. The signature you pick
  or draw goes straight into the box, as big as fits, ready to nudge and then Done.
- Acrobat and other readers know it as a signature box too, and offer their own way of signing in it. Claude can add
  signature boxes as well.

## v0.20 — List boxes, and boxes that must be filled in

- A new kind of form box, the **list box**: every choice shows at once, one to a line. Tick **Pick several** and
  whoever fills it in can pick more than one (hold Ctrl, or ⌘ on a Mac, to pick another).
- Any form box can now be marked **Must be filled in**. Acrobat and other readers remind people about it, and in
  JuraPDF an empty one has a red edge until it's filled in.
- Claude can add list boxes and needed boxes too, and sees which boxes must be filled in.

## v0.19 — Round buttons and date boxes

- Two more kinds of form box (the form box tool, F, then pick the kind):
  - **Round buttons**, for picking one of several (Yes / No, Day / Night). Round buttons with the same set name go
    together, so picking one unpicks the others. Each new one joins the last set, so a few clicks make a set; say
    what each one means (for example "Day").
  - **Date boxes**: choose how the date is written (28/11/2026, 28 November 2026 and so on). Type a date any
    sensible way, such as 3/4/2026, or pick one from the little calendar, and it's written the box's way. Acrobat
    knows them as date boxes too.
- Moving or deleting one round button keeps the rest of its set.
- Claude can add both (add_form_box), and fill in date boxes with dates like 2026-11-28.

## v0.18 — Trim pages

- **Trim pages** (the button with two crossing corners, or C): drag a box round the part of a page to keep, pick
  this page or all of them, and click **Trim**. The edges outside the box are hidden.
- Nothing is thrown away: **Show whole pages** (in the same tool) brings the edges back, and Undo works too.
- Pages of other sizes get the same edges trimmed, and pages that would be left too small are skipped.
- Words, boxes, pictures and notes you've added stay exactly where they were on the page, and can still be changed.
- Claude can trim pages too (trim_pages), and now sees a trimmed page's real size.

## v0.17 — Compare two PDFs

- **Compare** (the button with two pages and arrows): pick another PDF, an older version say, and JuraPDF finds
  every word that's different. A new **Changes** tab in the side panel lists them, with their pages.
- Click one (or press F4, and Shift+F4 to go back) to see it on its page: new words are coloured green, changed
  words amber, and a red bar shows where words were taken out. It works on pages turned sideways too.
- **Mark them on this PDF** writes them in for good: new words highlighted green, and a red sticky note where words
  were taken out or changed, saying what they used to be. Undo takes it all back in one go.
- Edit the PDF while comparing and the differences are worked out again by themselves.
- Claude can compare too: the new compare_pdfs tool lists the differences from another PDF in the JuraPDF folder.
- Scanned pages are pictures of words, so they can't be compared until "Read words in pictures" has found the words.

## v0.16.1 — Fixes from testing

- **Black out on turned pages is fixed.** On a page turned sideways or upside down, "Black out everything found"
  put the black boxes in the wrong place, so the words could still be read. The boxes now cover exactly the words
  found, however the page is turned.
- **Sideways words stay findable after blacking out.** Words running sideways or upside down on a blacked-out
  page used to drop out of Find words and picking. They are kept now, like level words.
- Picking a tool straight after clicking Done (for example pressing N for a note just after placing a stamp) no
  longer gets switched off a moment later.
- Clicking sideways or upside-down words with the change pencil now explains that they can't be changed yet, instead
  of saying there's nothing there.

## v0.16 — Stamps

- **Stamp pages** with the new Stamp button (or press K). There are twelve ready-made stamps, such as APPROVED,
  NOT APPROVED, RECEIVED, REVIEWED, CONFIDENTIAL, DRAFT, VOID and AS BUILT, or you can type your own words.
- **Pick a colour** (green, blue, red or black) and add **your name and today's date** under the words if you want.
  The window shows how it will look.
- **Click where it goes,** then move it or make it bigger or smaller, like a picture. It stays changeable
  afterwards, and Undo shows it as "stamp “APPROVED” on page 2".
- Your last stamp is remembered for next time.

## v0.15 — Make smaller

- **Make PDFs smaller** with the new Make smaller button, for emailing or putting on the web. Pictures that are
  bigger than the pages need (photos and scans, usually) are brought down to size, and parts left over from earlier
  changes are tidied away. The words stay as sharp as ever.
- **Choose how small:** "A little" keeps pictures sharp for printing, "Medium" is good on screen and fine to print,
  and "As small as possible" makes pictures softer for the smallest file. The window shows the size before, and a
  message says how much smaller it got.
- It's one step in Undo, so the original is one click away. Save to keep the smaller file.
- Claude can tidy a PDF too (tidy_pdf). Shrinking pictures needs the app's Make smaller button.

## v0.14 — Sticky notes

- **Add sticky notes** to pages with the new Note button (or press N): click where the note goes and type a comment.
  They are the same kind of note Acrobat, Preview and other PDF readers make, so everyone who opens the PDF sees them.
- **Click a note's icon** to read it, change its words, its colour (yellow, blue, green or pink) or the name on it, or
  delete it. **Drag the icon** to move the note. Click away or press Ctrl+Enter to save.
- **Notes from other people** show too, with who wrote them, when, and any replies.
- **The Notes tab** in the side panel lists every note in the PDF by page. Click one to go to it.
- Your name is remembered on this computer for your next notes. Each change is one step in Undo.
- Claude can read, add and delete notes too (read_notes, add_note, delete_note).

## v0.13 — Sign

- **Sign PDFs** with the new Sign button (or press S). There are three ways to make your signature:
  - **Draw it** with the mouse, a finger or a pen, in black or blue ink.
  - **Type your name** in a handwriting style.
  - **Bring in a picture** of your signature (a photo or scan on white paper). The white paper is made see-through,
    so only the ink goes on the page.
- **Click where it goes,** then move it or make it bigger or smaller, like any picture. It stays changeable
  afterwards, and Undo shows it as "sign page 3".
- **Your signatures are kept on this computer** (up to six), so next time it's one click. The × on one forgets it.
  They're never sent anywhere.

## v0.12 — Black out (redaction)

- **Black out words or pictures for good,** as Tungsten and Acrobat do for private details (names, addresses, account
  numbers). Use the new black-out button (or press B), then drag over what to hide. Marked places show as striped
  boxes you can still see through, so you can check them; the × on a box unmarks it.
- **Nothing changes until you click “Black out for good”.** Then the marked places turn solid black, and what was
  under them is **removed from the PDF**, not just covered: it can't be copied, found or uncovered in any reader.
- **Mark words picked with the mouse** (the new black-out button on the bar by picked words), or **mark everything
  Find words finds** (the new button in the search bar), for example every place a name appears.
- A blacked-out page is redrawn as a picture, so everything on it that wasn't marked looks the same, and its other
  words can still be picked and found. Notes, links and form boxes under a black box are taken off too.
- It's one step in Undo, until you Save.

## v0.11 — Headers, footers and page numbers

- **Number the pages,** or put words along the top and bottom of every page, with the new button that looks like a
  numbered page. There are six spots: top left, middle and right, and the same along the bottom.
- **Fill-ins that change on each page:** the page number, the number of pages, today's date and the file's name. For
  example "Page {page} of {pages}" shows as "Page 3 of 12".
- **Quick starts** for the usual jobs: "Page 1 of 9", plain numbers, numbers at the right, a name and date header, and
  **Bates numbers** (a code plus a number with zeros in front, like ABC000123, as used for legal and work files).
- **Choose the pages** (for example 2-10, to leave a cover page out), the number to start from, the letters, size,
  colour and how far from the edge. A preview shows the page as it will look.
- **Change them or take them off later:** opening the window again shows the settings they were added with. Adding
  them again replaces the old ones rather than writing over them, and "Take them off" removes them.
- **Claude can add them too** (add_headers), for example "number the pages, leaving out the cover".

## v0.10 — Fill in forms

- **Fill in any PDF form right in JuraPDF.** Form boxes are tinted light blue, as in other PDF readers. Click a box to
  type in it, tick a tick box, pick a round button, or choose from a list. Tab goes on to the next box, and leaving a
  box writes the answer into the PDF, so Save keeps it and Acrobat, Preview or Tungsten show it too.
- **Each answer is one step in Undo,** named after its box ("Undo fill in “Name”"), so a wrong answer is easy to take back.
- **Empty the form** (the new eraser button) takes out every answer at once.
- **Make the answers part of the pages** (the new padlock button): what's filled in stays exactly where it is, but the
  form boxes go, so nobody can change the answers afterwards. Handy before sending a finished form on. Undo brings the
  boxes back.
- These two buttons only show when the PDF has a form.
- **Claude can fill in forms too:** read_form lists a PDF's form boxes and what's in them, and fill_form fills them in,
  for example "fill in the work order number and tick Approved".
- Form boxes you added yourself now fill in with a click like any other; to move or change one, use the pencil.
- Boxes that take several lines no longer show the words far too big.

## v0.9 — Fillable forms

- **Add form boxes that anyone can fill in.** The new form button (or the F key) adds a text box, a tick box or a
  choice list (a drop-down to pick from) wherever you drag on the page. They're real form boxes, so Acrobat, Preview,
  Tungsten and other PDF readers let people type into them, tick them or pick a choice, and save what they filled in.
- **Name each box** (for example "Work order"), so the answers are easy to tell apart. Text boxes can hold several
  lines, and their letter size can be set or left to fit the box.
- **Change them later** just like everything else you add: click one to move it, make it bigger, rename it, copy it
  or delete it. Undo works as usual.
- **Claude can add them too** (add_form_box), for example "add a text box for the work order number at the top".
- The tool buttons fit better on smaller screens.

## v0.8 — Better editing: change anything you've added

- **Change things after you've added them.** Words, pictures, boxes, ovals, lines, arrows, highlights and drawings
  you've put on a page stay changeable, even after saving and opening the PDF again. Just click one (the pointer
  turns into a hand over it) to move it, make it bigger or smaller, change its colour or words, copy it, or delete it.
- **Changing words keeps their look.** When you fix words already in a PDF with the pencil, they're now written in
  the PDF's own font, at the same size and in the same colour, so they match the words around them. If the PDF's font
  is missing a letter you type, JuraPDF says so and uses the closest built-in font instead.
- **Fill in boxes and ovals,** in any colour, and make shapes and drawings see-through (a quarter, half or three
  quarters).
- **Changes show straight away.** Picking a colour, a fill or a thickness changes the shape on the page at once,
  and a quick row of colours to click saves opening the colour picker. Boxes have a handle on every corner.
- **Draw freehand** with the new pen button (or press P): drag on a page as many times as you like, then Done.
- **Underline or cross out words:** pick words with the mouse, then use the new buttons beside Highlight.
- **Undo while you're placing something:** Ctrl+Z (⌘Z on a Mac) takes back the last move or change to the thing
  you're placing, before it goes on the page. Undo and Redo at the top still take back whole changes.
- **Keyboard shortcuts for the tools:** T words, H highlight, R box, O oval, L line, A arrow, P pen, E change what's
  on a page. While something is picked: arrow keys nudge it (Shift for bigger steps), Delete removes it, Ctrl+D (⌘D)
  copies it, Enter puts it on the page and Esc leaves it as it was. Clicking elsewhere on the page puts it on too.
- **More fonts:** slanted (italic) Helvetica, Times and Courier, for words and watermarks.
- Claude can fill in boxes and ovals and make shapes see-through too.

## v0.7.3 — What's new, in a window

- **Version notes in a window.** Clicking the version (e.g. "v0.7.3") at the top now opens a window inside
  JuraPDF listing what changed in this version, with the earlier versions below (click one to open it), the same
  way JuraCAD does, instead of taking you to a web page. It works offline too.
- **A dot for new versions.** After an update, a small red dot on the version shows there's something new to read;
  it goes once you've looked. Help has a "what's new" link as well.

## v0.7.2 — Find words

- **A search bar.** The magnifying glass beside the page number (or Ctrl+F, ⌘F on a Mac) opens a little bar at
  the top right of the pages. Type some words and every place they appear in the whole PDF is coloured in yellow,
  with the one you're on in orange, and the bar says how many there are ("3 of 12").
- **Next and previous.** Enter (or the down arrow on the bar) goes to the next place, Shift+Enter (or the up
  arrow) to the one before, going round from the last to the first. It jumps to the right page, even far away,
  and in one-page-at-a-time view too. F3 and Ctrl+G work as well. Esc closes the bar and takes the colouring off.
- **Forgiving.** Capitals, accents, curly quotes and extra spaces don't matter, and words split over two lines are
  still found. Turn on **Match capitals** (the Aa button) to find only words written exactly the same.
- **Always up to date.** After any change (adding words, bringing in pages, Undo, reading words in pictures) the
  open search looks again by itself.
- **Scans and photos.** Pages with no words to find (scans, photos, blank pages) are pointed out, with a button to
  read the words in their pictures; once read, they're found too.
- **Quick on long PDFs.** It looks from the page you're on first, so nearby places show straight away, and keeps
  each page's words once read, so changing the search is almost instant (a 2,000-page PDF: about a fifth of a
  second).

## v0.7.1 — Quicker flicking through scanned pages

- **Scanned pages show much sooner.** Pages that are photos or scans used to take up to half a second each the first
  time they were shown, while JuraPDF unpacked the picture. In Chrome and Edge it now lets the browser unpack them,
  about ten times quicker (around 50 ms a page). Photos that carry a "which way up" note are still unpacked the
  careful way so they never come out turned.
- **One page at a time reads ahead.** It now gets the next three pages ready in the direction you're flicking (and
  one the other way), so flicking quickly through a long scan keeps up.

## v0.7 — Bring in and save out

- **Pictures as new pages.** The "bring in" button now takes PNG and JPG pictures as well as PDFs (several at once
  if you like). Each picture becomes a page of its own, the size of the pages around it, turned to suit the
  picture's shape, with the picture filling it.
- **Save pages as pictures.** A new button saves the page you're reading (or the pages you've picked) as PNG
  pictures, sharp enough to print. Several pages come together in one zip file.
- **Save the words as text.** A new button saves every word in the PDF as a plain text file, page by page. For a
  scan, use Read words in pictures first.

## v0.6.5 — Change what's already on a page

- **Change what's on a page** (the pencil button, first in the "add" group): then click on the page.
  - **On a picture:** drag it to move it, or drag its round corner to make it bigger or smaller (it keeps its
    shape). The little buttons swap it for another picture (PNG or JPG) in the same place, or delete it.
  - **On some words:** they open for typing, already filled in, in the nearest matching letters and size. Change
    them and press Done: the old words are covered with white and the new ones written in their place. Best for short
    fixes (a date, a name, a typo), as a PDF doesn't move the rest of the line along. The old words stay hidden
    underneath (so they can still turn up when searching).
- Each change is one Undo step.

## v0.6.4 — Read the words in pictures

- **Read words in pictures** (the new button after the arrow): JuraPDF finds the words in the pictures on the page
  you're reading (or the pages you've picked), such as a scanned letter or a photo of a receipt, and writes them in
  invisibly, exactly over where they show. Then they can be picked, copied, highlighted and found with Ctrl+F like
  any other words. One Undo step takes them away again.
- It uses Tesseract, a free text reader that runs on your computer: nothing is sent anywhere. The first time, its
  files (about 7 MB) are fetched; after that it works offline. English letters only for now.

## v0.6.3 — Quicker page flips, highlight picked words

- **One page at a time flips straight away.** The pages either side are drawn ahead while you read, so the next
  one is already there; pages just looked at are kept for a moment too. A quick flick of the mouse wheel now flips
  again at once, while a trackpad's glide still only turns one page.
- **Pick words with the mouse, then Highlight.** A small bar appears by the words you've picked: Highlight colours
  them in (see-through, line by line, across pages too, as one Undo step), and Copy copies them.

## v0.6.2 — Highlights and shapes

- **Highlight words**: the marker button, then drag across the words. They're coloured in with see-through yellow
  (or any colour you pick), so they still show and print.
- **Draw a box, oval, line or arrow** to point something out: pick it, drag on the page, then drag its round handles
  to change it and choose a colour and thickness. **Done** puts it on the page (one Undo step); Esc leaves it off.
- Claude can do the same with its new **add_shape**.
- Fixed: after Undo, the words of the version before could sometimes still be picked up when selecting text.

## v0.6.1 — Snappier

- **Long PDFs open, scroll and change much faster.** Timed with a 2,000-page PDF:
  - opening: 0.6 seconds, down from 1.6;
  - a change, such as turning a page: 0.3 seconds, down from 2.1;
  - Undo and Redo: under a twentieth of a second, down from a quarter;
  - zooming and scrolling no longer stutter.
- How: only the pages and page pictures near what you're looking at are made at all (not all 2,000); a change no
  longer reads the whole file again first, as the version just made is kept ready; files are written in one go;
  page sizes come from the change just made; and after a change or Undo, the pages are drawn straight away.

## v0.6 — Add words and pictures to pages

- **Add words** (the T button in the bar under the top bar): click on a page where the words should start and type.
  Choose the font, letter size and colour above the box; drag the ✥ handle to move it. Several lines are fine. Click
  **Done** (or Ctrl+Enter) to put them on the page, or Esc to leave them off. Handy for notes, a name and date, or
  "Approved".
- **Add a picture** (the picture button): choose a PNG or JPG (a signature, a stamp, a logo), click on a page where it
  should go, drag it to move it and drag its round corner to make it bigger or smaller (it keeps its shape). Then
  **Done**.
- Both are saved into the page like everything else, and Undo takes them back. They land the right way up on turned
  pages too.
- **Claude** can do the same: ask it to "write 'Checked by Kevin, 24 Nov' at the bottom of page 3" or "put
  signature.png on the last page" (pictures come from your JuraPDF folder).

## v0.5.2 — A wider or narrower side panel

- **Drag the right edge** of the panel on the left (Pages or Bookmarks) to make it wider or narrower. With Pages,
  the page pictures grow to fill it, so you can see more of each page. Double-click the edge to go back to the usual
  width. JuraPDF remembers the width you like, separately for Pages and Bookmarks.

## v0.5.1 — Bookmarks

- **Bookmarks** sit beside **Pages** in the panel on the left: click the **Bookmarks** tab. It lists the PDF's own
  chapters and sections (with any inside them, which you can fold away); click one to go to its page. The bookmark
  for the page you're reading is marked as you move through the PDF.
- **Add your own**: go to a page and press **+**, then type a name. You can also rename a bookmark (double-click it),
  make it go to the page you're on, delete it, move it up or down, or put it inside the one above (and take it out
  again). Each change can be undone, and the bookmarks are saved in the PDF, so other PDF readers show them too.
- JuraPDF remembers whether you last had Pages or Bookmarks showing.

## v0.5 — JuraPDF with Claude

- **An extension for the Claude desktop app** (Help › Use JuraPDF with Claude: download it, double-click, Install).
  Then ask Claude in plain English, for example "put a DRAFT watermark on every page", "join Report and Appendix",
  "turn the landscape pages the right way round", "save pages 3 to 5 as their own PDF" or "what does page 2 say?".
  Claude can read the words on the pages, add watermarks (words or a picture), turn, move, delete and add pages,
  bring in the pages of another PDF, save some pages as a new PDF, and undo its own changes.
- It works on PDFs in your **JuraPDF folder** (Documents › JuraPDF, or another folder you choose in the extension's
  settings). It can't read or write anywhere else.
- **Live with Claude**: click **Connect to Claude** in the top bar and Claude works on the PDF you have open, while you
  watch. Each of its changes is one step you can undo, and nothing is saved to your file until you click Save. Works
  in Chrome, Edge and Firefox; in Safari a small link window opens and must stay open. The link stays on your
  computer and only the JuraPDF website can use it.

## v0.4.1 — One page at a time

- **One page at a time** (the new button beside the zoom buttons): the whole page fits in the window, and scrolling,
  the ↑ ↓ arrow keys or Page Up / Page Down flip to the next or previous page. If you zoom in, the page scrolls first
  and then flips at its top or bottom. Click the button again to see the pages one under another. JuraPDF remembers
  which way you like.

## v0.4 — Pages

- **Pick pages** in the page list down the left: Ctrl-click (⌘-click on a Mac) to pick several, or click one and
  Shift-click another to pick all those in between. Esc stops picking.
- **Page buttons** in the bar at the top. They work on the picked pages, or the page you're on if none are picked:
  - **Turn** a quarter turn left or right.
  - **Move** one place earlier or later. Or just **drag** pages up and down the page list.
  - **Delete** (or press the Delete key). A PDF always keeps at least one page.
  - **Add a blank page**, the same size and way round as the page before it.
  - **Bring in pages from another PDF**: all its pages go in after the page you're on. This is also how to join PDFs.
  - **Save pages as a new PDF**: the picked pages become a PDF of their own (the one you have open doesn't change).
    This is also how to split a PDF up.
- Every change can be undone and redone.

## v0.3 — Watermarks saved into the PDF, and Undo

- **Watermark** (the new button in the top bar): words or a picture (PNG or JPG, such as a logo), saved into the
  pages so they're there wherever the PDF is opened or printed.
  - Words: any letters from six built-in styles (Helvetica, Times or Courier, plain or bold), the colour (red, grey,
    blue, black or any other), and a size that fills the page or one you choose.
  - Pictures: as wide as you like, from 5% to the whole width of the page.
  - Angle: corner to corner, level, or any angle. Where: the middle, the top, the bottom, a corner, or repeated all over
    the page.
  - How see-through it is, and whether it goes in front of or behind what's on the page.
  - Which pages: all, odd, even, or the ones you choose (e.g. 1-3, 5).
  - A preview shows the page with the watermark exactly as it will be. Your choices are remembered for next time.
- **Undo and Redo** (the arrows in the top bar, Ctrl + Z and Ctrl + Y): take a watermark off again, or put it back.
- The top bar says **Unsaved changes** until you Save, and JuraPDF asks before you close it or open another PDF and lose
  them.

## v0.2.1 — The Work Order box is now "Text"

- The Print window's second watermark box is now called **Text**, so it can hold anything: a work order number
  ("Work Order W245354"), a name, a date. It's printed exactly as you type it, under "UNCONTROLLED DOCUMENT".

## v0.2 — Print, with an "Uncontrolled Document" and Work Order watermark

- **Print** (the Print button, or Ctrl + P): print every page, the page you're on, or the pages you choose (e.g. 1-3, 5).
  Each page prints on paper of its own size, so landscape pages print landscape.
- **Watermark the printout**: tick **Uncontrolled Document** and/or type a **Work Order** number (e.g. W245354). They're
  written large in see-through red, corner to corner across every printed page, the work order just under
  "UNCONTROLLED DOCUMENT". A preview shows the page as it will print. Only the printout is marked: your PDF isn't
  changed.
- The tick is remembered for next time, and the work order is kept until you close JuraPDF, so reprints are quick.

## v0.1 — Open and read PDFs

- **Open a PDF** with the Open button, or drag it onto the window. Password-protected PDFs ask for the password.
- **Pages** one under another, drawn sharp at any zoom, with a **page list** of thumbnails down the left.
- **Go to a page**: click its thumbnail, type its number, or use the arrows, ← / → and Home / End.
- **Zoom**: − and +, type a zoom, Fit to width, Whole page, or 100% (real size). Ctrl + scroll or a pinch zooms
  towards the pointer.
- **Select and copy words**, and find them with Ctrl + F.
- **Save** the PDF back to your computer.
- **Install** as an app (works offline, opens PDFs you double-click), **dark mode**, and Help (press ?).

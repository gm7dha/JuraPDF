import { useRef, useState } from "react";

import { PACK } from "../model/fontPack";
import { useStore } from "../model/store";
import { APP_VERSION, SHORT_VERSION } from "../version";
import { eggClick } from "./easterEgg";
import { Modal } from "./Modal";
import { detectPlatform, helpRows, type Platform } from "./platform";

export function HelpDialog() {
  const openDialog = useStore((s) => s.openDialog);
  const [platform, setPlatform] = useState<Platform>(() => detectPlatform());
  const rows = helpRows(platform);
  // A little surprise (as in JuraCAD and JuraCUT): the Windows / Mac buttons clicked 10 times within 5 seconds.
  const clicks = useRef<number[]>([]);
  const [egg, setEgg] = useState(false);
  const choose = (p: Platform) => {
    setPlatform(p);
    const r = eggClick(clicks.current, performance.now());
    clicks.current = r.recent;
    if (r.found) setEgg(true);
  };
  return (
    <Modal title="Help and shortcuts" onClose={() => openDialog(null)} width={620}>
      <p>
        JuraPDF shows and edits PDF files, right here in your browser. <strong>Open</strong> a PDF (or drag one onto the window, or click <strong>New</strong> to start one of blank pages: A4, Letter and more, standing up or on its side), move round it with the page list on the left, and{" "}
        <strong>Save</strong> it back to your computer. Your files never leave your computer.
      </p>
      <p>
        For reading, the buttons beside the zoom show <strong>one page at a time</strong>, <strong>pages side by side</strong> like an open book, or{" "}
        <strong>Read full screen</strong> (just the pages; Space flips them, Escape leaves). Settings (the cog) can show the pages dark with light words for reading at
        night; printing and saving aren't changed by it. <strong>Scroll by itself</strong> (right-click the page, or {platform === "mac" ? "⇧⌘H" : "Ctrl+Shift+H"}) glides the
        pages up the window for hands-free reading; ↑ and ↓ make it slower and faster, and Esc stops. One page at a time, it turns the pages every few seconds instead.
      </p>
      <p>
        To move round a big page (a drawing, say), <strong>grab it</strong>: hold the middle mouse button (the wheel) and drag, or hold Space and drag. <strong>Zoom into an area</strong> (press
        <kbd>Z</kbd>, or right-click the page) lets you drag a box round the part you want to see close up; a click zooms in a step there, Alt+click out.
        The <strong>magnifying glass</strong> (<kbd>G</kbd>) follows the pointer and shows what's under it three times bigger; G or Esc puts it away.
        <strong> Copy a picture of an area</strong> (right-click the page) works the same way: drag a box, and that part of the page is copied as a picture, ready to paste into an
        email or a document.
      </p>
      <p>
        <strong>Print</strong> can write <strong>UNCONTROLLED DOCUMENT</strong> and words of your own (such as a work order number) across every printed page. Only the printout is
        marked; your PDF isn't changed. It can also put 2 or 4 pages on each sheet of paper, smaller.
      </p>
      <p>
        <strong>Watermark</strong> saves words or a picture into the pages. The <strong>Pages</strong> list in the bar under the top bar turns, moves, deletes, adds and trims pages, brings in pages from another PDF (or drop a PDF or a picture onto the page list, just where you want its pages to go), and
        saves some pages as a new PDF. <strong>Copy pages</strong> puts a copy just after them, and <strong>Split into several PDFs</strong> shares the pages out into new PDFs (every so many pages, or at each bookmark), saved in a zip file. Less-used tools (form boxes, headers and footers, black out, compare, make smaller and more) are in the <strong>More</strong> list beside it. They work on the pages picked in the page list, or else the page you're on. <strong>Undo</strong> takes back any change.
      </p>
      <p>
        <strong>Find words</strong> (the magnifying glass, or Ctrl+F): type some words and every place they're in the PDF is coloured in, with how many there are. Enter goes to the
        next place (Shift+Enter the one before), even on pages far away. Capitals and accents don't matter unless you turn on <strong>Match capitals</strong> (the Aa button). Pages
        that are scans or photos have no words to find until you use <strong>Read words in pictures</strong>; the search bar offers to do that for you.
      </p>
      <p>
        <strong>Replace</strong> (the pencil in the search bar, or Ctrl+H): type the new words, then <strong>Replace</strong> (or Enter) changes the place being
        shown and goes on to the next, and <strong>Replace all</strong> changes every place at once. The old words are covered over in the colour behind them and
        the new ones written in the same font, size and colour where the PDF has the letters. Leave the box empty to take the words out. Undo puts them back.
      </p>
      <p>
        <strong>Read aloud</strong> (the speaker button): your computer's voice reads from the page you're on, turning the pages as it goes. The bar that shows has Pause, Speed and Stop.
      </p>
      <p>
        <strong>Links</strong>: click a link in a PDF to go to the page it points to, or to open its web address in a new tab. Rest the pointer on a link to see where it goes. To make your own,
        use <strong>Add a link</strong> in the More list (Ctrl+K), or pick words with the mouse and click the link button by them: drag a box over what should be the link, then type a
        page number, a web address or an email address. <strong>Take links off</strong> on the same bar takes off the links in the box.
      </p>
      <p>
        <strong>Bookmarks</strong> (the tab beside <strong>Pages</strong> on the left) lists the PDF's chapters and sections: click one to go there. <strong>+</strong> bookmarks the page
        you're on; you can rename (double-click), delete, move bookmarks up and down, put one inside another, and fold them away. They're saved in the PDF, so other PDF readers show them too. Drag the panel's right edge to make it wider or narrower.
      </p>
      <p>
        <strong>Organize pages</strong> (top of the Pages list) shows every page in a big grid: click to pick (Ctrl or Shift for several), drag to put them in a new order,
        double-click to read one, and Esc or <strong>Done</strong> to go back. <strong>Page numbering</strong> (also in the Pages list) numbers the pages the way they're
        printed, such as i, ii, iii and then 1, 2, 3; the page box shows those numbers and you can type one to go there. <strong>Change paper size</strong> puts pages on
        A4, Letter or another size, with what's on them shrunk or enlarged to fit, handy for making a mix of scans all the same size. <strong>Reverse page order</strong> turns the pages round, last first (or just the picked
        ones), and <strong>Fronts and backs together</strong> sorts out double-sided pages scanned one side at a time.
      </p>
      <p>
        The <strong>Files</strong> tab (the paper clip) lists files carried inside the PDF, such as the spreadsheet it was made from: save one to your computer, take it off,
        or drop files on the tab to attach them. <strong>Remove hidden information</strong> (More list) takes out what a PDF carries that doesn't show on its pages, such as
        its author and other details, notes from other readers, attached files and form answers, before you send it to someone.
      </p>
      <p>
        On a narrow window, the drawing tools that don't fit on the bar are in the <strong>Add</strong> list beside them.
      </p>
      <p>
        <strong>Add words</strong> (the T button) and <strong>Add a picture</strong> (the picture button): click on a page where it should go, then type, or drag the picture and its round corner to
        place and size it. <strong>Done</strong> puts it on the page; Esc leaves it off.
      </p>
      <p>
        <strong>Highlight</strong> (the marker button): drag across words to colour them in, see-through so they still show. The <strong>box</strong>, <strong>oval</strong>,{" "}
        <strong>line</strong> and <strong>arrow</strong> buttons draw by dragging on a page (an arrow points to where you let go). Drag the round handles to change it, pick a colour,
        a fill colour for the inside, a thickness and how see-through, then <strong>Done</strong>. The <strong>pen</strong> draws freehand: drag as many times as you like, then
        Done. Or pick words with the mouse, and press <strong>Highlight</strong>, <strong>underline</strong> or <strong>cross out</strong> on the little bar by them.
      </p>
      <p>
        Everything you add stays changeable, even after saving: <strong>click it</strong> to move it, size it, change its colour or words, copy it or delete it. Each tool has a
        one-letter shortcut (see below).
      </p>
      <p>
        <strong>Bring in</strong> takes other PDFs, or PNG and JPG pictures (each becomes a page). <strong>Save pages as pictures</strong> saves the pages as PNG pictures (several in
        a zip file), and <strong>Save the words as text</strong> saves every word in the PDF as a text file.
      </p>
      <p>
        <strong>Change what's on a page</strong> (the pencil): click a picture to move it, resize it, swap it or delete it, or click some words to retype them (the old ones are
        covered over, and the new ones are written in the PDF's own font, size and colour when it has the letters). Best for short fixes, as a PDF doesn't move the rest of the line along.
      </p>
      <p>
        <strong>Read words in pictures</strong> (in the More list): finds the words in a scanned page or a photo, so they can be picked, copied, highlighted and found
        with Find words. It runs on your computer; the first time it fetches its reader (about 7 MB), then it works offline.
      </p>
      <p>
        <strong>Add a form box</strong> (F): drag on a page to add a text box, a tick box, a drop-down choice list, a list box, a round button, a date box or a signature box that people can fill in with Acrobat,
        Preview or any other PDF reader. Give each one a name so the answers are easy to tell apart. Round buttons with the same set name go
        together (only one can be picked), and each new one joins the last set. A date box writes dates your chosen way and has a calendar. A list box shows every choice, and can let several be picked. Click a signature box to sign in it. Dragged near
        another box, a form box lines up with it (a pink line shows how) and takes its size; hold Alt not to.
        Tick Must be filled in for boxes that can't be left empty: they show a red edge until they're filled in. To
        move or change one later, use the pencil.
      </p>
      <p>
        <strong>Fill in a form</strong>: the boxes of any PDF form are tinted blue. Click one to type in it, tick it or pick a choice; Tab goes to the next one, and each
        answer is one step you can undo. When a PDF has a form, the More list has two more: <strong>Empty the form</strong> and <strong>Make the answers part of the
        pages</strong>, which keeps what's filled in but takes the boxes away so nobody can change the answers. <strong>Tab order: across, then down</strong> and
        <strong>Tab order: down, then across</strong> set which box Tab goes to next, here and in Acrobat or any other reader.
      </p>
      <p>
        <strong>PDF details</strong> (in the More list): the PDF's title, author, subject and keywords, which other readers show under Properties, and facts about the file.
      </p>
      <p>
        <strong>Headers and footers</strong> (in the More list): page numbers, Bates numbers or words along the top and bottom of the pages. Type{" "}
        {"{page}"} for the page number, {"{pages}"} for the number of pages, {"{date}"} for today's date and {"{file}"} for the file's name, or use the buttons. Open it
        again to change them or take them off.
      </p>
      <p>
        <strong>Black out</strong> (B): drag over words or pictures to mark them, or mark picked words or everything Find words finds. Nothing changes until{" "}
        <strong>Black out for good</strong>: then what's under the black is removed from the PDF, so nobody can copy, find or uncover it. The page becomes a picture, but its
        other words can still be picked and found.
      </p>
      <p>
        <strong>Sign</strong> (S): draw your signature, type it in a handwriting style, or bring in a photo of it (the white paper is made see-through), then click
        where it goes. Signatures are kept on this computer to use again with one click.
      </p>
      <p>
        <strong>Stamp</strong> (K): APPROVED, RECEIVED, CONFIDENTIAL and more, or your own words, in green, blue, red or black, with your name and today's date under them if
        wanted. Click where it goes, then move it or size it like a picture. It stays changeable afterwards.
      </p>
      <p>
        <strong>Notes</strong> (N): click where a sticky note goes and type a comment. Click a note's icon to read or change it (its colour too), drag it to move it,
        or delete it. Type in <strong>Write a reply</strong> and press Enter to answer a note; replies show under it as a conversation (the cross by one takes it off). The <strong>Notes</strong> tab in the side panel lists every note, with any replies; Acrobat, Preview and other readers show them too.
      </p>
      <p>
        <strong>Make smaller</strong>: shrinks pictures that are bigger than the pages need and tidies away leftovers, for email or the web. Choose how small: “A little” keeps
        pictures sharp for printing; “As small as possible” makes them softer. The words stay as sharp as ever, and Undo brings back the original.
      </p>
      <p>
        <strong>Trim pages</strong> (C): drag a box round the part of a page to keep, choose this page or all of them, and click <strong>Trim</strong>. The edges
        outside are hidden, not thrown away: <strong>Show whole pages</strong> brings them back. Things you added stay where they were.
      </p>
      <p>
        <strong>Compare with another PDF</strong> (in the More list): pick another PDF, an older version say, and every word that differs is found. The <strong>Changes</strong> tab
        lists them; click one (or press F4 and Shift+F4) to see it on its page: new words in green, changed ones in amber, a red bar where words were taken out.{" "}
        <strong>Mark them on this PDF</strong> highlights them for good, with a red sticky note saying what was taken out or what it used to say.
      </p>
      <p>
        <strong>Several PDFs at once</strong>: open another PDF (or drop a few on the window together) and each gets a tab under the top bar. Click a tab to show its PDF, just
        where you left it, with its own Undo. Drag tabs to put them in another order, and click a tab's × (or the middle mouse button) to close it. JuraPDF asks first if it has
        changes you haven't saved.
      </p>
      <div className="platform-row">
        <span className="muted small">Shortcuts shown for</span>
        <div className="segmented two" role="radiogroup" aria-label="Keyboard type">
          {(["windows", "mac"] as const).map((p) => (
            <button type="button" key={p} role="radio" aria-checked={platform === p} className={platform === p ? "selected" : ""} onClick={() => choose(p)}>
              {p === "mac" ? "Mac" : "Windows"}
            </button>
          ))}
        </div>
      </div>
      <h3 className="help-heading">Mouse and touch</h3>
      <table className="help-table">
        <tbody>
          {rows.mouse.map(([a, b]) => (
            <tr key={a}>
              <td>{a}</td>
              <td>{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="help-heading">Keys</h3>
      <table className="help-table">
        <tbody>
          {rows.keys.map(([a, b]) => (
            <tr key={a}>
              <td>
                <kbd>{a}</kbd>
              </td>
              <td>{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="help-heading">On an iPad: OneDrive and other cloud folders</h3>
      <ul className="small help-steps">
        <li>
          <b>To open:</b> tap Open, then Browse, and pick OneDrive under Locations. The list belongs to the iPad, so JuraPDF can only open what the iPad shows there.
        </li>
        <li>
          <b>If OneDrive isn't in the list:</b> open the OneDrive app once and check you're signed in. Then in the iPad's own Files app tap Browse, the ⋯ button, Edit, and
          switch OneDrive on.
        </li>
        <li>
          <b>If it's there but its folders won't open:</b> switch it off in that same list, restart the iPad, and switch it on again. If that doesn't help, deleting the OneDrive
          app and installing it again often does. (Anything already in OneDrive online is safe, but let it finish uploading first.)
        </li>
        <li>
          <b>To save:</b> tap Save and pick OneDrive from the row of apps, or Save to Files. If OneDrive's folders are greyed out in Save to Files, use the OneDrive app in the row
          instead.
        </li>
      </ul>
      <h3 className="help-heading">Use JuraPDF with Claude</h3>
      <p className="small">
        Ask Claude, in the Claude desktop app, to do things with your PDFs in plain English. For example: "put a DRAFT watermark on every page", "join these two PDFs", "turn the
        landscape pages the right way round", "save pages 3 to 5 as their own PDF" or "what does page 2 say?".
      </p>
      <ol className="small help-steps">
        <li>
          <a href={`${import.meta.env.BASE_URL}jurapdf-claude.mcpb`} download="jurapdf-claude.mcpb">
            Download the JuraPDF extension for Claude
          </a>
          .
        </li>
        <li>Double-click the downloaded file (or drag it onto the Claude desktop app's window). Claude shows the install screen: click Install.</li>
        <li>
          Start a new chat in Claude. Claude works on PDFs in Documents › JuraPDF (you can choose another folder in the extension's settings), or live on the PDF open here (below).
        </li>
      </ol>
      <h3 className="help-heading">Live with Claude</h3>
      <p className="small">
        Let Claude work on the PDF you have open here while you watch. With the extension installed and the Claude app open, click <b>Connect to Claude</b> in the top bar (nothing
        connects until you do). The first time, your browser may ask whether JuraPDF can reach apps on this device: click Allow. A green <b>Live with Claude</b> badge shows while you're
        connected.
      </p>
      <ul className="small help-steps">
        <li>It works with every Claude chat that has JuraPDF, including chats you start after connecting (they're found within a few seconds).</li>
        <li>
          Each of Claude's changes is one step you can undo ({platform === "mac" ? "⌘Z" : "Ctrl+Z"}). Nothing is saved to your file until you click Save. If you both change something at
          the same moment, Claude's change is turned back and it tries again, so nothing is lost. Claude waits while the Watermark or Print window is open.
        </li>
        <li>
          Works in Chrome, Edge and Firefox. In Safari, Connect to Claude opens a small <b>JuraPDF ↔ Claude</b> window that passes messages along: allow the pop-up if Safari asks, and keep
          that window open while you work.
        </li>
        <li>
          Claude can mark words to black out (for example "black out every mention of John Smith"). The marks show here for you to check: nothing is blacked out until you click{" "}
          <b>Black out for good</b>.
        </li>
        <li>The link stays on this computer: only the JuraPDF website can use it, and Claude only reads and saves files in your JuraPDF folder.</li>
      </ul>
      <p className="muted small">
        JuraPDF {SHORT_VERSION} ({APP_VERSION}):{" "}
        <button type="button" className="text-button inline-link" onClick={() => openDialog("whatsNew")}>
          what's new
        </button>
        . JuraPDF is free and open source (MIT):{" "}
        <a href="https://github.com/gm7dha/JuraPDF" target="_blank" rel="noreferrer">
          github.com/gm7dha/JuraPDF
        </a>
        . It draws pages with Mozilla's{" "}
        <a href="https://mozilla.github.io/pdf.js/" target="_blank" rel="noreferrer">
          pdf.js
        </a>{" "}
        (Apache 2.0). The font pack's fonts ({PACK.map((f) => f.family).join(", ")}) come from{" "}
        <a href="https://fonts.google.com/" target="_blank" rel="noreferrer">
          Google Fonts
        </a>{" "}
        and are free under the{" "}
        <a href={`${import.meta.env.BASE_URL}fonts/lato/OFL.txt`} target="_blank" rel="noreferrer">
          SIL Open Font License
        </a>
        . Its sister programs are{" "}
        <a href="https://gm7dha.github.io/JuraCAD/" target="_blank" rel="noreferrer">
          JuraCAD
        </a>
        ,{" "}
        <a href="https://gm7dha.github.io/JuraCUT/" target="_blank" rel="noreferrer">
          JuraCUT
        </a>{" "}
        and{" "}
        <a href="https://gm7dha.github.io/JuraDAW/" target="_blank" rel="noreferrer">
          JuraDAW
        </a>
        .
      </p>
      {egg && (
        <div className="easter-egg" role="dialog" aria-label="Surprise!" onClick={() => setEgg(false)} title="Click to close">
          <img src={`${import.meta.env.BASE_URL}easter-egg.jpg`} alt="A happy spaniel in a teal harness, standing on a carved log" />
        </div>
      )}
    </Modal>
  );
}

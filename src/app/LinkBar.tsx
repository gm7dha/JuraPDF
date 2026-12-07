/** While adding a link: where it goes (a page number or web address), and the buttons to add it, take links off or stop. */
import { useEffect, useRef, useState } from "react";

import { useStore } from "../model/store";
import { Icons } from "./icons";
import { addTypedLink, removeBoxedLinks, stopLinking } from "./linkActions";

export function LinkBar() {
  const linking = useStore((s) => s.placing?.kind === "link");
  const box = useStore((s) => s.linkBox);
  const [typed, setTyped] = useState("");
  const input = useRef<HTMLInputElement>(null);
  // Once there's a box, the typing goes straight in.
  useEffect(() => {
    if (box) input.current?.focus();
  }, [box]);
  useEffect(() => {
    if (!linking) setTyped("");
  }, [linking]);
  if (!linking) return null;
  return (
    <form
      className="redact-bar link-bar"
      role="toolbar"
      aria-label="Add a link"
      onSubmit={(e) => {
        e.preventDefault();
        void addTypedLink(typed);
      }}
    >
      <Icons.Link size={16} />
      <span className="redact-count">{box ? `Link on page ${box.page + 1} goes to` : "Drag a box over what should be the link"}</span>
      <input
        ref={input}
        className="link-target"
        type="text"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        placeholder="Page number, web or email address"
        aria-label="Where the link goes"
        disabled={!box}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            stopLinking();
          }
        }}
      />
      <button type="button" className="text-button" disabled={!box} onClick={() => void removeBoxedLinks()} title="Take off the links inside the box">
        Take links off
      </button>
      <button type="button" className="text-button" onClick={stopLinking}>
        Cancel
      </button>
      <button type="submit" className="primary-button" disabled={!box || !typed.trim()}>
        Add link
      </button>
    </form>
  );
}

/** The box being made into a link. */
export function LinkDraftLayer({ index, scale }: { index: number; scale: number }) {
  const box = useStore((s) => (s.linkBox?.page === index ? s.linkBox : null));
  if (!box) return null;
  return <div className="link-draft" style={{ left: box.x * scale, top: box.y * scale, width: box.width * scale, height: box.height * scale }} />;
}

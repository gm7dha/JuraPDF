/**
 * A page's links, made clickable: web addresses open in a new tab, links to a
 * place in the PDF go to that page. Hidden while a tool is being used, so they
 * don't get in the way of placing things.
 */
import { memo, useEffect, useState } from "react";

import { linkTitle, type LinkBox } from "../model/links";
import { useStore } from "../model/store";
import { pageLinks, type PDFDocumentProxy } from "../pdf/pdfjs";

const found = new WeakMap<PDFDocumentProxy, Map<number, Promise<LinkBox[]>>>();

/** A page's links (read once per version). */
export function linksOn(doc: PDFDocumentProxy, index: number): Promise<LinkBox[]> {
  let map = found.get(doc);
  if (!map) found.set(doc, (map = new Map()));
  let links = map.get(index);
  if (!links) {
    links = pageLinks(doc, index).catch(() => []);
    map.set(index, links);
  }
  return links;
}

interface Props {
  doc: PDFDocumentProxy;
  index: number;
  scale: number;
}

export const LinksLayer = memo(function LinksLayer({ doc, index, scale }: Props) {
  const [links, setLinks] = useState<LinkBox[]>([]);
  const busy = useStore((s) => !!s.placing || !!s.draft);

  useEffect(() => {
    let stopped = false;
    void linksOn(doc, index).then((l) => {
      if (!stopped) setLinks(l);
    });
    return () => {
      stopped = true;
    };
  }, [doc, index]);

  if (!links.length || busy) return null;
  return (
    <div className="links-layer">
      {links.map((l, i) => (
        <a
          key={i}
          className="page-link"
          style={{ left: l.x * scale, top: l.y * scale, width: l.width * scale, height: l.height * scale }}
          title={linkTitle(l)}
          aria-label={linkTitle(l)}
          href={l.url ?? (l.page !== undefined ? `#page=${l.page + 1}` : undefined)}
          target={l.url ? "_blank" : undefined}
          rel={l.url ? "noopener noreferrer" : undefined}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            if (l.url) return;
            e.preventDefault();
            if (l.page !== undefined) useStore.getState().goToPage(l.page);
          }}
        />
      ))}
    </div>
  );
});

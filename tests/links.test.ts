import { describe, expect, it } from "vitest";
import { degrees, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { linkBoxesFrom, linkTarget, linkTitle, namedPage, safeUrl } from "../src/model/links";
import { addLink, removeLinksIn } from "../src/pdf/links";
import { pageOf } from "../src/pdf/bookmarks";

describe("links", () => {
  it("only opens safe web addresses", () => {
    expect(safeUrl("https://example.com")).toBe("https://example.com");
    expect(safeUrl("mailto:a@b.c")).toBe("mailto:a@b.c");
    expect(safeUrl("www.example.com")).toBe("https://www.example.com");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("file:///etc/passwd")).toBeNull();
  });

  it("works out next/previous/first/last page", () => {
    expect(namedPage("NextPage", 0, 3)).toBe(1);
    expect(namedPage("NextPage", 2, 3)).toBeNull();
    expect(namedPage("PrevPage", 1, 3)).toBe(0);
    expect(namedPage("LastPage", 0, 3)).toBe(2);
    expect(linkTitle({ x: 0, y: 0, width: 1, height: 1, page: 2 })).toBe("Go to page 3");
    expect(linkTitle({ x: 0, y: 0, width: 1, height: 1, url: "mailto:a@b.c" })).toBe("Write to a@b.c");
  });

  it("finds a PDF's links, where they show and where they go", async () => {
    const doc = await PDFDocument.create();
    const one = doc.addPage([400, 500]);
    const two = doc.addPage([400, 500]);
    const ctx = doc.context;
    const link = (rect: number[], action: Record<string, unknown>) =>
      ctx.register(ctx.obj({ Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0], ...action }));
    one.node.set(
      PDFName.of("Annots"),
      ctx.obj([
        link([50, 400, 150, 420], { A: { S: "URI", URI: PDFString.of("https://example.com/") } }),
        link([50, 300, 150, 320], { Dest: [two.ref, "Fit"] }),
        link([50, 200, 150, 220], { A: { S: "Named", N: "NextPage" } }),
        link([50, 100, 150, 120], { A: { S: "URI", URI: PDFString.of("javascript:alert(1)") } }),
      ]),
    );
    const pdf = await getDocument({ data: await doc.save(), isEvalSupported: false }).promise;
    const page = await pdf.getPage(1);
    const vp = page.getViewport({ scale: 1 });
    const links = linkBoxesFrom(await page.getAnnotations({ intent: "display" }), (r) => vp.convertToViewportRectangle(r));
    expect(links).toHaveLength(3);
    expect(links[0]).toMatchObject({ x: 50, y: 80, width: 100, height: 20, url: "https://example.com/" });
    expect(await pageOf(pdf, links[1].dest ?? null)).toBe(1);
    expect(links[2].named).toBe("NextPage");
    await pdf.destroy();
  });
});

describe("adding links", () => {
  it("reads what was typed as a page, email or web address", () => {
    expect(linkTarget("3", 5)).toEqual({ page: 2 });
    expect(linkTarget("page 5", 5)).toEqual({ page: 4 });
    expect(linkTarget("6", 5)).toHaveProperty("problem");
    expect(linkTarget("kevin@example.com", 5)).toEqual({ url: "mailto:kevin@example.com" });
    expect(linkTarget("example.com/a?b=1", 5)).toEqual({ url: "https://example.com/a?b=1" });
    expect(linkTarget("http://x.org", 5)).toEqual({ url: "http://x.org" });
    expect(linkTarget("not a link", 5)).toHaveProperty("problem");
    expect(linkTarget("", 5)).toHaveProperty("problem");
  });

  async function linksOn(bytes: Uint8Array, n: number) {
    const pdf = await getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
    const page = await pdf.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const links = linkBoxesFrom(await page.getAnnotations({ intent: "display" }), (r) => vp.convertToViewportRectangle(r));
    const pages = await Promise.all(links.map((l) => (l.dest ? pageOf(pdf, l.dest) : null)));
    await pdf.destroy();
    return links.map((l, i) => ({ ...l, page: pages[i] ?? undefined }));
  }

  it("writes links where they were put, even on a turned page, and takes them off", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([400, 500]).setRotation(degrees(90));
    doc.addPage([400, 500]);
    let bytes: Uint8Array = await doc.save();
    bytes = await addLink(bytes, { page: 0, x: 40, y: 30, width: 100, height: 20 }, { page: 1 });
    bytes = await addLink(bytes, { page: 0, x: 40, y: 200, width: 100, height: 20 }, { url: "https://example.com/" });
    const links = await linksOn(bytes, 1);
    expect(links).toHaveLength(2);
    expect(links[0]).toMatchObject({ page: 1 });
    expect(links[0].x).toBeCloseTo(40);
    expect(links[0].y).toBeCloseTo(30);
    expect(links[0].width).toBeCloseTo(100);
    expect(links[1]).toMatchObject({ url: "https://example.com/" });
    expect(links[1].y).toBeCloseTo(200);
    const out = await removeLinksIn(bytes, { page: 0, x: 0, y: 190, width: 300, height: 50 });
    expect(out.removed).toBe(1);
    expect((await linksOn(out.bytes, 1)).map((l) => l.page)).toEqual([1]);
    expect((await removeLinksIn(out.bytes, { page: 1, x: 0, y: 0, width: 10, height: 10 })).removed).toBe(0);
  });
});

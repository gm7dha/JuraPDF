import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName, PDFString } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { linkBoxesFrom, linkTitle, namedPage, safeUrl } from "../src/model/links";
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

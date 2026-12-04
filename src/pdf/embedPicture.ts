/**
 * Putting a PNG or JPG into a PDF the right way up. Phone photos are often
 * saved on their side with a camera note saying "turn me" (see
 * src/model/exif.ts); browsers obey it but PDF readers don't. So such a photo
 * is wrapped in a tiny drawing (a 1 × 1 "form") that draws the photo turned
 * upright. The wrapper is drawn exactly like a picture (stretched from a
 * 1 × 1 square), so every place that draws pictures can use it as one.
 */
import { PDFName, PDFNumber, PDFRef, degrees, drawImage, type PDFDocument, type PDFPage } from "pdf-lib";

import { jpgOrientation, swapsSides, uprightMatrix } from "../model/exif";
import { matrixText } from "../model/pictures";

/** A picture ready to draw: its object, and its size as it should look (pixels). */
export interface Embedded {
  ref: PDFRef;
  width: number;
  height: number;
}

/** Marks a wrapper as one of these (so it's still found as a picture on the page). */
export const UPRIGHT_KEY = "JuraPDFUpright";

/** Put a PNG or JPG into the PDF, turned the way its camera note says. Throws if it can't be read. */
export async function embedPicture(doc: PDFDocument, picture: { bytes: Uint8Array; type: "png" | "jpg" }): Promise<Embedded> {
  if (picture.type === "png") {
    const image = await doc.embedPng(picture.bytes);
    return { ref: image.ref, width: image.width, height: image.height };
  }
  const image = await doc.embedJpg(picture.bytes);
  const orientation = jpgOrientation(picture.bytes);
  if (orientation === 1) return { ref: image.ref, width: image.width, height: image.height };
  const ctx = doc.context;
  const wrapper = ctx.flateStream(`q ${matrixText(uprightMatrix(orientation))} cm /Photo Do Q`, {
    Type: "XObject",
    Subtype: "Form",
    BBox: [0, 0, 1, 1],
    Resources: { XObject: { Photo: image.ref } },
    [UPRIGHT_KEY]: true,
    // Its pixel size as it looks, for anything that asks.
    Width: swapsSides(orientation) ? image.height : image.width,
    Height: swapsSides(orientation) ? image.width : image.height,
  });
  const ref = ctx.register(wrapper);
  return swapsSides(orientation) ? { ref, width: image.height, height: image.width } : { ref, width: image.width, height: image.height };
}

/** The pixel size of an upright wrapper made above, or null if `dict` isn't one. */
export function uprightSize(dict: { get(key: PDFName): unknown }): { w: number; h: number } | null {
  if (!dict.get(PDFName.of(UPRIGHT_KEY))) return null;
  const num = (k: string) => {
    const v = dict.get(PDFName.of(k));
    return v instanceof PDFNumber ? v.asNumber() : 0;
  };
  return { w: num("Width"), h: num("Height") };
}

/** Draw an embedded picture on a page, like pdf-lib's drawImage (which only takes its own kind of picture). */
export function drawPicture(
  page: PDFPage,
  picture: Embedded,
  o: { x: number; y: number; width: number; height: number; rotate?: ReturnType<typeof degrees>; opacity?: number },
): void {
  const name = page.node.newXObject("Image", picture.ref);
  let graphicsState: PDFName | undefined;
  if (o.opacity !== undefined && o.opacity < 1) {
    graphicsState = page.node.newExtGState("GS", page.doc.context.obj({ Type: "ExtGState", ca: o.opacity, CA: o.opacity }));
  }
  page.pushOperators(...drawImage(name, { x: o.x, y: o.y, width: o.width, height: o.height, rotate: o.rotate ?? degrees(0), xSkew: degrees(0), ySkew: degrees(0), graphicsState }));
}

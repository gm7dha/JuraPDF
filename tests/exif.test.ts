import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";

import { jpgOrientation, swapsSides, uprightMatrix } from "../src/model/exif";
import { apply } from "../src/model/pictures";
import { addPicture } from "../src/pdf/additions";
import { embedPicture } from "../src/pdf/embedPicture";
import { insertPictures } from "../src/pdf/pages";
import { picturesOn } from "../src/pdf/pictures";

/**
 * A phone-style photo: saved 2 pixels wide and 4 high, with a camera note
 * (Orientation 6) saying "turn me a quarter clockwise", so it shows 4 wide, 2 high.
 */
const PHOTO = Uint8Array.from(
  atob(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAEAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDubGZrmwt53ADSxK5A6ZIBooopLYqXxM//2Q==",
  ),
  (c) => c.charCodeAt(0),
);

/** The same photo with its camera note taken out (so it's just the picture as saved). */
const PLAIN = new Uint8Array([...PHOTO.subarray(0, 20), ...PHOTO.subarray(20 + 2 + 34)]);

/** A made-up JPG start holding only a little-endian ("II") camera note saying `o`. */
function noteSaying(o: number): Uint8Array {
  const tiff = [0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, o, 0, 0, 0, 0, 0, 0, 0];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, body.length + 2, ...body, 0xff, 0xda, 0, 2]);
}

describe("camera notes in phone photos", () => {
  it("reads which way a photo should be turned", () => {
    expect(jpgOrientation(PHOTO)).toBe(6);
    expect(jpgOrientation(PLAIN)).toBe(1);
    for (let o = 1; o <= 8; o++) expect(jpgOrientation(noteSaying(o))).toBe(o);
    expect(jpgOrientation(noteSaying(9))).toBe(1);
    expect(jpgOrientation(new Uint8Array([0xff, 0xd8, 0xff]))).toBe(1);
  });

  it("turns each corner of the saved picture to where it should show", () => {
    // Where the saved picture's top-left, top-right and bottom-left corners should end up
    // (1 × 1 square, y up), for each camera note, as the EXIF standard describes them.
    const wanted: Record<number, [number, number][]> = {
      1: [[0, 1], [1, 1], [0, 0]],
      2: [[1, 1], [0, 1], [1, 0]],
      3: [[1, 0], [0, 0], [1, 1]],
      4: [[0, 0], [1, 0], [0, 1]],
      5: [[0, 1], [0, 0], [1, 1]],
      6: [[1, 1], [1, 0], [0, 1]],
      7: [[1, 0], [1, 1], [0, 0]],
      8: [[0, 0], [0, 1], [1, 0]],
    };
    for (let o = 1; o <= 8; o++) {
      const m = uprightMatrix(o);
      const got = [apply(m, 0, 1), apply(m, 1, 1), apply(m, 0, 0)].map(([x, y]) => [x + 0, y + 0]);
      expect(got, `orientation ${o}`).toEqual(wanted[o]);
      expect(swapsSides(o)).toBe(o >= 5);
    }
  });

  it("puts a sideways-saved photo into the PDF the way it shows on screen", async () => {
    const doc = await PDFDocument.create();
    const plain = await embedPicture(doc, { bytes: PLAIN, type: "jpg" });
    expect([plain.width, plain.height]).toEqual([2, 4]);
    const turned = await embedPicture(doc, { bytes: PHOTO, type: "jpg" });
    expect([turned.width, turned.height]).toEqual([4, 2]);
    const wrapper = doc.context.lookup(turned.ref) as PDFRawStream;
    expect(wrapper.dict.get(PDFName.of("Subtype"))).toBe(PDFName.of("Form"));
    expect(new TextDecoder().decode(decodePDFRawStream(wrapper).decode())).toBe("q 0 -1 1 0 0 1 cm /Photo Do Q");
  });

  it("keeps a turned photo's shape when added, and it can still be found and changed as a picture", async () => {
    const blank = await PDFDocument.create();
    blank.addPage([400, 400]);
    const bytes = await addPicture(await blank.save(), { kind: "picture", page: 0, x: 10, y: 10, width: 200, height: 100 } as never, { bytes: PHOTO, type: "jpg", name: "photo.jpg" });
    const [spot] = await picturesOn(bytes, 0);
    expect(spot).toMatchObject({ pixelsWide: 4, pixelsHigh: 2 });
    expect(spot.box.width).toBeCloseTo(200);
    expect(spot.box.height).toBeCloseTo(100);
  });

  it("brings a sideways-saved photo in as a page the right shape", async () => {
    const blank = await PDFDocument.create();
    blank.addPage([595, 842]);
    const out = await PDFDocument.load(await insertPictures(await blank.save(), [{ bytes: PHOTO, type: "jpg", name: "photo.jpg" }], 1));
    const { width, height } = out.getPage(1).getSize();
    expect(width).toBeGreaterThan(height);
  });
});

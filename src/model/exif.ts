/**
 * Phone cameras save every photo the way the sensor sees it and add a camera
 * note (EXIF "Orientation") saying how to turn it to look right. Browsers obey
 * that note when showing the photo; PDFs don't, so a photo put into a PDF as
 * it is can come out on its side. These sums read the note and give the turn.
 */
import type { Matrix } from "./pictures";

/** The camera's "turn me" note in a JPG: 1 (already upright) to 8. Anything unreadable counts as 1. */
export function jpgOrientation(jpg: Uint8Array): number {
  if (jpg[0] !== 0xff || jpg[1] !== 0xd8) return 1;
  let i = 2;
  while (i + 4 <= jpg.length && jpg[i] === 0xff) {
    const marker = jpg[i + 1];
    // Pictures start at "start of scan": no more notes after that.
    if (marker === 0xda || marker === 0xd9) return 1;
    const length = (jpg[i + 2] << 8) | jpg[i + 3];
    if (marker === 0xe1 && length >= 8 && text(jpg, i + 4, 6) === "Exif\0\0") {
      const found = orientationIn(jpg.subarray(i + 10, i + 2 + length));
      if (found) return found;
    }
    i += 2 + length;
  }
  return 1;
}

function text(b: Uint8Array, at: number, n: number): string {
  return String.fromCharCode(...b.subarray(at, at + n));
}

/** The Orientation tag (0x0112) in the first list of a camera note's TIFF block. */
function orientationIn(tiff: Uint8Array): number | null {
  if (tiff.length < 8) return null;
  const order = text(tiff, 0, 2);
  if (order !== "II" && order !== "MM") return null;
  const little = order === "II";
  const v = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const u16 = (at: number) => v.getUint16(at, little);
  const u32 = (at: number) => v.getUint32(at, little);
  if (u16(2) !== 42) return null;
  const list = u32(4);
  if (list + 2 > tiff.length) return null;
  const count = u16(list);
  for (let k = 0; k < count; k++) {
    const at = list + 2 + k * 12;
    if (at + 12 > tiff.length) return null;
    if (u16(at) !== 0x0112) continue;
    const value = u16(at + 8);
    return value >= 1 && value <= 8 ? value : null;
  }
  return null;
}

/** Whether the turn swaps the picture's width and height (a quarter turn either way). */
export function swapsSides(orientation: number): boolean {
  return orientation >= 5 && orientation <= 8;
}

/**
 * The matrix that takes the picture as saved (drawn in a 1 × 1 square, y up)
 * to the picture as it should look, still in the same 1 × 1 square.
 */
export function uprightMatrix(orientation: number): Matrix {
  switch (orientation) {
    case 2: // mirrored left to right
      return [-1, 0, 0, 1, 1, 0];
    case 3: // upside down
      return [-1, 0, 0, -1, 1, 1];
    case 4: // mirrored top to bottom
      return [1, 0, 0, -1, 0, 1];
    case 5: // mirrored and turned a quarter
      return [0, -1, -1, 0, 1, 1];
    case 6: // needs a quarter turn clockwise
      return [0, -1, 1, 0, 0, 1];
    case 7: // mirrored and turned three quarters
      return [0, 1, 1, 0, 0, 0];
    case 8: // needs a quarter turn anticlockwise
      return [0, 1, -1, 0, 1, 0];
    default:
      return [1, 0, 0, 1, 0, 0];
  }
}

import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { allowedText, lockedName, passwordProblem, permissionBits } from "../src/model/lock";
import { lockPdf } from "../src/pdf/lock";

const STANDARD_FONTS = new URL("../node_modules/pdfjs-dist/standard_fonts/", import.meta.url).pathname;

async function testPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle("Work order W245354");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 2; i++) doc.addPage([400, 500]).drawText(`Secret page ${i}`, { x: 50, y: 400, size: 20, font });
  return doc.save();
}

const open = (bytes: Uint8Array, password?: string) => getDocument({ data: bytes.slice(), password, isEvalSupported: false, standardFontDataUrl: STANDARD_FONTS, verbosity: 0 }).promise;

describe("locking a PDF with a password", () => {
  it("works out what readers may do", () => {
    // All allowed: every permission bit on.
    expect(permissionBits({ print: true, copy: true, change: true }) >>> 0).toBe(0xfffffffc);
    const printOnly = permissionBits({ print: true, copy: false, change: false });
    expect(printOnly & 4).toBe(4);
    expect(printOnly & 16).toBe(0);
    expect(printOnly & 8).toBe(0);
    expect(printOnly).toBeLessThan(0);
    expect(allowedText({ print: true, copy: true, change: false })).toBe("can be printed and copied from, but not changed");
    expect(allowedText({ print: false, copy: false, change: false })).toBe("can't be printed, copied from or changed");
    expect(allowedText({ print: true, copy: true, change: true })).toBe("can be printed, copied from and changed");
    expect(lockedName("Report.pdf")).toBe("Report (locked).pdf");
  });

  it("checks the password typed", () => {
    expect(passwordProblem("", "")).toMatch(/Type a password/);
    expect(passwordProblem("abc", "abc")).toMatch(/at least 4/);
    expect(passwordProblem("abcd", "abce")).toMatch(/aren't the same/);
    expect(passwordProblem("abcd", "abcd")).toBeNull();
  });

  it("makes a copy that only opens with the password, words and details and all", async () => {
    const locked = await lockPdf(await testPdf(), { password: "kevin1", print: true, copy: false, change: false });
    expect(new TextDecoder("latin1").decode(locked)).not.toMatch(/Secret page|W245354/);
    await expect(open(locked)).rejects.toMatchObject({ name: "PasswordException" });
    await expect(open(locked, "wrong")).rejects.toMatchObject({ name: "PasswordException" });
    const doc = await open(locked, "kevin1");
    expect(doc.numPages).toBe(2);
    const words = (await (await doc.getPage(2)).getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join("");
    expect(words).toBe("Secret page 2");
    expect(((await doc.getMetadata()).info as { Title?: string }).Title).toBe("Work order W245354");
    const perms = await doc.getPermissions();
    expect(perms).toContain(4); // print
    expect(perms).not.toContain(16); // copy
    await doc.destroy();
  }, 20_000);

  it("always opens with its own password (each copy is locked with new random keys, so try many)", async () => {
    const plain = await testPdf();
    for (let n = 0; n < 80; n++) {
      const locked = await lockPdf(plain, { password: "kevin1", print: true, copy: true, change: true });
      const doc = await open(locked, "kevin1");
      const words = (await (await doc.getPage(1)).getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join("");
      expect(words).toBe("Secret page 1");
      await doc.destroy();
    }
  }, 60_000);

  it("works with passwords in other alphabets", async () => {
    const locked = await lockPdf(await testPdf(), { password: "Łódź-ключ", print: true, copy: true, change: true });
    const doc = await open(locked, "Łódź-ключ");
    expect(doc.numPages).toBe(2);
    await doc.destroy();
  }, 20_000);
});

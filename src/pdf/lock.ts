/**
 * Locking a PDF with a password: AES-256 encryption as PDF 2.0 sets out (the
 * standard security handler, revision 6), which Acrobat, Preview, browsers and
 * other readers open. pdf-lib can't encrypt, so every string and stream in the
 * file is encrypted here (with the browser's or Node's built-in crypto) before
 * pdf-lib writes it out, and the /Encrypt dictionary is added to the trailer.
 */
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFStream, PDFString, type PDFObject } from "pdf-lib";

import { permissionBits, type LockChoice } from "../model/lock";
import { LockedPdf } from "./watermark";

const subtle = () => globalThis.crypto.subtle;
const random = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));

function join(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** AES-CBC with PKCS#7 padding (as the browser does it). */
async function cbc(key: Uint8Array, iv: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await subtle().importKey("raw", key as Uint8Array<ArrayBuffer>, "AES-CBC", false, ["encrypt"]);
  return new Uint8Array(await subtle().encrypt({ name: "AES-CBC", iv: iv as Uint8Array<ArrayBuffer> }, k, data as Uint8Array<ArrayBuffer>));
}

/** AES-CBC without padding, for data a whole number of 16-byte blocks long: the padded result, less its last block. */
async function cbcNoPad(key: Uint8Array, iv: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  return (await cbc(key, iv, data)).slice(0, data.length);
}

const sha = async (bits: 256 | 384 | 512, data: Uint8Array) => new Uint8Array(await subtle().digest(`SHA-${bits}`, data as Uint8Array<ArrayBuffer>));

/** The password hash of revision 6 (ISO 32000-2, algorithm 2.B). `udata` is the 48-byte /U for the owner password, else empty. */
export async function hashR6(password: Uint8Array, salt: Uint8Array, udata: Uint8Array): Promise<Uint8Array> {
  let k = await sha(256, join(password, salt, udata));
  for (let round = 0; ; round++) {
    const once = join(password, k, udata);
    const k1 = new Uint8Array(once.length * 64);
    for (let i = 0; i < 64; i++) k1.set(once, i * once.length);
    const e = await cbcNoPad(k.slice(0, 16), k.slice(16, 32), k1);
    let sum = 0;
    for (let i = 0; i < 16; i++) sum += e[i];
    k = await sha(([256, 384, 512] as const)[sum % 3], e);
    // Counted from 1 here, as Acrobat, pdf.js and qpdf count the rounds (counting from 0 made about one file in
    // a few hundred refuse its own password).
    if (round + 1 >= 64 && e[e.length - 1] <= round + 1 - 32) break;
  }
  return k.slice(0, 32);
}

/** A password as the PDF holds it: UTF-8, at most 127 bytes. */
const passwordBytes = (p: string) => new TextEncoder().encode(p.normalize("NFKC")).slice(0, 127);

/** Encrypt one string or stream's bytes: a fresh 16-byte start (IV), then the AES-256 result. */
const seal = async (key: Uint8Array, data: Uint8Array) => {
  const iv = random(16);
  return join(iv, await cbc(key, iv, data));
};

const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const hex = (b: Uint8Array) => PDFHexString.of(toHex(b));

/** The strings inside an object (dictionaries and lists walked), each encrypted in place. */
async function sealStrings(obj: PDFObject, key: Uint8Array): Promise<PDFObject> {
  if (obj instanceof PDFString || obj instanceof PDFHexString) return hex(await seal(key, obj.asBytes()));
  if (obj instanceof PDFArray) {
    for (let i = 0; i < obj.size(); i++) obj.set(i, await sealStrings(obj.get(i), key));
    return obj;
  }
  if (obj instanceof PDFDict) {
    for (const [name, value] of obj.entries()) obj.set(name, await sealStrings(value, key));
    return obj;
  }
  return obj;
}

/** The bytes of a stream as stored (already squeezed, if it is). */
const storedBytes = (s: PDFStream) => (s instanceof PDFRawStream ? s.contents : s.getContents());

/**
 * A copy of the PDF that needs `choice.password` to open, and that readers
 * let be printed, copied from or changed only as chosen. The open PDF isn't changed.
 */
export async function lockPdf(bytes: Uint8Array, choice: LockChoice): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  if (doc.isEncrypted) throw new LockedPdf();
  const ctx = doc.context;
  const key = random(32);

  // Every object's strings and streams, before /Encrypt is added (it isn't encrypted itself).
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (obj instanceof PDFStream) {
      const type = obj.dict.get(PDFName.of("Type"));
      if (type === PDFName.of("XRef")) continue;
      const dict = (await sealStrings(obj.dict, key)) as PDFDict;
      ctx.assign(ref, PDFRawStream.of(dict, await seal(key, storedBytes(obj))));
    } else ctx.assign(ref, await sealStrings(obj, key));
  }

  // The keys: the file key wrapped once under each password (revision 6).
  const user = passwordBytes(choice.password);
  // Nobody is told the owner password: the permissions hold for everyone.
  const owner = random(32);
  const [uvs, uks, ovs, oks] = [random(8), random(8), random(8), random(8)];
  const U = join(await hashR6(user, uvs, new Uint8Array()), uvs, uks);
  const UE = await cbcNoPad(await hashR6(user, uks, new Uint8Array()), new Uint8Array(16), key);
  const O = join(await hashR6(owner, ovs, U), ovs, oks);
  const OE = await cbcNoPad(await hashR6(owner, oks, U), new Uint8Array(16), key);
  const P = permissionBits(choice);
  const perms = new Uint8Array(16);
  new DataView(perms.buffer).setInt32(0, P, true);
  perms.set([0xff, 0xff, 0xff, 0xff, 0x54, 0x61, 0x64, 0x62], 4);
  perms.set(random(4), 12);
  const Perms = await cbcNoPad(key, new Uint8Array(16), perms);

  const encrypt = ctx.obj({
    Filter: "Standard",
    V: 5,
    R: 6,
    Length: 256,
    CF: { StdCF: { AuthEvent: "DocOpen", CFM: "AESV3", Length: 32 } },
    StmF: "StdCF",
    StrF: "StdCF",
    P: PDFNumber.of(P),
    EncryptMetadata: true,
  });
  encrypt.set(PDFName.of("O"), hex(O));
  encrypt.set(PDFName.of("U"), hex(U));
  encrypt.set(PDFName.of("OE"), hex(OE));
  encrypt.set(PDFName.of("UE"), hex(UE));
  encrypt.set(PDFName.of("Perms"), hex(Perms));
  ctx.trailerInfo.Encrypt = ctx.register(encrypt);
  const id = hex(random(16));
  ctx.trailerInfo.ID = ctx.obj([id, id]);
  // Written plainly (no object streams, which would hold encrypted strings unencrypted around them).
  return new Uint8Array(await doc.save({ useObjectStreams: false, updateFieldAppearances: false, addDefaultPage: false }));
}


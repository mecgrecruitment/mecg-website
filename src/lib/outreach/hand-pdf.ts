// The overview PDFs email 1 attaches. Every company's copy is about 5 MB, but nearly
// all of it is images shared by every copy, so large streams are stored once.
import { createHash } from "node:crypto";

// Each step is a shared piece by digest, or how many bytes to take from `own`.
export type Layout = (string | number)[];
export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

export function splitPdf(pdf: Buffer) {
  const layout: Layout = [];
  const own: Buffer[] = [];
  const shared = new Map<string, Buffer>();
  let from = 0;
  const keep = (to: number) => {
    if (to > from) {
      own.push(pdf.subarray(from, to));
      layout.push(to - from);
    }
  };
  // latin1 keeps one character per byte, so match positions are byte positions.
  for (const m of pdf.toString("latin1").matchAll(/\/Length (\d+)[^>]{0,400}>>\s{0,4}stream\r?\n/g)) {
    const start = m.index + m[0].length;
    const size = Number(m[1]);
    if (size < 16384 || start < from || start + size > pdf.length) continue;
    keep(start);
    const piece = pdf.subarray(start, start + size);
    const digest = sha256(piece);
    shared.set(digest, piece);
    layout.push(digest);
    from = start + size;
  }
  keep(pdf.length);
  return { layout, own: Buffer.concat(own), shared, digest: sha256(pdf) };
}

// Null when a piece is missing or the result isn't the exact original file.
export function joinPdf(layout: Layout, own: Uint8Array, shared: Map<string, Uint8Array>, digest: string) {
  const parts: Uint8Array[] = [];
  let at = 0;
  for (const step of layout) {
    if (typeof step === "number") parts.push(own.subarray(at, (at += step)));
    else {
      const piece = shared.get(step);
      if (!piece) return null;
      parts.push(piece);
    }
  }
  const pdf = Buffer.concat(parts);
  return sha256(pdf) === digest ? pdf : null;
}

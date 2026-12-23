import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { joinPdf, splitPdf } from "./hand-pdf.ts";

test("PDFs share large streams and rebuild exactly", () => {
  const image = randomBytes(20000);
  const make = (name: string) =>
    Buffer.concat([
      Buffer.from(`%PDF-1.7\n1 0 obj <</Length ${image.length}>>\nstream\n`),
      image,
      Buffer.from(`\nendstream\n2 0 obj <</Length 4>>\nstream\n${name}\nendstream`),
    ]);
  const [a, b] = [make("aaaa"), make("bbbb")].map((pdf) => ({ pdf, ...splitPdf(pdf) }));
  assert.deepEqual([...a.shared.keys()], [...b.shared.keys()]);
  assert.ok(a.own.length < 200);
  assert.deepEqual(joinPdf(a.layout, a.own, a.shared, a.digest), a.pdf);
  assert.equal(joinPdf(a.layout, b.own, a.shared, a.digest), null);
  assert.equal(joinPdf(a.layout, a.own, new Map(), a.digest), null);
});

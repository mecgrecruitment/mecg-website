import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { linkToken, packetLink, packetResponse, tokenHash, type StoredPacket } from "./links.ts";

const key = "k".repeat(40);
const pdf = new TextEncoder().encode("%PDF-1.7 synthetic packet bytes");
const sha = createHash("sha256").update(pdf).digest("hex");
const packet = { id: "6f0c3f0e-6d8e-4bb4-9f55-2f4b9f8d2c10", digest: sha };
const token = linkToken(key, "acme", packet);

function store(row: StoredPacket | null) {
  const seen: string[] = [];
  return {
    seen,
    lookup: async (hash: string) => {
      seen.push(hash);
      return hash === tokenHash(token) ? row : null;
    },
  };
}
const live = (): StoredPacket => ({ pdf, linkDigest: sha, storedDigest: sha, approvedDigest: sha });
async function same404(response: Response) {
  assert.equal(response.status, 404);
  assert.equal(await response.text(), "Not found");
  assert.equal(response.headers.get("cache-control"), "private, no-store, max-age=0");
  assert.match(response.headers.get("x-robots-tag")!, /noindex/);
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
}

test("the link is deterministic, so a retried enrollment writes the same field", () => {
  assert.equal(linkToken(key, "acme", packet), token);
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(linkToken(key, "acme", { ...packet, digest: "0".repeat(64) }), token);
  assert.notEqual(linkToken("j".repeat(40), "acme", packet), token);
  const previous = { k: process.env.MECG_OUTREACH_LINK_KEY, o: process.env.MECG_OUTREACH_LINK_ORIGIN };
  try {
    process.env.MECG_OUTREACH_LINK_KEY = key;
    process.env.MECG_OUTREACH_LINK_ORIGIN = "https://mecg.example";
    assert.equal(packetLink("acme", packet), "https://mecg.example/p/" + token);
    process.env.MECG_OUTREACH_LINK_ORIGIN = "http://mecg.example";
    assert.equal(packetLink("acme", packet), "");
    delete process.env.MECG_OUTREACH_LINK_KEY;
    process.env.MECG_OUTREACH_LINK_ORIGIN = "https://mecg.example";
    assert.equal(packetLink("acme", packet), "");
  } finally {
    for (const [name, value] of [
      ["MECG_OUTREACH_LINK_KEY", previous.k],
      ["MECG_OUTREACH_LINK_ORIGIN", previous.o],
    ] as const)
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
  }
});

test("a live link serves the PDF inline, privately, and records nothing", async () => {
  const db = store(live());
  const response = await packetResponse(token, db.lookup);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.match(response.headers.get("content-disposition")!, /^inline/);
  assert.equal(response.headers.get("cache-control"), "private, no-store, max-age=0");
  assert.match(response.headers.get("x-robots-tag")!, /noindex/);
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), pdf);
  // Only the hash reaches the database, never the token.
  assert.deepEqual(db.seen, [tokenHash(token)]);
});

test("revoked, unknown, wrong-digest, tampered and malformed links get the same 404", async () => {
  await same404(await packetResponse(token, store(null).lookup)); // revoked: the lookup finds nothing
  await same404(await packetResponse(linkToken(key, "other", packet), store(live()).lookup));
  await same404(await packetResponse(token, store({ ...live(), linkDigest: "0".repeat(64) }).lookup));
  await same404(await packetResponse(token, store({ ...live(), approvedDigest: "1".repeat(64) }).lookup));
  await same404(await packetResponse(token, store({ ...live(), approvedDigest: null }).lookup));
  const tampered = Uint8Array.from(pdf);
  tampered[3] ^= 1;
  await same404(await packetResponse(token, store({ ...live(), pdf: tampered }).lookup));
  await same404(await packetResponse("../../etc/passwd", store(live()).lookup));
  await same404(
    await packetResponse(token, async () => {
      throw new Error("database down");
    }),
  );
});

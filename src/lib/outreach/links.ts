import { createHash, createHmac } from "node:crypto";
import type { Tx } from "./database.ts";

// Email 1 links the company's packet instead of attaching it. The token is a
// keyed hash of the company, the stored packet and its SHA-256, so the same
// approved packet always gets the same link: a retried enrollment writes the
// identical Apollo field, and the approval hash covers the exact URL.
// The database keeps only a hash of the token.
export const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
export type LinkedPacket = { id: string; digest: string };

export function linkToken(key: string, company: string, packet: LinkedPacket) {
  return createHmac("sha256", key)
    .update(["packet-link", company, packet.id, packet.digest].join("\0"))
    .digest("base64url");
}
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

function setting(name: string, min: number) {
  const value = process.env["MECG_OUTREACH_" + name]?.trim();
  return value && value.length >= min && !/^(?:replace|example|todo|placeholder|unset)\b/i.test(value)
    ? value
    : null;
}
export function linkOrigin() {
  const raw = setting("LINK_ORIGIN", 8);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.href === url.origin + "/" ? url.origin : null;
  } catch {
    return null;
  }
}
// SHA-256 of each general PDF Rahil approved, separated by commas. Empty by
// default, so nothing can be sent until exact files are listed. Changing one
// byte of a PDF means approving it again.
export function approvedPdfs(): ReadonlySet<string> {
  const listed = (process.env.MECG_OUTREACH_PACKET_HASHES ?? "").split(",").map((s) => s.trim());
  return new Set(listed.filter((s) => /^[0-9a-f]{64}$/.test(s)));
}
// The mailing address US law requires in bulk outreach. "" when unset, which
// the preview reports as a problem, so nothing can be approved without it.
export const postalAddress = () => (setting("POSTAL_ADDRESS", 10) ?? "").replace(/\s+/g, " ");
// "" when the key or origin is missing, which the preview reports as a problem.
export function packetLink(company: string, packet: LinkedPacket | null) {
  const key = setting("LINK_KEY", 32);
  const origin = linkOrigin();
  if (!packet || !key || !origin) return "";
  return origin + "/p/" + linkToken(key, company, packet);
}
// Called in the approval transaction. A re-approval of the same packet reuses
// the token and points it at the new approval.
export async function recordLink(
  db: Tx,
  approval: string,
  company: string,
  packet: LinkedPacket,
  link: string,
  now: Date,
) {
  const token = link.slice(link.lastIndexOf("/") + 1);
  if (!tokenPattern.test(token)) return false;
  await db`insert into packet_links(token_hash,approval_id,packet_id,digest,created_at)
    values(${tokenHash(token)},${approval},${packet.id},${packet.digest},${now})
    on conflict(token_hash) do update set approval_id=excluded.approval_id,revoked_at=null,created_at=excluded.created_at
    where packet_links.packet_id=excluded.packet_id and packet_links.digest=excluded.digest`;
  return true;
}
// Revoking an approval revokes its link in the same transaction.
export async function revokeLinks(db: Tx, company: string, now: Date) {
  await db`update packet_links set revoked_at=${now} where revoked_at is null and approval_id in
    (select id from approvals where mecg_id=${company})`;
}

export type StoredPacket = {
  pdf: Uint8Array;
  linkDigest: string;
  storedDigest: string;
  approvedDigest: string | null;
};
export type PacketLookup = (hash: string) => Promise<StoredPacket | null>;
const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};
// Every failure looks the same: unknown, revoked, tampered or unavailable.
export function notFound() {
  return new Response("Not found", {
    status: 404,
    headers: { ...privateHeaders, "Content-Type": "text/plain; charset=utf-8" },
  });
}
// Nothing about the request or the reader is recorded. There is no open log.
export async function packetResponse(token: string, lookup: PacketLookup) {
  if (!tokenPattern.test(token)) return notFound();
  let found: StoredPacket | null;
  try {
    found = await lookup(tokenHash(token));
  } catch {
    return notFound();
  }
  if (!found) return notFound();
  const actual = createHash("sha256").update(found.pdf).digest("hex");
  if (actual !== found.linkDigest || actual !== found.storedDigest || actual !== found.approvedDigest)
    return notFound();
  return new Response(Buffer.from(found.pdf), {
    status: 200,
    headers: {
      ...privateHeaders,
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="MECG overview.pdf"',
      "Content-Length": String(found.pdf.byteLength),
    },
  });
}

import type { NextRequest } from "next/server";
import { packetResponse, type StoredPacket } from "@/lib/outreach/links";
import { runtimeFor } from "@/lib/outreach/runtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The packet linked from email 1. No session, no cookies, no record of who
// opened it. Unknown, revoked or tampered links all get the same 404.
let sql: ReturnType<typeof runtimeFor>["sql"] | undefined;
async function lookup(hash: string): Promise<StoredPacket | null> {
  if (process.env.MECG_OUTREACH_ENABLED !== "true") return null;
  sql ??= runtimeFor("WEB").sql;
  const [row] = await sql`select pdf,link_digest,stored_digest,approved_digest
    from mecg_outreach.packet_for_link(${hash})`;
  return row
    ? {
        pdf: Uint8Array.from(row.pdf as Uint8Array),
        linkDigest: String(row.link_digest),
        storedDigest: String(row.stored_digest),
        approvedDigest: row.approved_digest == null ? null : String(row.approved_digest),
      }
    : null;
}

export async function GET(_request: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  return packetResponse(token, lookup);
}

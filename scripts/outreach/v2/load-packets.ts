import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type postgres from "postgres";
import { signerProblem, storePacket, verifyPacket } from "../../../src/lib/outreach/attachments.ts";
import { Refused } from "../../../src/lib/outreach/contract.ts";
import { audit, book, type Runtime } from "../../../src/lib/outreach/database.ts";
import { ownerTransaction } from "./provision.ts";

export type PacketFile = { name: string; bytes: Buffer; manifest: unknown };
export function readPackets(dir: string): PacketFile[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".pdf"))
    .map((name) => ({
      name,
      bytes: readFileSync(join(dir, name)),
      manifest: JSON.parse(readFileSync(join(dir, name + ".json"), "utf8")),
    }));
}
// Gives every company on the automatic list the general PDF for its packet type
// and signer. Previews unless `apply` is set. A PDF is refused, with the reason,
// unless its signature, approval, cover, last page and signer all check out.
// Approved, scheduled or sent companies are never touched.
export async function loadPackets(sql: postgres.Sql, env: Runtime, files: PacketFile[], apply: boolean) {
  const refused: string[] = [];
  const checked: { packet: Awaited<ReturnType<typeof verifyPacket>>; bytes: Buffer }[] = [];
  // Reading a PDF is slow, so check them all before opening a transaction.
  for (const file of files) {
    try {
      const packet = await verifyPacket(file.bytes, file.manifest, env.test);
      if (packet.name !== file.name) refused.push(`${file.name}: the filename doesn't match its manifest`);
      else checked.push({ packet, bytes: file.bytes });
    } catch (error) {
      refused.push(`${file.name}: ${error instanceof Refused ? error.message : "the manifest is invalid"}`);
    }
  }
  return ownerTransaction(sql, env, async (ctx) => {
    const { db, now } = ctx;
    const b = await book(ctx);
    const loaded: Record<string, number> = Object.fromEntries(checked.map((c) => [c.packet.name, 0]));
    const wrongSigner = new Map<string, number>();
    const missing: string[] = [];
    let unchanged = 0,
      locked = 0;
    for (const row of b.rows) {
      if (row.byHand) continue;
      if (row.stage !== "Review" || row.approval || row.enrollment) {
        locked++;
        continue;
      }
      const service = row.research.service;
      const kind = row.choices.packet ?? (service ? b.config.policy.services[service].packet : null);
      let match: (typeof checked)[number] | undefined;
      for (const c of checked) {
        if (c.packet.packet !== kind) continue;
        const why = await signerProblem(ctx, b, row, c.packet.signer);
        if (!why) match = c;
        else if (why.includes("registered")) wrongSigner.set(`${c.packet.name}: ${why}`, 1);
      }
      if (!match) {
        missing.push(row.id);
        continue;
      }
      const { packet, bytes } = match;
      if (row.packet?.digest === packet.digest) {
        unchanged++;
        continue;
      }
      if (apply) {
        const added = await storePacket(db, row.id, bytes, packet, null, now);
        if (!added) {
          // This file was replaced by a newer one for this company.
          missing.push(row.id);
          continue;
        }
        await db`update companies set version=version+1,updated_at=${now} where mecg_id=${row.id}`;
        const before = row.packet?.digest ?? null;
        await audit(ctx, row.id, "Packet", before, { id: added, name: packet.name, digest: packet.digest });
      }
      loaded[packet.name]++;
    }
    return { committed: apply, loaded, unchanged, locked, refused: [...refused, ...wrongSigner.keys()], missing };
  });
}

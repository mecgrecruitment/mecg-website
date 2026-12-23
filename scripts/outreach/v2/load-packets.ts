import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type postgres from "postgres";
import { z } from "zod";
import { storePacket, verifyPacket } from "../../../src/lib/outreach/attachments.ts";
import { check, Refused } from "../../../src/lib/outreach/contract.ts";
import { audit, book, senderFor, type Runtime } from "../../../src/lib/outreach/database.ts";
import { sameSender } from "../../../src/lib/outreach/mail.ts";
import { ownerTransaction } from "./provision.ts";

// The order packet.py saves next to the PDFs. It ties each file to a company ID.
const orderFile = z.object({
  companies: z.array(z.object({ id: z.string().min(1), company: z.string().min(1), packet: z.string().min(1) })).min(1),
});
export type PacketFile = { name: string; bytes: Buffer; manifest: unknown };
export function readPackets(dir: string) {
  const files: PacketFile[] = readdirSync(dir)
    .filter((f) => f.endsWith(".pdf"))
    .map((name) => ({
      name,
      bytes: readFileSync(join(dir, name)),
      manifest: JSON.parse(readFileSync(join(dir, name + ".json"), "utf8")),
    }));
  return { order: JSON.parse(readFileSync(join(dir, "packet-order.json"), "utf8")) as unknown, files };
}
// Previews unless `apply` is set. A PDF is refused, with the reason, unless its
// signature, cover, company, packet type and signer all match the company. An
// approved, scheduled or sent company is never touched.
export async function loadPackets(
  sql: postgres.Sql,
  env: Runtime,
  input: { order: unknown; files: PacketFile[] },
  apply: boolean,
) {
  const order = orderFile.parse(input.order).companies;
  check(new Set(order.map((o) => o.id)).size === order.length, "The order lists a company twice.");
  const refused: string[] = [];
  const checked: { id: string; packet: Awaited<ReturnType<typeof verifyPacket>>; bytes: Buffer }[] = [];
  // Reading a PDF is slow, so check them all before opening a transaction.
  for (const file of input.files) {
    try {
      const packet = await verifyPacket(file.bytes, file.manifest, env.test);
      check(packet.name === file.name, "the filename doesn't match its manifest");
      const matches = order.filter((o) => o.company === packet.company && o.packet === packet.packet);
      check(matches.length === 1, "it isn't in the order exactly once");
      checked.push({ id: matches[0].id, packet, bytes: file.bytes });
    } catch (error) {
      refused.push(`${file.name}: ${error instanceof Refused ? error.message : "the manifest is invalid"}`);
    }
  }
  return ownerTransaction(sql, env, async (ctx) => {
    const { db, now } = ctx;
    const b = await book(ctx);
    let loaded = 0,
      unchanged = 0;
    for (const { id, packet, bytes } of checked) {
      const row = b.byId.get(id);
      const service = row?.research.service;
      const kind = row?.choices.packet ?? (service ? b.config.policy.services[service].packet : null);
      const signer = row && senderFor(b.config.sender, row);
      const why = !row
        ? "the company isn't on the site"
        : row.name !== packet.company
          ? "the site has a different company name"
          : row.stage !== "Review" || row.approval || row.enrollment
            ? "the company is approved, scheduled or closed"
            : row.byHand
              ? "the company isn't on the automatic list, or it's on hold"
              : kind !== packet.packet
                ? "the site chose the other packet"
                : !signer || !sameSender(signer, packet.sender)
                  ? "it names a different signer or mailbox"
                  : "";
      if (why) {
        refused.push(`${packet.name}: ${why}`);
        continue;
      }
      if (row!.packet?.digest === packet.digest) {
        unchanged++;
        continue;
      }
      loaded++;
      if (!apply) continue;
      const added = await storePacket(db, id, bytes, packet, null, now);
      if (!added) {
        // An older version was loaded again after a newer one.
        loaded--;
        refused.push(`${packet.name}: this exact file was replaced by a newer one. Rebuild it to use it again`);
        continue;
      }
      await db`update companies set version=version+1,updated_at=${now} where mecg_id=${id}`;
      await audit(ctx, id, "Packet", row!.packet?.digest ?? null, { id: added, name: packet.name, digest: packet.digest });
    }
    const found = new Set(checked.map((c) => c.id));
    return {
      committed: apply,
      loaded,
      unchanged,
      refused,
      missing: order.filter((o) => !found.has(o.id)).map((o) => o.id),
    };
  });
}

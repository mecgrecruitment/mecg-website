import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import { validateResumePdf } from "../pdf-validation.ts";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { check, canEdit, type Row } from "./contract.ts";
import {
  senderFor,
  asJson,
  audit,
  book,
  canonicalJson,
  equal,
  rowAt,
  withActor,
  fingerprint,
  type Book,
  type Context,
  type Runtime,
  type Tx,
  type Identity,
} from "./database.ts";
import { available, leadership, revoke, touch } from "./leads.ts";
import { packets } from "./policy.ts";
import { generalPacketName, packetSigner, signedBy, type PacketSigner } from "./mail.ts";
import { secret } from "./runtime.ts";
import { approvedPdfs } from "./links.ts";

const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const packetManifest = z.strictObject({
  name: z.string().max(260),
  packet: z.enum(packets),
  signer: packetSigner,
  pages: z.number().int().min(2).max(20),
  synthetic: z.boolean(),
  digest: hash,
  sourceHash: hash,
  signature: hash.optional(),
});
export type Manifest = z.infer<typeof packetManifest>;
function matches(text: string, value: string) {
  return new RegExp(
    "(?<![\\p{L}\\p{N}_@])" + value.replace(/[.*+?^$\{\}()|[\]\\]/g, "\\$&") + "(?![\\p{L}\\p{N}_@])",
    "u",
  ).test(text);
}
export async function verifyPacket(bytes: Uint8Array, input: unknown, test: boolean) {
  const { signature, ...m } = packetManifest.parse(input);
  check(m.synthetic === test, "The packet and workspace modes must match.");
  if (!test) {
    const key = secret("PACKET_KEY", 32);
    const expected = createHmac("sha256", key).update(canonicalJson(m)).digest("hex");
    check(
      signature &&
        equal(expected, signature) &&
        m.sourceHash ===
          secret(m.packet === packets[0] ? "SOFTWARE_DECK_SHA256" : "STRATEGY_DECK_SHA256", 64),
      "Regenerate this packet from the current approved source.",
    );
  }
  check(m.name === generalPacketName(m.packet, m.signer.name), "Use the required packet filename.");
  const validation = await validateResumePdf(Uint8Array.from(bytes));
  check(
    validation.ok && validation.sha256 === m.digest && validation.pageCount === m.pages,
    "Invalid packet or the PDF differs from its manifest.",
  );
  const task = getDocument({
    data: Uint8Array.from(bytes),
    disableFontFace: true,
    stopAtErrors: true,
    useSystemFonts: false,
    useWasm: false,
    useWorkerFetch: false,
    verbosity: 0,
  });
  const abort = setTimeout(() => {
    void task.destroy().catch(() => {});
  }, 15000);
  try {
    const doc = await task.promise;
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const text = (await page.getTextContent()).items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .normalize("NFKC")
        .replace(/\s+/g, " ")
        .trim();
      check(text && !/[\[\]]/.test(text), "Resolve every placeholder and check text on page " + i + ".");
      if (i === 1)
        check(
          text.includes(m.packet) && !/prepared for/i.test(text),
          "The cover must name the packet and no company.",
        );
      if (i === 1 || i === doc.numPages)
        for (const value of [m.signer.name, m.signer.title, m.signer.email])
          check(matches(text, value), "The signer is missing or incorrect on the cover or back page.");
      page.cleanup();
    }
    check(approvedPdfs().has(m.digest), "This exact PDF isn't on the approved list.");
    return { ...m, checked: true };
  } finally {
    clearTimeout(abort);
    await task.destroy();
  }
}
// The PDF must name this company's VP, with the address they are registered
// under on the site. Returns the reason it doesn't, or "".
export async function signerProblem(ctx: Context, b: Book, row: Row, signer: PacketSigner) {
  const [registered] = await ctx.db`select 1 from users u join companies c on c.automatic_signer=u.id
    where c.mecg_id=${row.id} and u.active and u.email_digest=${fingerprint(ctx.env.key, "user", signer.email)}`;
  if (!signedBy(senderFor(b.config.sender, row), signer)) return "it names a different signer";
  return registered ? "" : "it shows an address the signer isn't registered under";
}
// Many companies share one file, so its bytes are stored once: a short head
// stays with the company and the rest is a shared part. Returns the new ID, or
// null when this exact file is already stored for the company.
const headBytes = 100;
export async function storePacket(
  db: Tx,
  company: string,
  bytes: Buffer,
  packet: Awaited<ReturnType<typeof verifyPacket>>,
  by: string | null,
  now: Date,
) {
  const rest = bytes.subarray(headBytes);
  const part = createHash("sha256").update(rest).digest("hex");
  await db`insert into packet_parts(digest,contents) values(${part},${rest}) on conflict do nothing`;
  const [added] = await db`insert into packets_sent(mecg_id,manifest,pdf,layout,digest,uploaded_by,created_at)
    values(${company},${asJson(db, packet)},${bytes.subarray(0, headBytes)},${asJson(db, [headBytes, part])},${packet.digest},${by},${now})
    on conflict do nothing returning id`;
  return added ? String(added.id) : null;
}
export async function attach(
  env: Runtime,
  user: Identity,
  id: string,
  version: number,
  name: string,
  bytes: Uint8Array,
  manifest?: unknown,
) {
  const packet = manifest ? await verifyPacket(bytes, manifest, env.test) : null;
  const pdf = /\.pdf$/i.test(name);
  check(name.length > 0 && name.length <= 260 && !/[\x00-\x1f/\\]/.test(name), "Use a plain filename.");
  if (!packet) {
    check(bytes.length > 0 && bytes.length <= 2097152, "Supporting files must be 2 MiB or smaller.");
    if (pdf)
      check(
        (await validateResumePdf(Uint8Array.from(bytes))).ok,
        "The supporting file failed PDF validation.",
      );
    else check(/\.(?:txt|csv|md)$/i.test(name) && !bytes.includes(0), "Use PDF, text, CSV or Markdown.");
  }
  return withActor(env, user, true, async (ctx) => {
    const { db, actor } = ctx;
    const b = await book(ctx),
      row = rowAt(b, id, version);
    check(canEdit(actor, row), "This company belongs to another PM.", 403);
    if (packet) {
      leadership(ctx);
      available(row);
      const service = row.research.service;
      check(
        packet.name === name &&
          !(await signerProblem(ctx, b, row, packet.signer)) &&
          packet.packet ===
            (row.choices.packet ?? (service ? b.config.policy.services[service].packet : null)),
        "The file does not match this company's signer or packet choice.",
      );
      await revoke(ctx, row, "Packet changed");
      const added = await storePacket(db, id, Buffer.from(bytes), packet, actor.id, ctx.now);
      check(added, "This exact packet has already been uploaded.", 409);
      if (row.stage === "Approved") await db`update companies set stage='Review' where mecg_id=${id}`;
      await audit(
        ctx,
        id,
        "Packet",
        row.packet?.digest ?? null,
        { id: added, name, digest: packet.digest },
        version + 1,
      );
    } else {
      const [added] =
        await db`insert into files(mecg_id,name,contents,media,author,created_at) values(${id},${name},${Buffer.from(bytes)},${pdf ? "application/pdf" : "text/plain"},${actor.id},${ctx.now}) returning id`;
      await audit(ctx, id, "File", null, { id: added.id, name }, version + 1);
    }
    await touch(ctx, row);
  });
}
export async function download(env: Runtime, user: Identity, fileId: string, kind: "packet" | "file") {
  z.uuid().parse(fileId);
  return withActor(env, user, false, async ({ db }) => {
    const [file] =
      kind === "file"
        ? await db`select name,contents,media,null as digest from files where id=${fileId} and not removed`
        : await db`select manifest->>'name' as name,mecg_outreach.packet_bytes(id) as contents,'application/pdf' as media,digest from packets_sent where id=${fileId}`;
    check(file, "File not found.", 404);
    if (file.digest)
      check(
        createHash("sha256").update(file.contents).digest("hex") === file.digest,
        "Packet integrity check failed.",
      );
    return {
      name: String(file.name),
      bytes: Uint8Array.from(file.contents as Uint8Array),
      type: String(file.media),
    };
  });
}

import { z } from "zod";
import {
  asJson,
  audit,
  digest,
  fingerprint,
  getRows,
  getSettings,
  registerMatch,
  type Context,
} from "../../../src/lib/outreach/database.ts";
import { canonical, checkDays, family, recent } from "../../../src/lib/outreach/policy.ts";
import { check } from "../../../src/lib/outreach/contract.ts";

// A complete, board-owned domain snapshot. No names, addresses, notes or
// record-level allow instructions. Store the source in restricted storage.
const domain = z
  .string()
  .max(253)
  .refine((d) => !!d && canonical(d) === d);
export const registerSchema = z.strictObject({
  date: z.iso.date(),
  clients: z.array(domain).min(1).max(25000),
  conversations: z.array(domain).max(25000),
  campaigns: z.array(domain).max(25000),
});
export async function applyRegister(ctx: Context, input: unknown, apply = false) {
  const { db, env, now, today } = ctx;
  const data = registerSchema.parse(input);
  const cfg = await getSettings(db);
  check(
    recent(data.date, today, checkDays) && (!cfg.register || data.date >= cfg.register.date),
    "Use a current domain register at least as recent as the previous one.",
  );
  const rules = new Map<string, Set<string>>();
  function add(hash: string, kind: string) {
    const entry = rules.get(hash) ?? new Set<string>();
    entry.add(kind);
    rules.set(hash, entry);
  }
  for (const { digest: hash } of await db`select digest from company_register where kind='client'`)
    add(hash, "client");
  for (const [kind, domains] of [
    ["client", data.clients],
    ["conversation", data.conversations],
    ["campaign", data.campaigns],
  ] as const) {
    for (const value of domains) add(fingerprint(env.key, "company-register", family(value)), kind);
  }
  const records = [...rules]
    .flatMap(([hash, hits]) => [...hits].map((kind) => ({ hash, kind })))
    .sort((a, b) => a.hash.localeCompare(b.hash) || a.kind.localeCompare(b.kind));
  const count = (type: string) => records.filter((e) => e.kind === type).length;
  const all = await getRows(ctx);
  const hits = all.flatMap((row) => {
    const kind = registerMatch(env.key, row, rules);
    return kind ? [{ row, kind }] : [];
  });
  const active = hits.filter(
    ({ row }) =>
      row.enrollment && ["paused", "active", "uncertain", "reserved"].includes(row.enrollment.status),
  );
  const summary = {
    digest: digest([data.date, records]),
    date: data.date,
    clients: count("client"),
    conversations: count("conversation"),
    campaigns: count("campaign"),
    matched: hits.length,
  };
  const waiting = all.filter((row) => !!row.approval && row.stage === "Approved");
  const unchanged = cfg.register?.digest === summary.digest;
  const plan = {
    ...summary,
    activeConflicts: active.length,
    approvalsToRefresh: unchanged ? 0 : waiting.length,
    unchanged,
  };
  if (!apply || unchanged) return { ...plan, committed: false };
  check(
    cfg.frozen && !active.length,
    "Pause enrollment and reconcile overlapping active contacts before applying the register.",
  );
  check(!env.test || !env.connected, "Keep private registers out of a connected test sequence.");
  // Replace the snapshot in one transaction. A missing domain in a later
  // file can never erase a client or any permanent suppression.
  await db`delete from company_register where kind<>'client'`;
  await db`insert into company_register(digest,kind)
      select r.hash,r.kind from jsonb_to_recordset(${asJson(db, records)}) as r(hash text,kind text)
      on conflict do nothing`;
  await db`update settings set register_summary=${asJson(db, summary)},register_confirmation=null,
      revision=revision+1,release=null,spot_check=null,updated_at=${now} where id`;
  await db`update jobs set state='cancelled',problem='Register changed' where kind in ('enroll','enrich') and state in ('pending','failed')`;
  await db`update approvals set revoked_at=${now},revocation_reason='Exclusion register changed'
    where revoked_at is null and mecg_id in (select mecg_id from companies where stage='Approved')`;
  await db`update companies set version=version+1,updated_at=${now},stage='Review' where stage='Approved'`;
  for (const { row, kind } of hits)
    if (row.screen?.hit !== kind)
      await audit(ctx, row.id, "Register match", row.screen?.hit ?? null, { kind, date: data.date });
  await audit(ctx, null, "Register imported", cfg.register, plan);
  return { ...plan, committed: true };
}

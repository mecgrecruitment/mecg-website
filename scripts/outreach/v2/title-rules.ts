import { asJson, audit, digest, getSettings, type Context } from "../../../src/lib/outreach/database.ts";
import { initialPolicy, policySchema, type Policy } from "../../../src/lib/outreach/policy.ts";
import { check } from "../../../src/lib/outreach/contract.ts";

export function titlePart(policy: Policy) {
  return {
    titleRules: policy.titleRules,
    roleOrder: Object.fromEntries(
      Object.entries(policy.services).map(([line, service]) => [line, service.roleOrder ?? []]),
    ),
  };
}
// The defaults that shipped before December 22, 2026. Anything else in the
// database was edited by a person and is never replaced here.
export const earlierDefaults = "88f1caec2be8ee06f22605fe28370726f419a0817347f8ef52b4284b65aebecf";

// Settings are stored once, so a database keeps its original job title rules
// after the code changes. This moves only those rules to the current defaults.
export async function applyTitleRules(ctx: Context, apply = false) {
  const { db, now } = ctx;
  await db`select id from settings where id for update`;
  const cfg = await getSettings(db);
  const stored = titlePart(cfg.policy);
  const current = titlePart(initialPolicy);
  const unchanged = digest(stored) === digest(current);
  const edited = !unchanged && digest(stored) !== earlierDefaults;
  const [live] = await db`select count(*)::int as n from enrollments
    where status in ('active','reserved','paused','uncertain')`;
  const [waiting] = await db`select count(*)::int as n from companies where stage='Approved'`;
  const plan = {
    unchanged,
    edited,
    activeSequences: live.n,
    approvalsToRefresh: unchanged ? 0 : waiting.n,
    before: stored,
    after: current,
  };
  if (!apply || unchanged) return { ...plan, committed: false };
  check(!edited, "Someone edited the stored title rules. Compare the preview and change them by hand.");
  check(cfg.frozen && !live.n, "Pause enrollment and finish active sequences before changing title rules.");
  const policy = policySchema.parse({
    ...cfg.policy,
    titleRules: current.titleRules,
    services: Object.fromEntries(
      Object.entries(cfg.policy.services).map(([line, service]) => [
        line,
        { ...service, roleOrder: current.roleOrder[line] },
      ]),
    ),
  });
  await db`update settings set policy=${asJson(db, policy)},revision=revision+1,release=null,spot_check=null,
    updated_at=${now} where id`;
  await db`update jobs set state='cancelled',problem='Title rules changed'
    where kind in ('enroll','enrich') and state in ('pending','failed')`;
  await db`update approvals set revoked_at=${now},revocation_reason='Title rules changed'
    where revoked_at is null and mecg_id in (select mecg_id from companies where stage='Approved')`;
  await db`update companies set version=version+1,updated_at=${now},stage='Review' where stage='Approved'`;
  await audit(ctx, null, "Title rules updated", stored, current);
  return { ...plan, committed: true };
}

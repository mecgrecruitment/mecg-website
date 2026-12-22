import { test } from "node:test";
import assert from "node:assert/strict";
import { approver, fixture, loadPdf, synthetic } from "./synthetic.ts";
import { ownerTransaction } from "./provision.ts";
import { applyTitleRules, earlierDefaults, titlePart } from "./title-rules.ts";
import { asJson, digest, getSettings, scoped } from "../../../src/lib/outreach/database.ts";
import { mutate, readCompany } from "../../../src/lib/outreach/workspace.ts";
import { initialPolicy, type Policy } from "../../../src/lib/outreach/policy.ts";

const topRoles = [
  "founder",
  "co-founder",
  "CEO",
  "COO",
  "CTO",
  "chief executive officer",
  "chief operating officer",
  "chief technology officer",
];
// Rebuild the defaults a database from before December 22 still holds.
const added: Partial<Record<string, string[]>> = {
  product: ["software", "technology"],
  data: ["data", "analytics", "IT", "software", "technology"],
  automation: ["automation", "software", "continuous improvement", "IT"],
  operations: ["supply chain", "manufacturing", "logistics", "continuous improvement", "quality", "plant"],
  diligence: ["research"],
};
const earlier = {
  ...initialPolicy,
  capacity: 60,
  titleRules: [
    { max: 99, roles: topRoles, functions: [] },
    {
      max: 1000,
      roles: ["VP", "vice president", "director"],
      functions: ["engineering", "operations", "product", "strategy"],
    },
    { max: null, roles: ["director"], functions: ["strategy", "innovation"] },
  ],
  services: Object.fromEntries(
    Object.entries(initialPolicy.services).map(([line, service]) => [
      line,
      { ...service, roleOrder: service.roleOrder!.filter((r) => !added[line]!.includes(r)) },
    ]),
  ),
} as Policy;

test("Title rules move to the current defaults and leave edited rules alone", async (t) => {
  const f = await fixture();
  t.after(f.close);
  const run = (apply: boolean) => ownerTransaction(f.root, f.env, (ctx) => applyTitleRules(ctx, apply));
  const store = (policy: Policy) =>
    f.root.begin(async (db) => {
      await scoped(db);
      await db`update settings set policy=${asJson(db, policy)},frozen=true where id`;
    });
  const read = () =>
    f.root.begin(async (db) => {
      await scoped(db);
      const [company] = await db`select stage from companies limit 1`;
      const [open] = await db`select count(*)::int as n from approvals where revoked_at is null`;
      return {
        approvals: open.n,
        policy: (await getSettings(db)).policy as Policy,
        stage: company.stage,
      };
    });
  assert.equal(digest(titlePart(earlier)), earlierDefaults);
  const company = synthetic();
  const { id } = company;
  await f.reset();
  await f.seed(company, "Review", loadPdf().bytes);
  const { digest: seen } = await readCompany(f.env, approver, id);
  const confirm = { facts: true, copy: true, attachment: true, schedule: true };
  await mutate(f.env, approver, { op: "review", id, version: 1, confirm, digest: seen });
  const { receipt } = await readCompany(f.env, approver, id);
  await mutate(f.env, approver, { op: "approve", items: [{ id, version: 1, receipt }] });
  await store(earlier);

  const plan = await run(false);
  assert.deepEqual([plan.committed, plan.edited, plan.approvalsToRefresh], [false, false, 1]);
  assert.equal(digest((await read()).policy), digest(earlier));

  assert.equal((await run(true)).committed, true);
  const after = await read();
  assert.equal(digest(titlePart(after.policy)), digest(titlePart(initialPolicy)));
  assert.equal(after.policy.capacity, 60);
  assert.equal(after.stage, "Review");
  assert.equal(after.approvals, 0);
  assert.equal((await run(true)).unchanged, true);

  const custom = { ...earlier, titleRules: [{ max: null, roles: ["director"], functions: ["quality"] }] };
  await store(custom);
  assert.equal((await run(false)).edited, true);
  await assert.rejects(run(true), /edited/);
  assert.equal(digest((await read()).policy), digest(custom));

  await store(earlier);
  await f.root.begin(async (db) => {
    await scoped(db);
    await db`update settings set frozen=false where id`;
  });
  await assert.rejects(run(true), /Pause enrollment/);
});

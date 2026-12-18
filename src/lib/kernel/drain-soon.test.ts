import assert from "node:assert/strict";
import test from "node:test";

test("drainSoon runs the named kinds after the response, without a heartbeat, and swallows failures", async (t) => {
  let work: (() => Promise<void>) | undefined;
  const options: unknown[] = [];
  t.mock.module("next/server", { namedExports: { after: (fn: () => Promise<void>) => { work = fn; } } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => ({ admin: true }) } });
  t.mock.module("@/lib/kernel/jobs", {
    namedExports: {
      jobHandlers: {},
      drainJobs: async (_client: unknown, _handlers: unknown, opts: unknown) => { options.push(opts); return { claimed: 0, done: 0, retried: 0, dead: 0, lost: 0 }; },
    },
  });
  const runsSpecifier = "./drain-soon.ts?case=runs";
  const { drainSoon } = await import(runsSpecifier) as typeof import("./drain-soon.ts");
  drainSoon(["mail.application_receipt"]);
  assert.ok(work, "the drain is deferred with after()");
  assert.deepEqual(options, [], "nothing runs before the response is sent");
  await work!();
  assert.deepEqual(options, [{ kinds: ["mail.application_receipt"], limit: 5, budgetMs: 15_000, record: false }]);
});

test("a drain failure after the response is logged, not thrown", async (t) => {
  let work: (() => Promise<void>) | undefined;
  t.mock.module("next/server", { namedExports: { after: (fn: () => Promise<void>) => { work = fn; } } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("no service key"); } } });
  t.mock.module("@/lib/kernel/jobs", { namedExports: { jobHandlers: {}, drainJobs: async () => ({ claimed: 0 }) } });
  const logged: unknown[][] = [];
  t.mock.method(console, "error", (...args: unknown[]) => { logged.push(args); });
  const failsSpecifier = "./drain-soon.ts?case=fails";
  const { drainSoon } = await import(failsSpecifier) as typeof import("./drain-soon.ts");
  drainSoon(["mail.contact"]);
  await assert.doesNotReject(work!());
  assert.equal(logged.length, 1);
});

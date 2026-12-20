import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";

const sample = { cycleId: "selected", statuses: ["SUBMITTED"], subject: "Test subject", body: "Test body" };

function post(changes: Record<string, unknown> = {}) {
  return new NextRequest("http://localhost/api/admin/messages", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...sample, action: "review", ...changes }),
  });
}

const applicant = (id: number) => ({
  id: String(id), status: "SUBMITTED", pnms: { name: "Synthetic " + id, contact: id + "@example.invalid" },
});

async function setup(t: test.TestContext, name: string, options: {
  count?: number; stale?: boolean; rejected?: boolean; role?: string; badLog?: boolean; overreported?: boolean; shortResponse?: boolean;
} = {}) {
  const rows = Array.from({ length: options.count ?? 1 }, (_, i) => applicant(i));
  const batches: string[][] = [];
  const calls: string[] = [];
  let accepted = 0;
  const client = {
    from(table: string) {
      const query = {
        select() { return query; }, eq() { return query; }, in() { return query; }, order() { return query; },
        limit(n: number) { return { data: rows.slice(0, n), error: null }; },
        maybeSingle() {
          assert.equal(table, "mutation_receipts");
          return { data: { result: { cycleId: "selected", total: 3, recorded: 2, accepted: 1 } }, error: null };
        },
      };
      return query;
    },
    rpc: async (method: string, args: { outcomes: { accepted: boolean }[]; start_offset: number }) => {
      calls.push(method);
      if (method === "claim_message_send") return { data: !options.stale, error: null };
      assert.equal(method, "record_message_batch");
      accepted += args.outcomes.filter((o) => o.accepted).length;
      return { data: options.badLog ? null : { cycleId: "selected", total: rows.length, recorded: args.start_offset + args.outcomes.length, accepted: options.overreported ? args.outcomes.length : accepted }, error: null };
    },
  };
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => ({
    id: "actor", memberships: [{ active: true, role: options.role ?? "BOARD", cycleId: "selected" }],
  }) } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => client } });
  t.mock.module("@/lib/batch-email", { namedExports: {
    batchEmailConfigured: () => true,
    sendEmailBatch: async (batch: { to: string }[], key: string) => {
      assert.match(key, /^mecg-bulk:[a-f0-9-]+:\d+$/);
      batches.push(batch.map((r) => r.to));
      return options.shortResponse ? [true] : batch.map(() => !options.rejected);
    },
  } });
  const route = await import(`./route.ts?case=${name}`) as typeof import("./route");
  return { ...route, rows, batches, calls };
}

test("review is read-only and same-count audience swaps invalidate the send", async (t) => {
  const { POST, rows, batches, calls } = await setup(t, "swap", { count: 2 });
  const review = await (await POST(post())).json();
  assert.equal(review.recipients[1].email, "1@example.invalid");
  assert.deepEqual(batches, []);
  assert.deepEqual(calls, []);
  rows[1] = applicant(9);
  assert.equal((await POST(post({ ...review, action: "send" }))).status, 412);
  rows[1] = applicant(1);
  assert.equal((await POST(post({ ...review, action: "send", subject: "Edited" }))).status, 412);
  assert.deepEqual(batches, []);
  assert.deepEqual(calls, []);
});

test("a large reviewed send is reserved once and logged in ordered provider batches", async (t) => {
  const { POST, batches, calls } = await setup(t, "large", { count: 213 });
  const { reviewId, snapshot } = await (await POST(post())).json();
  const result = await POST(post({ action: "send", reviewId, snapshot }));
  assert.deepEqual(batches.map((batch) => batch.length), [100, 100, 13]);
  assert.equal(new Set(batches.flat()).size, 213);
  assert.deepEqual(calls, ["claim_message_send", ...Array(3).fill("record_message_batch")]);
  assert.deepEqual(await result.json(), { reviewId, receipt: { cycleId: "selected", total: 213, recorded: 213, accepted: 213 } });
});

test("uncertain results stop subsequent batches and preserve a partial receipt", async (t) => {
  const { POST, batches } = await setup(t, "partial", { count: 130, rejected: true });
  const { reviewId, snapshot } = await (await POST(post())).json();
  const response = await POST(post({ action: "send", reviewId, snapshot }));
  assert.equal(batches.length, 1);
  assert.deepEqual((await response.json()).receipt, { cycleId: "selected", total: 130, recorded: 100, accepted: 0 });
});

test("a lost log result cannot appear as success or continue to the next batch", async (t) => {
  const { POST, batches } = await setup(t, "malformed", { count: 150, badLog: true });
  const { reviewId, snapshot } = await (await POST(post())).json();
  assert.equal((await POST(post({ action: "send", reviewId, snapshot }))).status, 502);
  assert.equal(batches.length, 1);
});

test("an already reserved review cannot submit twice and status reads never send", async (t) => {
  const { GET, POST, batches, calls } = await setup(t, "already", { stale: true, count: 3 });
  const { reviewId, snapshot } = await (await POST(post())).json();
  assert.equal((await POST(post({ action: "send", reviewId, snapshot }))).status, 409);
  const response = await GET(new NextRequest(`http://localhost/api/admin/messages?cycleId=selected&reviewId=${reviewId}`));
  assert.equal((await response.json()).receipt.accepted, 1);
  assert.match(response.headers.get("cache-control")!, /no-store/);
  assert.deepEqual(calls, ["claim_message_send"]);
  assert.deepEqual(batches, []);
});

test("membership, stage, ambiguity and maximum size checks run before provider contact", async (t) => {
  const { POST, rows, batches, calls } = await setup(t, "bounds", { count: 301 });
  assert.equal((await POST(post({ cycleId: "other" }))).status, 403);
  assert.equal((await POST(post({ statuses: ["DRAFT", "SUBMITTED"] }))).status, 400);
  assert.equal((await POST(post())).status, 400);
  rows.splice(2);
  rows[1].pnms.contact = rows[0].pnms.contact;
  assert.equal((await POST(post())).status, 400);
  assert.deepEqual(calls, []);
  assert.deepEqual(batches, []);
});

test("a log cannot turn unconfirmed provider results into accepted email", async (t) => {
  const { POST, batches } = await setup(t, "overreported", { count: 163, rejected: true, overreported: true });
  const { reviewId, snapshot } = await (await POST(post())).json();
  assert.equal((await POST(post({ action: "send", reviewId, snapshot }))).status, 502);
  assert.equal(batches.length, 1);
});

test("a short provider response stops the run before recording misaligned outcomes", async (t) => {
  const { POST, batches, calls } = await setup(t, "short", { count: 150, shortResponse: true });
  const { reviewId, snapshot } = await (await POST(post())).json();
  assert.equal((await POST(post({ action: "send", reviewId, snapshot }))).status, 502);
  assert.equal(batches.length, 1);
  assert.deepEqual(calls, ["claim_message_send"]);
});

import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { fakeSupabaseClient } from "../../../../lib/rpc-client-fixture.ts";

const FAKE_USER = { id: "applicant-1", email: "ada@umich.edu", name: "Ada", active: true, memberships: [] };

// The rate-limited applicant actions: one bucket and one RPC each.
const ROUTES = [
  { name: "buddy", body: { slotId: "slot-1" }, rpc: "book_buddy_slot", args: { target_slot_id: "slot-1" } },
  { name: "offer", body: { applicationId: "app-1", accept: true }, rpc: "respond_to_offer", args: { target_application_id: "app-1", accept: true } },
  { name: "rsvp", body: { slotId: "slot-1" }, rpc: "rsvp_slot", args: { target_slot_id: "slot-1" } },
  { name: "survey", body: { applicationId: "app-1", score: 4, note: "Great process" }, rpc: "submit_process_survey", args: { target_application_id: "app-1", score: 4, survey_note: "Great process" } },
];

type Route = typeof import("./route.ts");

async function post(row: (typeof ROUTES)[number], testCase: string) {
  const { POST } = (await import(`../${row.name}/route.ts?case=${testCase}`)) as Route;
  return POST(new NextRequest(`http://localhost/api/applicant/${row.name}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(row.body),
  }));
}

for (const row of ROUTES) {
  test(`POST /api/applicant/${row.name} returns 429 without calling the RPC when rate limited`, async (t) => {
    const { calls, client } = fakeSupabaseClient({});
    t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => FAKE_USER } });
    t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => client } });
    let checkedBucket: string | undefined;
    t.mock.module("@/lib/rate-limit", { namedExports: { checkRateLimit: async (bucket: string) => { checkedBucket = bucket; return false; } } });
    const res = await post(row, "429");
    assert.equal(res.status, 429);
    assert.deepEqual(calls, []);
    assert.equal(checkedBucket, `applicant-${row.name}:${FAKE_USER.id}`);
  });

  test(`POST /api/applicant/${row.name} calls ${row.rpc} when not rate limited`, async (t) => {
    const { calls, client } = fakeSupabaseClient({ [row.rpc]: () => ({ data: null, error: null }) });
    t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => FAKE_USER } });
    t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => client } });
    t.mock.module("@/lib/rate-limit", { namedExports: { checkRateLimit: async () => true } });
    const res = await post(row, "success");
    assert.equal(res.status, 200);
    assert.deepEqual(calls, [{ name: row.rpc, args: row.args }]);
  });
}

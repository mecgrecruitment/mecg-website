import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { NextRequest } from "next/server";

type RpcResult = { data: unknown; error: { code?: string; message: string } | null };

const OWNER = {
  id: "owner-1", email: "owner@umich.edu", name: "Owner", active: true,
  memberships: [{ id: "m1", cycleId: "cycle-1", role: "OWNER", active: true, cycle: { id: "cycle-1", name: "Fall", status: "OPEN", createdAt: new Date() } }],
};
const REVISION = "1".repeat(64);
const EVENT = {
  cycleId: "cycle-1", name: "Mixer", kind: "MIXER", visibility: "PUBLIC", location: "Ross",
  date: "2030-09-10T22:00:00.000Z", startsAt: "2030-09-10T22:00:00.000Z", endsAt: "2030-09-10T23:00:00.000Z",
  checkinOpensAt: "2030-09-10T21:45:00.000Z", checkinClosesAt: "2030-09-10T23:15:00.000Z",
};
const DENIED: RpcResult = { data: null, error: { code: "42501", message: "denied" } };

let steps: string[] = [];
let result: RpcResult = { data: null, error: null };
let refreshError: Error | null = null;

const eventQuery = {
  select() { return this; },
  eq() { return this; },
  async maybeSingle() { return { data: { cycle_id: "cycle-1", status: "DRAFT", starts_at: EVENT.startsAt }, error: null }; },
};
mock.module("next/cache", { namedExports: { revalidatePath: (...args: string[]) => {
  steps.push(`refresh ${args.join(" ")}`);
  if (refreshError) throw refreshError;
} } });
mock.module("@/lib/auth", { namedExports: { currentUser: async () => OWNER } });
mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => assert.fail("privileged client") } });
mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
  from: () => eventQuery,
  rpc: async (name: string) => { steps.push(name); return result; },
}) } });

const REFRESH = "refresh / layout";
const receipt = (action: string, status = "OPEN") => ({ cycleId: "cycle-1", action, status, previousRevision: REVISION, revision: "2".repeat(64) });

async function send(path: "rush" | "setup" | "events" | "events/[id]" | "projects", body: unknown, method: "POST" | "PATCH" | "DELETE" = "POST") {
  const route = await import(`../app/api/admin/${path}/route.ts`);
  const request = new NextRequest(`http://localhost/api/admin/${path}`, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return await route[method](request, { params: Promise.resolve({ id: "event-1" }) }) as Response;
}

function reset(next: RpcResult) {
  steps = [];
  result = next;
  refreshError = null;
}

const statusChange = { action: "SET_CYCLE_STATUS", cycleId: "cycle-1", status: "OPEN", expectedRevision: REVISION };
const windowChange = { action: "SET_CYCLE_WINDOW", cycleId: "cycle-1", expectedRevision: REVISION, opensAt: "2030-09-08T23:30:00.000Z", closesAt: "2030-09-11T15:00:00.000Z" };
const writes = [
  { name: "cycle status", rpc: "save_cycle_settings", data: receipt("SET_CYCLE_STATUS"), send: () => send("rush", statusChange) },
  { name: "application window", rpc: "save_cycle_settings", data: receipt("SET_CYCLE_WINDOW"), send: () => send("rush", windowChange) },
  { name: "cycle clone", rpc: "clone_cycle", data: "cycle-2", send: () => send("rush", { action: "CLONE_CYCLE", cycleId: "cycle-1", name: "Winter" }) },
  { name: "new cycle", rpc: "create_cycle", data: "cycle-2", send: () => send("setup", { name: "Winter" }) },
  { name: "new event", rpc: "create_event", data: "event-1", send: () => send("events", EVENT) },
  { name: "event edit", rpc: "update_event", data: null, send: () => send("events/[id]", EVENT, "PATCH") },
  { name: "event cancellation", rpc: "cancel_event", data: null, send: () => send("events/[id]", { reason: "Room closed" }, "DELETE") },
  { name: "project save", rpc: "upsert_project", data: "project-1", send: () => send("projects", { action: "SAVE", project: { title: "Demo" } }) },
];

for (const write of writes) {
  test(`${write.name} refreshes public pages once, after the write succeeds`, async (t) => {
    t.mock.method(console, "error", () => {});
    reset({ data: write.data, error: null });
    assert.equal((await write.send()).ok, true);
    assert.deepEqual(steps, [write.rpc, REFRESH]);

    reset(DENIED);
    assert.equal((await write.send()).status, 403);
    assert.deepEqual(steps, [write.rpc]);
  });
}

test("a cycle change that can't be confirmed still refreshes public pages", async () => {
  for (const change of [statusChange, windowChange]) {
    reset({ data: null, error: null });
    assert.equal((await send("rush", change)).status, 502);
    assert.deepEqual(steps, ["save_cycle_settings", REFRESH]);
  }
});

test("writes that public pages don't show leave the cache alone", async () => {
  reset({ data: receipt("SET_APPLICATION_QUESTIONS"), error: null });
  assert.equal((await send("rush", { action: "SET_APPLICATION_QUESTIONS", cycleId: "cycle-1", expectedRevision: REVISION, questions: [] })).status, 201);
  assert.deepEqual(steps, ["save_cycle_settings"]);
  reset({ data: null, error: null });
  assert.equal((await send("projects", { action: "STAFF", projectId: "project-1", members: [] })).status, 200);
  assert.deepEqual(steps, ["set_project_staffing"]);
});

test("a failed refresh logs one line and doesn't fail the saved change", async (t) => {
  const lines: string[] = [];
  t.mock.method(console, "warn", (line: string) => { lines.push(line); });
  reset({ data: "cycle-2", error: null });
  refreshError = new Error("Invariant: static generation store missing");
  assert.equal((await send("setup", { name: "Winter" })).status, 201);
  assert.equal(lines.length, 1);
  assert.equal(JSON.parse(lines[0]!).event, "public_pages.refresh_failed");
});

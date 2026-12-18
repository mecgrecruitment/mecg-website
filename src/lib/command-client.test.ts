import assert from "node:assert/strict";
import test from "node:test";
import { commandKeyFor, postCommand, releaseCommandKey, unwrapCommandBody } from "./command-client.ts";
import { runAction } from "./run-action.ts";

function fetcher(replies: Array<{ status: number; body: unknown } | "throw">) {
  const sent: { url: string; key: string | null; body: unknown }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    sent.push({ url, key: new Headers(init.headers).get("idempotency-key"), body: JSON.parse(String(init.body)) });
    const reply = replies.shift();
    if (!reply || reply === "throw") throw new TypeError("network down");
    return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  return { fn, sent };
}

test("a command posts to /api/cmd with a uuid Idempotency-Key and hands back its result", async () => {
  const { fn, sent } = fetcher([{ status: 200, body: { ok: true, commandId: "x", result: { id: "membership-1" } } }]);
  const { response, body } = await postCommand("assignment.assign", { cycleId: "c", roundId: "r" }, { fetcher: fn });
  assert.equal(response.status, 200);
  assert.deepEqual(body, { id: "membership-1" });
  assert.equal(sent[0].url, "/api/cmd/assignment.assign");
  assert.match(sent[0].key ?? "", /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("the key survives a lost response and a server fault, and ends with a definitive answer", async () => {
  const payload = { cycleId: "c", groupId: "g" };
  const { fn, sent } = fetcher(["throw", { status: 502, body: { error: "bad gateway" } }, { status: 200, body: { ok: true, result: {} } }, { status: 200, body: { ok: true, result: {} } }]);
  await assert.rejects(postCommand("group.delete", payload, { fetcher: fn }));
  await postCommand("group.delete", payload, { fetcher: fn });
  await postCommand("group.delete", payload, { fetcher: fn });
  assert.equal(sent[0].key, sent[1].key, "a retry after a lost response reuses the key");
  assert.equal(sent[1].key, sent[2].key, "a retry after a server fault reuses the key");
  await postCommand("group.delete", payload, { fetcher: fn });
  assert.notEqual(sent[3].key, sent[2].key, "the same action done again later is a new action");
});

test("a refusal ends the action; a different payload is a different action", async () => {
  const { fn, sent } = fetcher([{ status: 422, body: { error: "no" } }, { status: 200, body: { ok: true, result: {} } }, { status: 200, body: { ok: true, result: {} } }]);
  const first = await postCommand("cycle.clone", { cycleId: "c", name: "A" }, { fetcher: fn });
  assert.deepEqual(first.body, { error: "no" });
  await postCommand("cycle.clone", { cycleId: "c", name: "A" }, { fetcher: fn });
  await postCommand("cycle.clone", { cycleId: "c", name: "B" }, { fetcher: fn });
  assert.notEqual(sent[0].key, sent[1].key);
  assert.notEqual(sent[1].key, sent[2].key);
});

test("a caller-held key is used as given and left alone", async () => {
  const { fn, sent } = fetcher([{ status: 200, body: { ok: true, result: {} } }]);
  await postCommand("rubric.set_criteria", {}, { fetcher: fn, key: "11111111-1111-4111-8111-111111111111" });
  assert.equal(sent[0].key, "11111111-1111-4111-8111-111111111111");
});

test("keys are per action and can be released", () => {
  const a = commandKeyFor("x.y", { n: 1 });
  assert.equal(commandKeyFor("x.y", { n: 1 }), a);
  releaseCommandKey("x.y", { n: 1 });
  assert.notEqual(commandKeyFor("x.y", { n: 1 }), a);
  releaseCommandKey("x.y", { n: 1 });
});

test("only a successful command is unwrapped; errors keep their body", () => {
  assert.deepEqual(unwrapCommandBody(200, { ok: true, result: { tally: { outcome: "SEALED" } } }), { tally: { outcome: "SEALED" } });
  assert.deepEqual(unwrapCommandBody(200, { ok: true, result: null }), {});
  assert.deepEqual(unwrapCommandBody(409, { error: "changed", snapshot: {} }), { error: "changed", snapshot: {} });
  assert.equal(unwrapCommandBody(200, null), null);
});

test("runAction sends a command URL through the command client", async (t) => {
  const { fn, sent } = fetcher([{ status: 200, body: { ok: true, result: { id: "slot-1" } } }, { status: 403, body: { error: "forbidden" } }]);
  t.mock.method(globalThis, "fetch", fn);
  const ok = await runAction("/api/cmd/slot.create", { cycleId: "c" }, "fallback");
  assert.deepEqual(ok, { ok: true, body: { id: "slot-1" } });
  assert.ok(sent[0].key);
  const refused = await runAction("/api/cmd/slot.create", { cycleId: "c" }, "fallback");
  assert.deepEqual(refused, { ok: false, body: { error: "forbidden" }, error: "forbidden" });
});

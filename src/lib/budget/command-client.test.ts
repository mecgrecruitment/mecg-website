import assert from "node:assert/strict";
import test from "node:test";
import { conflictMessage, createAttempt, postBudgetCommand, type Sender } from "./command-client.ts";
import type { BudgetRequest } from "./model.ts";

const current: BudgetRequest = {
  id: "r1", kind: "REIMBURSEMENT", title: "Pizza", category: "EVENTS", amountCents: 8450, spentOn: "2026-11-10", receiptUrl: "", notes: "",
  status: "APPROVED", isMine: false, requesterName: "Morgan", decisionNote: "", decidedAt: "2026-11-12T20:00:00Z", decidedByName: "Bailey",
  paidOn: null, paymentNote: "", paidRecordedByName: null, revision: 3, createdAt: "2026-11-11T20:00:00Z", updatedAt: "2026-11-12T20:00:00Z",
};

const reply = (status: number, body: unknown): Sender => async () => ({ response: { ok: status >= 200 && status < 300, status }, body });

test("one key per action, reused on retry of the same content, new key when the content changes", () => {
  let n = 0;
  const attempt = createAttempt(() => `key-${++n}`);
  const approve = { id: "r1", revision: 2, action: "APPROVE", payload: { note: "go" } };
  const first = attempt.keyFor("budget.act", approve);
  assert.equal(attempt.keyFor("budget.act", { ...approve }), first, "a retry sends the same key");
  assert.equal(attempt.keyFor("budget.act", { ...approve, payload: { note: "go, with a change" } }), "key-2", "an edited note is a new action");
  assert.equal(attempt.keyFor("budget.act", { ...approve, payload: { note: "go, with a change" } }), "key-2");
  assert.equal(attempt.keyFor("budget.submit", { ...approve, payload: { note: "go, with a change" } }), "key-3", "another command never shares a key");
});

test("the request carries the Idempotency-Key and the JSON body", async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const send: Sender = async (url, init) => { seen = { url, init }; return { response: { ok: true, status: 200 }, body: { ok: true, result: {} } }; };
  const outcome = await postBudgetCommand("budget.act", { id: "r1" }, "abc", send);
  assert.deepEqual(outcome, { kind: "ok" });
  assert.equal(seen!.url, "/api/cmd/budget.act");
  assert.equal((seen!.init.headers as Record<string, string>)["Idempotency-Key"], "abc");
  assert.equal(seen!.init.body, JSON.stringify({ id: "r1" }));
});

test("a 409 with a snapshot is a conflict that shows where the request stands now", async () => {
  const outcome = await postBudgetCommand("budget.act", {}, "k", reply(409, { error: "x", code: "VERSION_CONFLICT", snapshot: current }));
  assert.equal(outcome.kind, "conflict");
  assert.ok(outcome.kind === "conflict" && outcome.current?.status === "APPROVED");
  assert.equal(conflictMessage(current), "This request changed since you opened it. It is now “Approved, not paid” by Bailey.");
});

test("a conflict with an unreadable snapshot still says it changed", async () => {
  const outcome = await postBudgetCommand("budget.act", {}, "k", reply(409, { snapshot: null }));
  assert.deepEqual(outcome, { kind: "conflict", current: null });
  assert.match(conflictMessage(null), /changed since you opened it/);
  assert.match(conflictMessage({ ...current, status: "SUBMITTED", decidedAt: null, decidedByName: null }), /“Waiting for a decision”\.$/);
});

test("a 409 without a snapshot (another kind of clash) is a plain refusal with its message", async () => {
  assert.deepEqual(await postBudgetCommand("budget.act", {}, "k", reply(409, { error: "Already exists." })), { kind: "rejected", message: "Already exists." });
});

test("refusals show the server's message; nothing was saved", async () => {
  for (const [status, message] of [[403, "Board access required"], [422, "This request is paid and cannot take that step."], [400, "Say why the request is denied."]] as const) {
    assert.deepEqual(await postBudgetCommand("budget.act", {}, "k", reply(status, { error: message })), { kind: "rejected", message });
  }
  assert.equal((await postBudgetCommand("budget.act", {}, "k", reply(403, null))).kind, "rejected");
});

test("a lost response or a server fault is unconfirmed and safe to resend with the same key", async () => {
  const lost: Sender = async () => { throw new Error("network"); };
  assert.deepEqual(await postBudgetCommand("budget.act", {}, "k", lost), { kind: "unconfirmed" });
  assert.deepEqual(await postBudgetCommand("budget.act", {}, "k", reply(500, { error: "An unexpected error occurred" })), { kind: "unconfirmed" });
  assert.deepEqual(await postBudgetCommand("budget.act", {}, "k", reply(502, null)), { kind: "unconfirmed" });
});

test("retry after a lost response: the same key goes out again and the stored first result is accepted", async () => {
  const attempt = createAttempt(() => "only-key");
  const payload = { id: "r1", revision: 2, action: "APPROVE", payload: { note: "" } };
  const keys: string[] = [];
  let calls = 0;
  const send: Sender = async (_url, init) => {
    keys.push((init.headers as Record<string, string>)["Idempotency-Key"]!);
    if (++calls === 1) throw new Error("response lost");
    // The server replays the first result instead of answering 409.
    return { response: { ok: true, status: 200 }, body: { ok: true, commandId: "only-key", result: { status: "APPROVED" } } };
  };
  assert.equal((await postBudgetCommand("budget.act", payload, attempt.keyFor("budget.act", payload), send)).kind, "unconfirmed");
  assert.equal((await postBudgetCommand("budget.act", payload, attempt.keyFor("budget.act", payload), send)).kind, "ok");
  assert.deepEqual(keys, ["only-key", "only-key"]);
});

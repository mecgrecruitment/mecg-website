import assert from "node:assert/strict";
import test from "node:test";

test("the provider gets separate envelopes and only aligned receipts count", async (t) => {
  t.mock.module("server-only", { namedExports: {} });
  const { sendEmailBatch } = await import("./batch-email");
  const prior = { RESEND_API_KEY: process.env.RESEND_API_KEY, RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL };
  t.after(() => {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.RESEND_API_KEY = "mock-only";
  process.env.RESEND_FROM_EMAIL = "test@example.invalid";
  const emails = ["a", "b"].map((name) => ({ to: name + "@example.invalid", subject: "Test", html: "Test" }));
  let response: unknown = { data: [{ id: "first" }, { id: "second" }] };
  const requests: RequestInit[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    requests.push(init);
    if (response instanceof Error) throw response;
    return Response.json(response);
  });
  assert.deepEqual(await sendEmailBatch(emails, "synthetic-key"), [true, true]);
  assert.equal(new Headers(requests[0].headers).get("Idempotency-Key"), "synthetic-key");
  const sent = JSON.parse(String(requests[0].body));
  assert.deepEqual(sent.map((r: { to: string[] }) => r.to), [["a@example.invalid"], ["b@example.invalid"]]);
  for (const invalid of [null, {}, { data: [{ id: "short" }] }, { data: [{ id: "first" }, { id: " " }] }, { data: [{ id: "same" }, { id: "same" }] }, new Error("unknown")]) {
    response = invalid;
    assert.deepEqual(await sendEmailBatch(emails, "synthetic-key"), [false, false]);
  }
});

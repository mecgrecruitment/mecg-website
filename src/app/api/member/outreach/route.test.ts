import assert from "node:assert/strict";
import { mock, test } from "node:test";

const saved: unknown[] = [];
mock.module("server-only", { namedExports: {} });
mock.module("@/lib/auth", {
  namedExports: { currentUser: async () => ({ id: "U00001", name: "Dana" }) },
});
mock.module("@/lib/outreach/access", { namedExports: { canAccessOutreach: () => true } });
mock.module("@/lib/outreach/fast", {
  namedExports: {
    OutreachError: class extends Error {},
    getOutreachCompany: async () => null,
    listOutreachCompanies: async () => ({}),
    updateHandSend: async () => ({}),
    updateOutreachCompany: async (_id: string, _name: string, body: unknown) => (saved.push(body), {}),
  },
});
const { PATCH } = await import("./route.ts");

const patch = (body: string) =>
  PATCH(new Request("http://localhost/api/member/outreach", { method: "PATCH", body }));

test("a malformed or oversized body is refused before the database", async () => {
  for (const [body, status] of [
    ["{", 400],
    ["[]", 400],
    [JSON.stringify({ id: "x".repeat(200_000) }), 413],
  ] as const) {
    const response = (await patch(body))!;
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  }
  assert.equal(saved.length, 0);
  assert.equal((await patch('{"id":"synthetic-1"}'))!.status, 200);
  assert.deepEqual(saved, [{ id: "synthetic-1" }]);
});

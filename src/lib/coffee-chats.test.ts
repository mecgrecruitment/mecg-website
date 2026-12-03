import assert from "node:assert/strict";
import test from "node:test";

for (const [label, result, expected] of [
  ["missing table", { error: { code: "PGRST205", message: "Could not find the table" } }, false],
  ["table present", { error: null, data: [] }, true],
] as const) {
  test(`coffeeChatsAvailable reports ${label}`, async (t) => {
    t.mock.module("server-only", { namedExports: {} });
    const calls: Array<{ head?: boolean }> = [];
    t.mock.module("@/lib/supabase/admin", {
      namedExports: {
        createAdminClient: () => ({
          from: () => ({ select: (_columns: string, options?: { head?: boolean }) => { calls.push({ head: options?.head }); return { limit: async () => result }; } }),
        }),
      },
    });
    const { coffeeChatsAvailable } = await import(`./coffee-chats.ts?case=${label.replace(" ", "-")}`);
    assert.equal(await coffeeChatsAvailable(), expected);
    // A HEAD request hides a missing table from supabase-js, so the check must read normally.
    assert.equal(calls[0]?.head, undefined);
  });
}

test("coffeeChatsAvailable hides the form when the client cannot be built", async (t) => {
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => { throw new Error("missing key"); } } });
  const { coffeeChatsAvailable } = await import(`./coffee-chats.ts?case=${"throws"}`);
  assert.equal(await coffeeChatsAvailable(), false);
});

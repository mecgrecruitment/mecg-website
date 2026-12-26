import assert from "node:assert/strict";
import test from "node:test";

test("durable application receipts get an immediate post-response delivery attempt", async (t) => {
  let callback: (() => Promise<void>) | null = null;
  const delivered: string[] = [];
  const query = {
    select: () => query,
    eq: () => query,
    in: () => query,
    lte: () => query,
    neq: () => query,
    order: () => query,
    maybeSingle: async () => ({ data: { id: "receipt-1" }, error: null }),
    limit: async () => ({ data: [{ id: "stale-1" }, { id: "stale-2" }], error: null }),
  };
  const client = { from: () => query, rpc: async () => ({ data: null, error: null }) };
  t.mock.module("next/server", { namedExports: { after: (work: () => Promise<void>) => { callback = work; } } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => client } });
  t.mock.module("@/lib/notifications", { namedExports: {
    deliverNotification: async (_client: unknown, id: string) => {
      if (id === "stale-1") throw new Error("provider down");
      delivered.push(id);
    },
  } });
  const durableSpecifier = "./application-receipt-delivery.ts?case=durable";
  const { scheduleApplicationReceiptDelivery } = await import(durableSpecifier) as typeof import("./application-receipt-delivery.ts");
  scheduleApplicationReceiptDelivery({ applicationId: "application-1" });
  assert.ok(callback);
  await (callback as () => Promise<void>)();
  assert.deepEqual(delivered, ["receipt-1", "stale-2"]);
});

test("a sweep lookup failure does not block the receipt", async (t) => {
  let callback: (() => Promise<void>) | null = null;
  const delivered: string[] = [];
  const query = {
    select: () => query,
    eq: () => query,
    in: () => query,
    lte: () => query,
    neq: () => query,
    order: () => query,
    maybeSingle: async () => ({ data: { id: "receipt-1" }, error: null }),
    limit: async () => ({ data: null, error: { message: "boom" } }),
  };
  const client = { from: () => query, rpc: async () => ({ data: null, error: null }) };
  t.mock.module("next/server", { namedExports: { after: (work: () => Promise<void>) => { callback = work; } } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => client } });
  t.mock.module("@/lib/notifications", { namedExports: {
    deliverNotification: async (_client: unknown, id: string) => { delivered.push(id); },
  } });
  const sweepFailureSpecifier = "./application-receipt-delivery.ts?case=sweep-failure";
  const { scheduleApplicationReceiptDelivery } = await import(sweepFailureSpecifier) as typeof import("./application-receipt-delivery.ts");
  scheduleApplicationReceiptDelivery({ applicationId: "application-1" });
  assert.ok(callback);
  await (callback as () => Promise<void>)();
  assert.deepEqual(delivered, ["receipt-1"]);
});

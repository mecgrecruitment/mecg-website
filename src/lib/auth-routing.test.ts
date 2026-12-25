import assert from "node:assert/strict";
import test from "node:test";

test("current auth routing preserves a repeat applicant's editable intake lifecycle", async (t) => {
  let canStart = true;
  let intake: unknown = { open: true, cycleId: "later-cycle", draft: null };
  let intakeError: { message: string } | null = null;
  let internal = false;
  let intakeReads = 0;
  const client = {
    from(table: string) {
      if (table === "profiles") return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { active: true }, error: null }) }) }) };
      return { select: () => ({ eq: () => ({ eq: async () => ({ data: internal ? [{ role: "MEMBER", rush_cycles: { status: "OPEN" } }] : [], error: null }) }) }) };
    },
    async rpc(name: string) {
      if (name === "is_applicant") return { data: true, error: null }; // prior-cycle submitted history
      if (name === "can_start_application") return { data: canStart, error: null };
      if (name === "intake_schema") { intakeReads += 1; return { data: intake, error: intakeError }; }
      throw new Error(`Unexpected RPC ${name}`);
    },
  };
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("@/lib/identity/clerk-server", { namedExports: { verifiedSession: async () => null, resolveCurrentIdentity: async () => ({ appUserId: "returning-applicant" }) } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => client } });
  const { currentDestination, destinationForUser } = await import("./auth.ts");

  assert.equal(await currentDestination(), "/apply");
  assert.equal(intakeReads, 0);
  canStart = false; // initial save creates the current-cycle row
  intake = { open: true, cycleId: "later-cycle", draft: { name: "Saved applicant", revision: "saved-revision" }, needsInfo: false };
  assert.equal(await currentDestination(), "/apply");
  intake = { open: true, cycleId: "later-cycle", draft: { name: "Saved applicant", revision: "saved-revision" }, needsInfo: true };
  assert.equal(await currentDestination(), "/apply");
  intake = { open: true, cycleId: "later-cycle", draft: null, needsInfo: false }; // submitted
  assert.equal(await currentDestination(), "/applicant");
  intake = { open: false, cycleId: null, draft: null };
  assert.equal(await currentDestination(), "/applicant");
  intakeError = { message: "intake unavailable" };
  await assert.rejects(currentDestination(), { message: "intake unavailable" });
  internal = true;
  const before = intakeReads;
  assert.equal(await currentDestination(), "/member");
  assert.equal(intakeReads, before);

  // A caller can share an intake read it already started.
  type Client = Parameters<typeof destinationForUser>[0];
  const route = (shared?: Parameters<typeof destinationForUser>[2]) => destinationForUser(client as unknown as Client, "returning-applicant", shared);
  const failed = () => Promise.resolve({ data: null, error: { message: "shared intake unavailable" } });
  assert.equal(await route(failed()), "/member"); // not read for internal roles
  internal = false;
  await assert.rejects(route(failed()), { message: "shared intake unavailable" });
  assert.equal(await route(Promise.resolve({ data: { open: true, cycleId: "later-cycle", draft: {} }, error: null })), "/apply");
  assert.equal(await route(Promise.resolve({ data: { open: false, cycleId: null, draft: null }, error: null })), "/applicant");
  assert.equal(intakeReads, before);
  intakeError = null;
  assert.equal(await route(), "/applicant"); // without it, the read still happens here
  assert.equal(intakeReads, before + 1);
});

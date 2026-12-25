import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register(`data:text/javascript,${encodeURIComponent(`
  import { readFileSync } from "node:fs";
  import { fileURLToPath } from "node:url";
  import ts from ${JSON.stringify(import.meta.resolve("typescript"))};
  export async function load(url, context, nextLoad) {
    if (!new URL(url).pathname.endsWith(".tsx")) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    });
    return { format: "module", shortCircuit: true, source: outputText };
  }
`)}`, import.meta.url);

type Result = { data: unknown; error: { message: string } | null };

test("applicant portal checks routing before using reads that ran beside it", async (t) => {
  let signedIn = true;
  let role: string | null = null;
  let applicationStatus = "SUBMITTED";
  let dashboard: "rows" | "empty" | "failed" = "rows";
  let canStart = false;
  let intakeFailed = false;

  // Database double. Requests issued before the next flush are one sequential
  // wait, and nothing in a wait is answered until the whole wait was issued.
  // Like a Supabase query, a read is sent when awaited and again on every await.
  let waits: string[][] = [];
  let pending: Array<() => void> = [];
  const send = (name: string, result: Result) => new Promise<Result>((resolve) => {
    if (!pending.length) {
      waits.push([]);
      setImmediate(() => { const batch = pending; pending = []; for (const answer of batch) answer(); });
    }
    waits[waits.length - 1].push(name);
    pending.push(() => resolve(result));
  });
  const read = (name: string, result: Result): PromiseLike<Result> => ({
    then: (onfulfilled, onrejected) => send(name, result).then(onfulfilled, onrejected),
  });
  const intakeRequests = () => waits.flat().filter((name) => name === "intake_schema").length;
  const ok = (data: unknown): Result => ({ data, error: null });
  const row = () => ({ application_id: "app-1", applicant_name: "Test Applicant", cycle_name: "Fall 2026", display_status: applicationStatus, released_outcome: null, offer_response: null, has_resume: true, responses: [] });
  const rpc = (name: string): Result => {
    if (name === "current_user_context") return ok({ id: "user-1", profile: { name: "Test Applicant", email: null, active: true }, memberships: [] });
    if (name === "actor_id") return ok("user-1");
    if (name === "is_applicant") return ok(true);
    if (name === "applicant_dashboard") return dashboard === "failed" ? { data: null, error: { message: "dashboard unavailable" } } : ok(dashboard === "rows" ? [row()] : []);
    if (name === "applicant_schedule") return ok({ rsvps: [], openSlots: [], openBuddy: [] });
    if (name === "intake_schema") return intakeFailed ? { data: null, error: { message: "intake unavailable" } } : ok({ open: true, cycleId: "fall", needsInfo: false, draft: applicationStatus === "DRAFT" ? { name: "Test Applicant" } : null });
    if (name === "my_offer_deadlines") return ok({});
    if (name === "can_start_application") return ok(canStart);
    return ok(null);
  };
  const client = {
    rpc: (name: string) => read(name, rpc(name)),
    from(table: string) {
      return { select() {
        if (table === "profiles") return { eq: (_column: string, id: string) => ({ maybeSingle: () => { assert.equal(id, "user-1"); return read(table, ok({ active: true })); } }) };
        if (table === "memberships") return { eq: (_column: string, id: string) => ({ eq: () => { assert.equal(id, "user-1"); return read(table, ok(role ? [{ role, rush_cycles: { status: "OPEN" } }] : [])); } }) };
        if (table === "messages") return { in: () => ({ order: () => read(table, ok([])) }) };
        return {
          eq: () => ({ maybeSingle: () => read(table, ok({ id: "app-1", status: "SUBMITTED", submitted_at: "2026-10-16T12:00:00Z" })) }),
          in: () => read(table, ok([{ id: "app-1", cycle_id: "fall", status: applicationStatus }])),
        };
      } };
    },
  };
  const empty = () => null;
  t.mock.module("server-only", { namedExports: {} });
  // The real auth module runs, so its own waits are counted too.
  t.mock.module("@/lib/identity/clerk-server", { namedExports: {
    verifiedSession: async () => signedIn ? { issuer: "issuer", subject: "subject" } : null,
    resolveCurrentIdentity: async () => {
      if (!signedIn) return null;
      const { data } = await client.rpc("actor_id");
      return { appUserId: data, issuer: "issuer", subject: "subject" };
    },
  } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => client } });
  t.mock.module("@/components/portal-shell", { defaultExport: empty });
  t.mock.module("@/components/logout-button", { defaultExport: empty });
  t.mock.module("./actions", { namedExports: { BuddyButton: empty, OfferButtons: empty, SlotButton: empty, SurveyForm: empty, WithdrawButton: empty } });
  for (const path of ["./status-refresh", "./headshot-upload", "./resume-replace", "./onboarding", "./schedule-action"]) t.mock.module(path, { defaultExport: empty });
  const { default: Dashboard } = await import("./page");
  const load = async () => { waits = []; return Dashboard({ searchParams: Promise.resolve({}) }); };
  const redirectsTo = (path: string) => (error: unknown) => {
    assert.equal((error as { digest?: string }).digest?.split(";")[2], path);
    return true;
  };

  await t.test("a submitted applicant's page needs three sequential waits and one intake request", async () => {
    await load();
    assert.equal(waits.length, 3, JSON.stringify(waits));
    assert.equal(intakeRequests(), 1);
    assert.deepEqual(waits[0], ["current_user_context"]);
    assert.ok(waits[1].includes("memberships") && waits[1].includes("applicant_dashboard"));
    assert.deepEqual(waits[2].toSorted(), ["applications", "messages"]);
  });

  await t.test("a draft reads its editing access once beside the dashboard", async () => {
    applicationStatus = "DRAFT";
    await load();
    assert.ok(waits[1].includes("intake_schema"));
    assert.equal(waits.length, 3, JSON.stringify(waits));
    assert.equal(intakeRequests(), 1);
    assert.deepEqual(waits[2].toSorted(), ["applications", "messages"]);
    applicationStatus = "SUBMITTED";
  });

  await t.test("a failed intake read stops the page only when routing depends on it", async (t) => {
    const logs = t.mock.method(console, "error", () => {});
    intakeFailed = true;
    await assert.rejects(load(), { message: "intake unavailable" });
    assert.equal(intakeRequests(), 1);
    // Routing answers /apply without the intake, so the page logs and renders.
    canStart = true;
    applicationStatus = "DRAFT";
    await load();
    assert.equal(intakeRequests(), 1);
    assert.deepEqual(logs.mock.calls.map((call) => call.arguments[0]), ["applicant editing access lookup failed"]);
    canStart = false;
    applicationStatus = "SUBMITTED";
    role = "MEMBER";
    await assert.rejects(load(), redirectsTo("/member"));
    role = null;
    intakeFailed = false;
  });

  await t.test("staff go to their workspace whatever the dashboard returned, with no follow-up reads", async () => {
    for (const [staffRole, home] of [["BOARD", "/admin"], ["MEMBER", "/member"]] as const) {
      role = staffRole;
      for (const state of ["empty", "failed", "rows"] as const) {
        dashboard = state;
        await assert.rejects(load(), redirectsTo(home));
        assert.equal(waits.length, 2, JSON.stringify(waits));
        assert.ok(!waits.flat().includes("messages") && !waits.flat().includes("applications"));
      }
    }
    role = null;
  });

  await t.test("applicants keep the empty-dashboard redirect and the dashboard error", async () => {
    dashboard = "empty";
    await assert.rejects(load(), redirectsTo("/apply"));
    dashboard = "failed";
    await assert.rejects(load(), { message: "dashboard unavailable" });
    dashboard = "rows";
  });

  await t.test("a signed-out visitor goes to sign-in before any database read", async () => {
    signedIn = false;
    await assert.rejects(load(), redirectsTo("/login"));
    assert.deepEqual(waits, []);
    signedIn = true;
  });
});

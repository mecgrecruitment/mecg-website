import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

function client(fetch: typeof globalThis.fetch) {
  return createClient<Database, "rush">("https://supabase.example.test", "anon-test-key", {
    db: { schema: "rush" },
    global: { fetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

test("recruitment roster keeps applicants beyond the PostgREST row limit", async (t) => {
  t.mock.module("server-only", {});
  const { loadRecruitmentRoster } = await import("./recruitment-dashboard-data");
  const rows = Array.from({ length: 1005 }, (_, index) => ({
    id: `${index}`.padStart(4, "0"),
    status: "SUBMITTED",
    submitted_at: "2026-12-01T00:00:00Z",
    resume_storage_path: "private-resume",
    headshot_storage_path: "private-photo",
    pnms: { name: `Applicant ${index}`, contact: "fixture@example.test", major: null },
  }));
  const requests: URLSearchParams[] = [];
  const supabase = client(async (input) => {
    const { searchParams } = new URL(input.toString());
    requests.push(searchParams);
    const cursor = searchParams.get("id")?.slice(3);
    return Response.json(rows.filter((row) => !cursor || row.id > cursor).slice(0, Number(searchParams.get("limit"))));
  });

  const applications = await loadRecruitmentRoster(supabase, "selected-cycle", true);

  assert.equal(requests.length, 2);
  assert.match(requests[0].get("select") ?? "", /headshot_storage_path/);
  assert.equal(requests[1].get("id"), "gt.0999");
  assert.ok(requests.every((request) => request.get("cycle_id") === "eq.selected-cycle" && request.get("order") === "id.asc"));
  assert.equal(applications.length, 1005);
  assert.equal(new Set(applications.map((application) => application.id)).size, 1005);
  assert.ok(applications.every((application) => application.hasResume && application.hasHeadshot));
  assert.doesNotMatch(JSON.stringify(applications), /private-resume|private-photo/);
});

test("blind roster reads only workflow fields and labels rows with codes", async (t) => {
  t.mock.module("server-only", {});
  const { loadRecruitmentRoster } = await import("./recruitment-dashboard-data");
  const supabase = client(async (input) => {
    const { searchParams } = new URL(input.toString());
    assert.equal(searchParams.get("select"), "id,status,submitted_at");
    assert.equal(searchParams.get("cycle_id"), "eq.synthetic-cycle");
    return Response.json([{ id: "synthetic-app", status: "GROUP_CASE", submitted_at: "2026-12-01T00:00:00Z" }]);
  });
  const [row] = await loadRecruitmentRoster(supabase, "synthetic-cycle", false, true);
  assert.match(row.name, /^Applicant [0-9A-F]{6}$/u);
  assert.equal(row.contact, "");
  assert.equal(row.major, "");
  assert.equal(row.status, "GROUP_CASE");
});

test("legacy roster retries a missing headshot column and keeps photo lookups operator-only", async (t) => {
  t.mock.module("server-only", {});
  const { loadRecruitmentRoster } = await import("./recruitment-dashboard-data");
  const fields: string[] = [];
  const supabase = client(async (input) => {
    const selected = new URL(input.toString()).searchParams.get("select") ?? "";
    fields.push(selected);
    if (selected.includes("headshot_storage_path")) {
      return Response.json({ code: "42703", message: "column headshot_storage_path does not exist" }, { status: 400 });
    }
    return Response.json([{
      id: "application", status: "SUBMITTED", submitted_at: "2026-12-01T00:00:00Z", resume_storage_path: null,
      pnms: { name: "Applicant", contact: "fixture@example.test", major: null },
    }]);
  });

  const operator = await loadRecruitmentRoster(supabase, "selected-cycle", true);
  const panel = await loadRecruitmentRoster(supabase, "selected-cycle", false);

  assert.equal(operator[0].hasHeadshot, false);
  assert.deepEqual(operator, panel);
  assert.deepEqual(fields.map((field) => field.includes("headshot_storage_path")), [true, false, false]);
});

test("missing summary RPC falls back to narrow counts while authorization errors surface", async (t) => {
  t.mock.module("server-only", {});
  const { loadRecruitmentSummary } = await import("./recruitment-dashboard-data");
  const now = new Date("2026-12-01T00:00:00Z");
  let fallback = true;
  const supabase = client(async (input, init) => {
    const url = new URL(input.toString());
    switch (url.pathname) {
      case "/rest/v1/rpc/recruitment_dashboard_summary":
        assert.deepEqual(JSON.parse(String(init?.body)), { target_cycle_id: "selected-cycle", upcoming_at: now.toISOString() });
        return fallback
          ? Response.json({ code: "PGRST202", message: "Function missing" }, { status: 404 })
          : Response.json({ code: "42501", message: "forbidden" }, { status: 403 });
      case "/rest/v1/rounds":
        assert.equal(url.searchParams.get("cycle_id"), "eq.selected-cycle");
        assert.equal(url.searchParams.get("submitted.status"), "in.(SUBMITTED,LOCKED)");
        assert.equal(url.searchParams.get("open.status"), "in.(ASSIGNED,IN_PROGRESS)");
        return Response.json([{
          id: "round", name: "Interview", kind: "INTERVIEW", status: "ACTIVE", total: [{ count: 1200 }],
          submitted: [{ count: 480 }], open: [{ count: 480 }],
        }]);
      case "/rest/v1/event_slots":
        assert.equal(url.searchParams.get("event_id"), "eq.next-event");
        return Response.json([{ capacity: 12, slot_rsvps: [{ count: 2 }] }]);
      case "/rest/v1/referrals":
        assert.equal(init?.method, "HEAD");
        return new Response(null, { headers: { "Content-Range": "0-0/1" } });
      default:
        assert.fail(`Unexpected dashboard request ${url.pathname}`);
    }
  });
  const findNextEvent = async () => "next-event";

  assert.deepEqual(await loadRecruitmentSummary(supabase, "selected-cycle", now, findNextEvent), {
    roundProgress: [{ id: "round", name: "Interview", kind: "INTERVIEW", status: "ACTIVE", total: 1200, submitted: 480, open: 480 }],
    nextEventId: "next-event",
    nextEventCapacity: 12,
    nextEventRsvps: 2,
    referralCount: 1,
  });

  fallback = false;
  const neverLookUpEvent = async () => assert.fail("Authorization failure must not trigger a legacy lookup");
  await assert.rejects(loadRecruitmentSummary(supabase, "selected-cycle", now, neverLookUpEvent), { code: "42501" });
});

test("roster rows flag an access request without carrying its text", async (t) => {
  t.mock.module("server-only", {});
  const { loadRecruitmentRoster } = await import("./recruitment-dashboard-data");
  const supabase = client(async () => Response.json([{
    id: "a", status: "SUBMITTED", submitted_at: "2026-12-01T00:00:00Z", resume_storage_path: null, headshot_storage_path: null,
    pnms: { name: "Needs Access", contact: "x@example.test", major: null, accessibility_notes: "private note" },
  }, {
    id: "b", status: "SUBMITTED", submitted_at: "2026-12-01T00:00:00Z", resume_storage_path: null, headshot_storage_path: null,
    pnms: { name: "No Request", contact: "y@example.test", major: null, accessibility_notes: null },
  }]));
  const roster = await loadRecruitmentRoster(supabase, "selected-cycle", true);
  assert.deepEqual(roster.map((row) => row.hasAccessibilityRequest), [true, false]);
  assert.doesNotMatch(JSON.stringify(roster), /private note/);
});

test("evaluation counts page past the row limit, scope to the cycle and tally per applicant", async (t) => {
  t.mock.module("server-only", {});
  const { loadEvaluationCounts } = await import("./recruitment-dashboard-data");
  const rows = Array.from({ length: 1001 }, (_, index) => ({
    id: `${index}`.padStart(4, "0"),
    application_id: index < 1000 ? "busy" : "quiet",
    evaluations: index % 2 === 0 ? [{ status: "SUBMITTED", voided_at: null }] : [],
  }));
  const requests: URLSearchParams[] = [];
  const supabase = client(async (input) => {
    const { searchParams } = new URL(input.toString());
    requests.push(searchParams);
    const cursor = searchParams.get("id")?.slice(3);
    return Response.json(rows.filter((row) => !cursor || row.id > cursor).slice(0, Number(searchParams.get("limit"))));
  });
  const counts = await loadEvaluationCounts(supabase, "selected-cycle");
  assert.equal(requests.length, 2);
  assert.equal(requests[0].get("rounds.cycle_id"), "eq.selected-cycle");
  assert.equal(requests[1].get("id"), "gt.0999");
  assert.deepEqual(counts?.get("busy"), { submitted: 500, total: 1000 });
  assert.deepEqual(counts?.get("quiet"), { submitted: 1, total: 1 });
});

test("a failed evaluation count read degrades to no counts instead of failing the roster", async (t) => {
  t.mock.module("server-only", {});
  t.mock.method(console, "error", () => {});
  const { loadEvaluationCounts } = await import("./recruitment-dashboard-data");
  const supabase = client(async () => Response.json({ code: "42501", message: "forbidden" }, { status: 403 }));
  assert.equal(await loadEvaluationCounts(supabase, "selected-cycle"), null);
});

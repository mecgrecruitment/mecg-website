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

  const applications = await loadRecruitmentRoster(supabase, "selected-cycle", "operator");

  assert.equal(requests.length, 2);
  assert.match(requests[0].get("select") ?? "", /headshot_storage_path/);
  assert.equal(requests[1].get("id"), "gt.0999");
  assert.ok(requests.every((request) => request.get("cycle_id") === "eq.selected-cycle" && request.get("order") === "id.asc"));
  assert.equal(applications.length, 1005);
  assert.equal(new Set(applications.map((application) => application.id)).size, 1005);
  assert.ok(applications.every((application) => application.hasResume && application.hasHeadshot));
  await loadRecruitmentRoster(supabase, "selected-cycle", "navigation");
  assert.doesNotMatch(requests.at(-1)?.get("select") ?? "", /headshot_storage_path/, "photo lookups stay operator-only");
  assert.doesNotMatch(JSON.stringify(applications), /private-resume|private-photo/);
});

test("recruitment summary maps the RPC row and surfaces its errors", async (t) => {
  t.mock.module("server-only", {});
  const { loadRecruitmentSummary } = await import("./recruitment-dashboard-data");
  const now = new Date("2026-12-01T00:00:00Z");
  const round = { id: "round", name: "Interview", kind: "INTERVIEW", status: "ACTIVE", total: 1200, submitted: 480, open: 480 };
  let denied = false;
  const supabase = client(async (input, init) => {
    assert.equal(new URL(input.toString()).pathname, "/rest/v1/rpc/recruitment_dashboard_summary");
    assert.deepEqual(JSON.parse(String(init?.body)), { target_cycle_id: "selected-cycle", upcoming_at: now.toISOString() });
    return denied
      ? Response.json({ code: "42501", message: "forbidden" }, { status: 403 })
      : Response.json({ rounds: [round], next_event_id: "next-event", next_event_capacity: 12, next_event_rsvps: 2, referral_count: 1 });
  });

  assert.deepEqual(await loadRecruitmentSummary(supabase, "selected-cycle", now), {
    roundProgress: [round], nextEventId: "next-event", nextEventCapacity: 12, nextEventRsvps: 2, referralCount: 1,
  });

  denied = true;
  await assert.rejects(loadRecruitmentSummary(supabase, "selected-cycle", now), { code: "42501" });
});

test("synthetic panel roster never selects or forwards identity, resume or photo fields", async (t) => {
  t.mock.module("server-only", {});
  const { loadRecruitmentRoster } = await import("./recruitment-dashboard-data");
  const { applicantCode } = await import("@/lib/applicant-code");
  const supabase = client(async (input) => {
    const { searchParams } = new URL(input.toString());
    assert.equal(searchParams.get("select"), "id,status,submitted_at");
    assert.equal(searchParams.get("cycle_id"), "eq.selected-cycle");
    return Response.json([{
      id: "synthetic-1", status: "FINAL_REVIEW", submitted_at: "2026-12-01T00:00:00Z",
      resume_storage_path: "private-resume", headshot_storage_path: "private-photo",
      pnms: { name: "PRIVATE", contact: "private@example.invalid", major: "PRIVATE" },
    }]);
  });
  assert.deepEqual(await loadRecruitmentRoster(supabase, "selected-cycle", "panel"), [{
    id: "synthetic-1", status: "FINAL_REVIEW", submittedAt: "2026-12-01T00:00:00Z",
    name: applicantCode("synthetic-1"), contact: "", major: "", hasResume: false, hasHeadshot: false,
  }]);
});

test("panel dossiers request the approved projection only, even if the transport returns extra fields", async (t) => {
  t.mock.module("server-only", {});
  const { loadDossierProfile, loadDossierEvaluations } = await import("./applications/[id]/dossier-data");
  const { applicantCode } = await import("@/lib/applicant-code");
  const requested: string[] = [];
  const supabase = client(async (input) => {
    const { searchParams } = new URL(input.toString());
    assert.equal(searchParams.get("cycle_id"), "eq.fall");
    assert.equal(searchParams.get("id"), "eq.one");
    const select = searchParams.get("select") ?? "";
    requested.push(select);
    return Response.json([{
      id: "one", cycle_id: "fall", pnm_id: "person", status: "SUBMITTED", evaluation_assignments: [],
      headshot_storage_path: "PRIVATE", resume_storage_path: "PRIVATE",
      pnms: { name: "PRIVATE", contact: "PRIVATE", phone: "PRIVATE", linkedin_url: "PRIVATE",
        accessibility_notes: "PRIVATE", preferred_name: "PRIVATE", class_year: "JUNIOR", major: "Engineering" },
    }]);
  });
  const profile = await loadDossierProfile(supabase, "fall", "one", "panel");
  assert.equal(profile?.pnms.name, applicantCode("one"));
  assert.equal(profile?.pnms.major, "Engineering");
  assert.doesNotMatch(JSON.stringify(profile), /PRIVATE/);
  await loadDossierEvaluations(supabase, "fall", "one", true);
  assert.equal(requested.length, 2);
  assert.doesNotMatch(requested.join(","), /name|contact|phone|accessibility|linkedin|resume|headshot|profiles/);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

registerHooks({ load(url, context, next) {
  const path = url.split("?")[0];
  if (path.endsWith(".css")) return { format: "module", shortCircuit: true, source: "" };
  if (!path.endsWith(".tsx")) return next(url, context);
  const source = readFileSync(fileURLToPath(path), "utf8");
  if (source.startsWith('"use client"') || path.endsWith("/workspace-nav.tsx")) return {
    format: "module", shortCircuit: true,
    source: "export default function Stub(){return null;} export function AddApplicantForm(){return null;}",
  };
  return { format: "module", shortCircuit: true, source: ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText };
} });

async function renderAsync(page) {
  const stream = await renderToReadableStream(page);
  await stream.allReady;
  // Streaming React inserts boundaries between adjacent text nodes.
  return (await new Response(stream).text()).replaceAll("<!-- -->", "");
}

function setup(t, failure, { hashStage = null, committeeOnly = false, cycleStatus = "IN_PROCESS" } = {}) {
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("next/headers", { namedExports: { headers: async () => new Headers({ host: "localhost:3000" }) } });
  t.mock.module("next/navigation", { namedExports: { redirect: (path) => { throw new Error(`REDIRECT:${path}`); }, notFound: () => { throw new Error("NOT_FOUND"); } } });
  t.mock.module("@/lib/auth", { namedExports: { requireAdmin: async () => ({ id: "operator", name: "Synthetic operator", memberships: [
    { id: "membership", cycleId: "cycle", role: committeeOnly ? "RECRUITMENT_COMMITTEE" : "OWNER", active: true, cycle: { id: "cycle", name: "Synthetic cycle", status: cycleStatus, hash_stage: hashStage } },
  ] }) } });
  t.mock.module("@/lib/authorization", { namedExports: { hasPermission: (_memberships, _cycleId, permission) =>
    !committeeOnly || permission === "RECRUITMENT_OPERATIONS" } });
  t.mock.module("@/lib/workspace-cycle", { namedExports: { selectWorkspaceCycle: async () => "cycle" } });
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const past = new Date(Date.now() - 86_400_000).toISOString();
  const event = { id: "event", name: "Synthetic event", cycle_id: "cycle", status: "PUBLISHED", starts_at: future, checkin_opens_at: future, checkin_closes_at: future, checkins: [{ count: 1 }], member_grading: true };
  const rows = {
    rush_cycles: { id: "cycle", name: "Synthetic cycle", status: cycleStatus, hash_stage: hashStage },
    rounds: [],
    applications: [{ id: "app", pnm_id: "pnm", status: "FINAL_REVIEW", submitted_at: past, resume_storage_path: "resume", pnms: { name: "Synthetic applicant", contact: "synthetic@example.test", major: "Engineering" } }],
    events: [{ ...event, id: "past", name: "Past synthetic event", starts_at: past }, event],
    event_slots: [], evaluation_assignments: [], referrals: [],
    checkins: [{ pnm_id: "pnm", checked_in_at: future, pnms: { name: "Synthetic applicant" } }],
    event_impressions: [], member_checkins: [],
    mutation_receipts: [{
      mutation_key: "message:75d4137a-29f2-4aea-8d9e-677557263cf2", created_at: past,
      result: { cycleId: "cycle", total: 2, accepted: 1, recorded: 2 },
    }],
    messages: [{ id: "message", kind: "EMAIL", recipient: "synthetic@example.test", subject: "Synthetic subject", delivered: true, created_at: past }],
  };
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({ rpc(name, args) {
    assert.equal(name, "recruitment_dashboard_summary");
    assert.equal(args.target_cycle_id, "cycle");
    if (failure === "progress") return { single: async () => ({ data: null, error: { code: "UNAVAILABLE" } }) };
    return { single: async () => ({ data: { rounds: [], next_event_id: "event", next_event_capacity: 12, next_event_rsvps: 2, referral_count: 1 }, error: null }) };
  }, from(table) {
    const result = { data: rows[table] ?? [], count: 1, error: table === failure ? new Error("Synthetic lookup failure") : null };
    const query = {
      select() {return query;}, range() {return query;}, eq(column, value) {
        if (table === "mutation_receipts") assert.equal(value, { actor_id: "operator", operation: "BULK_MESSAGE", "result->>cycleId": "cycle" }[column]);
        return query;
      }, neq() {return query;}, not() {return query;}, order() {return query;}, limit() {return query;},
      single() {return Promise.resolve(result);}, maybeSingle() {return Promise.resolve({ ...result, data: table === "events" ? event : result.data });},
      then: Promise.resolve(result).then.bind(Promise.resolve(result)),
    };
    return query;
  } }) } });
}

test("overview final-review status is not evidence readiness and the next event precedes history", async (t) => {
  setup(t);
  const { default: Page } = await import("./page.tsx?operating=overview");
  const html = renderToStaticMarkup(await Page());
  assert.doesNotMatch(html, /Open Hash room/);
  assert.match(html, /Up for a vote/);
  assert.doesNotMatch(html, /ready for final review|release-ready/i);
  assert.match(html, /filter=FINAL_REVIEW&amp;cycleId=cycle#applicants/);
  assert.match(html, /2\/12 RSVPs/);
  assert.ok(html.indexOf("Synthetic event</a>") < html.indexOf("Past events"));
  const overview = html.indexOf('id="recruitment-distribution"');
  const activity = html.indexOf('id="cycle-activity-title"');
  assert.ok(overview >= 0 && overview < activity && activity < html.indexOf('class="recruitment-main'));
});

for (const committeeOnly of [false, true]) {
  test(`active Hash room shortcut follows room permissions for ${committeeOnly ? "committee" : "facilitators"}`, async (t) => {
    setup(t, undefined, { hashStage: "GROUP_CASE", committeeOnly });
    const { default: Page } = await import(`./page.tsx?operating=hash-${committeeOnly}`);
    const html = renderToStaticMarkup(await Page());
    assert.match(html, /Schedule event/);
    if (committeeOnly) {
      assert.doesNotMatch(html, /Open Hash room|\/admin\/hash\/deliberate/);
    } else {
      assert.match(html, /Group Case Hash is in session/);
      assert.match(html, /\/admin\/hash\/deliberate\?cycleId=cycle/);
      assert.match(html, /Open Hash room/);
    }
  });
}

test("event operating sections precede settings and unavailable observations never become zero", async (t) => {
  setup(t, "event_impressions");
  const { default: Page } = await import("./events/[id]/page.tsx?operating=event");
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ id: "event" }), searchParams: Promise.resolve({}) }));
  assert.match(html, /Observations unavailable/);
  assert.doesNotMatch(html, />0 observations</);
  assert.ok(html.indexOf('id="event-attendance"') < html.indexOf('id="event-settings"'));
  assert.match(html, /<details id="event-settings"/);
  for (const [, target] of html.matchAll(/href="#(event-[^" ]+)"/g)) assert.ok(html.includes(`id="${target}"`));
});

test("message history reports provider acceptance without claiming inbox delivery", async (t) => {
  setup(t);
  const { default: Page } = await import("./messages/page.tsx?operating=history");
  const html = await renderAsync(await Page({ searchParams: Promise.resolve({ view: "history" }) }));
  assert.match(html, /Accepted by provider/);
  assert.match(html, /doesn’t confirm inbox delivery/);
  assert.match(html, /1 of 2 accepted/);
  assert.doesNotMatch(html, />Delivered</);
});

test("failed message history offers recovery rather than an empty send log", async (t) => {
  setup(t, "messages");
  const { default: Page } = await import("./messages/page.tsx?operating=failed-history");
  const html = await renderAsync(await Page({ searchParams: Promise.resolve({ view: "history" }) }));
  assert.match(html, /Message history is unavailable/);
  assert.doesNotMatch(html, /Nothing has been sent/);
});

test("committee can recover their own send without a misleading cycle-wide log", async (t) => {
  setup(t, null, { committeeOnly: true });
  const { default: Page } = await import("./messages/page.tsx?operating=committee-history");
  const html = await renderAsync(await Page({ searchParams: Promise.resolve({ view: "history" }) }));
  assert.match(html, /Your recent sends/);
  assert.match(html, /1 unconfirmed/);
  assert.doesNotMatch(html, /Synthetic subject|synthetic@example.test|Message history|>Delivery</);
});

test("an unavailable event read leaves recruitment usable without asserting an empty schedule", async (t) => {
  setup(t, "events");
  const { default: Page } = await import("./page.tsx?operating=events-failed");
  const html = renderToStaticMarkup(await Page());
  assert.match(html, /Schedule unavailable/);
  assert.match(html, /Up for a vote/);
  assert.doesNotMatch(html, /No upcoming events scheduled/);
});

test("failed progress leaves the agenda visible while withholding unsupported counts", async (t) => {
  setup(t, "progress");
  const { default: Page } = await import("./page.tsx?operating=progress-failed");
  const html = renderToStaticMarkup(await Page());
  assert.match(html, /Progress unavailable/);
  assert.match(html, /Synthetic event/);
  assert.doesNotMatch(html, /0 evaluations open|0\/0 RSVPs/);
});

test("round evidence distinguishes partial forms, a zero score and divergent ratings", async () => {
  const { default: RoundSummary } = await import("./applications/[id]/round-summary.tsx");
  const { aggregateRound } = await import("../../lib/evaluation.js");
  const render = (scores, options = {}) => renderToStaticMarkup(RoundSummary({
    name: "Synthetic interview",
    aggregate: aggregateRound(scores.map(score => ({ valid: score !== null, score }))),
    locked: 0, records: scores.length, hasRubric: true, children: "Sample notes", ...options,
  }));

  assert.match(render([]), /0 qualifying reviews/);
  assert.doesNotMatch(render([]), /Ratings and notes|Sample notes|\/ 100/);
  const partial = render([null, 65]);
  assert.match(partial, /Pending/);
  assert.match(partial, /1 qualifying review · 0 locked/);
  assert.match(partial, /Ratings and notes \(2\)/);
  assert.doesNotMatch(partial, /Score gap|\/ 100/);
  const zero = render([0, 0], { locked: 1 });
  assert.match(zero, /0\.0<span> \/ 100/);
  assert.match(zero, /2 qualifying reviews · 1 locked/);
  assert.doesNotMatch(zero, /Review the ratings|Pending/);
  const review = render([25, 75]);
  assert.match(review, /Review the ratings · Score gap of 50\.0 points/);
  const unavailable = render([null], { hasRubric: false });
  assert.match(unavailable, /Rubric unavailable/);
  assert.doesNotMatch(unavailable, /qualifying reviews|Pending|\/ 100/);
  assert.match(unavailable, /Sample notes/);
});

test("cycle reports separate assignments and people, keeping withheld figures out of the rendered page", async () => {
  const { default: CycleReport } = await import("./settings/recruitment-analytics-panel.tsx");
  const analytics = {
    available: true, minimumCohort: 5, advisoryOnly: true,
    funnel: [{ key: "started", label: "Started", count: 11 }, { key: "submitted", label: "Submitted", count: 9 }],
    rounds: [
      { roundName: "Interview", assigned: 18, completed: 15, applicantCount: 9, completionRate: 83.3 },
      { roundName: "Reserve", assigned: 0, completed: 0, applicantCount: 0, completionRate: null },
    ],
    workload: { suppressed: true, evaluatorCount: 4, medianAssignments: 27, buckets: [{ label: "Private bucket", evaluatorCount: 4 }] },
    evaluatorSignals: { suppressed: false, evaluatorCount: 2, medianAbsoluteDrift: 2.87 },
    criteria: [
      { criterionName: "Teamwork", roundName: "Interview", average: 4.2, spread: 0.72, ratingCount: 15, suppressed: false },
      { criterionName: "Small sample", roundName: "Interview", average: 1.88, spread: 1.12, ratingCount: 4, suppressed: true },
    ],
  };
  const html = renderToStaticMarkup(CycleReport({ analytics }));
  assert.match(html, /15 of 18 assignments complete · 9 applicants/);
  assert.match(html, /83\.3%/);
  assert.match(html, /No assignments/);
  assert.doesNotMatch(html, /0 of 0|NaN|undefined|Private bucket|27\.0|2\.87|1\.88|1\.12/);
  assert.match(html, /Too few ratings/);
  assert.match(html, /4\.20/);
  assert.equal([...html.matchAll(/<meter[^>]+max="11"/g)].length, 2);
  assert.equal([...html.matchAll(/<progress/g)].length, 1);
  assert.doesNotMatch(renderToStaticMarkup(CycleReport({ analytics: { ...analytics, available: false } })), /Teamwork|83\.3%|<meter/);
  assert.match(renderToStaticMarkup(CycleReport({ analytics: null })), /Couldn’t load analytics/);
});

for (const [cycleStatus, committeeOnly, allowed] of [
  ["IN_PROCESS", false, false], ["CLOSED", true, false], ["CLOSED", false, true], ["ARCHIVED", false, true],
]) {
  test(`cycle report link on ${cycleStatus} follows the selected cycle and management access (committee only ${committeeOnly})`, async (t) => {
    setup(t, undefined, { cycleStatus, committeeOnly });
    const { default: Page } = await import(`./page.tsx?operating=report-${cycleStatus}-${committeeOnly}`);
    const html = renderToStaticMarkup(await Page());
    assert.equal(html.includes('href="/admin/settings?cycleId=cycle#cycle-report"'), allowed);
  });
}

test("the synthetic closed cycle uses reviewer and assignment denominators independently", async () => {
  const { default: CycleReport } = await import("./settings/recruitment-analytics-panel.tsx");
  const { parseRecruitmentAnalytics } = await import("./settings/recruitment-analytics.ts");
  const { syntheticCycleReport } = await import("../../../scripts/workspace-preview/synthetic-legibility.mjs");
  const analytics = parseRecruitmentAnalytics(syntheticCycleReport);
  assert.ok(analytics?.available);
  const html = renderToStaticMarkup(CycleReport({ analytics }));
  assert.match(html, /200 of 208 assignments complete · 104 applicants/);
  assert.match(html, /96\.2%/);
  assert.match(html, /6 of 28/);
  assert.equal([...html.matchAll(/<meter[^>]+max="32"/g)].length, 4);
  assert.equal([...html.matchAll(/<meter[^>]+max="128"/g)].length, 6);
  assert.doesNotMatch(html, /undefined|NaN/);
});

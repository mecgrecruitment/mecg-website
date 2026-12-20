import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { applications, groupAssignments, speedAssignments } from "./coverage-fixture";

type LoadResult = { format: string; shortCircuit?: boolean; source?: string };
type LoadHook = (url: string, context: unknown, next: (url: string, context: unknown) => LoadResult) => LoadResult;
const { registerHooks } = nodeModule as unknown as { registerHooks: (hooks: { load: LoadHook }) => void };
registerHooks({ load(url, context, next) {
  const path = url.split("?")[0]!;
  if (path.endsWith(".css")) return { format: "module", shortCircuit: true, source: "" };
  if (!path.endsWith(".tsx")) return next(url, context);
  if (path.endsWith("/workspace-refresh.tsx") || path.endsWith("/workspace-nav.tsx") || path.endsWith("/logout-button.tsx")) return { format: "module", shortCircuit: true, source: "export default function Stub() {return null;}" };
  return { format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(fileURLToPath(path), "utf8"), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText };
} });

type EventFixture = {
  id: string;
  name: string;
  starts_at: string;
  ends_at?: string;
  status: string;
  location?: string;
  event_slots: { capacity: number; slot_rsvps: { id: string }[] }[];
};

function setup(t: test.TestContext, options: { failure?: string; emptyAssignments?: boolean; events?: EventFixture[]; canExport?: boolean } = {}) {
  const selections: string[] = [];
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("next/headers", { namedExports: { headers: async () => new Headers() } });
  t.mock.module("next/navigation", { namedExports: { redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); }, notFound: () => { throw new Error("NOT_FOUND"); } } });
  t.mock.module("@/lib/auth", { namedExports: { requireAdmin: async () => ({ name: "Synthetic operator", memberships: [] }) } });
  t.mock.module("@/lib/authorization", { namedExports: { hasPermission: (_memberships: unknown, _cycle: string, permission: string) => permission !== "EXPORT" || options.canExport !== false } });
  t.mock.module("@/lib/cycles", { namedExports: { selectAuthorizedCycleId: () => "cycle" } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({ from(table: string) {
    const rounds = [{ id: "group", kind: "GROUP_CASE", name: "Group Case round", status: "ACTIVE", weight: 40 }, { id: "speed", kind: "SPEED_DATING", name: "Speed Dating round", status: "ACTIVE", weight: 30 }, { id: "screen", kind: "APPLICATION_SCREEN", name: "Application screening", status: "ACTIVE", weight: 30 }];
    const assignments = [...groupAssignments.map((row, i) => ({ ...row, id: `group-${i}`, round_id: "group" })), ...speedAssignments.map((row, i) => ({ ...row, id: `speed-${i}`, round_id: "speed" }))];
    const data = table === "rush_cycles" ? { id: "cycle", name: "Synthetic cycle", status: "IN_PROCESS" } : table === "rounds" ? rounds : table === "applications" ? applications : table === "evaluation_assignments" ? (options.emptyAssignments ? [] : assignments) : options.events ?? [];
    const result = { data, error: table === options.failure ? new Error("Staffing service unavailable") : null };
    const query = { select(fields: string) { selections.push(fields); return query; }, eq() {return query;}, neq() {return query;}, limit() {return query;}, order() {return query;}, single() {return Promise.resolve(result);}, then: Promise.resolve(result).then.bind(Promise.resolve(result)) };
    return query;
  } }) } });
  return selections;
}

async function markup(caseName: string) {
  const { default: Page } = await import(`./page.tsx?case=${caseName}`) as typeof import("./page");
  return renderToStaticMarkup(await Page());
}

test("actual rounds overview separates round-specific staffing from evidence validity", async (t) => {
  const selections = setup(t);
  const html = await markup("mixed-stage-staffing");
  const group = html.slice(html.indexOf('href="/admin/rounds/group?cycleId=cycle"'), html.indexOf('href="/admin/rounds/speed?cycleId=cycle"'));
  const speed = html.slice(html.indexOf('href="/admin/rounds/speed?cycleId=cycle"'), html.indexOf('href="/admin/screening?cycleId=cycle"'));
  assert.match(group, />1<\/span> applicant needs evaluator assignments/);
  assert.match(group, /2 of 3<\/span> have 2\+ assigned/);
  assert.match(group, /Submitted forms/);
  assert.match(group, /3 of 4<\/span> submitted/);
  assert.match(speed, />2<\/span> applicants need evaluator assignments/);
  assert.match(speed, /2 of 4<\/span> have 2\+ assigned/);
  assert.match(speed, /2 of 5<\/span> submitted/);
  assert.equal(html.match(/Forms may include partial observations/g)?.length, 1);
  assert.match(html, /aria-describedby="round-forms-note"/);
  assert.match(html, /id="round-forms-note"[^>]*>Forms may include partial observations/);
  assert.doesNotMatch(html, /valid evidence ready/i);
  assert.ok(selections.every((fields) => !fields.includes("scores") && !fields.includes("evaluations(")), "overview does not acquire scoring/evaluation evidence access");
});

test("application screening uses its own workspace rather than unrelated interview assignment counts", async (t) => {
  setup(t);
  const html = await markup("screening-workspace");
  const screen = html.slice(html.indexOf('href="/admin/screening?cycleId=cycle"'), html.indexOf("Recruitment events"));
  assert.match(screen, /Go to application review/);
  assert.doesNotMatch(screen, /have 2\+ assigned|Submitted forms/);
});

test("zero assigned forms and no upcoming events have explicit empty states", async (t) => {
  setup(t, { emptyAssignments: true, canExport: false });
  const html = await markup("empty-assignments-and-events");
  assert.match(html, /No forms assigned/);
  assert.match(html, /No upcoming events/);
  assert.match(html, /href="\/admin\/events\/new\?cycleId=cycle"/);
  assert.doesNotMatch(html, /Export attendance/);
});

test("agenda shows live and upcoming events before recent history, with booking counts", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-17T15:00:00Z") });
  setup(t, { events: [
    { id: "old", name: "Oldest event", starts_at: "2026-12-15T15:00:00Z", status: "PUBLISHED", event_slots: [] },
    { id: "recent", name: "Recent event", starts_at: "2026-12-17T13:00:00Z", ends_at: "2026-12-17T14:00:00Z", status: "PUBLISHED", event_slots: [] },
    { id: "live", name: "Live event", starts_at: "2026-12-17T14:30:00Z", ends_at: "2026-12-17T15:30:00Z", status: "PUBLISHED", event_slots: [] },
    { id: "cancelled", name: "Cancelled event", starts_at: "2026-12-17T16:00:00Z", status: "CANCELLED", event_slots: [] },
    { id: "next", name: "Next event", starts_at: "2026-12-17T17:00:00Z", status: "PUBLISHED", location: "Case Room", event_slots: [{ capacity: 8, slot_rsvps: [{ id: "rsvp" }] }] },
    { id: "later", name: "Later event", starts_at: "2026-12-18T15:00:00Z", status: "PUBLISHED", event_slots: [] },
  ] });
  const html = await markup("event-agenda");
  const order = ["In progress", "Live event", "Upcoming events", "Next event", "Later event", "Past events", "Recent event", "Oldest event", "Closed or cancelled events", "Cancelled event"].map((label) => html.indexOf(label));
  assert.ok(order.every((index, position) => index >= 0 && (position === 0 || index > order[position - 1]!)), JSON.stringify(order));
  assert.match(html, /Case Room · <span[^>]*>1 of 8 booked/);
  assert.match(html, /href="\/admin\/events\/next\?cycleId=cycle"/);
  assert.match(html, /href="\/api\/admin\/export\?cycleId=cycle"/);
});

test("failed assignment data does not render a false zero-coverage overview", async (t) => {
  setup(t, { failure: "evaluation_assignments" });
  const html = await markup("staffing-failure");
  assert.match(html, /Staffing counts are unavailable/);
  assert.match(html, /Recruitment events/);
  assert.doesNotMatch(html, /have 2\+ assigned|No forms assigned|applicants need evaluator assignments/);
});

test("event errors do not hide round links or become an empty schedule", async (t) => {
  setup(t, { failure: "events" });
  const html = await markup("events-failure");
  assert.match(html, /Couldn’t load the event schedule/);
  assert.match(html, /Group Case round/);
  assert.doesNotMatch(html, /No upcoming events/);
});

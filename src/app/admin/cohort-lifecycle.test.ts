import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { workspaceCycleFixture } from "@/lib/workspace-cycle-fixture";

type LoadResult = { format: string; shortCircuit?: boolean; source?: string };
type LoadHook = (url: string, context: unknown, next: (url: string, context: unknown) => LoadResult) => LoadResult;
const { registerHooks } = nodeModule as unknown as { registerHooks: (hooks: { load: LoadHook }) => void };
registerHooks({ load(url, context, next) {
  const path = url.split("?")[0]!;
  if (path.endsWith(".css")) return { format: "module", shortCircuit: true, source: "" };
  if (!path.endsWith(".tsx")) return next(url, context);
  const source = readFileSync(fileURLToPath(path), "utf8");
  if (source.startsWith('"use client"') || path.endsWith("/workspace-nav.tsx")) return { format: "module", shortCircuit: true, source: "export default function Stub() {return null;} export function AddApplicantForm() {return null;} export function CloneCycleForm(){return null;} export function CycleControls(){return null;} export function AssignmentControls(){return null;} export function RoundControls(){return null;} export function CaseGroupAssignmentForm(){return null;} export function AdvanceRoundForm(){return null;} export function CreateCaseGroupForm(){return null;}" };
  return { format: "module", shortCircuit: true, source: ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText };
} });

let requestSelection: string[] = [];
type Filter = { table: string; key: string; value: unknown };
function setup(t: test.TestContext, selection: string[] = [], options: { roundCycle?: string; roundKind?: string; oldCycleRole?: "PANEL"; memberOnlyDraft?: boolean } = {}) {
  requestSelection = selection;
  const filters: Filter[] = [];
  const reads: { table: string; fields: string }[] = [];
  const rpcCalls: { name: string; args: unknown }[] = [];
  // Everything asked for before the previous answers arrive shares one wait, so
  // waits[n] lists the calls made during the nth sequential database wait.
  const waits: string[][] = [];
  let pending: (() => void)[] = [];
  const answer = <T,>(name: string, value: T) => new Promise<T>((resolve) => {
    if (!pending.length) {
      waits.push([]);
      setImmediate(() => { const ready = pending; pending = []; for (const release of ready) release(); });
    }
    waits.at(-1)!.push(name);
    pending.push(() => resolve(value));
  });
  const user = options.oldCycleRole ? { ...workspaceCycleFixture, memberships: workspaceCycleFixture.memberships.map((membership) => membership.cycleId === "old-cycle" ? { ...membership, role: options.oldCycleRole! } : membership) } : options.memberOnlyDraft ? { ...workspaceCycleFixture, memberships: workspaceCycleFixture.memberships.map((membership) => membership.cycleId === "draft-cycle" ? { ...membership, role: "MEMBER" as const } : membership) } : workspaceCycleFixture;
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("next/headers", { namedExports: { headers: async () => new Headers({ "x-mecg-workspace-cycle": JSON.stringify(requestSelection) }) } });
  t.mock.module("next/navigation", { namedExports: { notFound: () => { throw new Error("NOT_FOUND"); }, redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); } } });
  t.mock.module("@/lib/auth", { namedExports: { requireAdmin: async () => user, requireMember: async () => user } });
  const client = { from(table: string) {
    let fields = ""; const conditions = new Map<string, unknown>();
    const result = () => {
      const cycleId = conditions.get("id");
      const cycle = user.memberships.find((membership) => membership.cycleId === cycleId)?.cycle;
      const oldRound = { id: "old-round", name: "Previous cohort round", cycle_id: options.roundCycle ?? "old-cycle", status: "FROZEN", kind: options.roundKind ?? "GROUP_CASE", weight: 40 };
      const data = table === "rush_cycles" ? cycle ?? [] : table === "rounds" && conditions.has("id") ? oldRound : [];
      return { data, count: table === "rush_cycles" ? 3 : 0, error: null };
    };
    const query = {
      select(value: string) { fields = value; reads.push({ table, fields }); return query; },
      eq(key: string, value: unknown) { conditions.set(key, value); filters.push({ table, key, value }); return query; },
      neq() {return query;}, not() {return query;}, order() {return query;}, limit() {return query;},
      single: () => answer(table, result()), maybeSingle: () => answer(table, result()),
      get then() { const promise = answer(table, result()); return promise.then.bind(promise); },
    };
    return query;
  }, rpc(name: string, args: unknown) {
    rpcCalls.push({ name, args });
    if (name === "cycle_settings_snapshot") {
      const cycleId = (args as { target_cycle_id: string }).target_cycle_id;
      const cycle = user.memberships.find((membership) => membership.cycleId === cycleId)?.cycle;
      return Promise.resolve({ data: { cycleId, status: cycle?.status, opensAt: null, closesAt: null, questions: [],
        phaseRevision: "a".repeat(64), windowRevision: "b".repeat(64), questionsRevision: "c".repeat(64) }, error: null });
    }
    if (name === "recruitment_dashboard_summary") {
      return { single: async () => ({
        data: { rounds: [], next_event_id: null, next_event_capacity: 0, next_event_rsvps: 0, referral_count: 0 },
        error: null,
      }) };
    }
    return answer(name, { data: [], error: null });
  } };
  // The real module is cached with the first test's client, so record its calls here instead.
  const preloads: string[] = [];
  t.mock.module("@/lib/workspace-nav-preload", { namedExports: { preloadWorkspaceNav: (cycleId: string) => {
    preloads.push(cycleId);
    void answer("workspace navigation", null);
  } } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => client } });
  t.mock.module("@/lib/screening-rpc", { namedExports: { screeningRpc: async (_client: unknown, name: string, args: unknown) => {
    rpcCalls.push({ name, args });
    return answer(name, { data: name === "recruitment_analytics" ? { available: false, minimumCohort: 5 } : name === "group_case_results" ? { roundId: "old-round", roundName: "Previous cohort round", roundStatus: "FROZEN", criteria: [], applicants: [], graders: [], summary: { applicants: 0, graded: 0, graders: 0, evaluations: 0, saved: 0, savedEvaluations: 0 } } : [], error: null });
  } } });
  return { filters, reads, rpcCalls, preloads, waits };
}

async function pageMarkup(path: string, key: string) {
  const { default: Page } = await import(`${path}?case=${key}`) as { default: () => Promise<React.ReactElement> };
  return renderToStaticMarkup(await Page());
}

test("actual settings page edits the explicit next draft rather than the higher-priority current cohort", async (t) => {
  const { filters, rpcCalls } = setup(t, ["draft-cycle"]);
  const html = await pageMarkup("./settings/page.tsx", "draft-settings");
  assert.match(html, /Next cohort draft/);
  assert.doesNotMatch(html, /Couldn’t verify the saved settings/);
  assert.ok(filters.some((filter) => filter.table === "rush_cycles" && filter.key === "id" && filter.value === "draft-cycle"));
  assert.ok(rpcCalls.some((call) => call.name === "cycle_settings_snapshot" && JSON.stringify(call.args).includes("draft-cycle")));
  assert.ok(!filters.some((filter) => filter.value === "live-cycle"));
});

test("dashboard and interview overview retain an explicitly selected authorized older cohort", async (t) => {
  const { filters, rpcCalls } = setup(t, ["old-cycle"]);
  const dashboard = await pageMarkup("./page.tsx", "old-dashboard");
  assert.match(dashboard, /Previous cohort/);
  const summary = rpcCalls.find((call) => call.name === "recruitment_dashboard_summary");
  assert.equal((summary?.args as { target_cycle_id?: string } | undefined)?.target_cycle_id, "old-cycle");
  const overview = await pageMarkup("./rounds/page.tsx", "old-overview");
  assert.match(overview, /Previous cohort/);
  assert.match(overview, /\/admin\/events\/new\?cycleId=old-cycle/);
  assert.ok(filters.filter((filter) => filter.key === "cycle_id" || filter.key === "rounds.cycle_id").every((filter) => filter.value === "old-cycle"));
});

test("an explicit older round derives its own authorized context despite a different selected default", async (t) => {
  const { filters } = setup(t, ["live-cycle"]);
  const specifier = "./round-board.tsx?case=old-authorized-round";
  const { default: RoundBoard } = await import(specifier) as typeof import("./round-board");
  const html = renderToStaticMarkup(await RoundBoard({ roundId: "old-round" }));
  assert.match(html, /Previous cohort/);
  assert.match(html, /Previous cohort round/);
  const sectionNav = html.slice(html.indexOf('aria-label="Round sections"'), html.indexOf("</nav>", html.indexOf('aria-label="Round sections"')));
  assert.doesNotMatch(sectionNav, /<section|<details|<table/);
  assert.ok(html.indexOf('id="round-overview"') < html.indexOf('id="round-evidence"'));
  for (const [, target] of sectionNav.matchAll(/href="#([^" ]+)"/g)) assert.ok(html.includes(`id="${target}"`), `section link ${target} has a target`);
  assert.match(html, /\/admin\/rounds\?cycleId=old-cycle/);
  assert.ok(filters.some((filter) => filter.key === "id" && filter.value === "old-round"));
  assert.ok(filters.some((filter) => filter.table === "rush_cycles" && filter.value === "old-cycle"));
  assert.ok(!filters.some((filter) => filter.table === "rush_cycles" && filter.value === "live-cycle"));
});

test("a foreign round cannot turn a valid default membership into access", async (t) => {
  const { reads, rpcCalls, preloads } = setup(t, [], { roundCycle: "foreign-cycle" });
  const specifier = "./round-board.tsx?case=foreign-round";
  const { default: RoundBoard } = await import(specifier) as typeof import("./round-board");
  await assert.rejects(RoundBoard({ roundId: "foreign-round" }), /NOT_FOUND/);
  // One read, of the round row alone: no applicant, evaluator or assignment fields, and no navigation preload.
  assert.deepEqual(reads, [{ table: "rounds", fields: "id,cycle_id,name,status,kind,weight" }]);
  assert.deepEqual(rpcCalls, []);
  assert.deepEqual(preloads, []);
});

test("an authorized round board needs two database waits after sign-in, with navigation inside the second", async (t) => {
  const { reads, preloads, waits } = setup(t);
  const specifier = "./round-board.tsx?case=round-waits";
  const { default: RoundBoard } = await import(specifier) as typeof import("./round-board");
  await RoundBoard({ roundId: "old-round" });
  assert.deepEqual(preloads, ["old-cycle"]);
  assert.equal(waits.length, 2);
  assert.deepEqual(waits[0], ["rounds"]);
  assert.deepEqual(waits[1]!.toSorted(), ["applications", "case_group_members", "case_groups", "cycle_rubrics",
    "evaluation_assignments", "group_case_results", "memberships", "rush_cycles", "workspace navigation"]);
  assert.ok(reads.filter((read) => read.table === "rounds").every((read) => !read.fields.includes("evaluation_assignments")));
});

test("a panel viewer without recruitment operations never requests assignments", async (t) => {
  const { reads } = setup(t, [], { oldCycleRole: "PANEL" });
  const specifier = "./round-board.tsx?case=round-panel";
  const { default: RoundBoard } = await import(specifier) as typeof import("./round-board");
  await RoundBoard({ roundId: "old-round" });
  assert.ok(reads.some((read) => read.table === "applications"));
  assert.ok(reads.every((read) => !`${read.table} ${read.fields}`.includes("evaluation_assignments")));
});

test("an application screening round redirects before any other read", async (t) => {
  const { reads, rpcCalls } = setup(t, [], { roundKind: "APPLICATION_SCREEN" });
  const specifier = "./round-board.tsx?case=round-screening";
  const { default: RoundBoard } = await import(specifier) as typeof import("./round-board");
  await assert.rejects(RoundBoard({ roundId: "old-round" }), /REDIRECT:\/admin\/screening\?cycleId=old-cycle/);
  assert.deepEqual(reads.map((read) => read.table), ["rounds"]);
  assert.deepEqual(rpcCalls, []);
});

test("explicit unauthorized cohort and insufficient selected-cohort capabilities never fall back", async (t) => {
  const { reads } = setup(t, ["draft-cycle"], { memberOnlyDraft: true });
  await assert.rejects(pageMarkup("./settings/page.tsx", "draft-no-manage"), /NOT_FOUND/);
  assert.deepEqual(reads, []);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

type LoadResult = { format: string; shortCircuit?: boolean; source?: string };
const registerHooks: unknown = Reflect.get(nodeModule, "registerHooks");
if (typeof registerHooks !== "function") throw new Error("Node JSX test loading is unavailable");
registerHooks({ load(url: string, context: unknown, nextLoad: (url: string, context: unknown) => LoadResult) {
  const { pathname } = new URL(url);
  if (pathname.endsWith(".css")) return { format: "module", shortCircuit: true, source: "" };
  if (!pathname.endsWith(".tsx")) return nextLoad(url, context);
  return { format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText };
} });

const appId = "42000000-0000-4000-8000-000000000001";
const blindSelect = "id,actor_id,action,created_at";
const namedSelect = `${blindSelect},actor:profiles!audit_events_actor_id_fkey(display_name)`;
const at = "2026-12-01T12:00:00Z";
type Call = { name: string; select?: string; filters: unknown[][] };

function setup(t: TestContext, { role = "OWNER", decisions = true } = {}) {
  // Each wave is a group of calls that start before any earlier call has answered.
  const waves: Call[][] = [];
  let waiting = 0;
  const request = (call: Call, data: unknown) => {
    if (waiting === 0) waves.push([]);
    waiting += 1;
    waves.at(-1)!.push(call);
    return new Promise((resolve) => setTimeout(() => { waiting -= 1; resolve({ data, error: null }); }, 5));
  };
  const auditRows = (resource: unknown) => resource === "Decision"
    ? [{ id: 4, actor_id: "approver", action: "DECISION_APPROVED", created_at: at, actor: { display_name: "Synthetic Approver" } }]
    : [
      { id: 1, actor_id: "reviewer", action: "STATUS_CHANGED", created_at: at, actor: { display_name: "Synthetic Reviewer" } },
      { id: 2, actor_id: "hidden", action: "STATUS_CHANGED", created_at: at, actor: null },
      { id: 3, actor_id: null, action: "APPLICATION_SUBMITTED", created_at: at, actor: null },
    ];
  const dataFor = (call: Call) => {
    if (call.name === "applications") return { id: appId, cycle_id: "cycle", offer_response: null, offer_responded_at: null, offer_expires_at: null };
    if (call.name === "decisions") return decisions ? [{ id: "decision", application_id: appId, outcome: "ACCEPT", status: "DRAFT", reason: "Synthetic reason", communication_preview: null, decision_approvals: [] }] : [];
    if (call.name === "audit_events") return auditRows(call.filters.find(([, key]) => key === "resource")?.[2]);
    return call.name === "conflict_declarations" ? null : [];
  };
  const from = (name: string) => {
    const call: Call = { name, filters: [] };
    const query = {
      select(fields: string) { call.select = fields; return query; },
      eq(...args: unknown[]) { call.filters.push(["eq", ...args]); return query; },
      in(...args: unknown[]) { call.filters.push(["in", ...args]); return query; },
      neq() { return query; }, order() { return query; }, single() { return query; }, maybeSingle() { return query; },
      then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) { return request(call, dataFor(call)).then(resolve, reject); },
    };
    return query;
  };
  const person = { name: "Synthetic Applicant", contact: "synthetic@example.test", preferred_name: null, phone: null, class_year: null, major: null, linkedin_url: null, accessibility_notes: null };
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("next/navigation", { namedExports: {
    notFound: () => { throw new Error("NOT_FOUND"); }, redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); },
    useRouter: () => ({ refresh() {}, push() {}, replace() {} }), usePathname: () => "/admin", useSearchParams: () => new URLSearchParams(),
  } });
  t.mock.module("@/components/workspace-nav", { defaultExport: () => null });
  t.mock.module("@/lib/workspace-nav-preload", { namedExports: { preloadWorkspaceNav: () => {} } });
  t.mock.module("@/lib/auth", { namedExports: { requireAdmin: async () => ({ id: "viewer", memberships: [{ cycleId: "cycle", active: true, role }] }) } });
  t.mock.module(new URL("./dossier-data.ts", import.meta.url).href, { namedExports: {
    loadDossierProfile: () => request({ name: "profile", filters: [] }, null).then(() => ({ id: appId, status: "SUBMITTED", cycle_id: "cycle", pnm_id: "pnm", resume_storage_path: null, headshot_storage_path: null, pnms: person })),
    loadDossierEvaluations: () => request({ name: "evaluations", filters: [] }, { id: appId, evaluation_assignments: [] }),
  } });
  t.mock.module(new URL("../../recruitment-dashboard-data.ts", import.meta.url).href, { namedExports: {
    loadRecruitmentRoster: () => request({ name: "roster", filters: [] }, null).then(() => []),
  } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    from, rpc: (name: string) => request({ name, filters: [] }, []),
  }) } });
  return waves;
}

async function render(caseName: string) {
  const { default: Page } = await import(`./page.tsx?case=${caseName}`) as typeof import("./page");
  return renderToStaticMarkup(await Page({ params: Promise.resolve({ id: appId }), searchParams: Promise.resolve({}) }));
}
const auditCalls = (waves: Call[][]) => waves.flat().filter((call) => call.name === "audit_events");

for (const decisions of [true, false]) {
  test(`activity names need no read of their own ${decisions ? "with" : "without"} a decision`, async (t) => {
    const waves = setup(t, { decisions });
    const html = await render(`names-${decisions}`);
    // The signed-in user check comes before these and is mocked.
    assert.equal(waves.length, decisions ? 4 : 3);
    assert.equal(waves.flat().some((call) => call.name === "profiles"), false);
    assert.deepEqual(auditCalls(waves).map((call) => call.select), decisions ? [namedSelect, namedSelect] : [namedSelect]);
    assert.deepEqual(auditCalls(waves)[0].filters, [["eq", "resource", "Application"], ["in", "resource_id", [appId]]]);
    if (decisions) assert.deepEqual(auditCalls(waves)[1].filters, [["eq", "resource", "Decision"], ["in", "resource_id", ["decision"]]]);
    assert.match(html, />Synthetic Reviewer</);
    assert.equal(html.includes(">Synthetic Approver<"), decisions);
    assert.match(html, />Unknown board member</);
    assert.match(html, />System</);
  });
}

test("the blind panel view never requests or shows activity names", async (t) => {
  const waves = setup(t, { role: "PANEL" });
  const html = await render("panel");
  assert.deepEqual(auditCalls(waves).map((call) => call.select), [blindSelect, blindSelect]);
  assert.equal(waves.flat().some((call) => call.name === "profiles"), false);
  assert.match(html, />Staff</);
  assert.match(html, />System</);
  assert.doesNotMatch(html, /Synthetic (Reviewer|Approver)|Unknown board member/);
});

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

type DocumentRow = { application_id: string; status: string; object_path: string; original_filename: string; verified_size: number; page_count: number; ready_at: string };
const attached = (object_path: string, original_filename: string): DocumentRow => ({ application_id: appId, status: "ATTACHED", object_path, original_filename, verified_size: 2048, page_count: 1, ready_at: at });

function setup(t: TestContext, { role = "OWNER", decisions = true, conflict = false, profileStatus = "SUBMITTED", resumePath = null, documents = [], failing = null }: {
  role?: string; decisions?: boolean; conflict?: boolean; profileStatus?: string; resumePath?: string | null; documents?: DocumentRow[]; failing?: string | null;
} = {}) {
  // Each wave is a group of calls that start before any earlier call has answered.
  const waves: Call[][] = [];
  let waiting = 0;
  const request = (call: Call, data: unknown) => {
    if (waiting === 0) waves.push([]);
    waiting += 1;
    waves.at(-1)!.push(call);
    return new Promise((resolve) => setTimeout(() => { waiting -= 1; resolve(call.name === failing ? { data: null, error: { code: "XX000" } } : { data, error: null }); }, 5));
  };
  const auditRows = (resource: unknown) => resource === "Decision"
    ? [{ id: 4, actor_id: "approver", action: "DECISION_APPROVED", created_at: at, actor: { display_name: "Synthetic Approver" } }]
    : [
      { id: 1, actor_id: "reviewer", action: "STATUS_CHANGED", created_at: at, actor: { display_name: "Synthetic Reviewer" } },
      { id: 2, actor_id: "hidden", action: "STATUS_CHANGED", created_at: at, actor: null },
      { id: 3, actor_id: null, action: "APPLICATION_SUBMITTED", created_at: at, actor: null },
    ];
  const dataFor = (call: Call) => {
    if (call.name === "applications") return { id: appId, cycle_id: "cycle", pnm_id: "pnm", offer_response: null, offer_responded_at: null, offer_expires_at: null };
    if (call.name === "decisions") return decisions ? [{ id: "decision", application_id: appId, outcome: "ACCEPT", status: "DRAFT", reason: "Synthetic reason", communication_preview: null, decision_approvals: [] }] : [];
    if (call.name === "audit_events") return auditRows(call.filters.find(([, key]) => key === "resource")?.[2]);
    // Documents honour their equality filters, so a dropped filter shows up in the page.
    if (call.name === "application_documents") return documents.filter((row) => call.filters.every(([, key, value]) => Reflect.get(row, String(key)) === value));
    if (call.name === "conflict_declarations") return conflict ? { id: "conflict" } : null;
    return [];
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
    loadDossierProfile: () => request({ name: "profile", filters: [] }, null).then(() => ({ id: appId, status: profileStatus, cycle_id: "cycle", pnm_id: "pnm", resume_storage_path: resumePath, headshot_storage_path: null, pnms: person })),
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
    assert.equal(waves.length, decisions ? 3 : 2);
    assert.deepEqual(waves[0].map((call) => call.name), ["applications", "conflict_declarations"]);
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

test("the current resume is picked from several attached rows", async (t) => {
  const waves = setup(t, { resumePath: "current.pdf", documents: [
    attached("older.pdf", "Synthetic older.pdf"), attached("current.pdf", "Synthetic current.pdf"),
    { ...attached("current.pdf", "Synthetic replaced.pdf"), status: "REPLACED" },
    { ...attached("current.pdf", "Synthetic stranger.pdf"), application_id: "someone-else" },
  ] });
  const html = await render("two-documents");
  assert.match(html, />Synthetic current\.pdf</);
  assert.doesNotMatch(html, /Synthetic (older|replaced|stranger)\.pdf/);
  // The request cannot wait for the profile's path, so it reads the path and matches it in code.
  const request = waves[1].find((call) => call.name === "application_documents");
  assert.ok(request, "the document read belongs to the main batch");
  assert.match(request.select ?? "", /\bobject_path\b/);
  assert.deepEqual(request.filters, [["eq", "application_id", appId], ["eq", "status", "ATTACHED"]]);
});

test("an attached row for another path is not shown as the resume", async (t) => {
  const waves = setup(t, { resumePath: "current.pdf", documents: [attached("older.pdf", "Synthetic older.pdf")] });
  const html = await render("path-mismatch");
  assert.ok(waves[1].some((call) => call.name === "application_documents"));
  assert.match(html, /The resume record is unavailable/);
  assert.doesNotMatch(html, /Synthetic older\.pdf/);
});

test("a failed document read is logged and the rest of the file still renders", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  setup(t, { resumePath: "current.pdf", failing: "application_documents" });
  const html = await render("document-error");
  assert.match(html, /The resume record is unavailable/);
  assert.match(html, />Synthetic Reviewer</);
  assert.deepEqual(logged.mock.calls.map((call) => call.arguments[0]), ["resume metadata lookup failed"]);
});

for (const [caseName, options, message] of [
  ["recused", { conflict: true }, /recused from viewing their file/],
  ["conflict-unknown", { failing: "conflict_declarations" }, /could not be verified/],
] as const) {
  test(`a withheld file issues no later reads (${caseName})`, async (t) => {
    if (caseName === "conflict-unknown") t.mock.method(console, "error", () => {});
    const waves = setup(t, { ...options, resumePath: "current.pdf", documents: [attached("current.pdf", "Synthetic current.pdf")] });
    const html = await render(caseName);
    assert.match(html, message);
    assert.deepEqual(waves.map((wave) => wave.map((call) => call.name)), [["applications", "conflict_declarations"]]);
    assert.doesNotMatch(html, /Synthetic/);
  });
}

test("an applicant outside the pipeline is not found", async (t) => {
  setup(t, { profileStatus: "UNKNOWN" });
  await assert.rejects(render("not-found"), /NOT_FOUND/);
});

test("the blind panel view never requests the resume record", async (t) => {
  // A path on the profile proves the page itself withholds the read.
  const waves = setup(t, { role: "PANEL", resumePath: "current.pdf", documents: [attached("current.pdf", "Synthetic current.pdf")] });
  const html = await render("panel-documents");
  assert.equal(waves.length, 3);
  assert.equal(waves.flat().some((call) => call.name === "application_documents"), false);
  assert.doesNotMatch(html, /Synthetic current\.pdf/);
});

test("a failed message log is not reported as nothing sent", async (t) => {
  t.mock.method(console, "error", () => {});
  setup(t, { failing: "messages" });
  const html = await render("messages-failed");
  assert.match(html, /delivery log could not be loaded/);
  assert.doesNotMatch(html, /Nothing has been sent/);
});

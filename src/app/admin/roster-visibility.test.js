import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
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

// The roster must withhold exactly what the dossier withholds. Capture what the
// server hands the client components for three viewers.
async function render(t, permissions, tag) {
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("next/headers", { namedExports: { headers: async () => new Headers({ host: "localhost:3000" }) } });
  t.mock.module("next/navigation", { namedExports: { redirect: (path) => { throw new Error(`REDIRECT:${path}`); }, notFound: () => { throw new Error("NOT_FOUND"); } } });
  t.mock.module("@/lib/auth", { namedExports: { requireAdmin: async () => ({ name: "Synthetic viewer", memberships: [] }) } });
  t.mock.module("@/lib/authorization", { namedExports: { hasPermission: (_m, _c, permission) => permissions.has(permission) } });
  t.mock.module("@/lib/workspace-cycle", { namedExports: { selectWorkspaceCycle: async () => "cycle" } });
  const captured = { board: null, menu: null };
  t.mock.module(new URL("./pipeline-board.tsx", import.meta.url).href, { defaultExport: (props) => { captured.board = props; return null; } });
  t.mock.module(new URL("../../components/workspace/command-menu.tsx", import.meta.url).href, { defaultExport: (props) => { captured.menu = props; return null; } });
  const tables = [];
  const past = new Date(Date.now() - 86_400_000).toISOString();
  const rows = {
    rush_cycles: { id: "cycle", name: "Synthetic cycle", status: "IN_PROCESS", hash_stage: null },
    applications: [{ id: "app-1", status: "ELIGIBLE", submitted_at: past, resume_storage_path: null, headshot_storage_path: "photo", pnms: { name: "Real Name", contact: "real@example.test", major: "CS", accessibility_notes: "needs captions" } }],
    evaluation_assignments: [
      { id: "as-1", application_id: "app-1", evaluations: [{ status: "SUBMITTED", voided_at: null }] },
      { id: "as-2", application_id: "app-1", evaluations: [] },
    ],
    events: [], rounds: [], referrals: [],
  };
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    rpc(name) {
      if (name === "workspace_context") return Promise.resolve({ data: null, error: null });
      if (name === "engagement_leads_any") return Promise.resolve({ data: false, error: null });
      return { single: async () => ({ data: { rounds: [], next_event_id: null, next_event_capacity: 0, next_event_rsvps: 0, referral_count: 0 }, error: null }) };
    },
    from(table) {
      tables.push(table);
      const result = { data: rows[table] ?? [], count: 0, error: null };
      const query = {
        select() { return query; }, eq() { return query; }, neq() { return query; }, not() { return query; }, gt() { return query; },
        order() { return query; }, limit() { return query; },
        single() { return Promise.resolve(result); },
        then: Promise.resolve(result).then.bind(Promise.resolve(result)),
      };
      return query;
    },
  }) } });
  const { default: Page } = await import(`./page.tsx?visibility=${tag}`);
  renderToStaticMarkup(await Page());
  return { ...captured, tables };
}

test("a panel-only viewer gets applicant codes and none of the details the dossier hides", async (t) => {
  const { board, menu } = await render(t, new Set(["WORKSPACE_ACCESS", "HASH_PANEL_ACCESS"]), "panel");
  const [applicant] = board.applications;
  assert.match(applicant.name, /^Applicant [0-9A-F]{6}$/);
  assert.equal(applicant.contact, "");
  assert.equal(applicant.hasHeadshot, false);
  assert.equal(applicant.hasAccessibilityRequest, false);
  assert.equal(board.blind, true);
  assert.deepEqual(applicant.evaluations, { submitted: 1, total: 2 });
  assert.equal(board.showEvaluations, true);
  assert.equal(menu.blind, true);
  assert.deepEqual(menu.applicants.map(({ label, contact }) => ({ label, contact })), [{ label: applicant.name, contact: "" }]);
  assert.doesNotMatch(JSON.stringify({ board, menu }), /Real Name|real@example|captions/);
});

test("committee operators see names and the access flag but never scores", async (t) => {
  const { board, tables } = await render(t, new Set(["WORKSPACE_ACCESS", "RECRUITMENT_OPERATIONS"]), "committee");
  const [applicant] = board.applications;
  assert.equal(applicant.name, "Real Name");
  assert.equal(applicant.hasAccessibilityRequest, true);
  assert.equal(board.blind, false);
  assert.equal(board.showEvaluations, false);
  assert.equal(applicant.evaluations, null);
  assert.ok(!tables.includes("evaluation_assignments"), "scores must not even be queried for a viewer who cannot read them");
  assert.doesNotMatch(JSON.stringify(board), /needs captions/, "only the fact of a request is sent, never its text");
});

test("Board plus panel (Owner) sees names and evaluation counts", async (t) => {
  const { board } = await render(t, new Set(["WORKSPACE_ACCESS", "RECRUITMENT_OPERATIONS", "MANAGE_CYCLE", "HASH_PANEL_ACCESS"]), "owner");
  assert.equal(board.applications[0].name, "Real Name");
  assert.equal(board.blind, false);
  assert.equal(board.showEvaluations, true);
  assert.deepEqual(board.applications[0].evaluations, { submitted: 1, total: 2 });
});

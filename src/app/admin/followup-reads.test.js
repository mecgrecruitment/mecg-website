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
  // These tests count the page's own reads, so navigation is left out.
  if (source.startsWith('"use client"') || /\/(workspace-nav|recent-sends|delivery)\.tsx$/.test(path)) return {
    format: "module", shortCircuit: true, source: "export default function Stub(){return null;} export function PeopleControls(){return null;}",
  };
  return { format: "module", shortCircuit: true, source: ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText };
} });

const membership = (role, extra = {}) => ({
  id: "membership", cycleId: "cycle", role, active: true,
  cycle: { id: "cycle", name: "Synthetic cycle", status: "IN_PROCESS", hash_stage: null }, ...extra,
});

function setup(t, { memberships = [membership("OWNER")], rows = {}, errors = {} } = {}) {
  // waits goes up only when a read starts while no other read is in flight, so
  // reads issued together count as one wait.
  const reads = { calls: [], selects: {}, waits: 0 };
  let inFlight = 0;
  const read = (name) => {
    reads.calls.push(name);
    if (inFlight++ === 0) reads.waits++;
    return new Promise((resolve) => setTimeout(() => {
      inFlight--;
      resolve({ data: errors[name] ? null : rows[name] ?? [], error: errors[name] ?? null });
    }, 5));
  };
  const user = { id: "operator", name: "Synthetic operator", memberships };
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("next/navigation", { namedExports: { redirect: (path) => { throw new Error(`REDIRECT:${path}`); }, notFound: () => { throw new Error("NOT_FOUND"); } } });
  t.mock.module("@/lib/auth", { namedExports: { requireAdmin: async () => user, requireMember: async () => user } });
  t.mock.module("@/lib/workspace-cycle", { namedExports: { selectWorkspaceCycle: async () => "cycle" } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    rpc: (name) => read(name),
    from(table) {
      const query = {
        select(fields) { reads.selects[table] = fields; return query; },
        eq: () => query, in: () => query, order: () => query, range: () => query,
        single: () => read(table),
        then: (resolve, reject) => read(table).then(resolve, reject),
      };
      return query;
    },
  }) } });
  return reads;
}

const cycleRow = { rush_cycles: { id: "cycle", name: "Synthetic cycle", status: "IN_PROCESS" } };

test("communications takes the cycle from the reader's active membership without a read of its own", async (t) => {
  const reads = setup(t, { memberships: [
    membership("OWNER", { active: false, cycle: { id: "cycle", name: "Inactive copy", status: "DRAFT" } }),
    membership("OWNER"),
  ] });
  const { default: Page } = await import("./messages/page.tsx?reads=messages");
  const page = await Page({ searchParams: Promise.resolve({ view: "history" }) });
  assert.deepEqual(reads.calls, []);
  assert.match(page.props.children[0].props.eyebrow, /^Synthetic cycle · /);
});

test("communications still turns away a member without recruitment access", async (t) => {
  const reads = setup(t, { memberships: [membership("MEMBER")] });
  const { default: Page } = await import("./messages/page.tsx?reads=messages-denied");
  await assert.rejects(Page({ searchParams: Promise.resolve({}) }), /REDIRECT:\/admin$/);
  assert.deepEqual(reads.calls, []);
});

test("people reads onboarding together with the directory", async (t) => {
  const reads = setup(t, { rows: cycleRow });
  const { default: Page } = await import("./people/page.tsx?reads=people");
  await Page();
  assert.equal(reads.waits, 1);
  assert.deepEqual([...reads.calls].sort(), ["cycle_directory", "cycle_member_onboarding", "memberships", "rush_cycles"]);
});

test("people never requests onboarding for a member who cannot run it", async (t) => {
  const reads = setup(t, { rows: cycleRow, memberships: [membership("MEMBER")] });
  const { default: Page } = await import("./people/page.tsx?reads=people-member");
  await Page();
  assert.deepEqual([...reads.calls].sort(), ["cycle_directory", "rush_cycles"]);
});

test("a failed onboarding read is logged and leaves the directory usable", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  setup(t, { rows: cycleRow, errors: { cycle_member_onboarding: { message: "Synthetic failure" } } });
  const { default: Page } = await import("./people/page.tsx?reads=people-failed");
  const workspace = (await Page()).props.children.at(-1);
  assert.equal(log.mock.calls[0].arguments[0], "cycle member onboarding failed");
  assert.equal(workspace.props.onboarding.props.loadError, true);
});

test("referrals reads names with the list and keeps a referral whose referrer is hidden", async (t) => {
  const referral = { email: "synthetic@example.test", year_major: null, reason: "Synthetic reason", status: "NEW", created_at: "2026-12-01T00:00:00Z" };
  const reads = setup(t, { rows: { ...cycleRow, referrals: [
    { ...referral, id: "one", name: "Named referral", referrer_id: "a", referrer: { display_name: "Synthetic referrer" } },
    { ...referral, id: "two", name: "Hidden referral", referrer_id: "b", referrer: null },
  ] } });
  const { default: Page } = await import("./referrals/page.tsx?reads=referrals");
  const html = renderToStaticMarkup(await Page());
  assert.equal(reads.waits, 1);
  assert.deepEqual([...reads.calls].sort(), ["referrals", "rush_cycles"]);
  assert.match(html, /Referred by Synthetic referrer/);
  assert.match(html, /Hidden referral/);
  assert.match(html, /Referred by a member/);
  assert.match(reads.selects.referrals, /profiles!referrals_referrer_id_fkey\(display_name\)/);
  assert.doesNotMatch(reads.selects.referrals, /!inner/);
});

test("activity reads names with the events and keeps System and hidden accounts distinct", async (t) => {
  const event = { action: "UPDATE", resource: "events", resource_id: null, created_at: "2026-12-01T00:00:00Z" };
  const reads = setup(t, { rows: { audit_events: [
    { ...event, id: 1, actor_id: "a", actor: { display_name: "Synthetic actor" } },
    { ...event, id: 2, actor_id: "b", actor: null },
    { ...event, id: 3, actor_id: null, actor: null },
  ] } });
  const { default: Page } = await import("./audit/page.tsx?reads=audit");
  const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
  assert.equal(reads.waits, 1);
  assert.deepEqual(reads.calls, ["audit_events"]);
  assert.deepEqual([...html.matchAll(/Synthetic actor|Name unavailable|System/g)].map(([name]) => name), ["Synthetic actor", "Name unavailable", "System"]);
  assert.match(reads.selects.audit_events, /profiles!audit_events_actor_id_fkey\(display_name\)/);
  assert.doesNotMatch(reads.selects.audit_events, /!inner|metadata/);
});

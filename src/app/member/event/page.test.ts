import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { setImmediate as nextTick } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import test, { type TestContext } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

type LoadResult = { format: string; shortCircuit?: boolean; source?: string };
const registerHooks: unknown = Reflect.get(nodeModule, "registerHooks");
if (typeof registerHooks !== "function") throw new Error("Node JSX test loading is unavailable");
registerHooks({ load(url: string, context: unknown, nextLoad: (url: string, context: unknown) => LoadResult) {
  if (!new URL(url).pathname.endsWith(".tsx")) return nextLoad(url, context);
  return { format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText };
} });

const member = { id: "member", active: true, email: "member@example.invalid", name: "Synthetic Member", memberships: [
  { id: "membership", cycleId: "cycle", role: "MEMBER", active: true, cycle: { id: "cycle", name: "Cycle", status: "OPEN", createdAt: new Date(0) } },
] };
const gradingEvent = (id: string, name: string, open: boolean) => ({ event_id: id, event_name: name, starts_at: "2026-10-16T22:00:00Z", grading_open: open });
// "default" is the first open event, so it is what the page falls back to.
const listed = [gradingEvent("closed", "Closed event", false), gradingEvent("default", "Default event", true),
  gradingEvent("named", "Named event", true), gradingEvent("foreign", "Foreign event", true)];
const LISTS = ["my_grading_events", "events"];

type Reply = { data: unknown; error: { code?: string; message: string } | null };
function rosterReply(eventId: unknown): Reply {
  if (eventId === "closed") return { data: null, error: { code: "42501", message: "observations are closed" } };
  if (eventId === "default" || eventId === "named") return { data: [{ application_id: `application-${eventId}`,
    applicant_name: `Applicant at ${eventId}`, observation_id: null, tags: null, note: null }], error: null };
  return { data: null, error: { code: "42501", message: "observations unavailable" } };
}

let run = 0;
async function visit(t: TestContext, event?: string | string[], { rosterThrowsFor }: { rosterThrowsFor?: string } = {}) {
  const log: string[] = [];
  // Every read spans a full event-loop turn, so reads that share a turn were requested together.
  async function read(name: string, reply: () => Reply) {
    log.push(`start ${name}`);
    await nextTick();
    log.push(`end ${name}`);
    return reply();
  }
  const client = {
    rpc: (name: string, args?: { target_event_id: string }) => name === "my_grading_events"
      ? read(name, () => ({ data: listed, error: null }))
      : read(`roster:${args?.target_event_id}`, () => {
        if (args?.target_event_id === rosterThrowsFor) throw new Error("network down");
        return rosterReply(args?.target_event_id);
      }),
    // "foreign" is the member's event in another cycle, so this cycle's list omits it.
    from: (table: string) => ({ select: () => ({ eq: () => read(table, () => ({ data: ["closed", "default", "named"].map((id) => ({ id })), error: null })) }) }),
  };
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("next/headers", { namedExports: { headers: async () => new Headers() } });
  t.mock.module("next/navigation", { namedExports: { notFound: () => { throw new Error("NOT_FOUND"); }, useRouter: () => ({ refresh() {} }) } });
  t.mock.module("@/components/workspace-nav", { defaultExport: () => null });
  t.mock.module("@/components/workspace-link", { defaultExport: ({ href, children }: { href: string; children: string }) => createElement("a", { href }, children) });
  t.mock.module("@/lib/workspace-cycle", { namedExports: { selectWorkspaceMembership: async () => member.memberships[0] } });
  t.mock.module("@/lib/auth", { namedExports: { requireMember: () => read("member", () => ({ data: null, error: null })).then(() => member) } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => client } });
  t.mock.module("./observation-roster.tsx", { defaultExport: ({ eventId, rows }: { eventId: string; rows: Array<{ applicant_name: string }> }) =>
    createElement("p", null, `roster for ${eventId}: ${rows.map((row) => row.applicant_name).join()}`) });
  const logged = (["error", "warn", "log", "info"] as const).map((level) => t.mock.method(console, level, () => {}));
  const { default: Page }: typeof import("./page") = await import(`./page.tsx?case=${run++}`);
  const markup = renderToStaticMarkup(await Page({ searchParams: Promise.resolve(event === undefined ? {} : { event }) }));
  // A wait is a run of requests begun before any of them, or an earlier one, has answered.
  const waits = log.filter((entry, index) => entry.startsWith("start ") && !log[index - 1]?.startsWith("start ")).length;
  return { markup, log, waits, rosters: log.filter((entry) => entry.startsWith("start roster:")).map((entry) => entry.slice(13)),
    consoleCalls: logged.reduce((total, method) => total + method.mock.callCount(), 0) };
}

function assertBesideLists(log: string[], eventId: string) {
  const firstListAnswer = Math.min(...LISTS.map((name) => log.indexOf(`end ${name}`)));
  const requested = log.indexOf(`start roster:${eventId}`);
  assert.ok(requested >= 0 && requested < firstListAnswer, `roster must be requested before a list answers: ${log.join(", ")}`);
}
function assertAfterLists(log: string[], eventId: string) {
  const lastListAnswer = Math.max(...LISTS.map((name) => log.indexOf(`end ${name}`)));
  assert.ok(log.indexOf(`start roster:${eventId}`) > lastListAnswer, `roster must wait for the lists: ${log.join(", ")}`);
}
function assertDefaultEvent(markup: string) {
  assert.match(markup, /<h1[^>]*>Default event</);
  assert.match(markup, /roster for default: Applicant at default/);
  assert.doesNotMatch(markup, /unavailable|could not be loaded|window is closed/);
}

test("a valid event reads its roster once, beside the lists, in two waits", async (t) => {
  const { markup, log, waits, rosters } = await visit(t, "named");
  assertBesideLists(log, "named");
  assert.equal(waits, 2);
  assert.deepEqual(rosters, ["named"]);
  assert.match(markup, /<h1[^>]*>Named event</);
  assert.match(markup, /roster for named: Applicant at named/);
});

test("a foreign event's early answer is discarded silently for the default event", async (t) => {
  const { markup, log, waits, rosters, consoleCalls } = await visit(t, "foreign");
  assert.deepEqual(rosters, ["foreign", "default"]);
  assertAfterLists(log, "default");
  assert.equal(waits, 3);
  assertDefaultEvent(markup);
  assert.doesNotMatch(markup, /Foreign event/);
  assert.equal(consoleCalls, 0);
});

test("a foreign event's early read that throws is discarded silently too", async (t) => {
  const { markup, consoleCalls } = await visit(t, "foreign", { rosterThrowsFor: "foreign" });
  assertDefaultEvent(markup);
  assert.equal(consoleCalls, 0);
});

test("a selected event's early read that throws still fails the page", async (t) => {
  await assert.rejects(visit(t, "named", { rosterThrowsFor: "named" }), /network down/);
});

test("a closed event stays selected and shows its closure from the one early read", async (t) => {
  const { markup, log, waits, rosters } = await visit(t, "closed");
  assertBesideLists(log, "closed");
  assert.equal(waits, 2);
  assert.deepEqual(rosters, ["closed"]);
  assert.match(markup, /<h1[^>]*>Closed event</);
  assert.match(markup, /The observation window is closed/);
});

for (const [name, event] of [["missing", undefined], ["empty", ""], ["repeated", ["named", "named"]]] as const) {
  test(`${name} parameter: starts no early read and falls back to the default event`, async (t) => {
    const { markup, log, waits, rosters } = await visit(t, typeof event === "object" ? [...event] : event);
    assert.deepEqual(rosters, ["default"]);
    assertAfterLists(log, "default");
    assert.equal(waits, 3);
    assertDefaultEvent(markup);
  });
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { isAttendanceFinished, isRoundFinished, startAttendanceRefresh, startResultsRefresh } from "./admin-refresh.ts";

type LoadResult = { format: string; shortCircuit?: boolean; source?: string };
type LoadHook = (url: string, context: unknown, nextLoad: (url: string, context: unknown) => LoadResult) => LoadResult;
const { registerHooks } = nodeModule as unknown as { registerHooks: (hooks: { load: LoadHook }) => void };
// node --test cannot compile JSX, so transpile .tsx with the repo's TypeScript.
registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    });
    return { format: "module", shortCircuit: true, source: outputText };
  },
});

const START = Date.parse("2026-09-10T22:00:00Z");
const SECOND = 1000;
const HOUR = 3600 * SECOND;
const at = (offset: number) => new Date(START + offset).toISOString();

function fakeTab(t: test.TestContext) {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: START });
  const tab = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const globals = globalThis as Record<string, unknown>;
  globals.document = tab;
  globals.window = {
    setInterval: (run: () => void, ms: number) => setInterval(run, ms),
    clearInterval: (id: NodeJS.Timeout) => clearInterval(id),
  };
  t.after(() => { delete globals.document; delete globals.window; });
  return tab;
}

// The mocked Date jumps to the end of each tick, so move one second at a time.
function pass(t: test.TestContext, ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += SECOND) t.mock.timers.tick(SECOND);
}

function watchAttendance(status: string, checkinClosesAt: string) {
  const seen = { refreshes: 0, stops: 0, cleanup: () => {} };
  seen.cleanup = startAttendanceRefresh({ status, checkinClosesAt, refresh: () => { seen.refreshes++; }, onStop: () => { seen.stops++; } });
  return seen;
}

test("only finished round statuses stop the results refresh", () => {
  for (const status of ["FROZEN", "FINALIZED", "ARCHIVED"]) assert.equal(isRoundFinished(status), true, status);
  for (const status of ["DRAFT", "PUBLISHED", "ACTIVE", "SOMETHING_NEW"]) assert.equal(isRoundFinished(status), false, status);
});

test("results refresh every 30 seconds while grading can change them, and never once it is closed", (t) => {
  const tab = fakeTab(t);
  for (const [roundStatus, expected] of [["ACTIVE", 10], ["DRAFT", 10], ["FROZEN", 0], ["FINALIZED", 0], ["ARCHIVED", 0]] as const) {
    let refreshes = 0;
    let ticks = 0;
    const cleanup = startResultsRefresh({ roundStatus, refresh: () => { refreshes++; }, onTick: () => { ticks++; } });
    pass(t, 300 * SECOND);
    tab.dispatchEvent(new Event("visibilitychange"));
    assert.equal(refreshes, expected, roundStatus);
    assert.equal(ticks, expected ? 301 : 0, roundStatus);
    cleanup();
    pass(t, 60 * SECOND);
    assert.equal(refreshes, expected, `${roundStatus} after cleanup`);
  }
});

test("attendance is finished when the event ends or four hours after check-in closes", () => {
  const closes = at(0);
  assert.equal(isAttendanceFinished("CLOSED", closes, START - HOUR), true);
  assert.equal(isAttendanceFinished("CANCELLED", closes, START - HOUR), true);
  assert.equal(isAttendanceFinished("PUBLISHED", closes, START - 100 * HOUR), false);
  // The database accepts a note at exactly four hours.
  assert.equal(isAttendanceFinished("PUBLISHED", closes, START + 4 * HOUR), false);
  assert.equal(isAttendanceFinished("PUBLISHED", closes, START + 4 * HOUR + 1), true);
});

test("a finished event never starts refreshing", (t) => {
  fakeTab(t);
  for (const seen of [watchAttendance("CLOSED", at(HOUR)), watchAttendance("CANCELLED", at(HOUR)), watchAttendance("PUBLISHED", at(-5 * HOUR))]) {
    pass(t, 80 * SECOND);
    assert.deepEqual([seen.refreshes, seen.stops], [0, 1]);
  }
});

test("an open attendance tab stops itself after one last refresh, and an extended event starts again", (t) => {
  fakeTab(t);
  // Notes close 20 seconds from now: refreshes at 8 and 16, then the last at 24.
  const seen = watchAttendance("PUBLISHED", at(20 * SECOND - 4 * HOUR));
  pass(t, 16 * SECOND);
  assert.deepEqual([seen.refreshes, seen.stops], [2, 0]);
  pass(t, 80 * SECOND);
  assert.deepEqual([seen.refreshes, seen.stops], [3, 1]);
  seen.cleanup();

  const extended = watchAttendance("PUBLISHED", at(HOUR));
  pass(t, 80 * SECOND);
  assert.deepEqual([extended.refreshes, extended.stops], [10, 0]);
  extended.cleanup();
  pass(t, 80 * SECOND);
  assert.equal(extended.refreshes, 10);
});

test("a tab hidden past the deadline refreshes once when it comes back", (t) => {
  const tab = fakeTab(t);
  const seen = watchAttendance("PUBLISHED", at(20 * SECOND - 4 * HOUR));
  tab.visibilityState = "hidden";
  pass(t, HOUR);
  assert.deepEqual([seen.refreshes, seen.stops], [0, 0]);
  tab.visibilityState = "visible";
  pass(t, 80 * SECOND);
  assert.deepEqual([seen.refreshes, seen.stops], [1, 1]);
});

test("closed results drop the live label and offer a manual refresh", async (t) => {
  t.mock.module("next/navigation", { namedExports: { useRouter: () => ({ refresh() {} }), usePathname: () => "/admin/rounds", useSearchParams: () => new URLSearchParams() } });
  const { default: SpeedDating } = await import("@/app/admin/speed-dating-results");
  const { default: GroupCase } = await import("@/app/admin/group-case-results");
  const speedDating = (roundStatus: string) => renderToStaticMarkup(createElement(SpeedDating, {
    cycleId: "c1", canViewNotes: false, canExport: false,
    results: { roundId: "r1", roundName: "Speed Dating", roundStatus, applicants: [], graders: [], summary: { applicants: 0, graded: 0, graders: 0, thin: 0, split: 0, scores: 0 } },
  }));
  const groupCase = (roundStatus: string) => renderToStaticMarkup(createElement(GroupCase, {
    canViewNotes: false, canExport: false, exportHref: "/export",
    results: { roundId: "r2", roundName: "Group Case", roundStatus, criteria: [], applicants: [], graders: [], summary: { applicants: 0, graded: 0, graders: 0, evaluations: 0, saved: 0, savedEvaluations: 0 } },
  }));
  for (const render of [speedDating, groupCase]) {
    assert.match(render("ACTIVE"), /Live · updated/);
    assert.doesNotMatch(render("ACTIVE"), /Refresh now/);
    assert.doesNotMatch(render("FROZEN"), /Live · updated/);
    assert.match(render("FROZEN"), /Automatic updates are off.*Refresh now/);
  }
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import test, { mock } from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

type LoadResult = { format: string; shortCircuit?: boolean; source?: string };
type LoadHook = (url: string, context: unknown, nextLoad: (url: string, context: unknown) => LoadResult) => LoadResult;
// registerHooks is newer than the installed @types/node.
const { registerHooks } = nodeModule as unknown as { registerHooks: (hooks: { load: LoadHook }) => void };

// node --test does not load .tsx, so the component is transpiled before import.
registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    });
    return { format: "module", shortCircuit: true, source: outputText };
  },
});

type Sent = { kind: string; pageId: string; path: string; engagedMs?: number; scrollPct?: number };

// Just enough browser for the tracker: event targets, a page to scroll, and a beacon that records.
const sent: Sent[] = [];
let pending: Promise<void>[] = [];
let beacons = 0;
const memory = () => {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
};
const win = Object.assign(new EventTarget(), {
  scrollY: 0,
  innerHeight: 500,
  innerWidth: 1000,
  screen: { width: 1000 },
  location: { search: "", href: "https://example.test/", origin: "https://example.test" },
  localStorage: memory(),
  sessionStorage: memory(),
  setInterval: (run: () => void, ms: number) => setInterval(run, ms),
  clearInterval: (id: NodeJS.Timeout) => clearInterval(id),
});
const doc = Object.assign(new EventTarget(), { visibilityState: "visible", referrer: "", documentElement: { scrollHeight: 1000 } });
const nav = {
  webdriver: false,
  language: "en",
  sendBeacon: (_url: string, body: Blob) => {
    beacons += 1;
    pending.push(body.text().then((text) => { sent.push(...JSON.parse(text).events); }));
    return true;
  },
};
for (const [name, value] of Object.entries({ window: win, document: doc, navigator: nav })) {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

let pathname = "/join";
let effects: (() => void | (() => void))[] = [];
mock.module("react", { namedExports: { useEffect: (effect: () => void) => { effects.push(effect); } } });
mock.module("next/navigation", { namedExports: { usePathname: () => pathname } });
mock.module("next/web-vitals", { namedExports: { useReportWebVitals: () => {} } });
mock.timers.enable({ apis: ["setInterval", "setTimeout", "Date"], now: 1_000_000 });

const { default: SiteInsightsTracker } = await import("./site-insights-tracker.tsx");
const { trackEvent } = await import("@/lib/site-insights-client");

const hide = () => { doc.visibilityState = "hidden"; doc.dispatchEvent(new Event("visibilitychange")); };
const show = () => { doc.visibilityState = "visible"; doc.dispatchEvent(new Event("visibilitychange")); };
const pageHide = () => { win.dispatchEvent(new Event("pagehide")); };
const scrollTo = (y: number) => { win.scrollY = y; win.dispatchEvent(new Event("scroll")); };
/** Everything sent since the last call, as events and as requests. */
async function drain() {
  await Promise.all(pending);
  pending = [];
  const result = { events: sent.splice(0), requests: beacons };
  beacons = 0;
  return { ...result, engage: result.events.filter((event) => event.kind === "engage") };
}
function visit(path: string) {
  pathname = path;
  effects = [];
  SiteInsightsTracker();
  effects[0]();
}

visit("/join");
effects[1]();

test("one page exit sends one engagement report in one request", async () => {
  mock.timers.tick(3000);
  hide();
  pageHide();
  const exit = await drain();
  // Both listeners used to report: 2 engagement events in 2 requests per exit.
  assert.equal(exit.engage.length, 1);
  assert.equal(exit.requests, 1);
  assert.equal(exit.engage[0].engagedMs, 3000);
  assert.equal(exit.engage[0].scrollPct, 50);
});

test("coming back and leaving again reports only new time or scroll", async () => {
  show();
  hide();
  assert.equal((await drain()).engage.length, 0);

  show();
  mock.timers.tick(1000);
  hide();
  pageHide();
  assert.deepEqual((await drain()).engage.map((event) => [event.engagedMs, event.scrollPct]), [[4000, 50]]);

  show();
  scrollTo(500);
  hide();
  pageHide();
  assert.deepEqual((await drain()).engage.map((event) => [event.engagedMs, event.scrollPct]), [[4000, 100]]);
});

test("a skipped report still flushes other queued events", async () => {
  trackEvent("late-step");
  pageHide();
  const exit = await drain();
  assert.deepEqual(exit.events.map((event) => event.kind), ["event"]);
});

test("either listener alone reports, and a new page with the same numbers still reports", async () => {
  show();
  win.scrollY = 0;
  visit("/team");
  pageHide();
  const first = await drain();
  assert.deepEqual(first.engage.map((event) => [event.path, event.engagedMs, event.scrollPct]), [["/team", 0, 50]]);

  visit("/work");
  hide();
  const second = await drain();
  assert.deepEqual(second.engage.map((event) => [event.path, event.engagedMs, event.scrollPct]), [["/work", 0, 50]]);
  assert.notEqual(second.engage[0].pageId, first.engage[0].pageId);
});

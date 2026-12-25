import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

type LoadResult = { format: string; shortCircuit?: boolean; source?: string };
type LoadHook = (url: string, context: unknown, nextLoad: (url: string, context: unknown) => LoadResult) => LoadResult;
const { registerHooks } = nodeModule as unknown as { registerHooks: (hooks: { load: LoadHook }) => void };

// Effects never run in a server render and the repo has no DOM test library, so
// the real component is loaded with stand-in hooks that keep refs and effect
// deps between renders.
type TestHooks = {
  useRef: (initial: unknown) => unknown;
  useSyncExternalStore: (subscribe: unknown, getSnapshot: () => unknown) => unknown;
  useEffect: (effect: () => (() => void) | void, deps: unknown[]) => void;
};
const testGlobal = globalThis as unknown as { countdownHooks?: TestHooks };
const HOOKS_MODULE = `data:text/javascript,${encodeURIComponent(["useRef", "useSyncExternalStore", "useEffect"]
  .map((name) => `export const ${name} = (...args) => globalThis.countdownHooks.${name}(...args);`).join("\n"))}`;

registerHooks({
  load(url, context, nextLoad) {
    const { pathname } = new URL(url);
    if (!pathname.endsWith(".tsx")) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(new URL(pathname, "file://")), "utf8"), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    });
    return { format: "module", shortCircuit: true, source: outputText.replace(/from "react";/, `from "${HOOKS_MODULE}";`) };
  },
});

const OPENS_AT = "2027-01-15T01:00:00.000Z";
let instance = 0;

async function mount(t: TestContext, { now = Date.parse(OPENS_AT), random = 0, applyHref }: { now?: number; random?: number; applyHref?: string } = {}) {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now });
  t.mock.method(Math, "random", () => random);
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: globalThis });
  t.after(() => {
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  });

  const slots: { current?: unknown; deps?: unknown[]; cleanup?: (() => void) | void }[] = [];
  let index = 0;
  let pending: (() => void)[] = [];
  const refreshes: number[] = [];
  const router = { refresh: () => { refreshes.push(Date.now() - now); } };
  testGlobal.countdownHooks = {
    useRef: (initial) => (slots[index++] ??= { current: initial }),
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
    useEffect: (effect, deps) => {
      const slot = (slots[index++] ??= {});
      if (slot.deps?.every((dep, i) => Object.is(dep, deps[i]))) return;
      slot.deps = deps;
      pending.push(() => { slot.cleanup?.(); slot.cleanup = effect(); });
    },
  };
  t.mock.module("next/navigation", { namedExports: { useRouter: () => router } });
  t.mock.module("next/link", { defaultExport: ({ href, children }: { href: string; children: ReactNode }) => createElement("a", { href }, children) });
  const { default: ApplicationCountdown } = await import(`./application-countdown.tsx?opening=${instance++}`);

  const render = () => {
    index = 0;
    const markup = renderToStaticMarkup(ApplicationCountdown({ opensAt: OPENS_AT, applyHref }));
    const effects = pending;
    pending = [];
    effects.forEach((run) => run());
    return markup;
  };
  return {
    refreshes,
    render,
    // The store re-renders the component every second.
    tick(seconds: number) { for (let i = 0; i < seconds; i += 1) { t.mock.timers.tick(1000); render(); } },
    unmount() { slots.forEach((slot) => slot.cleanup?.()); },
  };
}

test("the finished countdown links to the application only when given a link", async (t) => {
  await t.test("with applyHref", async (t) => {
    const markup = (await mount(t, { applyHref: "/apply" })).render();
    assert.match(markup, /Applications are open now\./);
    assert.match(markup, /<a href="\/apply">Go to the application<\/a>/);
  });
  await t.test("without applyHref", async (t) => {
    const markup = (await mount(t)).render();
    assert.match(markup, /Applications are open now\./);
    assert.doesNotMatch(markup, /<a /);
  });
  await t.test("before opening", async (t) => {
    const markup = (await mount(t, { now: Date.parse(OPENS_AT) - 60_000, applyHref: "/apply" })).render();
    assert.match(markup, /Applications open in/);
    assert.doesNotMatch(markup, /<a /);
  });
});

test("opening refreshes once, retries three times, then stops", async (t) => {
  const countdown = await mount(t);
  countdown.render();
  assert.deepEqual(countdown.refreshes, [0]);
  countdown.tick(600);
  assert.deepEqual(countdown.refreshes, [0, 15_000, 70_000, 85_000]);
});

test("nothing refreshes before opening", async (t) => {
  const countdown = await mount(t, { now: Date.parse(OPENS_AT) - 60_000 });
  countdown.render();
  countdown.tick(59);
  assert.deepEqual(countdown.refreshes, []);
  countdown.tick(1);
  assert.deepEqual(countdown.refreshes, [60_000]);
});

test("retries are spread by up to five seconds", async (t) => {
  const countdown = await mount(t, { random: 0.4 });
  countdown.render();
  countdown.tick(600);
  assert.deepEqual(countdown.refreshes, [0, 17_000, 72_000, 87_000]);
});

test("unmounting cancels the retries that are left", async (t) => {
  const countdown = await mount(t);
  countdown.render();
  countdown.tick(20);
  countdown.unmount();
  t.mock.timers.tick(600_000);
  assert.deepEqual(countdown.refreshes, [0, 15_000]);
});

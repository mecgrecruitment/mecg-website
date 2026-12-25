import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { createElement } from "react";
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
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, esModuleInterop: true },
  }).outputText };
} });

const eventId = "43000000-0000-4000-8000-000000000001";
const token = "synthetic-token-0123456789abcdefghijklmnopqrstuvwxyz";
type Options = { status?: string; missing?: boolean; role?: string; countFails?: boolean };

function setup(t: TestContext, options: Options = {}) {
  const started: string[] = [];
  let encodes = 0;
  let release = () => {};
  const bothStarted = new Promise<void>((resolve) => { release = resolve; });
  // Each read answers only once both have been sent, so reading them one after the other times out.
  const answer = async (table: string, result: unknown) => {
    started.push(table);
    if (started.length === 2) release();
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([bothStarted, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`SEQUENTIAL_READ:${table}`)), 500); })]);
    clearTimeout(timer);
    return result;
  };
  const event = { id: eventId, name: "Synthetic event", cycle_id: "cycle-1", location: null, starts_at: "2026-09-01T22:00:00Z", status: options.status ?? "OPEN" };
  t.mock.module("next/navigation", { namedExports: {
    notFound: () => { throw new Error("NOT_FOUND"); }, redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); },
  } });
  t.mock.module("next/headers", { namedExports: { headers: async () => new Headers({ host: "localhost:3000" }) } });
  t.mock.module("next/image", { defaultExport: ({ src, alt }: { src: string; alt: string }) => createElement("img", { src, alt }) });
  t.mock.module("qrcode", { defaultExport: { ...QRCode, toString: (...args: Parameters<typeof QRCode.toString>) => { encodes += 1; return QRCode.toString(...args); },
    toDataURL: () => { throw new Error("PNG_ENCODED"); } } });
  t.mock.module("@/components/workspace-link", { defaultExport: ({ href }: { href: string }) => createElement("a", { href }) });
  t.mock.module(new URL("./kiosk-refresh.tsx", import.meta.url).href, { defaultExport: () => createElement("i", { "data-refresh": true }) });
  t.mock.module("@/lib/auth", { namedExports: { requireAdmin: async () => ({ memberships: [{ cycleId: "cycle-1", active: true, role: options.role ?? "OWNER" }] }) } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    from: (table: string) => ({ select: () => ({ eq: () => table === "checkins"
      ? answer(table, options.countFails ? { count: null, error: { message: "count failed" } } : { count: 37, error: null })
      : { maybeSingle: () => answer(table, { data: options.missing ? null : event, error: null }) } }) }),
  }) } });
  return { started, encodes: () => encodes };
}

async function page(caseName: string) {
  const { default: Page } = await import(`./page.tsx?case=${caseName}`) as typeof import("./page");
  return Page({ params: Promise.resolve({ id: eventId }), searchParams: Promise.resolve({ token }) });
}

function qrSource(html: string) {
  const match = /src="data:image\/svg\+xml;base64,([^"]+)"/.exec(html);
  assert.ok(match, "the code is an SVG data URL");
  return Buffer.from(match[1], "base64");
}

test("an open event reads the event and the count together, and keeps refreshing", async (t) => {
  const calls = setup(t);
  const html = renderToStaticMarkup(await page("open"));
  assert.deepEqual(calls.started.toSorted(), ["checkins", "events"]);
  assert.match(html, /<strong>37<\/strong>/);
  assert.match(html, /data-refresh/);
});

test("the SVG code has the same modules, colours and margin as the check-in link", async (t) => {
  setup(t);
  const svg = qrSource(renderToStaticMarkup(await page("svg"))).toString();
  const { modules } = QRCode.create(`${process.env.BASE_URL ?? "http://localhost:3000"}/checkin/${token}`, {});
  const side = modules.size + 2;
  assert.ok(svg.includes(`viewBox="0 0 ${side} ${side}"`), "one module of margin on each side");
  assert.ok(svg.includes(`<path fill="#ffffff" d="M0 0h${side}v${side}H0z"/>`), "white ground");
  const path = /<path stroke="#0b1339" d="([^"]+)"\/>/.exec(svg)?.[1];
  assert.ok(path, "navy modules");
  // The path is only "M x y" (new row), "m dx 0" (skip) and "h n" (draw n dark modules).
  const drawn = new Set<string>();
  let x = 0;
  let row = 0;
  for (const [, command, first, second] of path.matchAll(/([Mmh])([\d.]+)(?: ([\d.]+))?/g)) {
    if (command === "M") { x = Number(first); row = Math.floor(Number(second)); }
    else if (command === "m") x += Number(first);
    else for (const end = x + Number(first); x < end; x += 1) drawn.add(`${row},${x}`);
  }
  const expected = new Set<string>();
  for (let r = 0; r < modules.size; r += 1) for (let c = 0; c < modules.size; c += 1) if (modules.get(r, c)) expected.add(`${r + 1},${c + 1}`);
  assert.deepEqual(drawn, expected);
});

for (const status of ["CLOSED", "CANCELLED"]) {
  test(`a ${status} event builds no code and stops refreshing`, async (t) => {
    const calls = setup(t, { status });
    const html = renderToStaticMarkup(await page(status));
    assert.equal(calls.encodes(), 0);
    assert.doesNotMatch(html, /data-refresh|data:image/);
    assert.match(html, /Check-in for this event is closed/);
    assert.match(html, /<strong>37<\/strong>/);
  });
}

test("a missing event is not found and a member without permission is turned away", async (t) => {
  await t.test("missing", async (t) => { setup(t, { missing: true }); await assert.rejects(page("missing"), /NOT_FOUND/); });
  await t.test("no permission", async (t) => {
    const calls = setup(t, { role: "MEMBER" });
    await assert.rejects(page("denied"), /REDIRECT:\/access-denied/);
    assert.equal(calls.encodes(), 0);
  });
});

test("a failed count shows a dash, not zero, and is logged only after the permission check", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  await t.test("allowed", async (t) => {
    setup(t, { countFails: true });
    assert.match(renderToStaticMarkup(await page("count-failed")), /<strong>–<\/strong>/);
    assert.equal(log.mock.callCount(), 1);
  });
  await t.test("denied", async (t) => {
    setup(t, { countFails: true, role: "MEMBER" });
    await assert.rejects(page("count-denied"), /REDIRECT/);
    assert.equal(log.mock.callCount(), 1);
  });
});

import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as recruitment from "@/lib/public-recruitment";

type LoadResult = { format: string; shortCircuit?: boolean; source?: string };
const registerHooks: unknown = Reflect.get(nodeModule, "registerHooks");
if (typeof registerHooks !== "function") throw new Error("Node JSX test loading is unavailable");
registerHooks({ load(url: string, context: unknown, nextLoad: (url: string, context: unknown) => LoadResult) {
  const pathname = new URL(url).pathname;
  if (pathname.endsWith(".module.css")) return { format: "module", shortCircuit: true, source: "export default {};" };
  if (!pathname.endsWith(".tsx")) return nextLoad(url, context);
  return { format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText };
} });

for (const scenario of ["outage", "no-cycle", "empty-events", "announced-winter"]) {
  const unavailable = scenario === "outage";
  test(`Join distinguishes ${scenario} recruitment data`, async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date(scenario === "announced-winter" ? "2026-12-06" : "2027-02-01") });
    t.mock.module("next/image", { defaultExport: ({ src, alt }: { src: string; alt: string }) => createElement("img", { src, alt }) });
    t.mock.module("next/link", { defaultExport: ({ href, children }: { href: string; children: ReactNode }) => createElement("a", { href }, children) });
    const cycle = scenario === "empty-events"
      ? { name: "Synthetic cycle", status: "DRAFT", opensAt: null, closesAt: null }
      : scenario === "announced-winter"
        ? { name: "Fall 2026 Rush", status: "OPEN", opensAt: null, closesAt: "2026-09-11T15:00:00Z" }
        : null;
    t.mock.module("@/lib/public-recruitment", { namedExports: { ...recruitment, fetchPublicRecruitment: async () => ({ kind: unavailable ? "unavailable" : "available", cycle, events: [] }) } });
    const { default: JoinPage } = await import(`./page.tsx?case=${scenario}`);
    const html = renderToStaticMarkup(await JoinPage());
    if (unavailable) {
      assert.match(html, /We couldn’t load this cycle’s dates/);
      assert.match(html, /Reload dates/);
      assert.match(html, /Email the Board/);
      assert.match(html, /Check Application Availability/);
      assert.doesNotMatch(html, /The Board has not published events/);
      assert.doesNotMatch(html, /Applications are closed/);
    } else if (scenario === "no-cycle") {
      assert.match(html, /No recruitment cycle is currently published/);
      assert.match(html, /Ask About Recruitment/);
      assert.doesNotMatch(html, /join the interest list|get recruitment updates|recruitment-updates/i);
      assert.doesNotMatch(html, /for this cycle yet/);
    } else if (scenario === "announced-winter") {
      for (const event of ["Union Winterfest", "North Winterfest", "Mass Meeting", "Professional Panel", "Meet the Members"]) {
        assert.ok(html.includes(event), event);
      }
      assert.doesNotMatch(html, /Fall 2026|Application Hash|Applications closed|recruitment-updates/);
    } else {
      assert.match(html, /Dates go up here as soon as the Board sets them/);
      assert.match(html, /Join The Interest List/);
      assert.doesNotMatch(html, /We couldn’t load this cycle’s dates/);
    }
  });
}

test("Join gives its countdown a link to the application", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-08-31") });
  t.mock.module("next/image", { defaultExport: ({ src, alt }: { src: string; alt: string }) => createElement("img", { src, alt }) });
  t.mock.module("next/link", { defaultExport: ({ href, children }: { href: string; children: ReactNode }) => createElement("a", { href }, children) });
  const countdowns: unknown[] = [];
  t.mock.module("@/components/application-countdown", { defaultExport: (props: unknown) => { countdowns.push(props); return null; } });
  const opensAt = "2027-09-01T01:00:00Z";
  const cycle = { name: "Synthetic cycle", status: "OPEN", opensAt, closesAt: "2027-09-10T01:00:00Z" };
  t.mock.module("@/lib/public-recruitment", { namedExports: { ...recruitment, fetchPublicRecruitment: async () => ({ kind: "available", cycle, events: [] }) } });
  const { default: JoinPage } = await import("./page.tsx?case=countdown" as string);
  renderToStaticMarkup(await JoinPage());
  assert.deepEqual(countdowns, [{ opensAt, applyHref: "/apply" }]);
});

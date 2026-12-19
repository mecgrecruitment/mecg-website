import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import ts from "typescript";
import { workspaceCycleFixture } from "@/lib/workspace-cycle-fixture";

type LoadResult = { format: string; shortCircuit?: boolean; source?: string };
type LoadHook = (url: string, context: unknown, next: (url: string, context: unknown) => LoadResult) => LoadResult;
const { registerHooks } = nodeModule as unknown as { registerHooks: (hooks: { load: LoadHook }) => void };
registerHooks({ load(url, context, next) {
  const path = url.split("?")[0]!;
  if (path.endsWith(".css")) return { format: "module", shortCircuit: true, source: "" };
  if (!path.endsWith(".tsx")) return next(url, context);
  if (path.endsWith("/logout-button.tsx")) return { format: "module", shortCircuit: true, source: "export default function Stub() {return null;}" };
  if (path.endsWith("/pill-nav.tsx")) return { format: "module", shortCircuit: true, source: `import {createElement} from 'react'; export default function Stub({links}) {return createElement('nav',null,links.map(([href,label])=>createElement('a',{href,key:href},label)));}` };
  if (path.endsWith("/workspace-cycle-switcher.tsx")) return { format: "module", shortCircuit: true, source: `import {createElement} from 'react'; export default function Stub({cycles,cycleId}) {return createElement('select',{'aria-label':'Cohort',defaultValue:cycleId},cycles.map(cycle=>createElement('option',{key:cycle.id,value:cycle.id},cycle.name)));}` };
  return { format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(fileURLToPath(path), "utf8"), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText };
} });

test("the shared navigation is built once from the URL's cohort and lists every openable cohort", async (t) => {
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("next/headers", { namedExports: { headers: async () => new Headers() } });
  const search = "cycleId=old-cycle";
  t.mock.module("next/navigation", { namedExports: { usePathname: () => "/admin/settings", useSearchParams: () => new URLSearchParams(search), useRouter: () => ({ refresh() {}, push() {} }), notFound: () => { throw new Error("NOT_FOUND"); } } });
  // Next's image component is compiled by its bundler; this Node-only test
  // verifies cohort navigation, so retain the native image at that boundary.
  t.mock.module("next/image", { defaultExport: ({ src, alt }: { src: string; alt: string }) => createElement("img", { src, alt }) });
  const user = { ...workspaceCycleFixture, memberships: workspaceCycleFixture.memberships.map((membership) => membership.cycleId === "draft-cycle" ? { ...membership, role: "MEMBER" as const } : membership) };
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => user } });
  t.mock.module("@/lib/workspace-context", { namedExports: { loadWorkspaceContext: async () => ({ data: { cycleId: "old-cycle", hasGroupCaseWork: true, hasSpeedDatingRound: true, hasGradingEvent: true }, error: null }) } });
  t.mock.module("@/lib/engagement/lead-nav", { namedExports: { leadsAnyProject: async () => true } });
  t.mock.module("@/lib/workspace-cycle", { namedExports: { requestedWorkspaceCycleId: async () => "old-cycle" } });
  const { default: Nav } = await import("./workspace-nav");
  const html = renderToStaticMarkup(await Nav() as ReturnType<typeof createElement>);
  for (const path of ["/member", "/admin", "/admin/rounds", "/member/group-case", "/member/speed-dating", "/admin/settings", "/admin/people", "/admin/messages", "/member/benefits", "/member/resources", "/member/projects", "/member/consulting", "/admin/referrals", "/admin/decisions"]) assert.ok(html.includes(`href="${path}?cycleId=old-cycle"`), path);
  assert.ok(html.includes('href="/admin?cycleId=old-cycle#applicants"'), "the applicant roster is a section of Home");
  assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1, "exactly one current link");
  assert.match(html, /aria-current="page"[^>]*><svg[^>]*>.*?<span>Settings<\/span>/);
  assert.match(html, /value="old-cycle" selected/);
  assert.match(html, /value="live-cycle"/);
  assert.match(html, /value="draft-cycle"/, "the switcher lists every cohort the person can open, whatever the page");
});

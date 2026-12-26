import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import test from "node:test";
import { promisify } from "node:util";

// React's cache only works inside a server render, which needs Node's
// react-server condition, so this runs a real one in a child process (same
// approach as src/lib/public-recruitment.test.ts). The page, auth.ts and
// clerk-server.ts are the real files; Clerk and the database are faked.
const script = `
  import { readFileSync } from "node:fs";
  import { createRequire, registerHooks } from "node:module";
  import { mock } from "node:test";
  import { fileURLToPath } from "node:url";
  const require = createRequire(process.cwd() + "/package.json");
  const ts = require("typescript");
  const { createElement } = require("react");
  const { renderToReadableStream } = require("next/dist/compiled/react-server-dom-turbopack/server.node");

  registerHooks({
    load(url, context, nextLoad) {
      const path = url.split("?")[0];
      if (!path.endsWith(".tsx")) return nextLoad(url, context);
      const source = readFileSync(fileURLToPath(path), "utf8");
      // A server render never runs client components, only references them.
      if (/^["']use client["']/.test(source)) {
        return { format: "module", shortCircuit: true, source: "export default function Stub() { return null; }" };
      }
      const { outputText } = ts.transpileModule(source, {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
      });
      return { format: "module", shortCircuit: true, source: outputText };
    },
  });

  const ISSUER = "https://clerk.mecg.test";
  const calls = [];
  const answers = {
    // Never mapped, so any repeated identity lookup would provision again.
    actor_id: null,
    current_user_context: null,
    ensure_external_identity: "applicant-uuid",
    is_applicant: false,
    can_start_application: true,
    intake_schema: { open: true, cycleName: "Fall", questions: [] },
    my_headshot: false,
  };
  const rows = {
    profiles: { id: "applicant-uuid", display_name: "Ada", primary_email: "ada@example.invalid", active: true },
    memberships: [],
  };
  const answer = async (name, data) => {
    calls.push(name);
    await new Promise((resolve) => setImmediate(resolve));
    return { data, error: null };
  };
  const client = {
    rpc: (name) => answer(name, answers[name]),
    from: (table) => {
      const query = { select: () => query, eq: () => query, maybeSingle: () => query,
        then: (resolve, reject) => answer(table, rows[table]).then(resolve, reject) };
      return query;
    },
  };

  mock.module("server-only", { namedExports: {} });
  mock.module("next/image", { defaultExport: () => null });
  mock.module("next/link", { defaultExport: () => null });
  mock.module("next/navigation", { namedExports: { redirect: (to) => { throw new Error("redirected to " + to); } } });
  mock.module("@clerk/nextjs/server", { namedExports: {
    auth: async () => ({ userId: "user_1", sessionClaims: { iss: ISSUER, sub: "user_1" } }),
    currentUser: async () => ({
      id: "user_1", firstName: "Ada", lastName: null, username: null, externalId: null, primaryEmailAddressId: "idn_1",
      emailAddresses: [{ id: "idn_1", emailAddress: "ada@example.invalid", verification: { status: "verified" } }],
    }),
  } });
  mock.module("@/lib/env", { namedExports: {
    hasClerkConfiguration: () => true, hasClerkRuntimeConfiguration: () => true, requireClerkIssuer: () => ISSUER,
  } });
  mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => client } });
  mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => client } });
  mock.module("@/lib/supabase/public", { namedExports: { createPublicClient: () => client } });
  mock.module("@/lib/public-recruitment", { namedExports: {
    ...await import("@/lib/public-recruitment"),
    fetchPublicRecruitment: async () => ({ kind: "unavailable", cycle: null, events: [] }),
  } });

  const { default: ApplyPage } = await import("@/app/apply/page");
  const errors = [];
  const output = await new Response(renderToReadableStream(createElement(ApplyPage), {}, {
    onError: (error) => { errors.push(String(error)); },
  })).text();
  const rendered = calls.splice(0);
  // The same page outside a render has no shared cache, which shows the count can catch duplicates.
  await ApplyPage();
  console.log(JSON.stringify({ errors, signedIn: output.includes("ada@example.invalid"), rendered, uncached: calls }));
`;

test("a first sign-in provisions the identity exactly once per render", async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    "--conditions=react-server", "--experimental-test-module-mocks", "--import", "./scripts/esm-loader.mjs", "--input-type=module", "--eval", script,
  ], { env: { ...process.env, NODE_TEST_CONTEXT: undefined } });
  const { errors, signedIn, rendered, uncached } = JSON.parse(stdout) as {
    errors: string[]; signedIn: boolean; rendered: string[]; uncached: string[];
  };
  const count = (calls: string[], name: string) => calls.filter((call) => call === name).length;
  assert.deepEqual(errors, []);
  assert.equal(signedIn, true, "the applicant must reach the signed-in page");
  assert.equal(count(rendered, "ensure_external_identity"), 1);
  assert.equal(count(rendered, "current_user_context"), 1);
  assert.ok(count(uncached, "ensure_external_identity") > 1, "without cache the fake database must see duplicates");
});

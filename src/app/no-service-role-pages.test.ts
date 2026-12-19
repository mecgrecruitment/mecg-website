import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";

// A page renders with the signed-in person's own authority. The service-role
// client bypasses row security, so a page that imports it can show anyone's data
// to anyone who can load the URL. Pages (and layouts) read through query
// functions instead; routes and jobs may use the service client.
const root = new URL(".", import.meta.url).pathname;

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* walk(path);
    else yield path;
  }
}

const SERVICE_CLIENT = /(?:from\s+|import\s*\(\s*|import\s+|require\s*\(\s*)["'](?:@\/lib\/supabase\/admin|(?:\.{1,2}\/)+(?:lib\/)?supabase\/admin)(?:\.[jt]sx?)?["']/;

test("no page or layout under src/app imports the service-role Supabase client", () => {
  const files = [...walk(root)].filter((file) => /(?:^|\/)(?:page|layout)\.(?:tsx|ts|jsx|js)$/.test(file));
  assert.ok(files.length > 20, "the scan found the pages");
  const offenders = files.filter((file) => SERVICE_CLIENT.test(readFileSync(file, "utf8"))).map((file) => relative(root, file));
  assert.deepEqual(offenders, []);
});

test("the check recognises each way a page could import the client", () => {
  for (const line of [
    'import { createAdminClient } from "@/lib/supabase/admin";',
    "import { createAdminClient } from '@/lib/supabase/admin'",
    'import { createAdminClient } from "../../../lib/supabase/admin";',
    'const { createAdminClient } = await import("@/lib/supabase/admin");',
    'import "@/lib/supabase/admin";',
  ]) assert.match(line, SERVICE_CLIENT, line);
  assert.doesNotMatch('import { createClient } from "@/lib/supabase/server";', SERVICE_CLIENT);
  assert.doesNotMatch('import { administrator } from "@/lib/admin-helpers";', SERVICE_CLIENT);
});

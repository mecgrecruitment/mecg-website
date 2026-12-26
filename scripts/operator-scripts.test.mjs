import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { cleanupFailures } from "./lib/cleanup-failures.mjs";
import { ledgerDrift } from "./lib/migration-ledger.mjs";

const run = promisify(execFile);
const script = (name) => fileURLToPath(new URL(name, import.meta.url));
const scratch = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "operator-scripts-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
};

test("a missing or empty migration list is an error, not parity", () => {
  for (const output of [{}, { migrations: [] }, { items: [{ local: "1", remote: "1" }] }]) assert.throws(() => ledgerDrift(output), /missing or empty/);
  assert.equal(ledgerDrift({ migrations: [{ local: "1", remote: "1" }] }), false);
  assert.equal(ledgerDrift({ migrations: [{ local: "1", remote: "" }] }), true);
});

test("a delete that resolves with an error counts as a failed cleanup", () => {
  const results = [{ status: "fulfilled", value: { error: "fetch failed" } }, { status: "rejected", reason: "boom" }, { status: "fulfilled", value: { error: null } }];
  assert.deepEqual(cleanupFailures(results), ["fetch failed", "boom"]);
});

test("rush:top lists GROUP_CASE and asks only for this cycle's check-ins", async (t) => {
  const requests = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    const table = url.pathname.split("/").at(-1);
    requests.push({ table, params: url.searchParams });
    const rows = {
      rush_cycles: [{ id: "c1", name: "Sample cycle", status: "OPEN" }],
      events: [{ id: "e1", name: "Sample night", kind: "INFO", starts_at: "2026-09-01T00:00:00Z" }],
    }[table] ?? [];
    response.writeHead(200, { "content-type": "application/json", "content-range": "0-0/0" });
    response.end(JSON.stringify(rows));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  const { stdout } = await run(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", script("rush-top.mjs")], {
    env: { PATH: process.env.PATH, RUSH_TOP_ONCE: "1", NEXT_PUBLIC_MECG_SUPABASE_URL: url, NEXT_PUBLIC_MECG_SUPABASE_ANON_KEY: "synthetic", MECG_SUPABASE_SERVICE_ROLE_KEY: "synthetic" },
    timeout: 30_000,
  });
  assert.match(stdout, /GROUP_CASE/);
  const checkins = requests.filter((request) => request.table === "checkins");
  assert.ok(checkins.length);
  for (const request of checkins) assert.match(request.params.get("event_id") ?? "", /^in\.\("?e1"?\)$/);
});

test("key sync replaces a stale MECG_ browser key as well", async (t) => {
  const root = await scratch(t);
  await mkdir(join(root, "scripts"));
  await mkdir(join(root, "bin"));
  await copyFile(script("sync-supabase-public-key.mjs"), join(root, "scripts/sync.mjs"));
  await writeFile(join(root, "bin/supabase"), `#!/bin/sh\necho '[{"type":"publishable","api_key":"sb_publishable_new"}]'\n`);
  await chmod(join(root, "bin/supabase"), 0o755);
  await writeFile(join(root, ".env.local"), 'NEXT_PUBLIC_SUPABASE_ANON_KEY="old"\nNEXT_PUBLIC_MECG_SUPABASE_ANON_KEY="old"\n');
  await run(process.execPath, [join(root, "scripts/sync.mjs")], { env: { PATH: `${join(root, "bin")}:${process.env.PATH}` } });
  assert.equal(await readFile(join(root, ".env.local"), "utf8"), 'NEXT_PUBLIC_SUPABASE_ANON_KEY="sb_publishable_new"\nNEXT_PUBLIC_MECG_SUPABASE_ANON_KEY="sb_publishable_new"\n');
});

test("user migration keeps a damaged manifest and records why a user failed", async (t) => {
  const root = await scratch(t);
  const input = join(root, "export.json");
  const manifest = join(root, "manifest.json");
  await writeFile(input, JSON.stringify([{ id: "00000000-0000-4000-8000-000000000001", email: "dana@example.invalid" }]));
  const migrate = () => run(process.execPath, [script("migrate-auth-users.mjs"), "--input", input, "--manifest", manifest, "--apply"], {
    // Nothing listens on port 1, so the first request fails without leaving the machine.
    env: { PATH: process.env.PATH, CLERK_SECRET_KEY: "sk_test_synthetic", CLERK_ISSUER: "https://clerk.invalid", NEXT_PUBLIC_MECG_SUPABASE_URL: "http://127.0.0.1:1", MECG_SUPABASE_SERVICE_ROLE_KEY: "synthetic" },
    timeout: 60_000,
  });

  await writeFile(manifest, '{"version":1,"users":{');
  await assert.rejects(migrate(), /SyntaxError/);
  assert.equal(await readFile(manifest, "utf8"), '{"version":1,"users":{');

  await rm(manifest);
  await assert.rejects(migrate(), (error) => /fetch failed/.test(error.stderr));
  const entry = Object.values(JSON.parse(await readFile(manifest, "utf8")).users)[0];
  assert.equal(entry.status, "failed");
  assert.match(entry.error, /fetch failed/);
  assert.doesNotMatch(entry.error, /dana@/);
});

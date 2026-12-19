import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

const project = "mecg-authenticated-release";

export function localReleaseTarget(directory) {
  if (!directory) throw new Error(`Pass the local Supabase directory for ${project}`);
  const cwd = resolve(directory);
  const config = readFileSync(resolve(cwd, "supabase/config.toml"), "utf8");
  assert.equal(config.match(/^project_id\s*=\s*"([^"]+)"/m)?.[1], project,
    "Rehearsal requires the dedicated disposable project");
  const status = JSON.parse(execFileSync(process.env.MECG_SUPABASE_CLI || "supabase", ["status", "-o", "json"], {
    cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 15_000,
  }));
  const apiUrl = localRehearsalUrl(status.API_URL);
  assert.ok(status.SERVICE_ROLE_KEY && status.ANON_KEY, "Local Auth and API services must both be running");
  return { apiUrl, publicKey: status.ANON_KEY, serviceKey: status.SERVICE_ROLE_KEY };
}

export function localRehearsalUrl(value) {
  const url = new URL(value);
  assert.equal(url.protocol, "http:");
  assert.equal(url.hostname, "127.0.0.1", "Rehearsal only connects to loopback");
  assert.ok(!url.username && !url.password && !url.search && !url.hash && url.pathname === "/");
  return url;
}

export function localReleaseClient(apiUrl, key) {
  return createClient(apiUrl.origin, key, {
    db: { schema: "rush" },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function result(step, request) {
  const { data, error } = await request;
  if (error) throw new Error(`${step} failed (${error.code ?? "provider"}): ${error.message}`);
  return data;
}

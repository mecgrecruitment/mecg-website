import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  fetchWithTimeout,
  loadSupabaseEnv,
  requireServiceRoleKey,
} from "./lib/supabase-env.mjs";

import { checkProjectKeys, checkedOrigin, checkedProject, supabaseTarget } from "./lib/supabase-target.mjs";

function fail(message) {
  console.error(`Supabase project check failed: ${message}`);
  process.exit(1);
}

const root = resolve(import.meta.dirname, "..");
let target;
let env;
let origin;
try {
  target = supabaseTarget(process.argv.slice(2));
  env = loadSupabaseEnv(root);
  const link = resolve(root, "supabase/.temp/project-ref");
  if (!existsSync(link)) throw new Error("No CLI project is linked");
  origin = checkedOrigin(target, env.url, readFileSync(link, "utf8").trim());
} catch (error) {
  fail(error.message);
}

let projects;
try {
  projects = JSON.parse(
    execFileSync("supabase", ["projects", "list", "--output", "json"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }),
  );
} catch {
  fail("the CLI could not confirm the linked project with Supabase");
}

let project;
try {
  project = checkedProject(target, projects);
} catch (error) {
  fail(error.message);
}

let projectKeys;
try {
  projectKeys = JSON.parse(
    execFileSync(
      "supabase",
      [
        "projects",
        "api-keys",
        "--project-ref",
        target.ref,
        "--output",
        "json",
      ],
      {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      },
    ),
  );
} catch {
  fail("the CLI could not confirm the MECG Recruitment API keys");
}

let serviceRoleKey;
try {
  serviceRoleKey = requireServiceRoleKey(env.serviceRoleKey);
  checkProjectKeys(target, projectKeys, env.anonKey, serviceRoleKey);
} catch (error) {
  fail(error.message);
}

let schemaResponse;
try {
  schemaResponse = await fetchWithTimeout(`${origin}/rest/v1/rush_cycles?select=id&limit=0`, {
    redirect: "error",
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Accept-Profile": "rush",
    },
  });
} catch {
  fail("the rush schema could not be reached through the Supabase API");
}

if (!schemaResponse.ok) {
  fail(`the rush schema API returned HTTP ${schemaResponse.status}`);
}

console.log(
  `Verified MECG ${target.environment} (${project.ref}) is linked, configured, ${project.status}, and serving the rush schema.`,
);

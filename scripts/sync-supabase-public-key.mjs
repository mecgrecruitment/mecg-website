import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const PROJECT_REF = "chrxtsohxazngabdcpzb";
const root = resolve(import.meta.dirname, "..");
const envPath = resolve(root, ".env.local");

if (!existsSync(envPath)) {
  console.error("Cannot sync the Supabase public key because .env.local is missing.");
  process.exit(1);
}

const keys = JSON.parse(
  execFileSync(
    "supabase",
    ["projects", "api-keys", "--project-ref", PROJECT_REF, "--output", "json"],
    { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  ),
);
const publicKey = keys.find(({ type }) => type === "publishable")?.api_key;

if (!publicKey) {
  console.error("MECG Recruitment does not have a publishable API key.");
  process.exit(1);
}

const source = readFileSync(envPath, "utf8");
// The MECG_ name wins at runtime (src/lib/supabase/env.ts), so a stale one is replaced too.
let updated = source;
for (const name of ["NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_MECG_SUPABASE_ANON_KEY"]) {
  const line = new RegExp(`^${name}=.*$`, "gmu");
  const setting = `${name}="${publicKey}"`;
  if (line.test(updated)) updated = updated.replace(line, setting);
  else if (name === "NEXT_PUBLIC_SUPABASE_ANON_KEY") updated = `${updated.trimEnd()}\n${setting}\n`;
}

writeFileSync(envPath, updated, { mode: 0o600 });
console.log("Updated .env.local with the MECG Recruitment publishable key.");

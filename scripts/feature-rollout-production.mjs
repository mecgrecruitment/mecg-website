import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const production = "chrxtsohxazngabdcpzb";
const staging = "pvyrzwxivtngguvopuiz";
const plans = {
  engagement: ["20261118030000"],
  closeout: ["20261118060000"],
  remaining: [
    "20261118070000", "20261118090000", "20261118110000", "20261118130000",
    "20261118150000", "20261118170000", "20261118190000", "20261118210000",
    "20261203120000", "20261203130000", "20261203140000",
  ],
};
const stage = process.argv[2];
const expected = plans[stage];
const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!Object.hasOwn(plans, stage) || !token || !process.env.SUPABASE_DB_PASSWORD || !process.env.RUNNER_TEMP) {
  throw new Error("A reviewed rollout phase and protected runner credentials are required.");
}
const versions = readdirSync("supabase/migrations").filter((name) => /^\d{14}_.*\.sql$/.test(name)).sort();
const files = new Map(versions.map((name) => [name.slice(0, 14), name]));
if (files.size !== versions.length) throw new Error("Duplicate source migration version.");

async function ledger(ref) {
  const response = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: "select version from supabase_migrations.schema_migrations order by version" }),
  });
  if (!response.ok) throw new Error(`Migration ledger could not be verified (HTTP ${response.status}).`);
  const versions = await response.json();
  if (!Array.isArray(versions) || versions.some(({ version }) => !/^\d{14}$/.test(version))) {
    throw new Error("Unexpected migration ledger format.");
  }
  return versions.map(({ version }) => version);
}

const same = (first, second) => first.join(",") === second.join(",");
if (!same(await ledger(staging), [...files.keys()])) throw new Error("The staged database does not have this exact migration set.");
const allowed = Object.values(plans).flat();
const index = allowed.indexOf(expected[0]);
const baseline = [...files.keys()].filter((version) => !allowed.includes(version));
const initial = await ledger(production);
const prior = [...baseline, ...allowed.slice(0, index)].sort();
const pending = expected.filter((version) => !initial.includes(version));
if (!same(initial, [...prior, ...expected.filter((version) => initial.includes(version))].sort())) {
  throw new Error("Live ledger differs from the expected state for this rollout phase.");
}
console.log("Reviewed pending migrations", pending);
if (!pending.length) process.exit(0);

const isolated = mkdtempSync(join(process.env.RUNNER_TEMP, "mecg-migrations-"));
try {
  mkdirSync(join(isolated, "supabase", "migrations"), { recursive: true });
  copyFileSync("supabase/config.toml", join(isolated, "supabase", "config.toml"));
  for (const version of [...initial, ...pending]) {
    const name = files.get(version);
    if (!name) throw new Error("Migration source is missing.");
    copyFileSync(join("supabase", "migrations", name), join(isolated, "supabase", "migrations", name));
  }
  const cli = (...args) => execFileSync("supabase", args, { cwd: isolated, stdio: "inherit" });
  cli("link", "--project-ref", production);
  cli("db", "push", "--linked", "--dry-run");
  if (!same(await ledger(production), initial)) throw new Error("The live ledger changed during the dry run.");
  cli("db", "push", "--linked", "--yes");
  if (!same(await ledger(production), [...prior, ...expected].sort())) {
    throw new Error("Production migration postflight did not match the approved phase.");
  }
  console.log("Production postflight verified", stage);
} finally {
  rmSync(isolated, { recursive: true, force: true });
}

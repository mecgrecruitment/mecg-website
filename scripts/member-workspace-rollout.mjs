import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";

const production = "chrxtsohxazngabdcpzb";
const staging = "pvyrzwxivtngguvopuiz";
const approved = ["20261217140000", "20261217200000"];
const stagingCatchup = [
  "20261206120000", // Site insights
  "20261215143000", // Hash ballot reveal
  "20261215150000", // AI Lab retirement
  "20261215180000", // Recruitment dashboard summary
  "20261216020000", // Private Hash tally
];
const source = "93130f3e0e5d71f5e8d45f4db853bfffef8e16ba";
const token = process.env.SUPABASE_ACCESS_TOKEN;
const mode = process.argv[2];
if (!token || !["staging", "production"].includes(mode) ||
    process.env.GITHUB_REPOSITORY !== "mecgrecruitment/mecg-website") {
  throw new Error("Expected the authorized GitHub release runner.");
}
execFileSync("git", ["diff", "--exit-code", source, "--", "supabase/migrations", "supabase/config.toml"], { stdio: "inherit" });

async function api(path, query) {
  const response = await fetch(`https://api.supabase.com/v1${path}`, {
    method: query ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: query ? JSON.stringify({ query }) : undefined,
  });
  if (!response.ok) throw new Error(`Supabase request returned HTTP ${response.status} for ${path}`);
  return response.json();
}

const local = readdirSync("supabase/migrations")
  .filter((name) => /^\d{14}_.*\.sql$/.test(name))
  .map((name) => name.slice(0, 14)).sort();
if (new Set(local).size !== local.length || approved.some((version) => !local.includes(version))) {
  throw new Error("Approved migration sources could not be identified uniquely.");
}

async function inspect(label, ref) {
  const rows = await api(`/projects/${ref}/database/query/read-only`, "select version from supabase_migrations.schema_migrations order by version");
  if (!Array.isArray(rows) || rows.some(({ version }) => !/^\d{14}$/.test(version))) {
    throw new Error("Unrecognized migration ledger response.");
  }
  const remote = rows.map(({ version }) => version);
  const missing = local.filter((version) => !remote.includes(version));
  const extra = remote.filter((version) => !local.includes(version));
  console.log(label, JSON.stringify({ missing, extra }));
  return { remote, missing, extra };
}

const stageDetails = await api(`/projects/${staging}`);
const prodDetails = await api(`/projects/${production}`);
if (stageDetails.name !== "mecg-website-staging" ||
    stageDetails.organization_slug !== prodDetails.organization_slug ||
    [stageDetails, prodDetails].some(({ status }) => status !== "ACTIVE_HEALTHY")) {
  throw new Error("The expected staging and production project identities or health could not be verified.");
}
const initialStage = await inspect("staging", staging);
const initialProd = await inspect("production", production);
const stagingAllowed = [...approved, ...stagingCatchup.filter((version) => initialProd.remote.includes(version))];
for (const [state, allowed] of [[initialStage, stagingAllowed], [initialProd, approved]]) {
  if (state.extra.length || state.missing.some((version) => !allowed.includes(version))) {
    throw new Error("The ledger contains drift outside the approved migration pair.");
  }
  if (state.missing.some((version) => version < state.remote.at(-1))) {
    throw new Error("A pending version falls before the latest applied migration.");
  }
}
if (mode === "production" && initialStage.missing.length) {
  throw new Error("Staging must already match the approved migration set.");
}
const ref = mode === "staging" ? staging : production;
const initial = mode === "staging" ? initialStage : initialProd;
const cli = (...args) => execFileSync("supabase", args, { stdio: "inherit" });
if (initial.missing.length) {
  cli("link", "--project-ref", ref);
  cli("db", "push", "--linked", "--dry-run");
  if (JSON.stringify((await inspect(mode, ref)).remote) !== JSON.stringify(initial.remote)) {
    throw new Error("The ledger changed during the dry run.");
  }
  cli("db", "push", "--linked", "--yes");
}
const final = await inspect(mode, ref);
if (final.missing.length || final.extra.length) throw new Error("Migration postflight did not match the reviewed source.");
const [runtime] = await api(`/projects/${ref}/database/query/read-only`, `
  select
    not has_function_privilege('authenticated', 'rush.member_tool_workspace(text,text)', 'execute') as retired,
    has_function_privilege('anon', 'rush.submit_client_feedback(text,jsonb)', 'execute') as feedback_available,
    has_function_privilege('authenticated', 'rush.placements_map()', 'execute') as map_available,
    not has_function_privilege('anon', 'rush.placements_map()', 'execute') as map_private,
    not has_table_privilege('authenticated', 'rush.placements', 'select') as direct_read_denied
`);
if (!runtime || Object.values(runtime).some((pass) => pass !== true)) {
  throw new Error("The migrated RPC privilege checks failed.");
}
console.log(mode, "migration ledger and RPC privilege checks passed.");

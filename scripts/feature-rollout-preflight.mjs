import { readdirSync } from "node:fs";

const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token) throw new Error("The Supabase Management API credential is missing.");
const production = "chrxtsohxazngabdcpzb";

async function management(path, options = {}) {
  const response = await fetch(`https://api.supabase.com/v1${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!response.ok) return { status: response.status };
  return { status: response.status, data: await response.json() };
}

const projects = await management("/projects");
const project = projects.data?.find(({ ref, id }) => (ref ?? id) === production);
console.log("Project inventory", projects.status, projects.data
  ?.filter(({ organization_id, name }) =>
    (project?.organization_id && organization_id === project.organization_id) || /mecg/i.test(name))
  .map(({ name, ref, id, status, database }) => ({ name, ref: ref ?? id, status, pg: database?.version })));
const branches = await management(`/projects/${production}/branches`);
console.log("Database branches", branches.status, branches.data
  ?.map(({ name, project_ref, is_default, status }) => ({ name, project_ref, is_default, status })));

const query = {
  method: "POST",
  body: JSON.stringify({ query: "select version from supabase_migrations.schema_migrations order by version" }),
};
let ledger = await management(`/projects/${production}/database/query/read-only`, query);
if (!Array.isArray(ledger.data)) {
  ledger = await management(`/projects/${production}/database/query`, query);
}
if (!Array.isArray(ledger.data) || ledger.data.some(({ version }) => !/^\d{14}$/.test(version))) {
  throw new Error(`Could not verify the production migration ledger (HTTP ${ledger.status}).`);
}
const remote = ledger.data.map(({ version }) => version);
const local = readdirSync("supabase/migrations")
  .filter((name) => /^\d{14}_.*\.sql$/.test(name))
  .map((name) => name.slice(0, 14));
console.log(JSON.stringify({
  localOnly: local.filter((version) => !remote.includes(version)),
  remoteOnly: remote.filter((version) => !local.includes(version)),
  highestApplied: remote.at(-1),
}));

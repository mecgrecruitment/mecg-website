import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { setTimeout } from "node:timers/promises";

const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token) throw new Error("The Supabase Management API credential is missing.");
const production = "chrxtsohxazngabdcpzb";
const stagingName = "mecg-website-staging";
const refOf = ({ ref, id }) => ref ?? id;
async function api(path, options = {}) {
  const response = await fetch(`https://api.supabase.com/v1${path}`, {
    ...options, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!response.ok) throw new Error(`Supabase ${options.method ?? "GET"} ${path} returned HTTP ${response.status}`);
  return response.status === 204 ? null : response.json();
}

const projects = await api("/projects");
const parent = projects.find((project) => refOf(project) === production);
if (!parent?.organization_slug || parent.status !== "ACTIVE_HEALTHY") {
  throw new Error("The known production project did not verify.");
}
const organization = await api(`/organizations/${encodeURIComponent(parent.organization_slug)}`);
console.log("MECG Supabase plan:", organization.plan);
if (organization.plan !== "free") throw new Error("This rollout does not provision a billable staging project.");
const sameOrganization = projects.filter((project) => project.organization_slug === parent.organization_slug);
if (sameOrganization.some(({ name }) => name === stagingName)) {
  throw new Error("A staging project already exists; reconcile the project before provisioning again.");
}
if (sameOrganization.filter(({ status }) => status !== "INACTIVE").length >= 2) {
  throw new Error("No free staging project slot is available in the target organization.");
}

const password = randomBytes(35).toString("base64url");
const resource = await api("/projects", {
  method: "POST",
  body: JSON.stringify({
    name: stagingName, organization_slug: parent.organization_slug,
    region: parent.region, plan: "free", db_pass: password,
  }),
});
const ref = refOf(resource);
if (!/^[a-z]{20}$/.test(ref) || ref === production) throw new Error("The staging project reference did not verify.");
console.log("Created empty staging project:", ref);
for (let attempt = 0; attempt < 30; attempt++) {
  const stage = await api(`/projects/${ref}`);
  if (stage.status === "ACTIVE_HEALTHY") {
    console.log(`::add-mask::${password}`);
    appendFileSync(process.env.GITHUB_ENV, `MECG_STAGING_REF=${ref}\nSUPABASE_DB_PASSWORD=${password}\n`);
    process.exit(0);
  }
  if (["INIT_FAILED", "REMOVED"].includes(stage.status)) throw new Error(`Staging provisioning failed: ${stage.status}`);
  await setTimeout(10_000);
}
throw new Error("Staging provisioning did not finish within five minutes.");

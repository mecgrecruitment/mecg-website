// Inspect the dedicated staging database without exposing records or Vault values.
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { MECG_STAGING_PROJECT_REF } from "./release-config.mjs";

export function validateDrainUrl(value) {
  if (value === undefined) return null;
  const url = URL.parse(value);
  if (!url || !/^https:\/\/[a-z0-9.-]+\/api\/jobs\/drain$/.test(value)
    || /^(?:[^.]+\.)*mecgmichigan\.com$/.test(url.hostname)
    || /^(?:mecg-website|mecg-website-three|mecg-website-mecg-recruitment|mecg-website-git-main-mecg-recruitment)\.vercel\.app$/.test(url.hostname)) {
    throw new Error("Use the isolated staging HTTPS URL for /api/jobs/drain.");
  }
  return value;
}

export function assessStagingReadiness(localVersions, snapshot, { drainUrl } = {}) {
  const validVersions = (versions) => Array.isArray(versions) && versions.length > 0
    && versions.every((value) => typeof value === "string" && /^\d{14}$/.test(value));
  const flags = ["drain_url_set", "drain_secret_set", "drain_target_matches", "drain_settings_unique", "cron_catalog", "pg_net_available", "scheduled"];
  if (!validVersions(snapshot?.versions) || !validVersions(localVersions)
    || flags.some((key) => typeof snapshot[key] !== "boolean")
    || ["applications", "auth_users", "stored_files"].some((key) => !Number.isSafeInteger(snapshot[key]) || snapshot[key] < 0)) {
    throw new Error("Could not verify the staging metadata and migration ledgers.");
  }

  const projectVersions = new Set(snapshot.versions);
  const releaseVersions = new Set(localVersions);
  if (projectVersions.size !== snapshot.versions.length || releaseVersions.size !== localVersions.length) {
    throw new Error("Could not verify the staging metadata and migration ledgers.");
  }
  const pending = localVersions.filter((version) => !projectVersions.has(version));
  const unexpected = snapshot.versions.filter((version) => !releaseVersions.has(version));
  const issues = [];
  if (pending.length) issues.push(`Staging is missing ${pending.length} release ${pending.length === 1 ? "migration" : "migrations"}.`);
  if (unexpected.length) issues.push(`Staging has migration versions absent from the release (${unexpected.join(", ")}).`);
  if (!snapshot.drain_url_set) issues.push("Staging Vault is missing a nonblank job_drain_url.");
  if (!snapshot.drain_secret_set) issues.push("Staging Vault is missing a nonblank job_drain_secret.");
  if (!snapshot.drain_settings_unique) issues.push("Staging Vault contains duplicate drain settings.");
  if (!drainUrl) issues.push("Pass the isolated staging drain URL to verify the configured target.");
  if (drainUrl && snapshot.drain_url_set && !snapshot.drain_target_matches) {
    issues.push("The configured drain target differs from the expected staging URL.");
  }
  if (!snapshot.pg_net_available) issues.push("pg_net is unavailable in staging.");
  if (!snapshot.scheduled) issues.push("The active per-minute rush-job-drain schedule is missing in staging.");
  return { issues, pending, applied: projectVersions.size };
}

function selectOne(root, sql) {
  try {
    const response = JSON.parse(execFileSync(process.env.MECG_SUPABASE_CLI || "supabase", [
      "db", "query", "--linked", "--project-ref", MECG_STAGING_PROJECT_REF, "--output-format", "json", sql,
    ], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 45_000 }));
    if (response.rows?.length !== 1) throw new Error("Unexpected result count");
    return response.rows[0];
  } catch (error) {
    const output = String(error.stderr ?? "") + String(error.stdout ?? "");
    const status = output.match(/unexpected (?:login role )?status (\d{3}):/)?.[1];
    throw new Error(status
      ? `Supabase returned HTTP ${status} while reading the dedicated staging project.`
      : "Could not read the dedicated staging project with the Supabase CLI.");
  }
}

function readSnapshot(root, drainUrl) {
  // The URL passed here has already been validated against a strict character
  // allowlist. Compare inside Postgres, returning only the result of equality.
  const targetMatches = drainUrl
    ? `exists (select 1 from drain where name = 'job_drain_url' and value = '${drainUrl}')`
    : "false";
  const snapshot = selectOne(root, `
    with drain as (
      select name, nullif(trim(decrypted_secret), '') as value
      from vault.decrypted_secrets where name in ('job_drain_url', 'job_drain_secret')
    )
    select
      array(select version from supabase_migrations.schema_migrations order by version) as versions,
      (select count(*)::int from rush.applications) as applications,
      (select count(*)::int from auth.users) as auth_users,
      (select count(*)::int from storage.objects) as stored_files,
      exists (select 1 from drain where name = 'job_drain_url' and value is not null) as drain_url_set,
      exists (select 1 from drain where name = 'job_drain_secret' and value is not null) as drain_secret_set,
      ${targetMatches} as drain_target_matches,
      (select count(*) = count(distinct name) from drain) as drain_settings_unique,
      to_regclass('cron.job') is not null as cron_catalog,
      to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is not null as pg_net_available
  `);
  const { scheduled } = snapshot.cron_catalog ? selectOne(root, `
    select count(*) = 1 and bool_and(schedule = '* * * * *'
      and trim(trailing ';' from trim(command)) = 'select rush.job_drain_ping()') as scheduled
    from cron.job where jobname = 'rush-job-drain' and active
  `) : { scheduled: false };
  return { ...snapshot, scheduled };
}

function main() {
  const { values } = parseArgs({ options: { "drain-url": { type: "string" } } });
  const drainUrl = validateDrainUrl(values["drain-url"]);
  const root = resolve(import.meta.dirname, "..");
  const versions = readdirSync(resolve(root, "supabase/migrations"))
    .filter((name) => name.endsWith(".sql")).map((name) => name.match(/^(\d{14})_.+\.sql$/)?.[1]).sort();
  const snapshot = readSnapshot(root, drainUrl);
  const { issues, applied } = assessStagingReadiness(versions, snapshot, { drainUrl });
  console.log(`Staging project ${MECG_STAGING_PROJECT_REF} has ${applied} applied migrations, ${snapshot.applications} applications, ${snapshot.auth_users} Auth users, and ${snapshot.stored_files} stored files.`);
  if (issues.length) {
    for (const issue of issues) console.error(issue);
    process.exitCode = 1;
  } else {
    console.log("Staging database metadata passed. Run the protected Clerk and mail delivery rehearsals to verify provider behavior.");
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

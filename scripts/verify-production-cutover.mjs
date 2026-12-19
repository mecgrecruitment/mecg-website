// Read-only preflight for the clean-slate back-office migration.
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const projectRef = "chrxtsohxazngabdcpzb";
const rollbackRevision = "e1f1aa7acd4e151f0c96d7c45f79f81f008e2247";
const rehearsedRevision = "bfd4401a6063772dbd323ecdfd6a7f4669dc0dc1";
const techChairVersion = "20261219120000";
const activeStatuses = ["OPEN", "IN_PROCESS", "DECISION_LOCK"];
const query = `
  select
    array(select version from supabase_migrations.schema_migrations order by version) as versions,
    (select count(*)::int from rush.rush_cycles where status = 'OPEN') as "OPEN",
    (select count(*)::int from rush.rush_cycles where status = 'IN_PROCESS') as "IN_PROCESS",
    (select count(*)::int from rush.rush_cycles where status = 'DECISION_LOCK') as "DECISION_LOCK",
    (select count(*)::int from rush.notification_outbox where status = 'PROCESSING') as processing_notifications
`;

function validLedger(versions) {
  return Array.isArray(versions) && versions.length > 0 && versions.every((version, index) =>
    typeof version === "string" && /^\d{14}$/.test(version) && (index === 0 || versions[index - 1] < version));
}

function sameVersions(left, right) {
  return left.length === right.length && left.every((version, index) => version === right[index]);
}

export function assessProductionCutover(localVersions, snapshot, { rehearsedVersions } = {}) {
  const counts = [...activeStatuses, "processing_notifications"];
  if (!validLedger(localVersions) || !validLedger(snapshot?.versions) ||
    counts.some((key) => !Number.isSafeInteger(snapshot[key]) || snapshot[key] < 0)) {
    throw new Error("The preflight could not verify both migration ledgers and all production status counts.");
  }

  const issues = [];
  const isPrefix = snapshot.versions.length <= localVersions.length &&
    snapshot.versions.every((version, index) => version === localVersions[index]);
  const releaseVersions = new Set(localVersions);
  const rehearsedOrder = rehearsedVersions !== undefined &&
    validLedger(rehearsedVersions) &&
    rehearsedVersions.every((version) => releaseVersions.has(version)) &&
    sameVersions(snapshot.versions, rehearsedVersions);
  const productionVersions = new Set(snapshot.versions);
  const acceptedOrder = rehearsedVersions === undefined ? isPrefix : rehearsedOrder;
  if (!acceptedOrder) {
    issues.push(rehearsedVersions === undefined
      ? "The production migration ledger is not an exact prefix of this release."
      : "The production migration ledger differs from the exact rehearsed order.");
    const productionOnly = snapshot.versions.filter((version) => !releaseVersions.has(version));
    if (productionOnly.length) issues.push(`Production-only migration version(s): ${productionOnly.join(", ")}.`);
    const newestProductionVersion = snapshot.versions.at(-1);
    const earlierPending = localVersions.filter((version) => version < newestProductionVersion && !productionVersions.has(version));
    if (earlierPending.length) {
      issues.push(`${earlierPending.length} unapplied release migration(s) precede the latest production version.`);
    }
  }
  for (const status of activeStatuses) {
    if (snapshot[status]) issues.push(`Production has ${snapshot[status]} cycle(s) in ${status}.`);
  }
  if (snapshot.processing_notifications) {
    issues.push(`The legacy outbox has ${snapshot.processing_notifications} notification(s) in PROCESSING.`);
  }
  return {
    issues,
    pending: acceptedOrder ? localVersions.filter((version) => !productionVersions.has(version)) : null,
    rehearsedOrder,
  };
}

function migrationVersions(names) {
  return names.filter((name) => name.endsWith(".sql"))
    .map((name) => name.match(/^(\d{14})_.+\.sql$/)?.[1])
    .sort();
}

function rehearsedLedger(root, migrationNames) {
  const migrationPath = "supabase/migrations";
  const git = (args) => execFileSync("git", args, {
    cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  });
  const versionsAt = (revision) => migrationVersions(
    git(["ls-tree", "-r", "--name-only", revision, "--", migrationPath])
      .trim().split("\n").map((path) => path.split("/").at(-1)),
  );
  try {
    const expectedFiles = new Map(git(["ls-tree", "-r", "-z", rehearsedRevision, "--", migrationPath])
      .split("\0").filter(Boolean).map((entry) => {
        const [metadata, path] = entry.split("\t");
        return [path, metadata.split(" ")[2]];
      }));
    const paths = migrationNames.map((name) => `${migrationPath}/${name}`);
    const actualHashes = git(["hash-object", "--no-filters", "--", ...paths]).trim().split("\n");
    const filesMatch = paths.length === expectedFiles.size &&
      actualHashes.length === paths.length &&
      paths.every((path, index) => expectedFiles.get(path) === actualHashes[index]);
    const expectedProduction = [...versionsAt(rollbackRevision), techChairVersion];
    if (filesMatch && validLedger(expectedProduction)) return expectedProduction;
  } catch {
    // A missing reference or any content change invalidates the recorded rehearsal.
  }
  throw new Error("The local migrations do not match the rehearsed release. Rehearse the current sequence before using this mode.");
}

function main() {
  const { values } = parseArgs({ options: { "rehearsed-order": { type: "boolean" } } });
  const root = resolve(import.meta.dirname, "..");
  const migrationNames = readdirSync(resolve(root, "supabase/migrations")).filter((name) => name.endsWith(".sql"));
  const localVersions = migrationVersions(migrationNames);
  const rehearsedVersions = values["rehearsed-order"] ? rehearsedLedger(root, migrationNames) : undefined;

  let state;
  try {
    const response = JSON.parse(execFileSync(process.env.MECG_SUPABASE_CLI || "supabase", [
      "db", "query", "--linked", "--project-ref", projectRef, "--output-format", "json", query,
    ], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 45_000 }));
    if (response.rows?.length !== 1) throw new Error("Unexpected result count");
    state = response.rows[0];
  } catch {
    throw new Error("Could not read the production database with the Supabase CLI.");
  }

  const { issues, pending, rehearsedOrder } = assessProductionCutover(localVersions, state, { rehearsedVersions });
  console.log(`Production project ${projectRef}`);
  if (rehearsedOrder) console.log(`The production ledger matches the sequence rehearsed at ${rehearsedRevision}.`);
  if (pending) console.log(`${pending.length} pending migration(s)${pending.length ? `: ${pending.join(", ")}` : ""}`);
  if (issues.length) {
    for (const issue of issues) console.error(issue);
    process.exitCode = 1;
  } else {
    console.log("Production database preflight passed. Confirm the remaining rollout gates before applying migrations.");
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

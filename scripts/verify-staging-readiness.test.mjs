import assert from "node:assert/strict";
import test from "node:test";
import { assessStagingReadiness, validateDrainUrl } from "./verify-staging-readiness.mjs";

const versions = ["20260101000000", "20260102000000"];
const drainUrl = "https://mecg-synthetic-stage.example.invalid/api/jobs/drain";
const ready = {
  versions, applications: 1, auth_users: 2, stored_files: 3,
  drain_url_set: true, drain_secret_set: true, drain_target_matches: true, drain_settings_unique: true,
  cron_catalog: true, pg_net_available: true, scheduled: true,
};

test("a migrated staging project can pass database readiness with synthetic fixtures", () => {
  assert.equal(validateDrainUrl(drainUrl), drainUrl);
  assert.deepEqual(assessStagingReadiness(versions, ready, { drainUrl }), { issues: [], pending: [], applied: 2 });
});

test("reports pending and unexpected versions, unset drain settings, and a missing schedule", () => {
  const result = assessStagingReadiness(versions, {
    ...ready, versions: [versions[0], "20260103000000"],
    drain_url_set: false, drain_secret_set: false, drain_target_matches: false,
    pg_net_available: false, scheduled: false,
  });
  assert.deepEqual(result.pending, [versions[1]]);
  assert.deepEqual(result.issues, [
    "Staging is missing 1 release migration.",
    "Staging has migration versions absent from the release (20260103000000).",
    "Staging Vault is missing a nonblank job_drain_url.",
    "Staging Vault is missing a nonblank job_drain_secret.",
    "Pass the isolated staging drain URL to verify the configured target.",
    "pg_net is unavailable in staging.",
    "The active per-minute rush-job-drain schedule is missing in staging.",
  ]);
});

test("rejects a mismatched target and invalid metadata", () => {
  assert.match(assessStagingReadiness(versions, { ...ready, drain_target_matches: false }, { drainUrl }).issues[0], /differs/);
  assert.match(assessStagingReadiness(versions, { ...ready, drain_settings_unique: false }, { drainUrl }).issues[0], /duplicate/);
  assert.throws(() => assessStagingReadiness(versions, { ...ready, scheduled: null }, { drainUrl }), /Could not verify/);
  assert.throws(() => assessStagingReadiness(versions, { ...ready, versions: [versions[0], versions[0]] }), /Could not verify/);
});

test("rejects production domains, embedded credentials, and extra URL data", () => {
  for (const url of [
    "https://www.mecgmichigan.com/api/jobs/drain",
    "https://mecg-website-git-main-mecg-recruitment.vercel.app/api/jobs/drain",
    "http://mecg-synthetic-stage.example.invalid/api/jobs/drain",
    `https://user@server.example.invalid/api/jobs/drain`,
    `${drainUrl}?token=do-not-print`,
  ]) assert.throws(() => validateDrainUrl(url), /isolated staging HTTPS URL/);
});

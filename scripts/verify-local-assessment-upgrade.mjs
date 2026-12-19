// Seed the preceding schema, migrate the same disposable database, and replay real draft receipts.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { backupRush } from "./backup-rush.mjs";
import { localReleaseClient, localReleaseTarget } from "./lib/local-release-target.mjs";

const [directory, baselineVersion, migrationOrder] = process.argv.slice(2);
assert.ok(migrationOrder === undefined || migrationOrder === "--include-all", "Unsupported migration order");
assert.match(baselineVersion ?? "", /^\d{14}$/, "Pass the preceding release's migration version");
const { apiUrl, serviceKey } = localReleaseTarget(directory);
const workdir = realpathSync(directory);
const container = "supabase_db_mecg-authenticated-release";
const query = (sql) => execFileSync("docker", ["exec", "-i", container, "psql", "-X", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], {
  input: sql, encoding: "utf8", timeout: 30_000,
}).trim();
const containerWorkdir = execFileSync("docker", ["inspect", "--format", '{{index .Config.Labels "com.supabase.cli.workdir"}}', container], {
  encoding: "utf8", timeout: 15_000,
}).trim();
assert.equal(realpathSync(containerWorkdir), workdir, "The fixture and migrations must use the same disposable container");
assert.equal(query("select max(version) from supabase_migrations.schema_migrations"), baselineVersion);
assert.equal(query("select to_regclass('rush.assessments') is null and not exists (select 1 from auth.users) and not exists (select 1 from rush.applications)"), "t",
  "Start from a fresh database with the pre-cutover schema");

const cycleId = "synthetic-assessment-upgrade";
const text = (value) => `'${value.replaceAll("'", "''")}'`;
const json = (value) => text(JSON.stringify(value));
function asReviewer(number, statement) {
  const claims = {
    iss: "https://synthetic-assessment-upgrade.example.invalid",
    sub: `bc000000-0000-4000-8000-00000000000${number}`,
    role: "authenticated",
  };
  const result = query(`begin; set local "request.jwt.claims" = ${json(claims)};
    set local role authenticated; select ${statement}; commit;`);
  return result ? JSON.parse(result) : null;
}

function readLegacyRows() {
  // Compare independent table records with the post-cutover views, including nullable fields.
  return JSON.parse(query(`select jsonb_agg(to_jsonb(r) order by r.source, r.value) from (
    select 'evaluation' source, to_jsonb(e) value from rush.evaluations e where e.assignment_id like 'cutover-interview-%'
    union all select 'criterion_rating', to_jsonb(r) from rush.criterion_ratings r where r.evaluation_id like 'cutover-interview-%'
    union all select 'evaluation_draft', to_jsonb(d) from rush.evaluation_drafts d where d.assignment_id = 'cutover-interview-draft'
    union all select 'screening_review', to_jsonb(r) from rush.screening_reviews r where r.assignment_id like 'cutover-screening-%'
    union all select 'screening_rating', to_jsonb(r) from rush.screening_ratings r
      join rush.screening_reviews e on e.id = r.review_id where e.assignment_id like 'cutover-screening-%'
    union all select 'screening_draft', to_jsonb(d) from rush.screening_review_drafts d where d.assignment_id = 'cutover-screening-5'
  ) r;`));
}

async function verifyExport(expectedRows, unavailableTables) {
  const root = mkdtempSync(resolve(workdir, "synthetic-assessment-export-"));
  try {
    const db = localReleaseClient(apiUrl, serviceKey);
    const manifest = await backupRush({ db, root, cycleId, log: () => {} });
    assert.equal(manifest.cycle_id, cycleId);
    assert.deepEqual(manifest.failures, []);
    assert.deepEqual(manifest.unavailableTables, unavailableTables);
    const exportedSources = {
      evaluation: "evaluations",
      criterion_rating: "criterion_ratings",
      evaluation_draft: "evaluation_drafts",
      screening_review: "screening_reviews",
      screening_rating: "screening_ratings",
      screening_draft: "screening_review_drafts",
    };
    for (const [source, table] of Object.entries(exportedSources)) {
      const exported = JSON.parse(readFileSync(resolve(manifest.outDir, `${table}.json`), "utf8"));
      const expected = expectedRows.filter((row) => row.source === source).map((row) => row.value);
      assert.equal(exported.length, expected.length, `${table} count in export`);
      for (const row of expected) assert.ok(exported.some((item) => isDeepStrictEqual(item, row)), `${table} has the exact row`);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function verifyCanonicalProjection() {
  const differences = query(`select count(*) from (
    (select * from rush.assessments where cycle_id = '${cycleId}'
      except all select * from rush.legacy_assessment_rows where cycle_id = '${cycleId}')
    union all
    (select * from rush.legacy_assessment_rows where cycle_id = '${cycleId}'
      except all select * from rush.assessments where cycle_id = '${cycleId}')
  ) difference;`);
  assert.equal(differences, "0");
}

const interviewAssignment = "cutover-interview-draft";
const interviewEvidence = "Synthetic evidence preserved from a draft on the preceding release.";
const interviewDraftRatings = [
  { criterionId: "cutover-observation", score: "4", note: "Synthetic observed evidence." },
  { criterionId: "cutover-context", score: "NO", note: "This part was not observed." },
];
const interviewRatings = interviewDraftRatings.map((rating) => ({
  ...rating, score: rating.score === "NO" ? null : Number(rating.score),
}));
const screeningAssignment = "cutover-screening-5";
const screeningEvidence = "Synthetic written evidence saved on the preceding release.";
const screeningDraftRatings = [{ criterionId: "cutover-written", score: "4", note: "Synthetic screening evidence." }];
const screeningRatings = [{ ...screeningDraftRatings[0], score: 4 }];

const saveInterview = `rush.save_evaluation_draft_v2('${interviewAssignment}', ${json(interviewDraftRatings)},
  ${text(interviewEvidence)}, null, 'bc000000-0000-4000-8000-000000000020')`;
const saveScreening = `rush.save_screening_review_draft_v2('${screeningAssignment}', ${json(screeningDraftRatings)},
  ${text(screeningEvidence)}, 'ADVANCE', null, 'bc000000-0000-4000-8000-000000000050')`;
const submitInterview = (revision) => `rush.submit_evaluation_v2('${interviewAssignment}', ${json(interviewRatings)},
  ${text(interviewEvidence)}, ${revision ? text(revision) : "null"})`;
const submitScreening = (number, revision) => `rush.submit_screening_review_v2('cutover-screening-${number}', ${json(screeningRatings)},
  ${text(screeningEvidence)}, 'ADVANCE', ${revision ? text(revision) : "null"})`;

query(readFileSync(new URL("./fixtures/local-assessment-upgrade.sql", import.meta.url), "utf8"));
for (const number of [3, 4]) {
  assert.equal(asReviewer(number, submitScreening(number, null)).kind, "submitted");
}
const interviewReceipt = asReviewer(2, saveInterview);
const screeningReceipt = asReviewer(5, saveScreening);
assert.equal(interviewReceipt.kind, "saved");
assert.equal(screeningReceipt.kind, "saved");
const before = readLegacyRows();
assert.equal(before.length, 13, "The baseline includes historical evaluations, ratings, reviews and both drafts");
assert.ok(before.some(({ source, value }) => source === "criterion_rating" && value.id === "cutover-unobserved-rating" && value.score === null));
assert.ok(before.some(({ source, value }) => source === "evaluation" && value.status === "VOID" && value.voided_at));
await verifyExport(before, ["assessments", "documents", "stage_enrollments"]);
console.log("Saved real interview and screening draft receipts and confirmed the export contains all 13 synthetic legacy rows before upgrading.");

const upgrade = ["--workdir", workdir, "migration", "up", "--local"];
if (migrationOrder) upgrade.push(migrationOrder);
execFileSync(process.env.MECG_SUPABASE_CLI || "supabase", upgrade, {
  stdio: "inherit", timeout: 180_000,
});
query("notify pgrst, 'reload schema'");
assert.deepEqual(readLegacyRows(), before, "Every original compatibility row must survive the upgrade");
await verifyExport(before, []);
console.log("The same 13 records matched the export from the migrated release.");
verifyCanonicalProjection();

assert.deepEqual(asReviewer(2, saveInterview), interviewReceipt);
assert.deepEqual(asReviewer(5, saveScreening), screeningReceipt);
assert.equal(asReviewer(2, submitInterview(null)).kind, "conflict");
assert.equal(asReviewer(5, submitScreening(5, null)).kind, "conflict");
assert.deepEqual(readLegacyRows(), before, "Replays and stale revisions must not change saved rows");

const interview = asReviewer(2, submitInterview(interviewReceipt.revision));
const screening = asReviewer(5, submitScreening(5, screeningReceipt.revision));
assert.equal(interview.kind, "submitted");
assert.equal(screening.kind, "submitted");
const submittedRatings = (sql) => JSON.parse(query(`select jsonb_agg(jsonb_build_object(
  'criterionId', criterion_id, 'score', score, 'note', note
) order by criterion_id) from ${sql}`));
assert.deepEqual(submittedRatings(`rush.criterion_ratings where evaluation_id = ${text(interview.evaluationId)}`),
  [...interviewRatings].sort((a, b) => a.criterionId.localeCompare(b.criterionId)));
assert.deepEqual(submittedRatings(`rush.screening_ratings where review_id = ${text(screening.reviewId)}`), screeningRatings);
assert.equal(query(`select count(*) from rush.assessments where cycle_id = '${cycleId}' and source in ('evaluation_draft','screening_draft')`), "0");
assert.equal(asReviewer(1, "rush.transition_round('bc000000-0000-4000-8000-000000000090', 'cutover-interview', 'FROZEN', 'ACTIVE')").status, "FROZEN");
asReviewer(1, "rush.freeze_screening_batch('cutover-batch')");

const states = JSON.parse(query(`select jsonb_object_agg(source_id, status) from rush.assessments where cycle_id = '${cycleId}'`));
assert.equal(states[interview.evaluationId], "LOCKED");
assert.equal(states[screening.reviewId], "LOCKED");
assert.equal(states["cutover-interview-v1"], "SUPERSEDED");
assert.equal(states["cutover-interview-v2"], "LOCKED");
assert.equal(states["cutover-interview-v3"], "VOID");
verifyCanonicalProjection();

// Close can change the current interview version's status and modification time.
function historicalRecord({ source, value }) {
  const key = `${source}:${value.id ?? `${value.review_id}:${value.criterion_id}`}`;
  const content = source === "evaluation" && value.id === "cutover-interview-v2"
    ? { ...value, status: undefined, updated_at: undefined }
    : value;
  return [key, content];
}

const historical = new Map(before.filter(({ source }) => !source.endsWith("_draft")).map(historicalRecord));
const retained = new Map(readLegacyRows().map(historicalRecord).filter(([key]) => historical.has(key)));
assert.deepEqual(retained, historical, "Submitting and freezing preserve earlier review and rating content");
console.log("All legacy rows survived the cutover. Both draft receipts replayed exactly, stale submits were rejected, and the saved revisions submitted and locked without changing earlier assessment history.");

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { backupRush, buildApplicantsCsv, fetchRows } from "./backup-rush.mjs";

/** In-memory database and private storage for a synthetic backup. */
function mockClient(tables, objects = {}, unavailable = []) {
  const calls = [];
  const query = (table) => {
    const filters = [];
    const q = {
      select: () => q,
      eq: (col, v) => (filters.push((r) => r[col] === v), q),
      in: (col, vs) => (filters.push((r) => vs.includes(r[col])), q),
      order: () => q,
      range: async (from, to) => {
        calls.push({ table, from, to });
        if (unavailable.includes(table)) return { data: null, error: { code: "PGRST205", message: "table missing" } };
        const rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
        return { data: rows.slice(from, to + 1), error: null };
      },
    };
    return q;
  };
  return {
    calls,
    from: query,
    storage: { from: (bucket) => ({ download: async (path) => objects[`${bucket}/${path}`] ?? { data: null, error: { message: "not found" } } }) },
  };
}

const cycle = { id: "c1", name: "Fall 2026", status: "OPEN", created_at: "2026-09-01" };
const questions = [
  { id: "q2", cycle_id: "c1", key: "why", prompt: "Why MECG?", sort_order: 2 },
  { id: "q1", cycle_id: "c1", key: "intro", prompt: "Tell us, briefly", sort_order: 1 },
];
const app = { id: "a1234567-0000", cycle_id: "c1", pnm_id: "p1", status: "SUBMITTED", submitted_at: "2026-09-02", resume_storage_path: "c1/a1.pdf" };
const pnm = { id: "p1", name: "Ada Lovelace", preferred_name: "Ada", contact: "ada@umich.edu", phone: "555", class_year: "2028", major: "CS" };
const doc = { id: "d1", cycle_id: "c1", application_id: app.id, status: "ATTACHED", original_filename: "ada.pdf" };
const trackedResume = { id: "resume:d1", cycle_id: "c1", application_id: app.id, kind: "RESUME", state: "ATTACHED", bucket: "resumes", object_path: app.resume_storage_path };
const unavailableOnLegacy = ["assessments", "documents", "stage_enrollments"];
const responses = [
  { id: "r1", application_id: app.id, question_key: "why", response_text: "=SUM(1)" },
  { id: "r2", application_id: app.id, question_key: "intro", response_text: "hi" },
];

test("pagination stops at the first short page", async () => {
  const many = Array.from({ length: 1500 }, (_, i) => ({ id: String(i) }));
  const db = mockClient({ big: many });
  const rows = await fetchRows(db, "big");
  assert.equal(rows.length, 1500);
  assert.deepEqual(db.calls.map((c) => [c.from, c.to]), [[0, 999], [1000, 1999]]);
});

test("the CSV has one column per question in sort order and guards a leading =", () => {
  const csv = buildApplicantsCsv({ applications: [app], pnms: [pnm], questions, responses, documents: [doc] });
  const [header, row] = csv.trim().split("\n");
  assert.equal(header, `application_id,status,submitted_at,name,preferred_name,email,phone,class_year,major,"Tell us, briefly",Why MECG?,resume_filename`);
  assert.equal(row, `${app.id},SUBMITTED,2026-09-02,Ada Lovelace,Ada,ada@umich.edu,555,2028,CS,hi,'=SUM(1),ada.pdf`);
});

test("a full run exports the catalog and assessment records and checksums the private files", async () => {
  const root = await mkdtemp(join(tmpdir(), "backup-rush-"));
  try {
    const app2 = { ...app, id: "b2222222-0000", pnm_id: "p2", resume_storage_path: "c1/b2.pdf" };
    const pnm2 = { ...pnm, id: "p2", name: "Grace Hopper" };
    const doc2 = { ...doc, id: "d2", application_id: app2.id };
    const db = mockClient(
      {
        rush_cycles: [cycle], applications: [app, app2], pnms: [pnm, pnm2],
        application_questions: questions, application_responses: responses, application_documents: [doc, doc2],
        assessments: [{ source: "evaluation", source_id: "synthetic-assessment", cycle_id: cycle.id }],
        stage_enrollments: [{ source: "round_participation", source_id: "synthetic-enrollment", cycle_id: cycle.id }],
        documents: [
          trackedResume,
          { ...trackedResume, id: "resume:d2", application_id: app2.id, object_path: "c1/b2.pdf" },
          { ...trackedResume, id: "headshot:d3", kind: "HEADSHOT", bucket: "candidate-photos", object_path: "c1/a1.webp" },
          { ...trackedResume, id: "headshot:old", kind: "HEADSHOT", bucket: "candidate-photos", object_path: "c1/old.jpg", state: "SUPERSEDED" },
        ],
      },
      {
        "resumes/c1/a1.pdf": { data: new Blob(["%PDF"]), error: null },
        "candidate-photos/c1/a1.webp": { data: new Blob(["synthetic picture"]), error: null },
      },
    );
    const result = await backupRush({ db, root, now: new Date("2026-09-11T14:50:58Z"), headSha: "abc", log: () => {} });
    assert.equal(result.outDir, join(root, "backups", "fall-2026-20260911-145058"));
    const files = await readdir(result.outDir);
    for (const f of ["pnms", "applications", "application_questions", "application_responses", "application_documents", "screening_batches", "screening_reviewers", "screening_packets", "screening_assignments", "screening_reviews", "screening_ratings", "conflict_declarations", "memberships", "profiles"]) assert.ok(files.includes(`${f}.json`), f);
    assert.ok(files.includes("applicants.csv"));
    assert.deepEqual(await readdir(join(result.outDir, "resumes")), ["ada-lovelace-a1234567.pdf"]);
    assert.deepEqual(await readdir(join(result.outDir, "headshots")), ["ada-lovelace-a1234567.webp"]);
    const manifest = JSON.parse(await readFile(join(result.outDir, "manifest.json"), "utf8"));
    assert.equal(manifest.cycle_id, "c1");
    assert.equal(manifest.git_head, "abc");
    assert.equal(manifest.resumes, 1);
    assert.equal(manifest.counts["applications.json"], 2);
    assert.equal(manifest.counts["assessments.json"], 1);
    assert.equal(manifest.counts["stage_enrollments.json"], 1);
    assert.equal(manifest.attachments, 3);
    assert.deepEqual(manifest.failures.map(({ application_id, path, error }) => ({ application_id, path, error })),
      [{ application_id: app2.id, path: "c1/b2.pdf", error: "not found" }]);
    assert.equal(manifest.files.length, 2);
    const checksums = await readFile(join(result.outDir, "SHA256SUMS"), "utf8");
    for (const file of manifest.files) {
      const bytes = await readFile(join(result.outDir, file.file));
      assert.equal(bytes.length, file.bytes);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), file.sha256);
      assert.ok(checksums.includes(`${file.sha256}  ${file.file}\n`));
    }
    await assert.rejects(backupRush({ db, root, now: new Date("2026-09-11T14:50:58Z"), log: () => {} }), { code: "EEXIST" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("dry-run prints counts and writes nothing", async () => {
  const root = await mkdtemp(join(tmpdir(), "backup-rush-"));
  try {
    const lines = [];
    const legacyApp = { ...app, headshot_storage_path: "c1/a1.webp" };
    const db = mockClient({ rush_cycles: [cycle], applications: [legacyApp], pnms: [pnm], application_documents: [doc] }, {}, unavailableOnLegacy);
    const result = await backupRush({ db, root, dryRun: true, log: (l) => lines.push(l) });
    assert.equal(result.outDir, null);
    assert.equal(result.resumes, 1);
    assert.equal(result.attachments, 2);
    assert.deepEqual(result.unavailableTables, unavailableOnLegacy);
    assert.ok(lines.some((l) => /1\s+applications\.json/.test(l)));
    assert.deepEqual(await readdir(root), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("an explicit cycle exports only its assessment history while another cycle is open", async () => {
  const archived = { id: "synthetic-archive", name: "Synthetic archive", status: "ARCHIVED" };
  const savedDraft = { assignment_id: "archived-assignment", revision: "synthetic-revision", mutation_id: "synthetic-mutation", confirmed_result: { kind: "saved" } };
  const rating = { id: "archived-rating", evaluation_id: "archived-evaluation", score: null };
  const db = mockClient({
    rush_cycles: [cycle, archived],
    rounds: [{ id: "archived-round", cycle_id: archived.id }, { id: "open-round", cycle_id: cycle.id }],
    evaluation_assignments: [{ id: savedDraft.assignment_id, round_id: "archived-round" }, { id: "open-assignment", round_id: "open-round" }],
    evaluation_drafts: [savedDraft, { ...savedDraft, assignment_id: "open-assignment" }],
    evaluations: [{ id: rating.evaluation_id, assignment_id: savedDraft.assignment_id, status: "VOID" }],
    criterion_ratings: [rating, { id: "open-rating", evaluation_id: "open-evaluation", score: 4 }],
  }, {}, unavailableOnLegacy);
  const root = await mkdtemp(join(tmpdir(), "backup-rush-"));
  try {
    const manifest = await backupRush({ db, root, cycleId: archived.id, log: () => {} });
    assert.equal(manifest.cycle_id, archived.id);
    const read = async (name) => JSON.parse(await readFile(join(manifest.outDir, `${name}.json`), "utf8"));
    assert.deepEqual(await read("evaluation_drafts"), [savedDraft]);
    assert.deepEqual(await read("criterion_ratings"), [rating]);
    await assert.rejects(backupRush({ db, root, cycleId: "missing", dryRun: true }), /requested rush cycle was not found/);
    const defaultCycle = await backupRush({ db, root, dryRun: true, log: () => {} });
    assert.equal(defaultCycle.cycle.id, cycle.id);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a failed table fetch throws", async () => {
  const db = mockClient({ rush_cycles: [cycle] });
  db.from = (table) => (table === "applications" ? { select: () => ({ eq: () => ({ order: () => ({ range: async () => ({ data: null, error: { message: "boom" } }) }) }) }) } : mockClient({ rush_cycles: [cycle] }).from(table));
  await assert.rejects(backupRush({ db, root: tmpdir(), dryRun: true, log: () => {} }), /applications: boom/);
});

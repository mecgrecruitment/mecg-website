// Synthetic release rehearsal against a disposable Supabase CLI project.
// Run with Node 24, passing the directory of the local rehearsal project.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { validateResumePdf } from "../src/lib/pdf-validation.ts";

import { localReleaseClient, localReleaseTarget, result } from "./lib/local-release-target.mjs";
import { photoBytes, syntheticPdf } from "./lib/local-release-documents.mjs";
import "./esm-loader.mjs";
import { loadDossierActivity } from "../src/lib/dossier-activity.ts";

const { apiUrl, publicKey, serviceKey } = localReleaseTarget(process.argv[2]);
const service = localReleaseClient(apiUrl, serviceKey);
await using browser = process.env.MECG_RELEASE_BROWSER_URL
  ? await (await import("./lib/local-release-browser.mjs")).createLocalReleaseBrowser(process.env.MECG_RELEASE_BROWSER_URL, service)
  : null;
const rehearseScreening = process.env.MECG_RELEASE_SCREENING === "1";
assert.ok(!rehearseScreening || browser, "The screening rehearsal requires MECG_RELEASE_BROWSER_URL");
const rehearseReviewQueue = process.env.MECG_RELEASE_REVIEW_QUEUE === "1";
assert.ok(!rehearseReviewQueue || browser, "The review queue rehearsal requires MECG_RELEASE_BROWSER_URL");
const rehearseBackup = process.env.MECG_RELEASE_BACKUP === "1";
assert.ok(!rehearseBackup || browser, "The backup rehearsal requires MECG_RELEASE_BROWSER_URL");
const rehearseFinalHash = process.env.MECG_RELEASE_HASH === "1";
assert.ok(!rehearseFinalHash || browser, "The final Hash rehearsal requires MECG_RELEASE_BROWSER_URL");

function rpc(actor, name, args) {
  return result(name, actor.rpc(name, args));
}

async function expectCode(name, args, actor, code) {
  const { error } = await actor.rpc(name, args);
  assert.equal(error?.code, code, `Expected ${name} to fail with ${code}`);
}

const { users } = await result("confirm empty local Auth", service.auth.admin.listUsers({ page: 1, perPage: 1 }));
assert.equal(users.length, 0, "Start a fresh local rehearsal project for each run");
const existing = await result("confirm empty local applications", service.from("applications").select("id").limit(1));
assert.deepEqual(existing, [], "The rehearsal target must have no applicant data");

const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
async function signIn(role) {
  const email = `synthetic-mecg-${role}-${suffix}@example.invalid`;
  const password = `Synthetic-${randomUUID()}!`;
  const { user } = await result(`create synthetic ${role}`, service.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { display_name: `Synthetic ${role}` },
  }));
  const sessionClient = localReleaseClient(apiUrl, publicKey);
  const { session } = await result(`sign in synthetic ${role}`, sessionClient.auth.signInWithPassword({ email, password }));
  assert.ok(session?.access_token, "Expected a real local access token");
  const { iss, sub } = JSON.parse(Buffer.from(session.access_token.split(".")[1], "base64url"));
  assert.equal(sub, user.id);
  assert.equal(new URL(iss).origin, apiUrl.origin);
  const appId = await rpc(service, "ensure_external_identity", {
    identity_issuer: iss, identity_subject: sub, identity_email: email, identity_display_name: `Synthetic ${role}`,
  });
  assert.equal(await rpc(sessionClient, "actor_id"), appId, "Supabase mapped the authenticated subject to its profile");
  return { client: sessionClient, appId, email };
}

const [applicant, officer, reviewer, outsider] = await Promise.all([
  signIn("applicant"), signIn("officer"), signIn("reviewer"), signIn("outsider"),
]);
const cycle = await result("load the empty seeded cycle", service.from("rush_cycles").select("id").eq("status", "OPEN").single());
const cycleId = cycle.id;
await result("remove unused seed rounds from the disposable fixture", service.from("rounds").delete().eq("cycle_id", cycleId));
await result("configure synthetic officer and reviewer roles", service.from("memberships").insert([
  { cycle_id: cycleId, user_id: officer.appId, role: "OWNER" },
  { cycle_id: cycleId, user_id: reviewer.appId, role: "PANEL" },
]));
await rpc(officer.client, "cmd_cycle_set_window", {
  p_command_id: randomUUID(), p_cycle_id: cycleId,
  p_opens_at: new Date(Date.now() - 60_000).toISOString(),
  p_closes_at: new Date(Date.now() + 3_600_000).toISOString(),
});

const applicantClient = applicant.client;
const intake = await rpc(applicantClient, "intake_schema");
assert.equal(intake.open, true);
assert.equal(intake.cycleId, cycleId);
const answers = Object.fromEntries(intake.questions.filter((question) => question.required).map((question) => [
  question.key,
  question.inputType === "select" ? question.options[0]
    : question.inputType === "url" ? "https://example.invalid/synthetic-portfolio" : "Synthetic response",
]));
await rpc(applicantClient, "save_application_draft_v2", {
  payload: { name: "Synthetic applicant", major: "Synthetic major", classYear: "JUNIOR", college: "Other", answers },
  cycle_id: cycleId, expected_revision: null, mutation_id: randomUUID(),
});

const bytes = syntheticPdf();
const resumeStorage = service.storage.from("resumes");
async function uploadResume(filename) {
  const upload = await rpc(applicantClient, "begin_resume_upload", {
    upload_filename: filename, upload_size: bytes.byteLength,
  });
  const bucket = applicantClient.storage.from("resumes");
  const signed = await result("authorize applicant upload", bucket.createSignedUploadUrl(upload.path));
  await result("upload actual PDF bytes", bucket.uploadToSignedUrl(upload.path, signed.token, bytes, { contentType: "application/pdf" }));
  return upload;
}
const cancelledResume = await uploadResume("synthetic-cancelled.pdf");
await rpc(applicantClient, "reject_resume_upload", {
  target_document_id: cancelledResume.documentId, rejection: "synthetic cancelled upload",
});
const upload = await uploadResume("synthetic-resume.pdf");
const uploaded = await result("download uploaded bytes for validation", service.storage.from("resumes").download(upload.path));
const validated = await validateResumePdf(new Uint8Array(await uploaded.arrayBuffer()));
assert.equal(validated.ok, true, "The actual uploaded PDF passes the production validator");
await rpc(service, "finalize_resume_upload", {
  target_document_id: upload.documentId, actual_size: validated.byteSize,
  content_sha256: validated.sha256, detected_page_count: validated.pageCount,
});
const draft = await rpc(applicantClient, "application_draft");
const submit = {
  p_command_id: randomUUID(), p_expected_revision: draft.revision, p_cycle_id: cycleId,
  p_applicant_name: "Synthetic applicant", p_applicant_contact: applicant.email, p_class_year: "JUNIOR",
  p_major: "Synthetic major", p_college: "Other", p_uniqname: `syn${suffix}`,
  p_resume_storage_path: upload.path, p_answers: answers, p_consent: true,
};
async function submitFromApi() {
  const application = await rpc(applicantClient, "cmd_submit_application", submit);
  assert.equal(application.submittedNow, true);
  assert.deepEqual(await rpc(applicantClient, "cmd_submit_application", submit), application);
  return application.applicationId;
}
const applicationId = browser ? await browser.submitApplication(applicant, {
  cycleId, applicantId: applicant.appId, email: applicant.email,
  draft: { ...draft, uniqname: submit.p_uniqname, currentStep: "details" },
  questions: intake.questions.map((question) => ({
    ...question, options: question.options ?? [], maxWords: question.maxWords ?? null,
  })),
}) : await submitFromApi();
const ledger = await result("verify one receipt job", service.from("job").select("status").eq("idempotency_key", `application-received:${applicationId}`));
assert.deepEqual(ledger, [{ status: "QUEUED" }], "Replay did not duplicate the job");
console.log("Applicant signed in, uploaded a valid PDF, submitted, and replayed the same receipt.");

const { drainJobs, jobHandlers } = await import("../src/lib/kernel/jobs.ts");
const resumeCleanupKind = "storage.resume_cleanup";
const resumeJob = await result("read the synthetic résumé cleanup job", service.from("job")
  .select("id,run_at").eq("kind", resumeCleanupKind).single());
const resumeOptions = { kinds: [resumeCleanupKind], record: false };
assert.ok(Date.parse(resumeJob.run_at) > Date.now() + 3 * 3_600_000, "The job leaves time for outstanding signed uploads");
assert.equal((await drainJobs(service, jobHandlers, resumeOptions)).claimed, 0);
assert.equal(await rpc(service, "confirm_resume_removal", { target_path: cancelledResume.path }), false);
// Advance the synthetic reservation and the job after checking the actual schedule.
await result("age the synthetic cancelled reservation", service.from("application_documents")
  .update({ created_at: new Date(Date.now() - 5 * 3_600_000).toISOString() }).eq("id", cancelledResume.documentId));
await result("make the synthetic résumé cleanup due", service.from("job")
  .update({ run_at: new Date(0).toISOString() }).eq("id", resumeJob.id).eq("status", "QUEUED"));
const failingResumeWorker = {
  rpc: service.rpc.bind(service),
  storage: {
    from(bucket) {
      assert.equal(bucket, "resumes");
      return { async remove(paths) {
        assert.deepEqual(paths, [cancelledResume.path]);
        return { error: { message: "Synthetic temporary Storage failure" } };
      } };
    },
  },
};
assert.equal((await drainJobs(failingResumeWorker, jobHandlers, resumeOptions)).retried, 1);
await result("the cancelled object still exists after a failed removal", resumeStorage.download(cancelledResume.path));
assert.equal((await drainJobs(service, jobHandlers, resumeOptions)).claimed, 0);
await result("make the synthetic résumé cleanup retry due", service.from("job")
  .update({ run_at: new Date(0).toISOString() }).eq("id", resumeJob.id).eq("status", "QUEUED"));
assert.equal((await drainJobs(service, jobHandlers, resumeOptions)).done, 1);
assert.ok((await resumeStorage.download(cancelledResume.path)).error, "The retry removed only the retired PDF");
const removedResume = await result("read the retired résumé catalogue state", service.from("documents")
  .select("state").eq("id", `resume:${cancelledResume.documentId}`).single());
assert.equal(removedResume.state, "PURGED");
assert.equal(await rpc(officer.client, "authorize_resume_access", { target_application_id: applicationId }), upload.path);
console.log("Résumé cleanup waited for the upload grace period and recovered from a Storage failure. The submitted résumé remained attached.");

const photoStorage = service.storage.from("candidate-photos");
async function attachPhoto() {
  const { path } = await rpc(applicantClient, "begin_headshot_upload", { upload_extension: "webp" });
  await result("upload synthetic headshot bytes", photoStorage.upload(path, photoBytes, { contentType: "image/webp" }));
  const { previousPath } = await rpc(applicantClient, "attach_headshot", { target_path: path });
  return { path, previousPath };
}
const firstPhoto = await attachPhoto();
assert.equal(firstPhoto.previousPath, null);
const nextPhoto = await attachPhoto();
assert.equal(nextPhoto.previousPath, firstPhoto.path);
assert.equal(await rpc(service, "prepare_headshot_removal", { target_path: nextPhoto.path }), false);
assert.equal(await rpc(service, "prepare_headshot_removal", { target_path: firstPhoto.path }), true);
assert.equal(await rpc(service, "confirm_headshot_removal", { target_path: firstPhoto.path }), false);
const cleanupKind = "storage.headshot_cleanup";
const cleanupJob = () => result("read the synthetic headshot cleanup job", service.from("job")
  .select("id,status,attempts,run_at,last_error").eq("kind", cleanupKind).single());
let removals = 0;
let failConfirmation = false;
const cleanupClient = {
  async rpc(name, args) {
    if (name === "confirm_headshot_removal" && failConfirmation) {
      failConfirmation = false;
      return { data: null, error: { message: "Synthetic acknowledgement failure" } };
    }
    return service.rpc(name, args);
  },
  storage: {
    from(bucket) {
      assert.equal(bucket, "candidate-photos");
      return {
        async remove(paths) {
          assert.deepEqual(paths, [firstPhoto.path]);
          removals += 1;
          if (removals === 1) return { error: { message: "Synthetic temporary Storage failure" } };
          const removed = await photoStorage.remove(paths);
          if (!removed.error) failConfirmation = true;
          return removed;
        },
      };
    },
  },
};
const runCleanup = () => drainJobs(cleanupClient, jobHandlers, { kinds: [cleanupKind], record: false });
async function makeCleanupRetryDue(attempts, errorCategory) {
  const job = await cleanupJob();
  assert.equal(job.status, "QUEUED");
  assert.equal(job.attempts, attempts);
  assert.match(job.last_error, new RegExp(`^${errorCategory}:`));
  assert.ok(Date.parse(job.run_at) > Date.now(), "The retry is scheduled in the future");
  await result("make the synthetic cleanup retry due", service.from("job")
    .update({ run_at: new Date(0).toISOString() }).eq("id", job.id).eq("status", "QUEUED"));
}
assert.equal((await runCleanup()).retried, 1);
await result("the old photo still exists after a failed removal", photoStorage.download(firstPhoto.path));
assert.equal((await runCleanup()).claimed, 0);
await makeCleanupRetryDue(1, "HEADSHOT_REMOVE_FAILED");
assert.equal((await runCleanup()).retried, 1);
assert.ok((await photoStorage.download(firstPhoto.path)).error, "Storage accepted the second removal");
await makeCleanupRetryDue(2, "HEADSHOT_CONFIRM_FAILED");
assert.equal((await runCleanup()).done, 1);
assert.equal(removals, 2, "Resolving a lost confirmation does not call Storage again");
assert.equal((await cleanupJob()).status, "DONE");
const removedPhoto = await result("read the retired document state", service.from("documents")
  .select("state").eq("kind", "HEADSHOT").eq("object_path", firstPhoto.path).single());
assert.equal(removedPhoto.state, "PURGED");
assert.equal(await rpc(officer.client, "authorize_headshot_access", { target_application_id: applicationId }), nextPhoto.path);
const currentPhoto = await result("verify the replacement photo is retained", photoStorage.download(nextPhoto.path));
assert.deepEqual(Buffer.from(await currentPhoto.arrayBuffer()), photoBytes);
console.log("Headshot cleanup recovered from a Storage failure and a lost confirmation. The replacement remained attached.");

await expectCode("authorize_resume_access", { target_application_id: applicationId }, outsider.client, "42501");
const unrelatedResume = await outsider.client.storage.from("resumes").download(upload.path);
assert.ok(unrelatedResume.error, "An unrelated authenticated user cannot download the private résumé");
assert.equal(await rpc(officer.client, "authorize_resume_access", { target_application_id: applicationId }), upload.path);
const officerResume = await result("officer reads the authorized résumé", officer.client.storage.from("resumes").download(upload.path));
assert.deepEqual(new Uint8Array(await officerResume.arrayBuffer()), bytes);

const roundId = randomUUID();
const rubricId = randomUUID();
const criterionId = randomUUID();
await result("configure synthetic interview rubric", service.from("rounds").insert({
  id: roundId, cycle_id: cycleId, name: "Synthetic interview", kind: "REHEARSAL_INTERVIEW", status: "DRAFT", weight: 100,
}));
await result("configure rubric version", service.from("rubrics").insert({
  id: rubricId, round_id: roundId, version: 1, minimum_observed_criteria: 1,
}));
await result("configure synthetic criterion", service.from("rubric_criteria").insert({
  id: criterionId, rubric_id: rubricId, key: "evidence", name: "Synthetic evidence", weight: 100, required: true, position: 1,
}));
async function transition(name, parameters, actor = officer.client) {
  return rpc(actor, name, { p_command_id: randomUUID(), ...parameters });
}
await transition("transition_cycle", { p_cycle_id: cycleId, p_expected_status: "OPEN", p_to: "IN_PROCESS" });
if (rehearseScreening) {
  const screenReviewers = await Promise.all([1, 2, 3].map((i) => signIn(`screening-${i}`)));
  await result("grant the synthetic screening roles", service.from("memberships").insert(screenReviewers.map((actor) => ({
    cycle_id: cycleId, user_id: actor.appId, role: "RECRUITMENT_COMMITTEE",
  }))));
  const screening = { roundId: randomUUID(), rubricId: randomUUID(), batchId: randomUUID(), packetId: randomUUID() };
  await result("seed the active screening round", service.from("rounds").insert({
    id: screening.roundId, cycle_id: cycleId, name: "Synthetic screening", kind: "APPLICATION_SCREEN", status: "ACTIVE", weight: 0,
  }));
  await result("seed the screening rubric", service.from("rubrics").insert({
    id: screening.rubricId, round_id: screening.roundId, version: 1,
  }));
  await result("seed the screening criterion", service.from("rubric_criteria").insert({
    id: randomUUID(), rubric_id: screening.rubricId, key: "evidence", name: "Synthetic screening evidence",
    description: "Use the applicant's evidence.", weight: 100, required: true, position: 1,
  }));
  await result("seed the published screening batch", service.from("screening_batches").insert({
    id: screening.batchId, cycle_id: cycleId, rubric_id: screening.rubricId, status: "PUBLISHED", created_by: officer.appId,
  }));
  const packet = { responses: [] };
  await result("seed a redacted screening packet", service.from("screening_packets").insert({
    id: screening.packetId, batch_id: screening.batchId, application_id: applicationId, candidate_code: "SYN-SCREEN",
    content: packet, content_hash: "synthetic-screening-fixture",
  }));

  await result("enroll the screening cohort", service.from("screening_reviewers").insert(screenReviewers.map((actor) => ({
    batch_id: screening.batchId, reviewer_id: actor.appId, capacity: 1,
  }))));
  const screenAssignments = screenReviewers.map((actor) => ({
    id: randomUUID(), reviewer_id: actor.appId, packet_id: screening.packetId,
  }));
  await result("assign each independent screening reviewer", service.from("screening_assignments").insert(screenAssignments));

  const batch = { target_batch_id: screening.batchId };
  const scores = () => rpc(officer.client, "screening_admin_overview", { target_cycle_id: cycleId });
  const ready = () => rpc(service, "is_speed_dating_screening_ready", { target_application_id: applicationId });
  await expectCode("freeze_screening_batch", batch, officer.client, "55000");
  await expectCode("release_screening_results", batch, officer.client, "55000");
  assert.equal(await ready(), false);
  assert.equal(await browser.screeningResumeStatus(outsider, screenAssignments[0].id), 404);
  assert.equal(await browser.screeningResumeStatus(screenReviewers[1], screenAssignments[0].id), 404);
  const direct = await screenReviewers[0].client.storage.from("resumes").download(upload.path);
  assert.ok(direct.error, "An assigned reviewer has no direct Storage access");

  const reviewIds = [];
  for (const [i, actor] of screenReviewers.entries()) {
    const assignmentId = screenAssignments[i].id;
    const detail = await rpc(actor.client, "screening_assignment_detail", { target_assignment_id: assignmentId });
    assert.equal(detail.candidateCode, "SYN-SCREEN");
    assert.equal(detail.hasResume, true);
    assert.deepEqual(detail.content, packet);
    reviewIds.push(await browser.screen(actor, { cycleId, assignmentId, criteria: detail.criteria }, bytes));
    assert.equal(await browser.screeningResumeStatus(actor, assignmentId), 404);
    assert.deepEqual((await scores()).results, [], "Scores are sealed while screening is open");
  }
  assert.equal(await ready(), false);
  await rpc(officer.client, "freeze_screening_batch", batch);
  assert.equal(await ready(), true);
  const locked = await result("read the three canonical screening assessments", service.from("assessments")
    .select("source_id,status").eq("source", "screening_review").eq("application_id", applicationId));
  assert.deepEqual(locked.map((row) => row.source_id).sort(), reviewIds.sort());
  assert.ok(locked.every((row) => row.status === "LOCKED"));
  assert.equal((await scores()).results.length, 3);
  await rpc(officer.client, "release_screening_results", batch);
  assert.ok((await scores()).releasedAt);
  console.log("Three screening reviewers recovered private drafts in fresh browser sessions and locked their independent reviews. Only assigned reviewers could stream the original PDF, and the screening readiness check passed only after freeze.");

  const { rehearseSpeedDating } = await import("./lib/local-release-speed-dating.mjs");
  await rehearseSpeedDating({ browser, service, officer, reviewer, outsider, cycleId, applicationId, rpc, transition, expectCode });
}
await transition("transition_round", { p_round_id: roundId, p_expected_status: "DRAFT", p_to: "PUBLISHED" });
const assignments = [];
for (const evaluator of [officer, reviewer]) {
  assignments.push(await rpc(officer.client, "assign_evaluator", {
    target_cycle_id: cycleId, target_round_id: roundId, target_application_id: applicationId,
    target_evaluator_id: evaluator.appId,
  }));
}
await transition("transition_round", { p_round_id: roundId, p_expected_status: "PUBLISHED", p_to: "ACTIVE" });

async function grade(evaluator, assignmentId) {
  if (browser) return browser.evaluate(evaluator, { roundId, rubricId, criterionId, assignmentId });
  await rpc(evaluator.client, "acknowledge_round_calibration", { target_round_id: roundId, target_rubric_id: rubricId });
  const rating = { criterionId, score: 4, note: "Synthetic observation" };
  const saved = await rpc(evaluator.client, "save_evaluation_draft_v2", {
    target_assignment_id: assignmentId, submitted_ratings: [{ ...rating, score: "4" }],
    submitted_evidence: "Synthetic draft", expected_revision: null, mutation_id: randomUUID(),
  });
  assert.equal(saved.kind, "saved");
  const submitted = await rpc(evaluator.client, "submit_evaluation_v2", {
    target_assignment_id: assignmentId, submitted_ratings: [rating], submitted_evidence: "Synthetic evidence",
    expected_draft_revision: saved.revision,
  });
  assert.equal(submitted.kind, "submitted");
  return submitted.evaluationId;
}
const officerEvaluationId = await grade(officer, assignments[0]);
const readPeer = () => result("read peer rating rows", reviewer.client.from("criterion_ratings").select("score").eq("evaluation_id", officerEvaluationId));
assert.deepEqual(await readPeer(), []);
await expectCode("transition_round", {
  p_command_id: randomUUID(), p_round_id: roundId, p_expected_status: "ACTIVE", p_to: "FROZEN",
}, officer.client, "P0001");
await grade(reviewer, assignments[1]);
await transition("transition_round", { p_round_id: roundId, p_expected_status: "ACTIVE", p_to: "FROZEN" });
assert.deepEqual(await readPeer(), [{ score: 4 }]);
console.log("Two authenticated graders submitted independent reviews. The peer rating became visible after close.");

let takeHomePath;
if (browser) {
  const takeHome = { roundId: randomUUID(), rubricId: randomUUID(), criterionId: randomUUID() };
  const enrollmentId = randomUUID();
  const documentId = randomUUID();
  const objectPath = `synthetic/take-home/${documentId}.pdf`;
  takeHomePath = objectPath;
  const filename = "Synthetic take-home.pdf";
  await result("seed synthetic take-home stage", service.from("rounds").insert({
    id: takeHome.roundId, cycle_id: cycleId, name: "Synthetic take-home", kind: "TAKE_HOME", status: "DRAFT", weight: 0,
  }));
  await result("seed synthetic take-home rubric", service.from("rubrics").insert({
    id: takeHome.rubricId, round_id: takeHome.roundId, version: 1, minimum_observed_criteria: 1,
  }));
  await result("seed synthetic take-home criterion", service.from("rubric_criteria").insert({
    id: takeHome.criterionId, rubric_id: takeHome.rubricId, key: "evidence", name: "Synthetic evidence",
    weight: 100, required: true, position: 1,
  }));
  await result("seed an explicit synthetic enrollment", service.from("round_participations").insert({
    id: enrollmentId, round_id: takeHome.roundId, application_id: applicationId, rubric_id: takeHome.rubricId,
    required_evaluators: 1, assignment_policy: {}, advanced_by: officer.appId,
  }));
  await result("place a synthetic PDF in private Storage", service.storage.from("take-home").upload(objectPath, bytes, {
    contentType: "application/pdf",
  }));
  // Seed the policy-dependent attachment in the disposable database. The
  // service client retains read-only access to the shared document catalog.
  execFileSync("docker", ["exec", "-i", "supabase_db_mecg-authenticated-release", "psql", "-X", "-U", "postgres",
    "-v", "ON_ERROR_STOP=1", "-v", `document=${documentId}`, "-v", `object=${objectPath}`, "-v", `cycle=${cycleId}`,
    "-v", `application=${applicationId}`, "-v", `enrollment=${enrollmentId}`, "-v", `filename=${filename}`], {
    input: `insert into rush.documents (id,kind,object_path,cycle_id,application_id,stage_enrollment_id,file_name,state)
            values (:'document','TAKE_HOME',:'object',:'cycle',:'application',:'enrollment',:'filename','ATTACHED');`,
  });
  await transition("transition_round", { p_round_id: takeHome.roundId, p_expected_status: "DRAFT", p_to: "PUBLISHED" });
  const takeHomeAssignment = await rpc(officer.client, "assign_evaluator", {
    target_cycle_id: cycleId, target_round_id: takeHome.roundId,
    target_application_id: applicationId, target_evaluator_id: reviewer.appId,
  });
  await transition("transition_round", { p_round_id: takeHome.roundId, p_expected_status: "PUBLISHED", p_to: "ACTIVE" });
  const assignmentArgs = { target_assignment_id: takeHomeAssignment };
  const files = await rpc(reviewer.client, "list_take_home_review_files", assignmentArgs);
  assert.deepEqual(files, [{ document_id: documentId, file_name: filename }]);
  assert.equal(await browser.takeHomeDownloadStatus(officer, takeHomeAssignment, documentId), 404);
  const direct = await reviewer.client.storage.from("take-home").download(objectPath);
  assert.ok(direct.error, "An assigned reviewer cannot fetch the PDF directly from Storage");
  const evaluationId = await browser.evaluate(reviewer, {
    ...takeHome, assignmentId: takeHomeAssignment, submissionFiles: files,
  }, { name: filename, bytes });
  const assessment = await result("read the canonical take-home assessment", service.from("assessments")
    .select("source_id,status,rubric_id").eq("source", "evaluation").eq("assignment_id", takeHomeAssignment).single());
  assert.deepEqual(assessment, { source_id: evaluationId, status: "SUBMITTED", rubric_id: takeHome.rubricId });
  assert.equal(await browser.takeHomeDownloadStatus(reviewer, takeHomeAssignment, documentId), 404);
  await transition("transition_round", { p_round_id: takeHome.roundId, p_expected_status: "ACTIVE", p_to: "FROZEN" });
  console.log("An assigned reviewer downloaded the exact synthetic take-home PDF through the production route and submitted it to the shared assessment store. Direct Storage and downloads through another reviewer's assignment were denied. The round closed after meeting its synthetic one-review requirement.");
}

if (rehearseFinalHash) {
  await result("set the synthetic final Hash quorum", service.from("rush_cycles").update({ hash_quorum: 2 }).eq("id", cycleId));
}
await transition("transition_cycle", { p_cycle_id: cycleId, p_expected_status: "IN_PROCESS", p_to: "DECISION_LOCK" });
let decisionId;
if (rehearseFinalHash) {
  const recorded = await browser.recordFinalHash(officer, reviewer, outsider, { cycleId, applicationId });
  assert.equal(recorded.outcome, "OFFER");
  decisionId = recorded.id;
  const pending = await result("read the recorded final Hash decision", service.from("decisions")
    .select("status,hash_derived,outcome,released_at").eq("id", decisionId).eq("application_id", applicationId).single());
  assert.deepEqual(pending, { status: "LOCKED", hash_derived: true, outcome: "OFFER", released_at: null });
  console.log("Final Hash verified locally. The applicant’s ballot stayed private through sealing, reveal showed the two synthetic votes, and recording locked an offer for explicit release.");
} else {
  const decision = browser ? await browser.recommend(officer, applicationId) : await transition("cmd_decision_record", {
    p_application_id: applicationId, p_outcome: "OFFER", p_reason: "Synthetic release rehearsal",
  });
  assert.equal(decision.status, "APPROVED");
  decisionId = decision.decisionId;
  const approval = browser ? await browser.approve(reviewer, decisionId) : await transition("cmd_decision_approve", {
    p_decision_id: decisionId, p_expected_status: "APPROVED",
  }, reviewer.client);
  assert.equal(approval.status, "LOCKED");
}
const dashboard = async () => (await rpc(applicantClient, "applicant_dashboard"))[0];
assert.equal((await dashboard()).released_outcome, null);
const release = browser ? await browser.release(reviewer, decisionId) : await transition("cmd_decision_release", {
  p_decision_id: decisionId, p_expected_status: "LOCKED",
}, reviewer.client);
assert.equal(release.status, "RELEASED");
assert.equal((await dashboard()).released_outcome, "OFFER");
const offer = browser ? await browser.accept(applicant, applicationId) : await transition("cmd_offer_respond", {
  p_application_id: applicationId, p_accept: true, p_expected_response: null,
}, applicantClient);
assert.equal(offer.response, "ACCEPTED");
const activityScope = { cycleId, applicationId, decisionIds: [decisionId] };
const ownerActivity = await loadDossierActivity(officer.client, { ...activityScope, canSeeDecisions: true });
assert.equal(ownerActivity.unavailable, false);
const releaseEntries = ownerActivity.entries.filter(({ label }) => label === "Decision released");
assert.equal(releaseEntries.length, 1);
assert.match(releaseEntries[0].id, /^event:/);
assert.ok(ownerActivity.entries.some(({ id, label }) => id.startsWith("audit:") && label === "Resume viewed"));
const outsiderActivity = await loadDossierActivity(outsider.client, { ...activityScope, canSeeDecisions: false });
assert.deepEqual(outsiderActivity, { entries: [], unavailable: false });
await transition("transition_cycle", { p_cycle_id: cycleId, p_expected_status: "DECISION_LOCK", p_to: "CLOSED" });
await expectCode("archive_cycle_records", { c: cycleId }, reviewer.client, "42501");
if (rehearseBackup) {
  const board = await signIn("board");
  await result("grant the synthetic Board member access to the closed cycle", service.from("memberships").insert({
    cycle_id: cycleId, user_id: board.appId, role: "BOARD",
  }));
  const boardActivity = await loadDossierActivity(board.client, { ...activityScope, canSeeDecisions: false });
  assert.equal(boardActivity.unavailable, false);
  assert.ok(boardActivity.entries.some(({ label }) => label === "Application submitted"));
  assert.ok(boardActivity.entries.every(({ label }) => !/^(Decision|Offer|Hash)/.test(label)));
  console.log("The dossier timeline used one command event for release and kept older document reads. Board and unrelated sessions kept their respective activity scope.");
  const exports = await result("verify that archiving does not require an export", service.from("audit_events")
    .select("id").eq("cycle_id", cycleId).eq("action", "CYCLE_RECORDS_EXPORTED"));
  assert.deepEqual(exports, []);
  await browser.archiveThroughCompatibilityRoute(board, cycleId);
  const cycle = await result("read the persisted archive state", service.from("rush_cycles").select("status").eq("id", cycleId).single());
  assert.equal(cycle.status, "ARCHIVED");
  console.log("The Board member archived the closed cycle through the compatibility endpoint without taking an export. The same Board session was denied the Owner export.");
} else {
  const archived = browser ? await browser.archive(officer, cycleId) : await rpc(officer.client, "archive_cycle_records", { c: cycleId });
  assert.equal(archived.status, "ARCHIVED");
}
console.log(rehearseFinalHash
  ? "An authorized reviewer released the locked Hash result. The applicant accepted the offer and the cycle was archived."
  : "Two authorized decision makers approved and released the offer. The applicant accepted and the cycle was archived.");
if (browser) console.log("Playwright drove the applicant, reviewer and officer controls against the authenticated local database.");

if (rehearseBackup) {
  const { verifyLocalBackup } = await import("./lib/local-release-backup.mjs");
  await verifyLocalBackup({
    service, outsider, directory: process.argv[2], cycleId, applicationId,
    expectedLockedEvaluations: rehearseScreening ? 5 : 3,
    attachments: {
      RESUME: { path: upload.path, bytes },
      HEADSHOT: { path: nextPhoto.path, bytes: photoBytes },
      TAKE_HOME: { path: takeHomePath, bytes },
    },
  });
}

if (rehearseReviewQueue) {
  const { rehearseReviewQueue: verifyQueue } = await import("./lib/local-release-review-queue.mjs");
  await verifyQueue({ browser, service, officer, reviewer, rpc, transition });
}

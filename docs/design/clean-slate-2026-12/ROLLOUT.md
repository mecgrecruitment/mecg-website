# Back-office rollout and recovery

Use the release commit for both application builds and database rehearsal. Keep its commit SHA, migration versions, test results, and rollback build together in the release record.

## Rehearse with local authentication

In a disposable copy of the release's `supabase` directory, set the project ID to `mecg-authenticated-release`, choose unused local ports, and disable the Clerk provider. Start local Auth, REST, and Storage with Supabase CLI. With Node 24, run `node scripts/verify-local-release-workflow.mjs <local-project-directory>` from the release checkout. Use an empty local project for each run and remove it after recording the result.

The script uses four synthetic local accounts. It exercises real sign-ins, résumé upload and validation, submission replay, independent grading, decision release, offer acceptance, and archive through the API. It checks that the receipt remains queued and that an unrelated account cannot read the uploaded résumé. Run `node scripts/verify-local-mail-drain.mjs <local-project-directory>` in the same sandbox to test delivery and recovery with a loopback sink. Staging must still verify Clerk sessions in the browser, the hosted schedule, and the test mail destination.

On the redesign pull request, the GitHub-hosted **back-office-browser** jobs run this rehearsal on the PR's production build. Manual approval and final Hash each start with a fresh loopback database and include screening, reviewer handoff, and an archive export with private attachment restore. The **back-office-rollback** job covers the separate production migration order.

For the full-cycle Playwright rehearsal, start the application locally with `E2E_LOCAL_HTTP=1` and `PLAYWRIGHT_APPLICATION_HARNESS=1`. Point `MECG_RELEASE_BROWSER_URL` at its loopback origin and run `node --experimental-test-module-mocks scripts/verify-local-release-workflow.mjs <local-project-directory>` against a fresh disposable Supabase project. The browser drives the real application, calibration, evaluation, decision, offer, and archive controls. A test-process adapter calls their production route handlers with authenticated local Supabase clients. The rehearsal substitutes session resolution and rate limiting and leaves delivery in the job queue. It also seeds a take-home enrollment directly in the disposable Docker database. The assigned reviewer downloads the synthetic PDF through the submission control, then submits through the shared rubric. The run compares the downloaded bytes with the upload and checks that the download route denies an officer using the other reviewer’s assignment and that Storage denies direct access by the reviewer. A hosted Clerk session and proxy behavior are separate staging checks.

Add `MECG_RELEASE_SCREENING=1` to rehearse a published screening batch with three synthetic reviewers. The assigned reviewer receives the original PDF through the private résumé route and recovers a saved draft in a fresh browser context. The run checks that unrelated and other assigned reviewers cannot use that URL, direct Storage access is denied, and the round cannot close with missing reviews. It also checks that the completed assessments lock in the shared store and that the screening readiness check passes after freeze. The same run then exercises the Board advancement command and its replay, verifies the enrollment and rubric, and saves two independent ratings from the Speed Dating roster. The run checks that the first rating creates its assignment, closing requires both ratings, and authorized peers can see scores after close.

Add `MECG_RELEASE_REVIEW_QUEUE=1` to rehearse handoff across multiple assignments. The local adapter loads the real member work projection and passes only synthetic task and rubric data to a test page. The browser checks the officer queue link, opens the same task from My Work, and acknowledges calibration. It reopens an older calibration link, submits the first evaluation, and checks that the automatic refresh opens the second applicant in that round. Switching to the synthetic closed cycle clears both the task and round. Repeat through the actual protected workspace in staging.

Run the same browser rehearsal again with a fresh disposable project and `MECG_RELEASE_HASH=1`. The officer uses the final Hash deck to open, seal, reveal, and record a ballot for a synthetic applicant. The rehearsal casts two votes through the production handler with separate local sessions. It checks the member’s own-vote view, confirms the sealed room hides vote direction, and verifies that recording creates a locked decision. The applicant sees the offer after an authorized reviewer releases it. Run the default rehearsal as well to cover the manual approval path.

Add `MECG_RELEASE_BACKUP=1` to either browser run to exercise archive through the compatibility endpoint as a Board member and export the archived cycle with the application backup script. The rehearsal checks the assessment and enrollment records, verifies the résumé, current headshot, and take-home file against the checksum manifest, and restores the files to a separate private bucket in the disposable local project. It uses the saved bytes and verifies that an unrelated account cannot read the restored objects. Use the staged database restore procedure for full recovery verification.

## Rehearse in staging

Check that the deployed app targets the separate staging database, a development Clerk instance, and the test mail destination before creating synthetic accounts or queueing mail. A Preview deployment can inherit the same provider configuration as production. Run `npm run verify:release-config -- --staging-clerk` with the same environment used to build the app. The check verifies the effective database URL, the presence of the anon key, and the development Clerk key settings. Confirm the issuer and project credentials against the staging providers and verify delivery to the test mail destination separately.

On a clean local reset, run `npm run schema:check`, `npm run supabase:types:check`, and `supabase test db supabase/tests`. The command access matrix checks each authenticated kernel command and fails if a new command lacks a case or grants anonymous access. Cycle commands derive expected role grants from the capability table. The cases cover live and closed cycles, inactive memberships and profiles, cross-cycle actors and resources, and missing resources. Separate cases check organization-wide access, applicant ownership, and decision recusals.

1. Start with the previous release schema and synthetic data. Include an older archived cycle, an ordinary cycle that goes straight from screening to Speed Dating, and each role and conflict state. Cover the separate screening reviews and live-round evaluations, including drafts, completed reviews, and replaced revisions.
2. Record a baseline of review counts and current versions by cycle, round, assignment, and evaluator. Include attached file references and pending notification ledger entries. Restore both the database and private objects into a separate staging project. Compare the restored object list and content checksums with the backup manifest. The [application export](../../runbooks/backup-and-restore.md#application-level-backup) covers selected records and attached files.
3. Apply the migrations to the restored baseline. Verify before-and-after counts, artifact links, review versions, and decisions. Re-run any backfill using its documented retry procedure and check that it produces the same records. Exercise the preceding app build against the migrated database before promoting the new build.
4. Walk a synthetic cycle through application, file upload, screening, live rounds, Hash, decisions, and archive. Verify that a reviewer can see their own work during grading and can see authorized peer scores after close. Check the same policy at the database boundary. Test archived-cycle reads, a recused reviewer, and an actor with roles in another cycle. In synthetic data, close rounds with different explicit enrollment review counts and check the same count in release diagnostics. Verify the legacy two-review fallback, the two-review minimum for Speed Dating and Group Case, and the separate screening batch rule.
5. Exercise the job drain with a test mail destination. Check ledger state and receipts after a send, interrupted drain, and retry. Confirm a draft or review assignment schedules its reminder and that the drain suppresses it when the underlying work is complete. Follow the [job drain rollout and recovery steps](../../runbooks/job-drain-schedule.md).
6. Confirm that the roster's stage menu and drop targets match the available manual moves. Advance an eligible applicant into Speed Dating and verify their enrollment. Open the round and verify that each grader’s first rating creates their assignment. Check that the preceding app build can still submit a valid status change through the existing RPC.
7. Open review tasks from My Work and the officer Home queue. Acknowledge calibration in a round with multiple assignments, lock one evaluation, and verify that the next assigned applicant in that round opens. Switch cycles and verify that the previous cycle's task and round selections are cleared.

The private document catalog backfills existing resumes and current headshots. For each synthetic attachment, check that the catalog and legacy pointer agree on the application, cycle, bucket, and path. Exercise resume validation and headshot replacement with the preceding app build as well as the release build. Check applicant, staff, and assigned screening reads alongside a recusal and a cross-cycle request. For a screening-only reviewer, verify that the assignment page can stream its authorized résumé and that the reviewer has no direct Storage access to the object. Check that an applicant can still complete a new upload through the existing upload policy.

Let in-flight headshot uploads finish before applying the headshot lifecycle migration. Start a new upload if an earlier path was already issued but lacks a catalogue reservation. The authenticated local rehearsal replaces a photo, exercises the drain through a Storage failure and a lost confirmation, then checks that the old row is purged and the new photo is still attached. In staging, confirm that the configured schedule runs the new cleanup job.

Cancel a synthetic résumé upload and replace an unsubmitted résumé. Verify both retired keys get delayed cleanup jobs. Exercise a failed removal and retry after the signed upload grace period. Confirm the retired file reaches `PURGED` and the submitted résumé stays readable.

The take-home migration adds a private evidence path for an explicitly enrolled applicant. In synthetic staging data, attach files to an enrollment, open an assigned review, download the submission from `/review`, and submit the assessment through the shared rubric. A different reviewer, a different enrollment, a conflict, and a superseded file should each deny the download. Leave applicant intake and stage activation deferred until the Board decides the rules in the proposal.

### Reconcile assessments

The assessment backfill preserves each legacy draft, submitted version, correction, and voided review. The cutovers check parity before replacing the draft, evaluation, and rating tables with compatibility views. The interview cutover copies the existing criterion rating IDs and preserves null scores. Draft and submission RPCs keep their response contracts. Evaluate the parity query from a database maintenance session. A successful run returns zero differences. After cutover, this query checks the compatibility projection against the canonical store. Use the pre-cutover backup for an independent comparison. With writes paused, use `npm run backup:rush -- --cycle-id <id>` on both sides of the cutover to compare the same cycle’s saved draft, evaluation, review, and rating rows.

```sql
with extra as (
  select * from rush.assessments
  except all
  select * from rush.legacy_assessment_rows
), missing as (
  select * from rush.legacy_assessment_rows
  except all
  select * from rush.assessments
)
select (select count(*) from extra) as extra,
       (select count(*) from missing) as missing;
```

Run this immediately after the backfill and again after synthetic draft save, discard, submit, correction, and close. Compare draft and submitted records against the pre-cutover backup. Verify assessment and rating IDs, scores, notes, recommendations, version links, and freeze state. Verify draft ratings, revisions, mutation IDs, and saved responses, then replay a saved mutation and submit with its saved revision. Compare the legacy and release builds on the same migrated staging database. Keep application writes paused during production backfill and reconciliation.

### Rehearse the assessment cutover locally

Reset a fresh, dedicated loopback Supabase project to the preceding release’s last migration, with the full candidate migration directory available. Run `node scripts/verify-local-assessment-upgrade.mjs <local-project-directory> <preceding-migration-version>`. The script seeds synthetic review history and saves both interview and screening drafts through the preceding schema’s RPCs. It applies the pending migrations to that same disposable project and compares compatibility rows and the application export with independent pre-upgrade records. It then replays both exact save receipts, checks that stale submissions leave the drafts alone, submits with the saved revisions, and closes both rounds. The run verifies that drafts clear, reviews lock, and the preserved versions, null ratings, and voided evidence retain their content.

### Rehearse document rollback locally

On the redesign pull request, the GitHub-hosted **back-office-rollback** job builds the preceding application and runs the document and assessment checks against a disposable copy of production’s migration order. The rehearsal uses the preceding deployment’s exact My Work and officer dossier queries on each side of the cutover. To repeat it locally with Node 24, Docker, and the Supabase CLI, run `bash scripts/rehearse-back-office-rollback.sh <scratch-directory>` from the release checkout under the shared workload scheduler. This command prepares its own disposable project and never connects to a hosted database.

Use a dedicated loopback Supabase project with the release migrations available, a checkout of the preceding release, and the release checkout. Install dependencies for both. Start with an empty project reset to the latest migration in the preceding checkout and record both commit SHAs. Run the same script against the two checkouts in this order.

1. From the preceding checkout, run the release checkout’s `scripts/verify-local-rollback-documents.mjs <local-project-directory> baseline` with `node --experimental-test-module-mocks --import ./scripts/esm-loader.mjs`. It creates synthetic files and records their application and object IDs in the disposable project directory.
2. Apply the pending migrations with `supabase --workdir <local-project-directory> migration up --local`. Keep the same database, Storage, and recorded fixture.
3. From the preceding checkout, rerun the script with `rollback`. From the release checkout, rerun it with `release`, using the loader in that checkout. The production route handlers in each checkout verify and preview a new résumé, replace and stream a headshot, and make a valid eligibility move. Each post-upgrade run checks that the catalogue preserves the original two objects and their bytes.

This rehearsal substitutes request session resolution and rate limits in the test process. Repeat the protected browser flows against the two builds in staging.

## Promote

Use the reviewed PR and the repository’s required checks. Schedule assessment migration and Hash changes outside active recruitment. Record the release and rollback build identifiers, the database and object backup manifests, and who can approve a rollback. Resolve any in-flight legacy email delivery before applying the job queue migration.

From the exact release checkout, run `npm run verify:production-cutover` with authorized Supabase CLI access. This read-only command queries MECG production and fails if its migration ledger is out of order with the release, any cycle is open, in process, or decision-locked, or the legacy outbox has a delivery in progress. An elapsed application deadline still leaves an open cycle active. Record the pending versions and rerun the preflight after pausing cycle and legacy mail writes, immediately before applying migrations.

If production has a migration that is missing from the release, identify the source change and reconcile the release against that exact production schema in staging. Do not mark migrations applied to make the ledger match. If production already has a later migration from this release, rehearse the exact production order in an isolated database and have the release reviewer approve the cutover sequence before proceeding. For the production-first order already exercised by this redesign, run `npm run verify:production-cutover -- --rehearsed-order`. It recognizes the exact preceding ledger plus the already applied Tech Chair migration and requires the migration files to match the successful rehearsal at `bfd4401a`. It lists the remaining versions and still fails if recruitment is active or legacy mail is in flight. If a migration file changes, rehearse the updated sequence and record the new reference. Record the versions that ran out of order and verify the resulting schema and ledger against a clean reset. A passing preflight covers the database conditions at the time of the query. Use the reviewed PR, verified staging rehearsal, and backup and rollback approvals before proceeding.

Apply the migrations, reload the PostgREST schema cache, then deploy the new build. From the preceding build, verify that the member queue loads and the officer applicant page shows embedded evaluations, ratings, and reviewer profiles. Smoke-test sign-in by role, private document reads, opening and closing a round, archived-cycle access, and the delivery health view. Keep compatibility RPCs and prior assessment data available for the rollback window.

## Recover

For an application regression, roll back to the rehearsed build and verify it against the applied schema. Keep grading closed during the rollback. The preceding build can read frozen Group Case results and rejects complete progress rows when active-round scores are masked. Verify live Group Case progress on the release build before reopening grading. Queued mail remains in the job ledger while the old app runs. Reconcile delivery with the provider before retrying uncertain sends.

For a database regression, stop the affected writes and record the cutover time. Prefer a forward repair when valid writes have arrived since the backup. If restore is required, recover into a separate target and account for post-backup records, file uploads, and delivery actions before cutting traffic over. Reconcile review and release state before resuming recruitment.

Record actual staging results and restore evidence on the release PR.

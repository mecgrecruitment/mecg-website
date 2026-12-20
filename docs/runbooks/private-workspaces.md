# Recruitment workspace release and recovery

This is a release candidate for the existing Next.js, Clerk, Supabase and Resend stack. Use the [local verification record](../reviews/2026-12-workspaces.md) to reproduce the checks. An offline pass leaves the project, identity, data, CI and production approval gates in place.

## What changes for each role

| Actor in the selected cycle | Expected access | Check with a separate identity |
| --- | --- | --- |
| Applicant | Their submission, status, released outcomes, confirmed bookings and available actions | A forged confirmation link, another applicant’s ID or a past cycle must not authorize a write. Test expired and missing deadlines. |
| Member | Their assignments, work deadlines, eligible voting and profile | Confirm another member’s grades and ballot stay private. Check a closed round and a declared conflict. |
| Screening reviewer | Coded screening work, with named evaluation and conflict lists omitted from My work | Inspect the network response as well as the rendered page. Test stale assignments and a revoked membership. |
| Panel only | Coded roster and application review, authorized Hash and decision tools | Verify no direct contact fields, photos, resumes, named evaluators or message log in the roster and dossier. Submitted free text can still identify a person. Review it under the existing privacy policy. |
| Recruitment Committee | Operational roster, interviews, review, referrals, compose and own recent send summaries for eligible cycles | An ordinary committee account must not reach delivery or the cycle-wide message log. Test closure, archival, conflicts and a separate account with additional Panel membership. |
| Board | Recruitment operations, cycle settings, interview closing, delivery and authorized Hash facilitation | Verify Board alone does not grant final decision or release permissions. Review a stale form and competing stage move. |
| Owner | Board tools, membership administration, account recovery, records and operations in scope | Verify another cycle’s role cannot authorize a write. Verify server-side denial, including direct RPC calls, for inactive or unrelated accounts. |

Where a person has several roles, test their combined permissions in each cycle. The sidebar and page finder reflect the server’s choices. The page, route and database must also enforce access. Never use the fictional-role toolbar as proof of RLS.

## Before a release

1. Start with the complete candidate and all earlier migrations on the target branch. Record the source revision, dirty changes, migration ledger and current deployment. Use only the verified MECG identities, repository and projects. Follow [production configuration](production-configuration.md) and the [restore procedure](backup-and-restore.md).
2. Run lint, tests, TypeScript, build, SQL parsing, clean migration replay and the complete local pgTAP suite through the project’s normal capacity and CI gates. Run `npm run verify:notification-recovery` with a local Docker daemon and the PostgreSQL 17 Alpine image available. That proof installs selected real writers over a small synthetic schema. It does not reproduce the full RLS, storage, identity or scoring stack.
3. For the dedicated MECG staging project, use a separate workspace with its own CLI link and environment. Run `npm run supabase:verify-staging`. It checks the pinned project `pvyrzwxivtngguvopuiz`. Keep production verification separate with `npm run supabase:verify-project`. Stop on mismatched identity, organization, environment, URL, link or key. Do not run production linking or key synchronization as a staging repair. The staging MCP is read-only.
4. Rehearse a database and private-file restore against a manifest. Check applicant ownership, prior-cycle isolation, file retrieval and permission denial. A rush export alone cannot establish restorability. Run the full role matrix, including authorized and denied direct API/RPC requests, in approved isolated environments.
5. Control the cutover. Pause scheduled delivery and affected writes, finish or reconcile in-flight requests, and retain the last compatible deployment. The stage, round and cycle migrations revoke interactive access to the earlier functions, so older clients must reload after the cutover. Check pending and processing jobs before changing function signatures. Do not let old and new workers race during deployment.

## Database order

Apply through the authorized deployment process in ascending migration order. Verify each migration and refresh the PostgREST schema cache before moving traffic.

| Migration | What to verify |
| --- | --- |
| [163000](../../supabase/migrations/20261219163000_notification_recovery.sql) | Service-only claim and completion, worker state, held legacy rows, Board/Owner summary and attempt-specific retry. The new worker must fail before provider contact on an old schema. |
| [164500](../../supabase/migrations/20261219164500_reviewed_message_batches.sql) | One send reservation per actor and review ID. A batch log and its progress commit together. The sender can read their own aggregate receipt. |
| [170000](../../supabase/migrations/20261219170000_scoped_application_moves.sql) | Verify the cycle and previously observed stage before invoking the existing transition, enrollment and audit logic. The roster cannot submit a draft. |
| [171500](../../supabase/migrations/20261219171500_reviewed_round_status.sql) | Browser roles must use the reviewed writer. Stale coverage or a stale phase leaves the round untouched. A Board member can still close with the same reviewed incomplete counts. Application screening uses its separate freeze path. |
| [173000](../../supabase/migrations/20261219173000_reviewed_cycle_settings.sql) | Stale edits fail. A date-only change does not invalidate an independent question draft. Changing either invalidates a phase confirmation. Test the first-submission lock and the existing decision-lock rule. |

Compare generated Supabase types with the checked-in declarations. Deploy the corresponding application only after the database is ready. Check authenticated reads, denied access, stale writes, one successful audited transition and degraded states before resuming scheduled work. Test with synthetic identities. Keep provider requests intercepted unless a delivery test has separate approval.

## Operator recovery

- **Stale review.** Reload the latest record and review again. Copy any unsaved form edits first. A stale round can have more or fewer submissions than the operator saw. A changed recipient, stage, message or subject invalidates a bulk review.
- **Unknown write.** Check the saved state and audit log. Keep the reference ID and time. Do not repeatedly submit, refresh into a second send, or infer failure from a timeout.
- **Bulk email.** Review the exact recipients. One reservation covers up to 300 recipients, processed in [Resend batches](https://resend.com/docs/api-reference/emails/send-batch-emails) of at most 100 separate envelopes. A partial or ambiguous batch stops subsequent batches. History shows accepted, unconfirmed and unrecorded counts. Match the reference, sender, recipient and time with the provider before any new review. Provider acceptance cannot prove inbox delivery.
- **Automated email.** In Communications → Delivery, check the selected cycle’s oldest due item, held failures and the shared worker’s last successful run. The [current schedule](../../vercel.json) invokes a shared worker once daily with at most 25 due IDs. A large backlog can span multiple runs. Verify the host plan, deadlines and provider throughput before adopting another cadence. A successful run can still leave queued work. A [submission](../../src/lib/application-receipt-delivery.ts) can also attempt its own receipt plus up to five other due jobs. Those extra attempts depend on traffic.
- **Interrupted or uncertain delivery.** The SQL worker retains the earliest uncertain attempt. It reserves a ten-minute lease inside [Resend’s 24-hour idempotency window](https://resend.com/docs/dashboard/emails/idempotency-keys). Expired uncertain jobs and exhausted leases move to review. Never clear uncertainty, reset counters or issue a fresh key just to force a retry. If a source is unavailable, verify the current recipient, cycle, status and assignment before acting.
- **Sending on Rahil’s behalf.** Show the exact To, Cc, Bcc, subject, body and attachments. Obtain explicit approval for that draft, then ask separately for final permission and wait for a second explicit approval. Restart both approvals if anything changes. This includes test deliveries and retries.
- **System health.** Operations reports configuration presence and a database probe. A warning about stale results means the latest probe could not be verified. Check the time and request ID. Never copy credentials or provider payloads into an incident note.

## If a release fails

Stop the affected writes and worker. Preserve audit rows, receipts, lease state, private files and the migration ledger. Determine which transactions committed and whether any provider accepted a message. Prefer a compatible forward repair. Rolling back only the application can strand old callers because stage, round and settings grants changed along with the retry and completion arguments. Prove compatibility in isolation before restoring an older application. Use the approved restore procedure for data recovery and reconcile provider effects separately. Retest access, replay protection and queue health before resuming.

This release leaves scoring, quorum, decision authority, explicit release, archive authority and retention policy unchanged. Any change to those rules requires a separate Board decision.

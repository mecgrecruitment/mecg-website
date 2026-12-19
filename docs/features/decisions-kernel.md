# Decisions, approvals, release and offers on the kernel

Clean-slate step 8a (`supabase/migrations/20261218160000_decisions_kernel.sql`). Recording an outcome, approving it, releasing it and answering an offer are kernel commands. The old functions are thin wrappers over the same implementation.

## Commands

All reachable as `POST /api/cmd/<name>` with an `Idempotency-Key` header (one per user action). The cycle comes from the resource row in the database, never from the request.

| Command | Function | Who | Expects (409 if it moved) |
|---|---|---|---|
| `decision.record` | `rush.cmd_decision_record(command, application, outcome, reason)` | DECIDE (Panel, Owner), not recused | the applicant has no outcome yet |
| `decision.approve` | `rush.cmd_decision_approve(command, decision, expected_status)` | DECIDE, not recused | status `PENDING` or `APPROVED`, as seen |
| `decision.release` | `rush.cmd_decision_release(command, decision, expected_status='LOCKED')` | RELEASE (Panel, Owner), not recused | `LOCKED` |
| `decision.release_batch` | `rush.cmd_decision_release_batch(command, cycle, items)` | RELEASE | the reviewed cohort and every blocker, exactly |
| `offer.respond` | `rush.cmd_offer_respond(command, application, accept, expected_response)` | the applicant who owns the offer | the response seen (`null`, `ACCEPTED`, `DECLINED`) |

Errors: `42501` not allowed (a missing resource looks the same), `40001` stale (DETAIL is the current decision or offer as JSON, never names or reasons), `P0001` a rule stopped it (DETAIL `{"code","blockers":[{"code","message"}]}`), `P0002` not found, `22023` bad input. A refused command rolls back and leaves no receipt, so the key can be used again after the fix.

## Rules kept

- Outcomes stay hidden from the applicant until release: the application keeps its status, and the release step is the only writer of the applicant-visible outcome.
- Two distinct, conflict-free approvals lock a decision. Recording an outcome counts as the proposer's approval (the same transaction stores it), so a decision starts `APPROVED` with one approval and a second, different panel member locks it. The proposer cannot approve again and nobody can approve twice. An approval from someone who has since left the panel or declared a conflict does not count (`rush.decision_valid_approvals`, one definition for approve, lock and release).
- Evidence must be complete (`is_decision_ready`) to record, approve or release. Scoring weights, quorum and immutable submitted evaluations are untouched.
- Tally-derived decisions (`hash_derived`) are created already locked and release without approvals, as before.
- Release queues exactly one mail job per decision: the ledger row is keyed by (decision, template, version) and its trigger enqueues the job in the same transaction.

## What the event log says about decisions

Events carry ids and event types only: `decision.recorded` and `decision.released` hold the `applicationId`; `decision.approved` and `decision.locked` the `applicationId`; `offer.accepted` / `offer.declined` hold the count of onboarding items created. No outcome, status, response or score is in `event_log.data`, because the log is immutable and the Board can read parts of it.

Who can read decision events follows who can read `rush.decisions`. `rush.event_is_restricted(aggregate_type, event_type)` marks `decision.*`, `offer.*` and `hash.*` events (and the decision, offer, hash, ballot aggregates). Restricted events are readable only through the policy `event_log_read_decisions`: PANEL or OWNER of the cycle, and never someone recused from the applicant the event names. The Board policy (`event_log_read_board`) excludes restricted events. So a BOARD-only member sees none, and an Owner who has declared a conflict on an applicant sees none for that applicant. All other cycle events stay readable by Board and Owner.

## Release readiness

`rush.decision_release_readiness(cycle, application_ids default null)` is the preflight. The UI (`RELEASE_PREFLIGHT` on `/api/admin/decisions`) and the batch command read the same function. It returns `{cycleId, total, eligible, blocked, awaitingApproval, canRelease, blockers:[{code,message,count}], items:[{decisionId, applicationId, outcome, reasonCode}]}`. `items` is the cohort a reviewed release names: every `LOCKED` decision with the blocker, if any, for the caller. Blocker codes: `ACTOR_CONFLICT`, `APPLICATION_WITHDRAWN`, `EVIDENCE_NOT_READY`, `APPROVALS_REQUIRED`, `DECISION_NOT_LOCKED`, `DECISION_MISSING`, `RELEASE_FORBIDDEN`. `decision_release_preflight(cycle)` is the same answer under its old name.

## Batch release

Each applicant runs in its own subtransaction: a failure rolls back that applicant's application, decision, mail and event and nothing else. The result lists every applicant (`reasonCode` null and `released: true`, or the reason it was skipped; unexpected errors are `RELEASE_FAILED` with no SQL or provider text). The same command id returns the stored result. A new command after the fix releases only what is still locked.

## Offers

Answering needs the application's own applicant, a released `OFFER`, an unanswered offer and a deadline that has not passed (all in the database). Accepting creates the five onboarding items once (primary key per item). It does not create a membership: the Board does that when it is ready. Offers are not expired by a job. A passed deadline only stops the answer; nothing is written, and the applicant sees the offer as expired.

## Hash pages without the service-role client

`rush.q_hash_board(cycle)` and `rush.q_hash_deliberation(cycle, stage)` return what the two pages used the service-role client for: active members by role, decision readiness by applicant id, recusal counts by applicant id (none at all for a panel-only viewer), and the ids with a vote in the stage. No names, contacts, notes, vote values or person ids. A test (`src/app/no-service-role-pages.test.ts`, part of `npm test`) fails if any `page.tsx` or `layout.tsx` under `src/app` imports `src/lib/supabase/admin`.

## Legacy entry points

`create_decision`, `approve_decision`, `release_decision`, `release_decision_batch`, `release_ready_decisions`, `respond_to_offer` and the `/api/admin/decisions` and `/api/applicant/offer` routes keep working with their old error codes and messages. They are wrappers; new callers use the commands. One difference: a repeat approval by the proposer is answered with the current state, as repeats always were.

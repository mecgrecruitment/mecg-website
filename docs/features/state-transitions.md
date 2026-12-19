# State machines: cycle and round transitions

Clean-slate step 4 (`supabase/migrations/20261218140000_state_transitions.sql`). One table lists the legal moves, one function per machine writes the status, and readiness is checked in the same transaction as the write.

## The table

`rush.state_transitions (machine, from_state, to_state, capability, readiness_check)`. Readable by signed-in users (the UI reads it for hints), writable by no API role.

| Machine | Move | Capability | Readiness check |
|---|---|---|---|
| cycle | DRAFT → OPEN | MANAGE_CYCLE | `cycle_open` |
| cycle | OPEN → IN_PROCESS | MANAGE_CYCLE | none |
| cycle | IN_PROCESS → DECISION_LOCK | MANAGE_CYCLE | `cycle_rounds_closed` |
| cycle | DECISION_LOCK → CLOSED | MANAGE_CYCLE | none |
| cycle | CLOSED → ARCHIVED | MANAGE_CYCLE | none |
| round | DRAFT → PUBLISHED | MANAGE_CYCLE | none |
| round | PUBLISHED → ACTIVE | MANAGE_CYCLE | `round_open` |
| round | ACTIVE → FROZEN | MANAGE_CYCLE | `round_close` |
| round | FROZEN → FINALIZED | MANAGE_CYCLE | none |
| round | FINALIZED → ARCHIVED | MANAGE_CYCLE | none |

The table also holds a third machine, `screening_round`, used only inside the database (see "Screening rounds" below). The UI reads the `cycle` and `round` machines only.

MANAGE_CYCLE is Board and Owner. These are exactly the moves the old `set_cycle_status` / `set_round_status` allowed, and `src/lib/workflow.ts` agreed with them.

## Writers

- `rush.transition_cycle(p_command_id, p_cycle_id, p_to, p_expected_status, p_override_reason default null)`
- `rush.transition_round(p_command_id, p_round_id, p_to, p_expected_status, p_override_reason default null)`

Each: `kernel_begin` replay, `authz_require` (the cycle comes from the row, never from input), compare-and-set on the status (40001 with `{"id","status","expectedStatus"}` in DETAIL), legality from the table, capability for that row, readiness checks, the write, `kernel_emit`, `kernel_finish`. Errors: 42501 not allowed, 40001 stale status, P0001 rule broken (DETAIL is `{"blockers":[...],"canOverride":bool}`), 22023 bad input. A refused command rolls back, so it leaves no receipt and the same Idempotency-Key can be retried after the fix.

Reachable as the `cycle.transition` and `round.transition` commands through `POST /api/cmd/[name]` (`src/lib/kernel/registry.ts`). The legacy `set_round_status`, `set_cycle_status` and `archive_cycle_records` are thin wrappers over the writers, so there is one implementation. The `/api/admin/rush` router and its `SET_ROUND_STATUS` / `SET_CYCLE_STATUS` actions are gone (clean-slate step 8b); every caller uses the two commands.

Direct status writes are refused for `anon`, `authenticated` and `service_role` by a trigger (`rush.guard_status_write`). Migrations, tests and the definer functions run as the table owner and are unaffected.

## Screening rounds

`commit_screening_assignments`, `freeze_screening_batch` and `reset_screening_batch` move the APPLICATION_SCREEN round's status under the separate three-review batch contract. They no longer update `rounds.status` directly. Each calls `rush.transition_round_internal(round_id, to, reason_code)`, which no API role can execute. It checks the move against the `screening_round` rows of `state_transitions`, writes the status, and leaves a `round.transitioned` event (`from`, `to`, `via: "screening"`, `reason`) and a `ROUND_STATUS_CHANGED` audit row (`via: "transition_round_internal"`). It does not authorize: the caller has already checked SCREENING_ADMINISTRATION.

| Move | Made by | Reason code |
|---|---|---|
| DRAFT or PUBLISHED → ACTIVE | commit (distribution) | `SCREENING_DISTRIBUTED` |
| ACTIVE → FROZEN | freeze | `SCREENING_FROZEN` |
| DRAFT, ACTIVE or FROZEN → PUBLISHED | reset | `SCREENING_BATCH_RESET` |

The flow behaves as before, with one tightening: reset used to set every screening round of the cycle to PUBLISHED whatever its state. It now moves only rounds that have a legal move to PUBLISHED, so a FINALIZED or ARCHIVED screening round is left alone. A commit on a round in some other state (for example FINALIZED) now fails with 55000 instead of silently reopening it.

So there are exactly two writers of `rounds.status`: `transition_round` (the Board and Owner flow) and `transition_round_internal` (screening). A test fails if any other function body updates it.

## Peer-score release

Closing grading moves the round to `FROZEN` and releases peer scores to viewers with existing results access. Frozen, finalized, and archived rounds count as closed. Reviewers can read their own work during grading. Live result reports show progress and coverage. Peer ratings, notes, rankings, and score exports become available after close. Screening results also follow the screening batch’s release permissions.

## Readiness

`rush.cycle_readiness(cycle_id, to default next)` and `rush.round_readiness(round_id, to default next)` return the same blocker report the writers evaluate: `{from,to,legal,ready,canOverride,capability,blockers:[{code,message,severity,overridable,fix,fixId,count}]}`. `fix` is a stable key the UI maps to a page (`src/lib/transitions.ts`); the SQL knows no URLs. Severity `warning` is shown and never stops a move.

| Check | Blocker codes (overridable?) |
|---|---|
| `cycle_open` | `WINDOW_MISSING`, `WINDOW_ENDED`, `NO_QUESTIONS`, `NO_ROUNDS`, `ROUND_WITHOUT_RUBRIC`, `NO_OWNER` (none overridable); warning `FEW_EVALUATORS` |
| `cycle_rounds_closed` | `ROUNDS_OPEN` (no) |
| `round_open` | `CYCLE_STATE` (no) |
| `round_close` | `CYCLE_STATE` (no); `NO_APPLICANTS`, `INCOMPLETE_COVERAGE`, `OPEN_ASSIGNMENTS` (yes), from `round_close_summary`. Screening rounds skip coverage: their own batch contract applies. |

## Override

Only coverage blockers on round close can be overridden, with a reason of 10 to 500 characters. The predicate is `rush.transition_override_allowed(cycle)`: Owner only (the most conservative authority that exists today). Widen it in that one function if the Board decides Board may override. An override is recorded as an `event_log` row of type `round.transition_overridden` (or `cycle.transition_overridden`) carrying `override: true` and the blocker codes, attributed to the actor, and as an `audit_events` row with the same fields plus the free-text `overrideReason`. The reason is deliberately not in `event_log`: that table is immutable and has no retention, so free text typed by a person must not go there. `audit_events` has a retention path. A Board member who supplies a reason is refused with 42501.

## Legacy audit rows

The writers still write `audit_events` `CYCLE_STATUS_CHANGED` / `ROUND_STATUS_CHANGED` (with `via` set) beside `event_log`, because `cycle_archived_at`, `cycle_export_since_close` and the retention report read them. Remove that when those move to `event_log`.

## UI

- Settings: the cycle status control shows the next move and the readiness blockers, each linking to its fix. It no longer archives; it points to Cycle records.
- Round page: the close dialog shows the blockers inline, and an Owner gets "Close anyway with a reason".
- Cycle records: Archive calls `cycle.transition`.
- Hints (`nextStates`) come from `state_transitions`; if the table cannot be read the page offers every status and the database refuses.

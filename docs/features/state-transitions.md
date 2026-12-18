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
| cycle | CLOSED → ARCHIVED | MANAGE_MEMBERSHIPS (Owner) | `export_since_close` |
| round | DRAFT → PUBLISHED | MANAGE_CYCLE | none |
| round | PUBLISHED → ACTIVE | MANAGE_CYCLE | `round_open` |
| round | ACTIVE → FROZEN | MANAGE_CYCLE | `round_close` |
| round | FROZEN → FINALIZED | MANAGE_CYCLE | none |
| round | FINALIZED → ARCHIVED | MANAGE_CYCLE | none |

MANAGE_CYCLE is Board and Owner. These are exactly the moves the old `set_cycle_status` / `set_round_status` allowed, and `src/lib/workflow.ts` agreed with them.

## Writers

- `rush.transition_cycle(p_command_id, p_cycle_id, p_to, p_expected_status, p_override_reason default null)`
- `rush.transition_round(p_command_id, p_round_id, p_to, p_expected_status, p_override_reason default null)`

Each: `kernel_begin` replay, `authz_require` (the cycle comes from the row, never from input), compare-and-set on the status (40001 with `{"id","status","expectedStatus"}` in DETAIL), legality from the table, capability for that row, readiness checks, the write, `kernel_emit`, `kernel_finish`. Errors: 42501 not allowed, 40001 stale status, P0001 rule broken (DETAIL is `{"blockers":[...],"canOverride":bool}`), 22023 bad input. A refused command rolls back, so it leaves no receipt and the same Idempotency-Key can be retried after the fix.

Reachable as the `cycle.transition` and `round.transition` commands through `POST /api/cmd/[name]` (`src/lib/kernel/registry.ts`). The legacy `set_round_status`, `set_cycle_status` and `archive_cycle_records` are thin wrappers over the writers, so there is one implementation. The `/api/admin/rush` router and its `SET_ROUND_STATUS` / `SET_CYCLE_STATUS` actions are gone (clean-slate step 8b); every caller uses the two commands.

Direct status writes are refused for `anon`, `authenticated` and `service_role` by a trigger (`rush.guard_status_write`). Migrations, tests and the definer functions run as the table owner and are unaffected.

Not covered, by design: the screening-batch functions (`commit_screening_assignments`, `freeze_screening_batch`, recovery) still move the APPLICATION_SCREEN round's status themselves under the separate three-review batch contract.

## Readiness

`rush.cycle_readiness(cycle_id, to default next)` and `rush.round_readiness(round_id, to default next)` return the same blocker report the writers evaluate: `{from,to,legal,ready,canOverride,capability,blockers:[{code,message,severity,overridable,fix,fixId,count}]}`. `fix` is a stable key the UI maps to a page (`src/lib/transitions.ts`); the SQL knows no URLs. Severity `warning` is shown and never stops a move.

| Check | Blocker codes (overridable?) |
|---|---|
| `cycle_open` | `WINDOW_MISSING`, `WINDOW_ENDED`, `NO_QUESTIONS`, `NO_ROUNDS`, `ROUND_WITHOUT_RUBRIC`, `NO_OWNER` (none overridable); warning `FEW_EVALUATORS` |
| `cycle_rounds_closed` | `ROUNDS_OPEN` (no) |
| `export_since_close` | `EXPORT_REQUIRED` (no) |
| `round_open` | `CYCLE_STATE` (no) |
| `round_close` | `CYCLE_STATE` (no); `NO_APPLICANTS`, `INCOMPLETE_COVERAGE`, `OPEN_ASSIGNMENTS` (yes), from `round_close_summary`. Screening rounds skip coverage: their own batch contract applies. |

## Override

Only coverage blockers on round close can be overridden, with a reason of 10 to 500 characters. The predicate is `rush.transition_override_allowed(cycle)`: Owner only (the most conservative authority that exists today). Widen it in that one function if the Board decides Board may override. An override is recorded as an `event_log` row of type `round.transition_overridden` carrying the reason and the blocker codes, attributed to the actor, and as a legacy `audit_events` row marked `override: true` (without the reason, so the wider activity log does not carry free text). A Board member who supplies a reason is refused with 42501.

## Legacy audit rows

The writers still write `audit_events` `CYCLE_STATUS_CHANGED` / `ROUND_STATUS_CHANGED` (with `via` set) beside `event_log`, because `cycle_archived_at`, `cycle_export_since_close` and the retention report read them. Remove that when those move to `event_log`.

## UI

- Settings: the cycle status control shows the next move and the readiness blockers, each linking to its fix. It no longer archives; it points to Cycle records.
- Round page: the close dialog shows the blockers inline, and an Owner gets "Close anyway with a reason".
- Cycle records: Archive calls `cycle.transition`.
- Hints (`nextStates`) come from `state_transitions`; if the table cannot be read the page offers every status and the database refuses.

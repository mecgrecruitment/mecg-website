# MECG data retention

Status: policy blocked

The Board and the appropriate University privacy office must approve retention periods before engineering adds automated deletion. Code must not guess these periods.

## Data classes that need a decision

| Data | Current storage | Policy decision |
| --- | --- | --- |
| Applications and profile fields | Supabase PostgreSQL | Retention period after cycle close |
| Resumes | Private Supabase Storage | Retention period and legal hold process |
| Evaluation ratings and notes | Supabase PostgreSQL | Retention period and correction policy |
| Decisions and approvals | Supabase PostgreSQL | Retention period and required archive |
| Audit events | Supabase PostgreSQL | Minimum retention period |
| Rate-limit records | Supabase PostgreSQL | Short operational retention |
| Notification delivery metadata | Supabase PostgreSQL | Retention after final delivery |
| Alumni directory listings (opt-in contact details) | Supabase PostgreSQL | Whether listings expire; today they stay until the person or the board removes them |
| Placements map entries (name, employer, role, city, year) | Supabase PostgreSQL | Whether entries expire; today they stay until the person or the board removes them |

## Operational queue data (pruned today)

These are not records of the club. They exist to deliver mail and to make a retried request safe, and the job drain (`rush.job_drain_record`, once a day) already prunes them. Engineering chose the periods below as short operational windows; the Board and privacy owner should confirm them with the table above.

| Data | Rule |
| --- | --- |
| `rush.job` rows with status `DONE` | Deleted after 30 days |
| `rush.job` rows with status `DEAD` | After 30 days the payload is scrubbed: recipients, subjects, bodies and reminder details are removed. The row stays with its id, kind, attempt count, timestamps and a one-line error summary with addresses redacted. A mail job keeps its ledger id and cycle id so it can be rebuilt from its delivery row |
| `rush.command_receipts` | Deleted after 30 days. A receipt only lets a retry with the same Idempotency-Key return the first result; nothing replays after 30 days |
| `rush.job_drain_run` | Deleted after 14 days |

## Required controls

- Define a retention period for each data class.
- Define who may place and remove a legal or policy hold.
- Delete storage objects before retiring their database records.
- Record aggregate deletion counts without recording deleted content.
- Test deletion against an isolated project.
- Give the Board a report after each cycle cleanup.

## Exit criteria

- The Board and privacy owner approve every period.
- Automated cleanup uses the approved cycle-close date.
- A hold prevents deletion.
- A retry remains safe after a partial storage failure.
- Tests prove that deleted applicant data is no longer readable.

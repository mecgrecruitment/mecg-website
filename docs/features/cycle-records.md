# Cycle records: export, archive and retention dry run

Implemented November 18, 2026. Route `/admin/records` (nav "Cycle records", Owners only). Migration `supabase/migrations/20261118170000_cycle_records_export.sql`. APIs `GET/POST /api/admin/cycle-records`, `POST /api/admin/retention`.

## What works

- **Export.** The selected cycle's Owner downloads the cycle's member-tool records and every project with its team, as one JSON file (`mecg-cycle-records/1`) or as two CSVs (member-tool records; projects). CSV cells that start with `=`, `+`, `-` or `@` are prefixed so spreadsheets don't run them. Every download is an audited `CYCLE_RECORDS_EXPORTED` event with counts and which tools were full, never content.
- **Private records stay private.** Owner rank alone doesn't unlock member-tool content (see `member-tools/README.md`). For each tool, the export holds full content and review only when the Owner also holds that tool's reviewer grant in the cycle. Otherwise it holds the record id, owner, dates, revision, verification and sharing status, marked `contentWithheld`. The page says which tools are full and how to get the rest (an explicit, audited reviewer grant).
- **Archive.** Board and Owner can archive a closed cycle from Settings. The Owner can also archive it from Cycle Records. Both use the same database transition and record the archive in Activity. Export is optional. Archived cycles remain readable.

- **Retention dry run.** Two categories, both unset by default: member-tool records in archived cycles (counted from the archive date) and activity log entries (counted from when they were written). Any active Owner can set 1–240 months or clear a period (audited, optimistic revision). The report counts what each period would cover, broken down by cycle for member-tool records. Nothing deletes, anonymises or schedules anything. Applicant data keeps its own dormant process (`20260902120000_hold_unapproved_retention.sql`).

## Access

Export and overview require active Owner membership in that cycle with an active profile. Board or Owner of the cycle may archive it after close. Retention requires active Owner membership in any cycle. Tables have RLS on and no grants; access is only through the SECURITY DEFINER functions.

## Owner decisions (defaults chosen; change if wanted)

1. Content in exports follows reviewer grants (above). The alternative, every Owner exporting all content, would change the member-tools privacy rule.
2. Withheld records still show who owns each one, its dates, revision, and verification and sharing status. That is less than the README's "Owners don't read others' records" might suggest; drop those fields if the Owner should see counts only.
3. Projects aren't tied to a cycle, so every export includes every project and its team.
4. Board and Owner may archive a closed cycle. Export is optional.
5. Archive changes the cycle status and retains its records and historical reviewer grants. The retired member-tool RPCs remain unavailable.
6. Any active Owner, in any cycle, can change the organisation-wide retention periods.
7. Archive dates come from the audit log, falling back to the cycle's `updated_at` for cycles archived without one; a later edit to such a cycle would move its retention clock. Purging old audit entries would also remove those dates, which matters if an activity-log period is ever acted on.
8. Retention periods start unset. Which periods to adopt, and whether any deletion should ever follow, is for the Board and privacy owner. No deletion is implemented.
9. Where exports are stored (the page says the board's restricted drive, not email).

## Rollout

1. Apply the migration to staging through the normal process (not applied anywhere yet). It needs the member-tools migration (`20261112120000`) and creates `rush.retention_policies` with two unset rows.
2. Staging acceptance: as a cycle Owner without reviewer grants, export and confirm content is withheld; confirm a seeded historical evidence grant exposes only the corresponding tool; confirm a Board account gets 403 on export; close a cycle and confirm Board and Owner can archive without a prior export; set and clear a retention period and read the dry run; check `rush.audit_events` for the export, archive and retention rows (retention rows have no cycle, so the Activity page does not list them).
3. Deploy the app after the migration. Before it exists, the page shows an unavailable state.

## Verification

- `npm run verify:cycle-records` runs pgTAP against the fully migrated local database. It covers historical export permissions, cross-cycle isolation, idempotent archive, retention estimates and audit metadata.
- Unit tests: `src/lib/cycle-records/model.test.ts`, `src/app/api/admin/cycle-records/route.test.ts`, `src/app/api/admin/retention/route.test.ts`.

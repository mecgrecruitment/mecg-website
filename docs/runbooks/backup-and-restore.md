# Restore a Supabase backup

Run this procedure before Gate A, then once per semester. Never restore a test backup over the production project.

## Prepare an isolated target

1. Create an empty Supabase project that contains no production integrations.
2. Restrict access to the engineering owner and the release reviewer.
3. Disable outgoing email and scheduled jobs.
4. Record the source backup timestamp and the target project ID.

## Restore and verify

1. Restore the encrypted backup with the approved Supabase procedure.
2. Link the repository to the isolated target.
3. For the dedicated MECG staging project, run `npm run supabase:verify-staging` with its isolated environment and CLI link. This read-only check stops on mismatched or unverifiable keys. `npm run supabase:verify-project` still targets production. A different recovery project needs its own approved verifier.
4. Compare the migration ledger with `supabase/migrations`.
5. Run `npm run supabase:lint`.
6. Run `npm run test:supabase`.
7. Run `npm run verify:workflow` with test users.
8. Confirm that private storage objects remain private.
9. Confirm that an unrelated authenticated user cannot read another applicant's data.

## Dispose of the target

1. Export the verification record without user data.
2. Delete temporary Auth users.
3. Delete the isolated project after the reviewer accepts the result.
4. Record the deletion time.

## Exit criteria

- The schema and migration ledger match the source release.
- Database tests pass.
- The full workflow passes.
- Privacy checks fail closed.
- The reviewer records the restore duration and result.

## Application-level backup

`npm run backup:rush` snapshots the open rush cycle (or the newest one) into `backups/<cycle>-<timestamp>/`: one JSON file per recruitment table, `applicants.csv` with one row per application and one column per question, every attached resume under `resumes/`, and a `manifest.json` with row counts, resume failures and the git HEAD. `--dry-run` prints counts only.

It does not copy club records outside a rush cycle (projects, alumni, budget, handoffs and similar), access lists, sign-in bookkeeping or site analytics; `SKIPPED_TABLES` in `scripts/backup-rush.mjs` names them. Rely on the Supabase project backup for those.

It needs `MECG_SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_MECG_SUPABASE_URL` in `.env.local`; `vercel env pull .env.local` restores them.

The folder holds applicant PII. It is gitignored: keep it off the repo, store it only where the board's privacy notice allows, and delete it once the cycle closes. A failed resume download is listed in the manifest and does not abort the run; a failed table fetch does.

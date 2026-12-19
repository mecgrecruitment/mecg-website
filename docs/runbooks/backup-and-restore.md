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
3. Run `npm run supabase:verify-project` only after updating the verifier for the isolated target or using an approved staging verifier. Do not weaken the production-project check in committed code.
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

`npm run backup:rush` exports selected records for the open or newest cycle into `backups/<cycle>-<timestamp>/`. It includes the applicant CSV, attached files, round and screening assignments, evaluation history and criterion ratings, saved drafts, and the available document, assessment, and enrollment records. Use `npm run backup:rush -- --cycle-id <id>` to reconcile one cycle across the cutover or to export an older archived cycle. The manifest maps each file back to its application, bucket, and object path. It records size, checksum, and any download failure. The command exits with an error if an attachment fails to download and keeps the manifest for diagnosis. `--dry-run` prints counts without downloading files.

It needs `MECG_SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_MECG_SUPABASE_URL` in `.env.local`; `vercel env pull .env.local` restores them.

For a restore rehearsal, check the manifest for failures and tables unavailable on the source schema. If files were exported, run `sha256sum --check --strict SHA256SUMS` from the export directory. Once the files are restored, download them from the isolated target using the manifest’s bucket and path and verify their checksums again.

The folder holds applicant PII and stays off the repository. Store it only where the board’s privacy notice allows and follow the retention schedule. The application export supplements the approved database backup and restore procedure above.

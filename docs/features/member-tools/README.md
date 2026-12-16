# Private member project tools

The private project tools are available at `/member/tools/pipeline` and `/member/tools/evidence`. They use the existing workspace identity and cycle selection. See the [original release validation](validation/release-2026-11-12.md).

## What works

- Pipeline: private owned client/sponsor opportunities, stage evidence, introduction route, last conversation and dated next action; search and type filtering; edit and durable save.
- Evidence: project narrative, original deliverable, result/measurement/limits, feedback and permission links; independent verification and separate sharing clearance.
- Both tools use per-tool, per-cycle reviewer access, server authorization, optimistic revisions and retry-safe creation. A content edit invalidates previous clearance. Source links retain their original file permissions.

## Source of truth and audience

These new records are the source of truth for entries created here. Existing spreadsheets, Drive originals and AI-plan tasks remain unchanged. Do not copy live opportunities into two editable trackers: an operating owner should select a cutover/import separately. No bulk import/sync is implemented.

Active internal members can create, read and edit their own records within their selected recruitment cycle. Explicit reviewers can read and edit all records for one tool in that cycle. Pipeline reviewers coordinate relationships. Evidence reviewers can also record independent verification and permission scope. A reviewer cannot approve their own submission. A Board, Panel or Recruitment Committee role alone grants no broader record access.

A cycle Owner can grant/revoke reviewer access using the Owner controls at the bottom of each page. No grants are seeded. Owners do not implicitly read other members' records; granting is explicit and audited. Obtain the intended operating owner's acceptance before assigning access. Profile UUIDs are internal IDs, not Clerk subjects. Revocation or inactive membership/profile blocks broader access on subsequent reads/writes. These are initial implementation boundaries, not a new club membership policy.

Records remain private even when a reviewer records a cleared use; public publishing and an all-member approved gallery are deliberately separate future release flows. “Cleared for specified use” requires Verified, review notes, an HTTPS permission source and exact allowed scope. Reviewers must check actual permission authority. The application cannot validate the legal meaning of a linked document. All writes are audited without copying confidential content into audit metadata.

## Rollout

1. Apply `20261112120000_member_operations_tools.sql` to a designated staging database through the normal migration process. The production migration was applied on November 12, 2026 after the release validation gates passed.
2. Run the real authenticated acceptance below. Confirm canonical records, audiences, participating officers and record retention before collecting actual sensitive material.
3. Have an actual cycle Owner grant tool reviewers after those people accept responsibility; test revocation. No automatic recruitment-role conversion.
4. Coordinate production migration before app deployment. If the RPC is unavailable or a read fails, the page shows a recovery message and withholds records.
5. Preserve records during a rollback. The existing [Cycle Records export](../cycle-records.md) covers permission-aware archiving.

## Retired AI Lab

Apply `20261215150000_retire_ai_lab.sql` to disable the Lab workspace RPC, submission and review writes, and new Lab reviewer grants. The migration preserves every record, review and existing grant. Cycle Records still includes historical metadata for Owners. Full content requires an existing Lab reviewer grant in that cycle. Owners can revoke a legacy grant through the audited reviewer RPC. The consulting workbench remains accessible from the pipeline and evidence library.

## Verification

`node --experimental-test-module-mocks --import ./scripts/esm-loader.mjs --test src/lib/member-tools/model.test.ts src/lib/workspace-navigation.test.ts`

`node scripts/verify-member-tools.mjs` uses a disposable network-isolated PostgreSQL 17 container with minimal fixture identity/membership dependencies. It proves migration syntax and actual record/review/access RPC behavior, persistence/retries, stale revision protection, cross-member/cycle isolation, per-tool grant isolation, revocation, offboarding and direct table denial. It does not replay the full migration history or prove hosted Clerk/PostgREST integration. The fixture helpers are confined to that disposable container.

Required repository checks remain npm test, tsc, lint, SQL parse and build. Run heavy checks through the shared workload budget. Record actual results in the implementation receipt.

Authenticated staging acceptance: member A creates one entry in each tool, reloads and edits; member B and a Board account cannot see them; a cycle Owner grants B evidence review access; B sees only evidence submissions, records a permission-scoped review and cannot self-approve; A edits and clearance resets; stale concurrent edits conflict; revoke B and verify read/write denial; deactivate A and verify denial; switch cycles and verify isolation. Verify linked Drive permissions separately. Production data, invitation sends and publication are not needed for this test.

## UI review contract

Member task: add a record and return to its saved details. Primary action is a labeled form; results live directly below with status, source link and editable details. Reviewer task is distinct from submitting. Empty, search-empty, validation, service-unavailable, pending, save-confirmation and unconfirmed-write states have explicit copy. Forms retain values on recoverable errors. Existing white surfaces, navy headings, blue rail, orange action and responsive two-column fields are reused. No new brand tokens or charts introduced.

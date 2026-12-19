# MECG architecture

Status: current at commit `c8da18d` plus the active execution-plan changes
Last reviewed: 2026-09-01

## System boundary

MECG is one Next.js application backed by one Supabase project. The application contains a public marketing site and a private recruitment platform.

Vercel runs the Next.js application. Supabase provides PostgreSQL, Auth, and private resume storage. Resend delivers application and decision email. Vercel Cron calls protected maintenance routes.

## Entry points

| Area | Entry point | Purpose |
| --- | --- | --- |
| Marketing | `src/app/(marketing)` | Public organization, project, team, join, and contact pages |
| Applicant application | `src/app/apply` | Account setup, draft application, resume upload, and submission |
| Applicant portal | `src/app/applicant` | Status, schedule, RSVP, buddy booking, survey, and offer response |
| Member portal | `src/app/member` | Assignments, evaluations, screening, impressions, conflicts, and profile |
| Board portal | `src/app/admin` | Cycle, event, assignment, screening, deliberation, decision, export, and account work |
| HTTP API | `src/app/api` | Server-side validation and calls into Supabase |
| Request proxy | `src/proxy.ts` | Session refresh and protected-route handling |
| Database | `supabase/migrations` | Tables, RLS, functions, triggers, grants, and scheduled database work |
| Database tests | `supabase/tests/rush_foundation.sql` | Authorization and workflow invariants |
| Live verification | `scripts/verify-*.mjs` | Project identity, Auth, backend, and full workflow checks |

## Trust boundaries

### Browser to Next.js

Treat every request body, route parameter, header, and uploaded file as untrusted. API routes bound JSON input before parsing. The resume flow uses a server-created storage path and validates the uploaded bytes before the document becomes usable.

### Next.js to Supabase

The database is the final authorization boundary. Privileged RPCs derive the actor from `auth.uid()`, derive the cycle from stored records, and check capabilities inside the transaction.

The browser uses the publishable Supabase key. Server-only administration uses the service-role key through `src/lib/supabase/admin.ts`. Client code must never import that module.

### Supabase to external delivery

The database commits business state before the application attempts email delivery. The notification outbox tracks delivery separately so a provider failure cannot roll back or repeat a decision.

### Public content release

`src/content/projects.public.ts` is the public case-study boundary. `scripts/export-public-projects.mjs` requires client and MECG approval and emits only allowlisted fields.

## Authorization model

Memberships are scoped to a recruitment cycle. The active roles are:

- `MEMBER`
- `RECRUITMENT_COMMITTEE`
- `BOARD`
- `PANEL`
- `OWNER`

`src/lib/authorization.ts` maps roles to application permissions. PostgreSQL functions repeat the decisive checks. RLS remains enabled on recruitment tables.

Applicants own their application records. Members see assigned work but not peer scores. Screening reviewers receive pseudonymous packets. Panel-only Hash users receive applicant codes rather than identity data. Conflicts remove access and block writes.

## State ownership

PostgreSQL owns durable workflow state. React components own temporary form state. Do not add a second durable workflow state store in the browser or Vercel runtime.

The main state machines cover:

- Recruitment cycles
- Evaluation rounds
- Applications
- Screening batches, packets, and assignments
- Evaluations
- Decisions and approvals
- Resume documents
- Notifications

## Failure behavior

- Authorization fails closed.
- Invalid workflow transitions return a conflict response.
- Missing optional email configuration degrades delivery but does not corrupt business state.
- Health probes time out and return 503 without database details.
- Resume validation rejects unparseable, encrypted, scripted, embedded, oversized, or overlong PDFs.
- Scheduled cleanup requires `CRON_SECRET`.

## Schema source

`supabase/migrations` is the deploy mechanism and its history is never edited or squashed. It is also hard to read: the current text of a function only exists after replaying every migration that touched it.

`supabase/schema/rush/` is a generated, committed view of the current `rush` schema. It is taken with `pg_dump --schema-only` from the local database after a full `supabase db reset`, then split by object:

| Path | Contents |
|---|---|
| `tables/<table>.sql` | the table, identity sequence, constraints, indexes, RLS enablement, policies, triggers and grants |
| `functions/<name>.sql` | every overload of the function, then its grants |
| `types/<name>.sql` | enums and their grants |
| `misc/grants.sql` | schema grants and default privileges |

Output is sorted and has no owners, dump version or timestamps, so it is byte-stable for a given set of migrations. Read these files to see what the database does today. Do not edit them, and do not apply them: they are split by object family, not ordered by dependency.

The editable definitions live in `supabase/schemas/rush/`, organized by object. The Supabase CLI can compare these definitions with the migration history and generate a versioned migration. Keep migration files as the deployment mechanism. [Supabase declarative schema documentation](https://supabase.com/docs/guides/local-development/declarative-database-schemas)

1. Edit the appropriate definition in `supabase/schemas/rush/`. For objects that override schema-wide grants, keep each explicit revoke alongside the definition. Table revokes must precede narrower column grants.
2. Install `pglast` and use Supabase CLI 2.116.0 to run `npm run schema:diff -- <migration_name>`. This calls `db schema declarative sync` in a disposable project with `--no-apply`. Review the generated SQL, including grants, policies and any destructive storage changes.
3. Run `supabase db reset --local --no-seed`, then `npm run schema:snapshot`, `npm run supabase:types`, and `npm run schema:check`. These refresh the inspection snapshot and TypeScript types and check the declarations against migration history.
4. Commit the declaration, migration, generated types and snapshot together. Use a hand-written migration for data backfills and changes outside the `rush` schema. Run the same reset and checks afterward.

The database CI job checks both representations, lints the migrated schema and runs pgTAP. `npm run check:sql` checks RPC and table names in TypeScript against the independently generated snapshot. CI also regenerates `database.generated.ts` from the isolated database and checks for differences. The small `database.types.ts` wrapper preserves SQL-documented nullable RPC arguments and adapts computed relationship names for the PostgREST client.

Supabase CLI 2.116.0 proposes redundant revalidation of five existing text constraints whose checks use equivalent groupings of `AND`. The planner drops each exact drop-and-recreate pair only if the independent `pg_dump` snapshot still contains the equivalent original definition. Other grants, constraint changes and drops appear in the plan.

The `/api/cmd/[name]` registry derives RPC names and argument shapes from these database types. Ordinary commands build their arguments from validated input. Membership provisioning builds every argument after the authorized Clerk operation and passes its private state to the settlement hook. The caller's Supabase client runs the command with a handler-supplied idempotency key.

## Verification layers

Use the layers in this order:

1. Pure unit tests for scoring, parsing, transitions, and distribution.
2. Route tests with mocked dependencies.
3. TypeScript and ESLint.
4. Production build.
5. PostgreSQL lint and pgTAP.
6. Browser tests against an isolated stack.
7. Protected staging verification.
8. Production smoke checks after deployment.

The [release checklist](release-checklist.md) names the required commands.

## Target design

The current architecture remains the production truth. The proposed product and system changes are sequenced in `docs/design/application-system-redesign-plan.md`.

## Command idempotency

Every `rush.cmd_*` function starts with `rush.kernel_begin(command_id, name, input_hash)`. The receipt is keyed by (actor, command id). A repeat of the same id with the same input returns the first result without running again. A repeat with a different input is refused with `22023` ("idempotency key reused with a different request"), so a reused key cannot silently replay the wrong answer or skip a new request. The input hash is `rush.kernel_input_hash(jsonb_build_array(<the command's arguments>))`, computed inside each command from its own parameters, so a client cannot choose or omit it. A caller that passes no hash (direct `kernel_begin` use) is not checked. Receipts older than 30 days are pruned by the job drain.

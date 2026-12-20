# MECG private workspaces · local verification

December 19, 2026 · Local release candidate for `mecgrecruitment/mecg-website`. The starting checkout was `preview/join-gear-sparks` at `8645ea86c8a53a74f8eb42e2df41ba16ef62954b`, with 180 tracked changes and additional untracked work already present. The results below describe the working files, including five new migrations. They do not certify the base commit or a hosted deployment.

The checks below describe the original working tree. The branch prepared from main excludes unrelated membership and live pairing changes. Its membership tests use the existing three-argument writer.

The redesign keeps roster operations, My work and the applicant portal separate. A server-confirmed receipt is required for the new write paths. Counts distinguish unfinished work from unavailable data. Scoring, quorum, decision authority, release, archive and retention rules stay in place. See the [release and recovery runbook](../runbooks/private-workspaces.md).

## Checks completed

| Local check | Observed result | Scope |
| --- | --- | --- |
| Node 24.22.0 | 347 passed across 53 test files, zero skipped or cancelled | Server-rendered states, routes, permission checks, navigation, receipt handling, delivery and preview isolation |
| TypeScript and ESLint | Both exited 0 | TypeScript included the 102 changed TS/TSX files, 95 identified direct importers and their dependencies. ESLint targeted 110 changed JS/TS files. |
| Design scan | 0 off-system classes and 0 flagged raw colors | Repository token check |
| SQL parser | 228 SQL files, 621 function bodies, 134 RPC names and 30 table names checked | Static checks with pglast 7.21 |
| Disposable PostgreSQL 17 | Passed | Selected real writers, five notification templates, unknown provider results, interrupted leases, duplicate reviews, concurrent claims, competing stage moves and round closes. Synthetic identities and a minimal schema. |
| Supabase PostgreSQL 17.6 | 205 migrations replayed. 455 assertions passed across four pgTAP files. | 374 [foundation](../../supabase/tests/rush_foundation.sql), 37 [workspace writes](../../supabase/tests/workspace_writes.sql), 34 [round close](../../supabase/tests/round_close_summary.sql) and 10 [dashboard](../../supabase/tests/recruitment_dashboard_summary.sql) |
| Chromium with Playwright 1.64.1 | 10 focused tests passed individually | One worker, reduced motion, isolated loopback preview and intercepted test writes. No external mail or live accounts. |

The migration check used a fresh, network-disabled Supabase PostgreSQL container (`17.6.1.165`), the 62 local tenant migrations from Storage API `v1.70.3`, and the auth function migrations from GoTrue `v2.196.0`, `20220224000811` and `20220531120530`. Project SQL ran as the database's `postgres` role in filename order with stop-on-error. The tests switched roles using synthetic identities and rolled back their fixtures. No storage or identity service ran. This differs from the full Supabase CLI and hosted setup.

An initial foundation run failed six checks that still inspected the original three-argument membership writer after the Tech Chair migration. The tests now verify the private guard, the four-argument entry point and the compatibility wrapper. The workspace tests also exercise an actual grant and demotion, a denied self-change and a denied Board grant. The existing membership implementation is unchanged.

## Reproduce the focused checks

Run from the repository root in Bash with project dependencies installed. The SQL commands need the CI-pinned parser and local Docker image `postgres:17-alpine`. Both database checks use synthetic records.

```bash
node --experimental-test-module-mocks --import ./scripts/esm-loader.mjs --test --test-concurrency=1 \
  src/app/member/work-*.test.ts src/app/member/assignment-navigation.test.ts \
  src/app/member/screening/screening-draft.test.ts \
  src/app/member/group-case/workspace-state.test.ts src/app/admin/settings/cycle-review.test.ts \
  src/app/admin/operations/readiness.test.ts src/app/api/admin/operations/route.test.ts \
  src/app/admin/cohort-lifecycle.test.ts src/app/admin/pipeline-*.test.ts \
  src/app/api/admin/rush/route.test.ts src/app/admin/recruitment-*.test.ts \
  src/app/applicant/*.test.ts src/lib/date-time.test.ts \
  src/app/api/admin/round-close/route.test.ts src/app/admin/round-close-request.test.ts \
  src/app/admin/rounds/coverage.test.ts src/lib/round-close-summary.test.ts \
  src/lib/workflow.test.ts \
  src/lib/{notifications,batch-email,authorization,cycles,cron-auth,decision-release}.test.ts \
  src/app/api/{admin,maintenance}/notifications/route.test.ts \
  src/app/admin/notifications/retry-receipt.test.ts \
  src/app/api/admin/{messages,decisions,screening}/route.test.ts \
  src/app/admin/messages/delivery-summary.test.ts \
  src/app/admin/workspace-operating-view.test.js src/lib/workspace-*.test.ts \
  src/app/admin/applications/*/dossier-navigation.test.ts \
  scripts/{verify-supabase-project,workspace-preview,design-tokens}.test.mjs \
  src/app/admin/rounds/page.test.ts src/app/admin/settings/recruitment-analytics.test.ts
node scripts/design-tokens.mjs
npm run check:sql
npm run verify:notification-recovery
```

For database verification under the normal toolchain, use the isolated database job in [CI](../../.github/workflows/ci.yml). Run the following after a local reset and migration replay in an isolated project with remote Clerk discovery disabled. Never aim this test suite at a hosted database.

```bash
supabase test db --local supabase/tests/{workspace_writes,round_close_summary,rush_foundation,recruitment_dashboard_summary}.sql
```

To inspect sample pages, run `PREVIEW_ACTIVE_ROUNDS=1 npm run preview:workspaces`. The preview roles are fictional. The [roster checks](../../tests/e2e/attention-navigation.spec.ts) covered bounded rows, successive filters, hidden selections and stage mode. [Navigation checks](../../tests/e2e/workspace-usability.spec.ts) covered touch targets, mobile cohort changes, focus and keyboard search. [Notification recovery](../../tests/e2e/notification-recovery.spec.ts) covered a mismatched receipt and an interrupted request. [Round close](../../tests/e2e/operator-close.spec.ts) and [settings revisions](../../tests/e2e/settings-revisions.spec.ts) checked explicit confirmation and preserved drafts after a conflict.

The manual checks used sample pages from 320 to 1440 CSS pixels wide. They included a panel-only file and roster, committee history, an applicant schedule, the member queue, delivery review and an unavailable operations refresh. The roster and interview pages both reported one submitted form out of three on the same synthetic fixture. The sample data demonstrates how the screens work. It cannot establish production speed or actual user outcomes.

During setup, a linked source directory briefly let preview templates reach three working files and add a preview-only navigation component. The original auth, proxy and root layout were restored from the starting copy before preview requests. The added component was removed. [Regression tests](../../scripts/workspace-preview.test.mjs) now reject linked source roots, linked preview destinations and a linked auth file.

## Pending release gates

The shared host declined admission to the full local job under memory and CPU pressure. The bounded admission request exited 75. Repository-wide lint, tests, type checking, production build, the complete Supabase CLI and pgTAP jobs and the full browser matrix remain unverified. No hosted check, project verification, provider delivery, staging write or deployment was performed.

Local screenshots, focused results and the file manifest are in the ignored `.audit/workspace-redesign-20261219/` folder on the review machine. Treat the [release checklist](../runbooks/private-workspaces.md) as outstanding before rollout.

# Clean-slate back office: proposal

December 18, 2026. Read-only study of the working tree on `preview/join-gear-sparks`. No code changed. This covers both meanings of "backend": the private workspace that officers, members and applicants use, and the data and server layer under it. Identity stays as `docs/DESIGN.md` defines it. This proposal changes structure, not the brand.

Evidence came from four parallel passes: a job inventory, an architecture teardown, a UI audit, and outside research. Counts marked ✔ were rechecked by grep.

## 1. What is wrong, in one paragraph

The workspace is organized by tool and by database table, not by the things people work on. One applicant shows up in 4 trees and 7 scoring surfaces. "Decisions" names two unrelated pages (`/admin/hash` and `/admin/decisions`). A Board member sees about 25 sidebar links. Each of 42 pages ✔ mounts its own nav, so the sidebar remounts on every click. There are 0 `loading.tsx` files ✔. Underneath, 199 migrations hold 341 functions, 108 of them redefined, 30 authorization predicates and 248 hand-written audit inserts ✔. `mutation_receipts` exists but no command writes to it ✔. "Board" means *any cycle* for budget (`budget_requests.sql:63` ✔) but *this cycle* for staffing.

## 2. Principles (with sources)

| # | Rule | Source | What it means here |
|---|---|---|---|
| 1 | One canonical page per object; everything else is a view | Stripe list→detail; Notion/Airtable objects + views | Applicant, Member, Project, Request, Decision each get one URL. "Screening", "Round 2" and "Hash" become views over Applicant. |
| 2 | Sovereign for officers, transient for everyone else | Cooper, *About Face*, posture chapter | Officers get a dense, persistent workspace. Evaluators and applicants get a single-purpose flow with almost no chrome. |
| 3 | Home is a queue, not a dashboard | Linear Triage ✔, HEY Screener | "Needs you": screens to read, scores owed, reimbursements to approve, votes open. One-key actions and snooze. |
| 4 | Independent judgment before you see others' | Kahneman et al., *Noise* ch. 25 (MAP); Ashby feedback visibility ✔ | The server hides peer scores from reviewers until the round closes. Show submission progress while grading is open. |
| 5 | Score each criterion, then decide | *Noise*; structured interviewing | Anchored rubric levels shown next to the input. The overall call stays disabled until criteria are filled. |
| 6 | Deliberate in steps | *Noise* | Hash: spread view, then discussion, then vote. Largest disagreement first. |
| 7 | Keyboard-first, discoverable | Nielsen heuristic 7 ✔; Rauno Freiberg's interface guidelines ✔ | ⌘K for search and actions, J/K in lists, number keys for scores, shortcuts printed in the menu. Officers use it two weeks a year, so nothing should need memorizing. |
| 8 | Keep compared things on one screen | Few, *Information Dashboard Design* ch. 3; Tidwell two-panel selector | Roster with a side inspector instead of opening dossiers one by one. |
| 9 | Instant for frequent actions | Rauno ✔ (≤200 ms, optimistic updates) | Score, advance and approve update optimistically with an inline mark. No toasts for routine work. |
| 10 | Fixed time, variable scope | *Shape Up* ch. 2 ✔ | Rebuild the rush path first. Anything unused for two cycles goes on a "not now" list. |

Not verified at the source: Google re:Work (404), the GOV.UK task-list page (410), Apple HIG sidebars, Greenhouse settings and the books themselves (summaries only). Check these before quoting them.

## 3. Target workspace

### Navigation: six places, cycle-aware

```
Home        — Needs you (queue) · this week · cycle phase banner
People      — Applicants · Members · Alumni        (one Person page)
Cycle       — Stages (screening → take-home → speed dating → group case → Hash) · Events · Messages · Settings
Projects    — Engagements · Close-out · Public case studies · Consulting hub
Money       — Requests · Payments · Term export
Club        — Governance log · Handoffs · Standing · Links & insights · Records (Owner)
```

- Each area is a layout (`app/(workspace)/<area>/layout.tsx`) that owns its nav. Pages stop mounting `<WorkspaceNav>`.
- Rush tools surface on Home and in Cycle only while a cycle is open.
- Members see Home, the assigned work in front of them, and People/Projects read-only. Applicants keep the separate portal.
- Rename collisions: applicant outcome work becomes **Cycle → Hash & release**. The governance log becomes **Club → Governance**.

### Object page anatomy (one template for all objects)

```
┌ header: name/code · status chip · primary action · ⋯ ───────────────┐
│ main: facts that drive the next decision      │ rail: timeline       │
│  (for Applicant: answers, resume, scores by   │ (event_log for this  │
│   stage — blind-aware)                        │  object), people,    │
│                                               │  related objects     │
└───────────────────────────────────────────────┴──────────────────────┘
```

Lists use one `DataTable`: sortable headers, URL-held filters (already done well today), saved views, bulk select, and a right-side inspector that opens the object page as a panel. These primitives are also missing: `EmptyState`, `Skeleton` with a `loading.tsx` per area, `ConfirmDialog`, `Timeline`, `CommandMenu`, and a `StatusChip` driven by the state machine rather than three tones.

### Evaluator flow (transient)

`/review` → the next assignment → one candidate, one rubric → submit → next. The flow is the same for screening, speed dating, group case and take-home. Calibration is the first step of a stage, not a separate page. This replaces 7 surfaces with 1.

## 4. Target data layer

Keep Clerk, Supabase, Next.js and Vercel. Postgres stays the authorization boundary, because the browser calls RPCs directly.

1. **Declarative schema.** Put the schema in `supabase/schemas/<module>/…` and generate migrations with `db diff`. CI checks for drift, and types come from a local reset. Ban `pg_get_functiondef` body patching (10 migrations do it today).
2. **Domain model.**
   - Identity and roles: `person`, linked through `auth_identity`. Roles split into `org_role` (Board, Officer, Owner by term) and `cycle_role` (Committee, Evaluator, Panel).
   - Recruitment: `cycle` → `stage(kind, policy)` → `application` → `stage_enrollment`, an explicit cohort. Then `assignment` → one `assessment` (DRAFT→SUBMITTED→LOCKED, tied to a `rubric_version`).
   - Hash keeps `ballot`/`vote`. Then `decision` → `approval` → `release`, plus `conflict` and `document`.
3. **State machines.** Statuses are enums. A `transitions` table lists the legal moves, and one `transition_<machine>()` per machine enforces readiness in the same transaction. This closes the round-close and archive gaps in `BACKEND_REVAMP_TODO.md`. The UI reads the same table for its hints, so `workflow.ts` no longer copies it.
4. **Authorization in one place.** `authz.require(capability, resource)` takes the cycle from the resource, never from the request. About five relationship predicates: assigned, conflicted, released, owns, can-read-document. TypeScript asks `my_capabilities()` only to show or hide UI.
5. **Commands.** `cmd_<name>(command_id, expected_version, …)`:
   1. `kernel.begin` replays a stored result on retry.
   2. `authz.require` checks permission.
   3. A version check returns 409 with the current snapshot.
   4. The write.
   5. `kernel.emit` appends to an immutable `event_log`.

   `event_log` replaces `audit_events` and `mutation_receipts`. It also feeds the object timeline in the UI and creates jobs in the same transaction. It is not event sourcing. On the Next.js side, one `/api/cmd/[name]` registry holds the zod input, rate limit and error mapping.
6. **Jobs.** One `job` table, claimed with `SKIP LOCKED` under a lease, with a DEAD state the Board can see. pg_cron calls a drain every minute. All mail goes through jobs, and the Resend idempotency key is the job ID. Reminders are scheduled when the obligation is created.
7. **Files.** One `document` table with lifecycle UPLOADING→VALIDATED→ATTACHED→SUPERSEDED→PURGED. Reads go through `can_read_document` and a 60-second signed URL. The take-home (R17) becomes a new document kind.
8. **Tests.**
   - pgTAP on the full local reset.
   - An access matrix generated from the capability table (command × role × relationship). This delivers B02.
   - One synthetic full-cycle Playwright run (B01).
   - Retire the bootstrap-schema `verify-*` scripts, which test a hand-written schema rather than the real one.

## 5. Path from here (each step ships alone)

| Step | Change | Risk | Closes |
|---|---|---|---|
| 1 | Baseline the declarative schema and drift check; area layouts own nav; add `loading.tsx` | none | UI #3, IA #9 |
| 2 | Kernel: `event_log`, `job`, `authz.require` with a parity test against `has_cycle_role` | none (no callers) | — |
| 3 | Port Budget onto the kernel and introduce `org_role` (Board decides what "Board" means) | low | idempotency gap |
| 4 | Round and cycle transitions enforce readiness, with an audited override | medium | audit #2, #4 / C12 |
| 5 | Six-area nav, Home queue, `DataTable` + inspector on the applicant roster, ⌘K | medium (UI) | IA #1–5 |
| 6 | `cmd_submit_application`; all mail through jobs on a per-minute drain; Board health view | medium | B05, R15 |
| 7 | Take-home on `document` + `stage_enrollment` + `assessment`, plus the unified `/review` flow | new build | R17 |
| 8 | Decisions, release and offers on the kernel; delete the `/api/admin/rush` router and service-role pages | high | — |
| 9 | Off-season only: migrate the other assessment stores into `assessment` behind compatibility views | high | — |

Don't touch assessment storage or the Hash room during a live rush.

## 6. Keep

Blind-review stripping (`applicantCode()`, `panelOnly`), immutable locked evaluations, two-approval release, the evaluation form's honest save and conflict states, the keyboard-first Hash and ballot rooms, URL-held roster state, the token lint, and the blue rail with the orange action edge.

## 7. Recruitment and access policy

1. Club-wide Board tools follow active Board or Owner membership in any cycle.
2. Reviewers can see peer scores only after the round closes.
3. The cycle’s Board or Owner can archive after close. Export is optional.
4. Take-home placement, cohort, deliverables, review coverage, advancement, and late policy are pending (R17).

# Budget and reimbursement log

Members ask the board for money, and the board records what it decided and when the money was paid. It is an approval log only. The site never moves money, stores no bank or card details and sends no messages.

- `/member/budget` (member nav: "Budget requests"): send a request and follow your own.
- `/admin/budget` (board nav: "Budget"): every request, totals, approve or deny, record payment.

## What works

- A member sends one of two kinds of request: **Pay me back** (a reimbursement; the date they paid is required) or **Approve before I buy** (a purchase approved in advance; the date is optional). Each request has a title, budget area (Events, Recruitment, Client work, Marketing, Operations, Other), amount in USD ($0.01 to $10,000.00, stored as whole cents), an optional https receipt link and optional notes.
- The requester edits a request in full while it waits for a decision. After approval they can only add or change the receipt link, because a purchase approved in advance gets its receipt afterwards. They can withdraw a request while it waits or after approval until it is paid.
- The board sees every request: those waiting first, then approved and not paid, then paid, denied and withdrawn. It also sees totals (waiting, approved and not paid, paid) and can filter by status.
- A board member approves (optional note) or denies (a reason is required; the member sees it) a waiting request, and records an approved request as paid with the date and an optional note on how it was paid ("Club Venmo, check 1042").
- **Nobody acts on their own request.** A board member's own request has to be approved and recorded as paid by another board member or an owner.
- Nothing is deleted. Denied, paid and withdrawn requests stay closed. A withdrawn request keeps its approval details if it had any.

## Access

- Data lives in `rush.budget_requests` with RLS forced, no policies and no table grants.
- Access goes only through SECURITY DEFINER functions that check the caller on every call:
  - `rush.my_budget_requests()` and `rush.save_budget_request(target_id, expected_revision, payload)`: any active member with an active profile, in any cycle and any role except PANEL alone. A member only ever reads or edits their own requests. Someone else's request id returns "not found", so ids cannot be probed.
  - `rush.budget_request_log()`: active BOARD or OWNER only.
  - `rush.act_on_budget_request(target_id, expected_revision, action, payload)`: `WITHDRAW` for the requester; `APPROVE`, `DENY` and `MARK_PAID` for board or owner, refused on the caller's own request.
- The log is org-wide, like Projects and the decision log, because club money is not a recruitment-cycle record. Pages use the selected cycle only to keep the workspace navigation in context.
- Writes run as kernel commands (clean-slate step 3), through `POST /api/cmd/budget.submit` and `POST /api/cmd/budget.act`. The route validates input with the same rules as `src/lib/budget/model.ts`, then calls `rush.cmd_budget_submit(p_command_id, p_expected_revision, p_request_id, p_payload)` or `rush.cmd_budget_act(p_command_id, p_expected_revision, p_request_id, p_action, p_payload)`. **TypeScript no longer checks the role on the write path**: the route forwards any signed-in caller and Postgres decides (`42501` becomes 403). `canReviewBudget` and `canRequestBudget` only hide controls.
- Every command carries an `Idempotency-Key`, generated per user action in the browser and reused while the same content is resent. A repeat of a command that already ran returns the first result, so an approve whose response was lost can be pressed again without a conflict or a second approval. A new key on a step that already happened is a real conflict.
- Writes carry an optimistic revision. A stale write raises `40001` with the current request as JSON in its DETAIL; the route returns 409 with that snapshot, and the form says "This request changed since you opened it. It is now “Approved, not paid” by …" with a button to load the current version. Rule refusals (a closed request, paying before approval) are `P0001` and show their message (422). Saving an unchanged form creates no new revision and no event.
- The old RPCs `save_budget_request` and `act_on_budget_request` still exist as thin wrappers over the same functions (`rush.budget_apply_save`, `rush.budget_apply_act`), with their old error codes (`55000` for a stale or closed request). The old `/api/member/budget*` routes were removed.
- Every write adds one row to `rush.event_log` (aggregate `budget_request`, no cycle; types `budget.request_submitted`, `_updated`, `_withdrawn`, `_approved`, `_denied`, `_paid`) and, for now, one row to `rush.audit_events` (resource `BudgetRequest`; actions `BUDGET_REQUEST_SUBMITTED`, `_UPDATED`, `_WITHDRAWN`, `_APPROVED`, `_DENIED`, `_PAID`). Board and Owner can read the budget events. Both carry the same data. The metadata holds the kind, budget area, amount, status, paid date, revision and the names of changed fields. It never holds the title, notes, receipt link, decision note or payment note. These events have no `cycle_id`, so the cycle-scoped Activity page does not list them.
- Receipt links are stored as typed. The log does not change who can open the linked file.

## Who counts as the Board (decision open)

"Board" is checked by `rush.budget_is_board()`, which now asks `rush.org_role_has(array['BOARD','OWNER'])`. **The Board has not decided what the word means for org-level tools** (proposal section 7, question 1): any active Board or Owner membership in any cycle, or a term-based officer role. Nothing changes for anyone today.

- `rush.org_roles` holds explicit roles (`BOARD`, `OFFICER`, `OWNER`) with a term start and optional inclusive end. Only an Owner can change it, through `rush.cmd_org_role_grant` and `rush.cmd_org_role_end`, and each change is an `org_role.granted` or `org_role.ended` event.
- Today the answer is: an explicit role granted by an Owner, **or** an active BOARD/OWNER membership in any cycle (the old rule, kept by a compat rule). The migration also copied every current active Board and Owner membership into `org_roles` (`source = 'MEMBERSHIP_BACKFILL'`), but those copies are ignored while the compat rule is on. Otherwise a copy would keep granting access after someone left the Board.
- To adopt term-based roles: have an Owner review the copied rows (end or replace them), then change one line in a new migration, the body of `rush.org_roles_use_membership_compat()`, from `select true` to `select false`. After that, memberships no longer grant budget access and the copied rows count.
- To keep the "any cycle" rule, do nothing.

**Observation for the Board's decision: archived cycles still count.** Under the compat rule, `org_role_has` counts any active BOARD or OWNER membership, including one in a CLOSED or ARCHIVED cycle. A person who was Owner of a long-finished cycle, and whose membership was never deactivated, still passes `budget_is_board()` today (as they did before the kernel). This is unchanged on purpose, because it is the existing rule and a Board decision. Choosing option (b) above, or ending old memberships, removes it. Until then, treat "any cycle" as including cycles that are over.

What is not left open: actions that change who holds org-wide power use the strict `rush.is_current_owner()` instead. It is true for an explicit, in-term `GRANT` Owner role, or an active OWNER membership in a cycle that is not CLOSED or ARCHIVED. `cmd_org_role_grant`, `cmd_org_role_end`, the cycle-less branch of `cmd_job_retry` and the cycle-less scope of `job_dead_list` / `job_health` require it. So a former Owner of an archived cycle cannot grant themselves a durable org role or retry org-level jobs. `cmd_org_role_end` also refuses to end the last current Owner grant (P0001), so the organisation cannot lock itself out of granting roles.

## Rollout

1. Review and merge the PR.
2. Apply `supabase/migrations/20261118190000_budget_requests.sql` and `20261218130000_budget_kernel.sql` to staging. Check that a member can send, edit and withdraw a request; that a board member can approve, deny and record payment for someone else's request but not their own; that a retried approve (same Idempotency-Key) returns the first result; that two browsers approving the same request show the second the "changed since you opened it" notice; and that a panel-only account sees the explanation and gets a 403 from `POST /api/cmd/budget.submit`.
3. Apply the migrations to production. Until it is applied, both pages show "unavailable" and no data.
4. Tell members where to send requests (the board decides who sends that message).

## Verification

- `supabase/tests/budget_kernel.sql` (pgTAP, on the full local reset): replay returns the first result with one event and one receipt; a retried approve after a lost response is not a conflict; self-approval is blocked; a stale revision raises `40001` with the snapshot; non-Board and panel-only callers get `42501`; `budget_is_board()` matches the old rule for every role, cycle status, membership state and profile state; the Owner-only role commands; event rows carry only ids, state names, amounts and flags; the old RPCs keep their error codes; and the one-line switch.
- `npm run verify:budget-log`: applies only the original `20261118190000_budget_requests.sql` to a disposable PostgreSQL 17 container with a hand-written bootstrap schema (no network). It does not see the kernel migration, so it tests the pre-port implementation and is superseded by the pgTAP file above.
- Unit tests: `src/lib/budget/model.test.ts` (dollar parsing, form and response parsing, totals, board order, allowed steps, and that the kind, area and status lists match the migration), `src/lib/budget/commands.test.ts` (the two command definitions, and that the route forwards a plain member's call and maps 403, 409 and 422), `src/lib/budget/command-client.test.ts` (key reuse, lost-response retry, conflict message) and `src/components/budget-requests.test.ts` (rendered states for member and board, and that writes use the commands).
- Not verified: hosted Clerk and PostgREST, staging acceptance.

## Owner decisions (defaults chosen)

- Who can send requests: every active member except panel-only accounts. Should it be narrower, for example board and project leads only?
- No self-approval and no self-recorded payment. With a single active board member, that person's own requests cannot move. Is that the right rule, or should owners be exempt?
- The same board member may both approve a request and record it paid. Only the requester is excluded. Should approver and payer be different people?
- A receipt link is optional at every step: a reimbursement can be approved and recorded paid without one, and once paid the request is closed, so a receipt can't be added afterwards. Should recording payment on a reimbursement require a receipt?
- The $10,000 cap per request, the six budget areas and USD only. Changing any of them needs a migration.
- The board sees every request in full, including notes and the receipt link. This is deliberately the opposite of the member-tools default, where board rank alone unlocks nothing private: deciding on club money needs the details. Totals are all-time; there is no per-term budget or spending limit.
- Dates are not checked against today or against each other, so a mistyped future date, or a paid date before the approval, is accepted.
- Access is org-wide: an active membership in any cycle counts. The board page still needs a workspace cycle for its navigation, like the other board pages.
- A denied request cannot be reopened; the member sends a new one.
- There is no retention or deletion.

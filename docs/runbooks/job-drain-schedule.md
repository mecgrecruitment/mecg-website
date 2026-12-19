# Job drain schedule (every minute)

Email delivery and retired applicant file cleanup use the `rush.job` queue. These
callers drain it:

| Caller | Cadence | Always on |
|---|---|---|
| Database schedule (`pg_cron` + `pg_net`) posts to `/api/jobs/drain` | every minute | **No.** Off until you complete the setup below |
| Vercel cron `GET /api/jobs/drain` (`vercel.json`) | once a day, 14:05 UTC | Yes, fallback |
| `after()` nudge on the request that queued the work | once, right after the response | Yes, best effort |

Until the database schedule is configured, a message whose nudge fails waits
for the daily run. The Board's **Delivery** tab and **Operations** page say so
("No drain has been recorded" or "has not run in over five minutes").

The migration `20261218150000_mail_jobs.sql` creates the schedule
(`rush-job-drain`, `* * * * *`) and the function it calls,
`rush.job_drain_ping()`. The function reads two Vault secrets and does nothing
when either is missing, so applying the migration changes nothing in
production by itself.

## Deploy order

The old app still calls `rush.claim_notification` and
`rush.complete_notification`. The migration keeps both as compatibility shims.
Before applying it, wait for any delivery already claimed by the old worker to
settle, and reconcile any unresolved delivery with the mail provider. The
shims prevent new claims by the old worker. They cannot stop a send it has
already started.

1. **Migrate.** `20261218150000_mail_jobs.sql` and the rest of the batch. From
   this moment every ledger row also queues a job, and the shims make the old
   build's delivery path a no-op: `claim_notification` answers "not due" (null),
   so the old build starts no new sends. Mail raised during this window waits
   in `rush.job`.
2. **Deploy the app.** The new build sends through the job drain
   (`/api/jobs/drain`, the `after()` nudge and the daily Vercel cron). Queued
   mail goes out on the first drain.
3. **Configure the Vault drain** (next section). Until then the daily cron and
   the nudge are the only drains.
4. **Drop the shims** in a later migration, once the release that no longer calls
   them is the only one live: `drop function rush.claim_notification(text)` and
   `drop function rush.complete_notification(text, boolean, text, text, boolean)`.
   The shims carry a comment saying the same.

Rolling back the app after step 2 is safe for the same reason: the old build's
calls are no-ops, and the jobs stay queued for the drain.

## One-time setup (operator)

Prerequisites: the app is deployed with this change, `CRON_SECRET` is set in
Vercel, and the `pg_cron` and `pg_net` extensions are enabled for the project
(Dashboard → Database → Extensions). The migration enables them when the
migrating role may.

1. Pick the target URL: the **stable production domain**, not a per-deployment
   URL, for example `https://mecgmichigan.com/api/jobs/drain`. Deployment
   Protection on a preview URL will answer 401 to the database.
2. In the Supabase SQL editor, store both values in Vault. Use the same value
   as Vercel's `CRON_SECRET` for the secret:

   ```sql
   select vault.create_secret('https://mecgmichigan.com/api/jobs/drain', 'job_drain_url');
   select vault.create_secret('<the CRON_SECRET value>', 'job_drain_secret');
   ```

   Paste the secret into the editor yourself; do not put it in a migration, a
   commit or a chat. To rotate, `select vault.update_secret(id, 'new value')`
   for the secret with that name (`select id, name from vault.secrets`), and
   change Vercel's `CRON_SECRET` in the same step.
3. Check that a request goes out:

   ```sql
   select rush.job_drain_ping();            -- 'sent'
   select status_code, error_msg, created
   from net._http_response order by created desc limit 3;   -- 200 within seconds
   ```

   `unconfigured` means a secret is missing or misnamed. `invalid_url` means the
   URL is not `https://` (plain `http://` is accepted only for localhost).
   `unavailable` means Vault or `pg_net` is not installed.
4. Wait two minutes, then open **Admin → Communications → Delivery** (or
   **Operations**). "Last drain" shows a time within the last minute and the
   stale warning is gone.

## Turning it off

```sql
select vault.update_secret(id, '') from vault.secrets where name = 'job_drain_secret';
-- or remove the schedule entirely:
select cron.unschedule('rush-job-drain');
```

With the secret blank, `job_drain_ping()` returns `unconfigured` and sends
nothing. The daily Vercel cron and the `after()` nudge keep working.

## Reading the health view

- **Queued / Running**: jobs waiting for their time, jobs a drain holds a lease on.
- **Overdue**: due for more than two minutes and not running, or leased and past
  the lease. Non-zero for more than a few minutes means the drain is not running
  or a handler hangs.
- **Failed (dead)**: out of attempts (mail gets 8, spread over about two hours)
  or failed for a reason retrying cannot fix. Each row shows a one-line summary
  with addresses removed. **Retry** (`job.retry`) queues the job again with
  three more attempts. A job that belongs to a cycle needs Board or Owner in
  that cycle; a job with no cycle (contact form, check-in thanks, older reminders)
  needs a **current** Owner: an Owner of a cycle that is not closed or archived,
  or someone with an explicit Owner org role. Counts and the failed list show
  the same scope, so a Board member sees the jobs of their own cycles only.
- **Last drain**: the last time a drain finished claiming. It is written even
  when nothing was due.

A retry reuses the Resend `Idempotency-Key`, using the original ledger key
(for example, `application-received:<id>`) or the job ID. For an old failure
with an uncertain delivery outcome, reconcile it with the provider before
retrying. The provider's deduplication window can expire.

Document cleanup resolves each retired file again under the job lease. If Storage
already removed it, the retry records the purge and finishes. The failed jobs
list shows exhausted cleanup attempts under **Remove retired headshot** or
**Remove retired résumé**. Newly rejected or superseded résumés get a cleanup job
no earlier than four hours after the upload was reserved. This allows for the
one-hour signing window, the [two-hour Storage token lifetime](https://supabase.com/docs/guides/storage/uploads/faq),
and an hour for requests already in progress. The fixed legacy résumé key and
files that were already retired at migration time require separate reconciliation.
A build without the handlers leaves those jobs queued until a compatible drain resumes.

## Scheduled reminders

Drafts in an open cycle and outstanding reviewer assignments in an active round
schedule mail for 48 hours before the applicable deadline. One reviewer gets at
most one reminder per round. Deadline changes update unclaimed jobs. The drain
checks the obligation again before its first lease, so a submitted application,
a completed set of assignments, or a closed cycle or round can leave a job in
the queue that finishes without sending. The daily maintenance route still
returns the number of ready candidates and nudges the drain.

Before its first lease, the job holds IDs. On that lease the database records
the delivery claim and fills in the current recipient, round or cycle name,
and deadline in the existing mail payload. Retries keep that payload and the
same delivery key. The preceding job worker can read the hydrated payload.
The older direct-send route shares the delivery ledger. If it already holds a
claim, the scheduled job can check again within 15 minutes while time remains
before the deadline. If the older route releases a claim that predates the
migration, the database schedules the reminder for any still-eligible obligation.

## Data kept

Once a day the drain itself prunes:

- Finished (`DONE`) jobs after 30 days and drain history after 14 days.
- The payload of `DEAD` jobs after 30 days. The row stays (id, kind, attempts,
  timestamps, a one-line error summary with addresses removed) so the Board can
  still see that it failed. Recipients, subjects, message bodies and reminder
  details are removed, so a scrubbed board message or reminder can no longer be
  retried (**Retry** says its data was removed). A mail job keeps only the ledger
  id and cycle id, so it can still be rebuilt from its delivery row and retried.
- Command receipts older than 30 days (the replay window of an Idempotency-Key).

A contact-form job holds the visitor's message in its payload until it succeeds
or, if it dies, until the 30-day scrub.

## Local development

For an isolated delivery rehearsal, follow the authenticated local setup in the [rollout runbook](../design/clean-slate-2026-12/ROLLOUT.md). After `verify-local-release-workflow.mjs` queues the synthetic application receipt and decision notice, run `node scripts/verify-local-mail-drain.mjs <local-project-directory>`. The verifier uses the real job drain and an HTTP sink bound to loopback. It checks a provider retry, an accepted message whose receipt write fails, and an interrupted worker whose lease expires. It also sends a reminder scheduled by a synthetic draft. It verifies that the sink accepts each message only once and that the outbox records the provider IDs for the receipt and decision.

`supabase db reset` creates the schedule with no secrets, so nothing is sent. To
drain locally, call `GET /api/jobs/drain` with `Authorization: Bearer <CRON_SECRET>`
or `select rush.job_drain_ping()` after storing a
`http://host.docker.internal:3000/api/jobs/drain` URL in Vault.

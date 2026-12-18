# Job drain schedule (every minute)

All email is a row in `rush.job`. Something has to claim those rows and send
them. Two callers do:

| Caller | Cadence | Always on |
|---|---|---|
| Database schedule (`pg_cron` + `pg_net`) posts to `/api/jobs/drain` | every minute | **No.** Off until you complete the setup below |
| Vercel cron `GET /api/jobs/drain` (`vercel.json`) | once a day, 14:05 UTC | Yes, fallback |
| `after()` nudge on the request that queued the mail | once, right after the response | Yes, best effort |

Until the database schedule is configured, a message whose nudge fails waits
for the daily run. The Board's **Delivery** tab and **Operations** page say so
("No drain has been recorded" or "has not run in over five minutes").

The migration `20261218150000_mail_jobs.sql` creates the schedule
(`rush-job-drain`, `* * * * *`) and the function it calls,
`rush.job_drain_ping()`. The function reads two Vault secrets and does nothing
when either is missing, so applying the migration changes nothing in
production by itself.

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
  that cycle; a job with no cycle (contact form, check-in thanks, reminders)
  needs Owner.
- **Last drain**: the last time a drain finished claiming. It is written even
  when nothing was due.

A retry never double-sends: the Resend `Idempotency-Key` is the job's stable key
(for ledger mail, the original `application-received:<id>`-style key) or the
job id, and Resend rejects a repeat within 24 hours.

## Data kept

Finished (`DONE`) jobs are deleted after 30 days and drain history after 14
days, once a day, by the drain itself. DEAD jobs are kept until retried or
removed by hand. A contact-form job holds the visitor's message in its payload
until it is pruned.

## Local development

`supabase db reset` creates the schedule with no secrets, so nothing is sent. To
drain locally, call `GET /api/jobs/drain` with `Authorization: Bearer <CRON_SECRET>`
or `select rush.job_drain_ping()` after storing a
`http://host.docker.internal:3000/api/jobs/drain` URL in Vault.

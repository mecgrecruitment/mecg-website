# MECG consulting outreach · Winter 2027

The [member workspace](../../../src/app/member/outreach/page.tsx) lives at `/member/outreach`. It is private and off by default. No website migration, worker, Apollo sequence, mailbox or scheduled task starts when you install this code. The existing board research directory remains separate.

**Start with the [acceptance plan](ACCEPTANCE.md).** A local rehearsal exercises the implementation with synthetic data. Only the designated VP can sign off on a release after all 25 results have supporting evidence. Review and approval of each company's one message and exact packet are separate from release sign-off.

## Rehearse without an account

Use Linux, Node 24, Python 3.11 or later, Docker, the PostgreSQL client, LibreOffice Impress, Liberation Sans and Poppler. Run at the repository root. Use a disk-backed private directory outside the checkout for dependencies, exports and test evidence. The following example uses a new directory for each run.

```sh
set -eu
umask 077
mkdir -p "$HOME/scratch/mecg-website"
WORK=$(mktemp -d "$HOME/scratch/mecg-website/outreach-review-XXXXXXXX")
python3 -m venv "$WORK/venv"
. "$WORK/venv/bin/activate"
python3 -m pip install -r scripts/outreach/v2/requirements.txt
npm ci
npm run verify:outreach
npm test
npm run lint
npm run --silent outreach -- help
```

[verify.sh](verify.sh) starts an isolated PostgreSQL 17 container without networking, uses a Unix socket, creates two synthetic presentations and checks the PDFs, then runs unit and integration tests against a simulated Apollo API. The container and its own temporary directory are removed on exit. Never point the fixture helpers at an existing database. They truncate fixture tables. On shared infrastructure use the host's capacity scheduler. Keep the normal site CI checks and release gates.

## The daily review

1. Open **Review → First 150**. The order reflects source coverage. A company can still be on hold. Check employer, parent domain, current activity, team size and the service evidence. Read the second source to avoid proposing a product the prospect already has.
2. Set the company type, project, measure, stop condition, time zone, fit judgment and reason. Review holds and check the client, open-conversation, campaign and permanent suppression lists. A person must clear uncertain evidence. A model judgment requires the designated VP to check a random 20 passes and 20 cuts before tiering.
3. Ayaan can authorize a **lookup** for up to 150 gate passes against a credit ceiling. Lookup is separate from approval to enroll. It uses an organization lookup, title search and at most one paid person match per attempt. It cannot create a contact in a sequence. Existing documented introductions can be entered manually and must also be verified. Check the dashboard for unmatched titles, insufficient staffing or an invalid address.
4. Review the score breakdown. The starting weights are 30 for learning, 25 for funding and size, 25 for reachability and 20 for sector fit. Edit the policy in Settings. Each service has a `roleOrder` preference for eligible contacts. It prioritizes the function likely to own the work after the mandatory title rule and evidence of an alumni link. The suggested project owner may have a different job. A public staff range that crosses a title boundary shows alternatives until Apollo confirms the size. The score is a ranking, never a predicted reply percentage. The initial Tier A list holds 50. Changing its size to 75 does not raise the 50-message mailbox cap. Michigan is a tiebreaker. Verified alumni in the right role also get the configured five-point promotion window.
5. Choose a service and packet. Review the suggested case IDs, one or two examples, the linked PDF, exact recipient fields and the message. Confirm every claim, including the student count, client wording, consent to name clients and the monitored reply address. The list of permitted examples comes from the Dec 21 W27 brief in [cases.ts](../../../src/lib/outreach/cases.ts). Only approved case results may use financial figures. The operations phrase omits “or money” to honor the positioning rule.
6. Any admin or VP on the outreach team opens **Approve automatic emails** (`/member/outreach/automatic`), reads the email and the PDF for a company, and chooses **Approve**. That one press records the review and the approval of the exact text on screen. **Approval is the permission to send. There is no later Send click.** Until the next business morning anyone who can approve can withdraw it. A changed draft, packet, recipient, conflicting evidence or stale version is refused and needs a new review. If `senderApproverId` is pinned, only that person can approve. For any email sent on Rahil’s behalf, show To, Cc, Bcc, subject, complete body and the packet, then obtain two explicit approvals in separate messages. Repeat both after any change. UI actions do not grant an assistant permission to send.
7. The rest is automatic. Each business morning the plan takes the highest-scored companies approved **before that day** (Eastern time), up to the mailbox cap. Nothing sends on the day it was approved. The enroll job adds each company to Apollo between 8 and 10:30 am its own time, and Apollo sends the one email in the 8 to 11 am schedule. There is no follow-up. A company that misses its morning, or doesn’t fit under the cap, goes back to the plan.

   **One list owns each company.** A company on Ayaan’s or Giada’s list never appears here and can’t be approved here. To hand companies over, the owner runs `npm run --silent outreach -- move "$SEND_PACK"`, checks the counts, then runs it again with `--apply`. The private folder holds `list-owner.json` (`id`, `company`, `owner`), `auto-contacts.json` (`id`, `address`, `status`, `signer`) and, if needed, `renames.json` (`id`, `from`, `to`). A company moves only if it is marked `auto`, its contact on the site is exactly the listed address, that contact is `verified`, and `signer` in the same file names an active admin or VP. The address is saved with the company, so if a later sync swaps the contact, the company is blocked again. Companies that are approved, sent, on hold or bounced stay where they are, and a hold added later still blocks a company that moved. A company that never moved is refused.

   **Pause new companies** stops new enrollment. Emails already scheduled in Apollo still go out. **Stop all emails** deactivates the Apollo sequence, starting right after the click. The daily control job retries a stop that failed. If the page doesn’t confirm the stop within a few minutes, stop the sequence in Apollo yourself.

   Email 1 links the PDF at `/p/<token>` instead of attaching it. The link serves only the approved file, records nothing about who opened it, and stops working when the approval is withdrawn.
8. Check **Replies** oldest first, then **Today** for tasks, paused contacts and calls. Record conversations and projects in the dashboard. Human stages sync to Apollo. Process an opt-out immediately with **Never contact**. Preserve the suppression even when the underlying company expires.

The pipeline supports keyboard search, filters, sorting, saved views, column order, CSV and bulk editing. The board uses the same permitted stage transitions. PMs see the pipeline, create leads and update assigned work. A VP edit locks a research field until it is deliberately unlocked. Record history can reverse ordinary edits, stages, projects, notes and files. It cannot take back a sent email, undo a permanent block or rewrite provider history. Use a new revision and review for a changed approval.


## Interpreting the response report

In Metrics, **All sends** shows distinct companies contacted, responses and calls booked, grouped by the first approved send. **First 28 days** uses a fixed observation window for fairer comparisons. This is a W27 measurement choice. It gives every company four weeks to reply. The earlier research tool’s 21-day import stays separate.

The clock starts at the first Apollo send. A reply counts if its provider timestamp falls before the end of day 28, measured in elapsed time. Automatic absence and opt-out events are separate. The denominator includes bounces. A missing or inconsistent timestamp is unconfirmed. A window stays pending until a successful provider pull starts at or after its cutoff. The 95% Wilson range shows how much a small sample can affect the observed fraction. A selected group, stale sync, off-platform reply or missing provider event can still bias results. Treat the numbers as group history. They do not establish individual response probabilities.

## Refresh all companies

`ENGINE` is the private November engine folder. `BANK` contains the saved W27 public pages, `AUDIT` is the December audited JSON input with its adjacent `inputs` directory and `RECEIPTS` is the private file of supplemental public evidence and project hypotheses. See [the directory instructions](../DIRECTORY.md) and [the prior audit](../PRIVATE-REVIEW.md). Use the actual source date in `AS_OF`. Never advance a verification date by rerunning an old snapshot. Use the same approved source as the previous run to reproduce its totals.

```sh
umask 077
mkdir -m 700 "$WORK/research"
python3 -B scripts/outreach/v2/project_bank.py --database "$ENGINE/data/outreach.db" \
  --bank "$BANK" --audit "$AUDIT" --receipts "$RECEIPTS" \
  --out "$WORK/research/projection.json"
node scripts/outreach/v2/triage.ts "$WORK/research/projection.json" "$WORK/research/results" "$AS_OF"
npm run --silent outreach -- verify "$WORK/research/results/audit.json"
node scripts/outreach/v2/report.ts "$WORK/research/results/audit.json" "$WORK/research/research.html"
```

An optional `size.comparison` entry keeps the original public staff source alongside a stronger source, with its URL, publisher, excerpt, checked date and reporting period. Do not turn a group total or a conflicting estimate into an employee minimum. An optional `nameChange` accepts a prior name, current name, checked date and a passage naming both on the company site. Search works with either name in the research copy. A saved VP edit survives reimport. A known former company name blocks approval until corrected.

The projection reads company rows, existing claims as conflicts and domain blocks only. It does not import recipient records, old messages or sender claims as approvals. Omit `--receipts` if no new reviewed evidence exists. The HTML copy works offline. Source links leave the file only when opened. Keep the HTML and CSV files in restricted storage. Use `audit.json` for a dashboard refresh. The CSV exports are for review. An activity date needs a source and passage within the last 12 months. A funding date needs the same evidence within 24 months. Older and incomplete leads keep their links in separate columns for follow-up. A missing date or excerpt earns no points.

## Provision the protected workspace

Use only verified MECG-owned accounts and environments. Never reuse the public or recruitment database, a personal Drive session or a personal Apollo account. Use a separate isolated environment and a separate test sequence for controlled tests. Get written Apollo endpoint entitlement and credit limits before purchasing. No pricing assumptions are used by the code.

1. Review [schema.sql](schema.sql) and apply it once as the database owner in an empty dedicated PostgreSQL database with permission to create the two roles. Configure managed login credentials for `mecg_outreach_web` and `mecg_outreach_worker`. They start as `NOLOGIN`. Neither may own tables, assume the owner role or bypass row-level security. Use direct TLS connections or a session pool that supports reserved sessions and LISTEN. Verify a backup and restore before production use.
2. Put server settings in your secret store. Every variable in this table has the prefix `MECG_OUTREACH_`. Do not add public client variables. Give each process only the entries it needs.

| Process | Settings |
| --- | --- |
| Web, cron, owner | `MODE` set to `test` or `live`, stable `FINGERPRINT_KEY` of at least 32 characters, `CONNECTED` initially false, `MANIFEST_DIGEST` only after pinning, `LINK_KEY` of at least 32 characters, `LINK_ORIGIN` as the bare HTTPS origin that serves `/p/`, `POSTAL_ADDRESS` for the email footer |
| Web only | `WEB_DATABASE_URL`, `ENABLED`, `ORIGIN` as the bare HTTPS origin, independent `SESSION_KEY` of at least 32 characters, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` |
| Web, cron, owner and trusted packet builder | `PACKET_HASHES` of the approved PDFs, empty by default, independent `PACKET_KEY` of at least 32 characters, `SOFTWARE_DECK_SHA256` and `STRATEGY_DECK_SHA256` for exact approved PPTX bytes |
| Temporary owner process | `OWNER_DATABASE_URL` |
| Cron only | `WORKER_DATABASE_URL`, `BINDING` (the pinned binding file as JSON or base64), `APOLLO_KEY`, `ALERT_URL`, `ALERT_ORIGIN`, `ALERT_TOKEN` of at least 24 characters, independent `CRON`, `LOOKUPS` and `DISPATCH` switches initially false. The site-wide `CRON_SECRET`, which has no prefix, authorizes every run |
| Read-only test observer | `MODE=test`, `CONNECTED=true`, `DISPATCH=false`, `TEST_PLAN_DIGEST` and a restricted `APOLLO_KEY` |

Database URLs must have a username, password, host and database without query parameters or fragments. The client enforces certificate verification. Keep the fingerprint key stable across all instances. Losing it breaks identity and suppression comparisons. Back it up separately. Never log provider bodies or pass keys on command lines.

3. The website requires its normal active board session and a verified `umich.edu` address. After deployment enable `ENABLED=true` only for the intended instance.
4. Create a private 0600 JSON array in a 0700 directory. Each member has `id` (the existing website user UUID), `email`, `name`, `role` and `authority`. Bind Ayaan to `admin/approver`, Rahil to `admin/principal`, Giada to `vp/member` and confirmed PMs to `pm/member`. Do not invent anyone's identity. Run `npm run --silent outreach -- bootstrap "$MEMBERS"` once. Protected signer changes require owner intervention. Admins maintain the rest in Settings.
5. Keep enrollment paused. Use `npm run --silent outreach -- import "$AUDIT_RESULT"` to plan a refresh and append `--apply` after reviewing counts. Upload domain and address blocks first using `suppress "$BLOCKS"` with a JSON array of `{kind,value}`. Kinds are `domain`, `parent` and `address`. Append `--apply` to commit. Existing suppressions are permanent.
6. Use `register "$REGISTER"` to preview all company matches. The private JSON object has `date` (YYYY-MM-DD), `clients`, `conversations` and `campaigns` (arrays of normalized company domains). Supply all current and former clients, including confidential ones. No client names or email addresses belong in this file. Applying a new register with `--apply` invalidates pending approvals and preserves prior client fingerprints. Review active conflicts before applying. Positive matches block immediately. Only Ayaan's confirmation in Settings can clear unmatched domains based on that register. Coverage expires after 30 days. Individual checks still work.
7. A database provisioned before December 22, 2026 keeps its original job title rules. Under the owner identity, run `npm run --silent outreach -- titles` to compare them with the current defaults. After reviewing the preview, append `--apply`. It requires paused enrollment and no active sequences, returns approved companies to Review and never replaces rules a person edited.

## Packet workflow

The automatic list uses **four general PDFs**: one per packet type (Software & Engineering, Strategy & Supply Chain) for each VP. They name no company. Work from the approved [Software & Engineering](https://drive.google.com/file/d/1yUXdvv42sryRTEtT3QZYfzBKQqd_KgdM/view) and [Strategy & Supply Chain](https://drive.google.com/file/d/1tOMHueFNGbNis_BObqAw_ZW_eUtlKGJc/view) decks, with the “Prepared for” line and the company name both removed from the cover. The cover and the last page need the VP’s name, title and own `@umich.edu` address. It must be the address they are registered under on the site.

[packet.py](packet.py) makes and signs each one. Every input and the JSON file must be private (0600), and the output folder new.

```sh
# From an editable deck with [NAME], [TITLE] and [email]@umich.edu on the cover and last page
python3 -B scripts/outreach/v2/packet.py --job "$JOB"            # template, out, signer, packet
# From a finished PDF made with another tool. `source` is the approved file it came from
python3 -B scripts/outreach/v2/packet.py --finished "$FINISHED"  # pdf, source, out, signer, packet
```

`signer` has `name`, `title` and `email`. Both ways read every page with two tools, and refuse a leftover `[blank]` anywhere, a “Prepared for” on the cover, the wrong packet or the wrong signer. The source’s SHA-256 must match `SOFTWARE_DECK_SHA256` or `STRATEGY_DECK_SHA256`. Look at every page yourself for clipping and wrong links.

**Approving the files.** The command prints each PDF’s SHA-256. After Rahil approves the exact files, put the four hashes in `MECG_OUTREACH_PACKET_HASHES`, separated by commas. The list is empty by default, and nothing can be loaded, approved or enrolled with a PDF that isn’t on it. Changing one byte means approving the file again. Removing a hash blocks every company still waiting to send with it.

**Loading them.** After the companies are moved, the owner runs `npm run --silent outreach -- load-packets "$PACKETS"` on the folder, checks the counts, then runs it again with `--apply`. Each company gets the PDF for its packet type and VP, and its own private link. The file itself is stored once. Companies that are approved, scheduled or sent aren’t touched.

**Replies to a VP’s own address.** The PDFs show Ayaan’s and Giada’s umich addresses, and the website can’t see those inboxes. If someone asks to stop, or says no, in a VP’s umich inbox, that VP must find the company on the site and mark it **Opted out** the same day. A reply there also needs marking as **Replied**.


## Configure and verify Apollo

Use a dedicated MECG team, mailbox, sequence, sending schedule, label and least-privilege API identity. Get written confirmation for organization enrichment, people search and match, contacts, labels, typed fields, mailbox, schedules, sequences, activity, outreach message search, task search, credit counters and emergency deactivation. Verify the account identity reads too. Never substitute a personal login, disclose a key or scrape Apollo or LinkedIn.

```sh
npm run --silent outreach -- starter "$WORK/setup.json"
# Fill the private copy with the verified account values.
npm run --silent outreach -- prepare "$WORK/setup.json" "$WORK/inactive-sequence.json"
# Review the inactive sequence, fill the hashes, verified revision and evidence.
npm run --silent outreach -- pin "$WORK/setup.json" "$WORK/binding.json"
```

- `starter` deliberately has missing values. `prepare` needs a real monitored sender, sequence name, schedule, ruleset, user, label names, case count, date mode and contract. Omit `verifiedSequenceUpdatedAt` during initial drafting if unknown. Resolve all eight distinct dynamic tags from the actual account. See [Apollo's variable guide](https://knowledge.apollo.io/hc/en-us/articles/4409494161677-Use-Custom-Snippets). Use actual custom field and stage IDs. The 12 fields include the prospect name and referral area for email 3. Supply a verified Apollo thread URL pattern containing `{thread}`.
- The exported payload is inactive. Review and set up the provider sequence under the authorized MECG account. The cron jobs cannot create or activate a sequence. Use one template variant with one or two case slots. Never reuse production contacts in the separate TEST sequence. Use a distinct test label, controlled addresses and a monitored mailbox. Confirm exactly one automatic email step, the no-tracking settings (click tracking would rewrite the packet link), no additional recipients, no attachments, native reply and account-level stops, permanent opt-outs, no automatic OOO resume and the 50-message daily maximum. See [schedules](https://knowledge.apollo.io/hc/en-us/articles/4409477927309-Configure-a-Sequence-Sending-Schedule) and [rulesets](https://knowledge.apollo.io/hc/en-us/articles/4409396858509-Create-Sequence-Rulesets).
- The sequence has one step with no wait. Its Apollo schedule must send only 8 to 11 am in the recipient’s time zone on weekdays and skip the same holidays listed in the outreach settings. Test every allowed zone before enabling delivery.
- **Shared daily limit.** The automatic list sends at most 50 a day from the mailbox, minus hand-sent emails when both use mecgrecruitment@gmail.com. The plan keeps `scheduledTraffic` free for them, or more if the hand emails already sent that day plus the follow-ups falling due that day come to more. Overdue follow-ups and approved emails that haven’t gone out never hold back more than that minimum. Each enrollment counts again, so hand emails sent since the plan push automatic ones to the next day. If the count can’t be read, nothing is planned or enrolled. Set `scheduledTraffic` to the busiest hand-sending day in the schedule, now 30. If Ayaan and Giada send more than that by hand after the morning’s automatic emails, the day can pass 50, and only the message on the page warns them.
- Set the account's actual `hourlyRequests` at or below 600, `creditType`, maximum credits per organization and person, and the mailbox limit. Never treat a vendor plan card as a credit guarantee. Use a dedicated account or interpret counter changes as account-level deltas. Use the verified sequence update timestamp. Copy the draft and contract hashes from `prepare`. Prepare again after any change, using a fresh output filename.
- Leave `manifest.senderApproverId` and `manifest.proof.approverMailbox` absent when the mailbox isn’t the approver’s own. Any admin’s or VP’s approval then sends from that mailbox with no second sign-off by its owner, so get the owner’s written agreement first. Only if Ayaan himself sends from a verified mailbox, set `senderApproverId` to his protected website user UUID and `proof.approverMailbox` to the SHA-256 of a separate `approverMailbox.proof`. Keep the evidence tying his name, login, mailbox, reply address and permission to that sequence in this file. For a shared MECG address, include the account owner’s explicit delegation to Ayaan. A name alone cannot establish that delegation. Binding rejects another registered user’s address, a different sender name, separate reply-to or an unprotected user ID. A mailbox change needs new binding, evidence and sign-off. The worker checks the same binding at dispatch.
- Each key inside `manifest.proof` maps to a private file named `<key>.proof`. Store the SHA-256 of that actual file. Retain separate receipts for written entitlement, mailbox identity, attachment, schedule, stops, tracking, alert channel, client register and packet sources. `pin` checks the structure and writes a binding without the sender object. Configure its returned `manifestDigest` consistently. It differs from the byte hash of the binding file.
- While paused set the identical monitored sender in Settings. Use `bind "$BINDING" "$PROOF_DIR"` under the owner identity, then `preflight "$BINDING"` under the worker identity with `CONNECTED=true`. Confirm the sequence, mailbox, fields, stages, revision, rule settings, traffic and credit counter. `inspect` shows the release manifest, outstanding evidence, capacity and pending work. Follow [ACCEPTANCE.md](ACCEPTANCE.md) before any delivery. A controlled test can also be observed before live binding.

## Run and recover

Vercel Cron runs four bounded jobs from [vercel.json](../../../vercel.json): `plan` (weekdays 10:00 UTC), `enroll` (weekdays 13:00, 14:00 and 16:00 UTC for Eastern, Central and Pacific mornings), `sync` (18:00 and 23:00 UTC) and `control` (06:00 UTC). Every entry runs at most once a day because Vercel’s Hobby plan refuses anything more frequent. Hobby may start a job any time within its hour. On Pro, run `sync` every 5 minutes and `control` every minute so replies, opt-outs and stops are picked up faster. Every run holds a database lease and stops claiming work 20 seconds before its 300-second limit. Nothing runs until `CRON=true`, and nothing enrolls until `DISPATCH=true`. `npm run --silent outreach -- help` lists the same jobs for an operator. The test runtime permits only read-only provider observation and preflight.

**Moving an existing database to this flow.** As the owner, with enrollment paused, apply [20261223_cron_links.sql](migrations/20261223_cron_links.sql) before deploying the website, and after 20261222_hand_sends.sql and 20261223_hand_people.sql. It only adds things, so the running website and sync tool keep working. Take a backup first. It clears the signed release, and binding the new one-step sequence revokes older approvals. Once the new website is live and the sync tool (`t3-link/server.mjs`) has been rebuilt from the same code, apply [20261224_drop_click_to_send.sql](migrations/20261224_drop_click_to_send.sql) to remove the old tables. It refuses to run if they hold any rows.

**Who it’s from.** Each company’s email and PDF carry the name of the VP it is assigned to. One Apollo sequence covers both, because the name is a merge field. The name in the inbox’s From column is different: Apollo’s help pages, as summarized by a search on Dec 22, 2026 (the pages themselves refused automated reading), say it comes from the Apollo user’s profile and is one name for every email that user sends. A second sequence would not change it. Set that profile name to “MECG Consulting” or similar, so an email signed by Ayaan never arrives as Giada. Check it in the controlled test.

**Opt-outs.** Every automatic email carries the mailing address and a “Reply stop” line. Apollo ends the sequence when someone replies. A person must still read the reply and mark the company Opted out, which adds it to the permanent do-not-contact list. Changing an approved company’s stage on the main page withdraws its approval and PDF link, and tells Apollo to stop right away.

**Alert delivery.** Configure a monitored HTTPS relay at the exact approved origin. The relay receives a bearer token and an idempotency key. The JSON contains only `id`, `audience`, `event`, `occurred` and `mecgId`. Route `approver` to Ayaan and `signers` to Ayaan and Rahil. Return success only after accepting delivery, deduplicate on `id` and retain the acknowledgment time. Test receipt time end to end. A local notification or a sync interval does not prove delivery within 15 minutes. A missing relay blocks outbound work. Provider and relay errors leave a durable alert. Monitor the worker separately for process or database downtime.

**Emergency.** Pause new enrollment for ordinary maintenance. This does not stop contacts already in Apollo. Use the admin emergency stop for active delivery. Check provider deactivation, per-contact status and remaining queued sends. An unconfirmed stop is urgent. If credentials are revoked or the worker is unavailable, the designated account administrator must stop the sequence directly in Apollo and verify the queue. Never assume a request succeeded. The code never reactivates a sequence automatically.

**Replay and maintenance.** Inspect run history, approval snapshots and provider IDs before resolving uncertain requests. Never replay a contact write after a lost response. Read the authoritative sequence and credit history first. Reconcile outstanding requests in the private database with the designated operator while enrollment remains frozen. Reconfirm affected drafts. Do not edit audit history or clear a suppression. Use `retention` to see expired records and `retention --apply` after checking the result. Active and uncertain records are withheld. Complete the corresponding provider cleanup and purge expired private copies and backups under the approved retention policy.

**Next semester.** Create a new private test setup and sequence, restore the permanent suppression key and ledger, refresh company sources and client lists, recheck the roster, sender, templates, case permissions, packet hashes and deadlines. Update the holiday list in the outreach settings and any seasonal wording in [mail.ts](../../../src/lib/outreach/mail.ts) before repeating the full rehearsal and acceptance process.

## Emails the VPs send themselves

**Emails to send** on `/member/outreach` covers companies a VP emails by hand from the shared mecgrecruitment@gmail.com mailbox, signed with their own name. The website never sends these. It records which exact text the assigned sender approved, opens a prefilled Gmail draft, and tracks sends, follow-up dates and results in `hand_sends`.

- Senders must be signed in to that account. The links go through Google's account chooser, because a plain Gmail link opens the default account when the named one isn't signed in. Links can't open delegated access, and Google shows recipients the delegate's own address.
- A company can have up to three people, loaded by `people-batch.ts` from `large-companies.json`. Everyone there has the same sender, and each person has their own approval, emails and tracking. The database keeps three weekdays between first emails to two people. A reply or a "no" from anyone stops emails to everyone. These companies don't use backups.
- A company can have a backup person, loaded from `backups.json`. The page offers a switch only after the first person's email bounces, or 7 business days after email 3 with no reply. A switch starts again at email 1 with a fresh approval and keeps what the first person was sent. A "no" from anyone closes the company. Backups live in `audit_log`, never in `contacts`. If a company never had an address, the loader uses that person as the first contact instead.
- Only the assigned sender can approve or record a send. Any admin or VP can fix a recipient before approval. The database enforces both.
- A company approved here cannot also enter the Apollo sequence.
- Moving the company out of Review, or an opt-out anywhere, closes its emails at once. Addresses are checked against the permanent do-not-contact list.
- Every move to Opted out, from the panel or as a stage change, adds the company and the person to that list permanently.
- The website and the worker must share one `FINGERPRINT_KEY`. The loader stores a test fingerprint, and the page stops with a clear error if its own key doesn't match. "It bounced" clears the address and approval.

Release in this order, because the page reads the new table:

1. As the database owner, apply [20261222_hand_sends.sql](migrations/20261222_hand_sends.sql). If you ever run it again, run 20261223_cron_links.sql right after it. This file brings back older versions of two database guards, including the one that keeps the hand and automatic lists apart.
2. As the worker, preview `node scripts/outreach/v2/hand-batch.ts --data /abs/private/data --audit /abs/audit.json`, then repeat with `--apply`. Run it again after new drafts or contacts are synced. It holds companies that earlier research excluded or left with an open question, once each, unless `cleared-marks.json` records a decision. `list-owner.json` must say who emails each company: "auto" companies are left for the automatic list. It adds what is missing and never changes a recipient a person set. Addresses in `unconfirmed.json` are used only when there is no confirmed one, and the page labels them "may bounce".
3. Deploy the website.

For several people per company, apply [20261223_hand_people.sql](migrations/20261223_hand_people.sql) as the database owner **before** deploying, because the page reads its new columns. After the deploy, preview `people-batch.ts` with the same arguments, then repeat with `--apply`. `--file` picks another list in the send-pack folder. When a held contact with no address is first, save the new person over them on the page before loading. The loader then adds that person's own service, example, packet and label.

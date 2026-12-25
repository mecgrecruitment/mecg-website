# W27 acceptance and release evidence

**An offline simulation cannot clear the release.** This is the protocol for an isolated copy, a dedicated Apollo TEST sequence and inboxes controlled by the board. Use fake organizations. Never use the real company directory in a connected test instance. Separate the test and production account settings, mailbox permissions, labels, sequences, evidence folders and credentials.

Ayaan reviews all results and signs the release for the exact configuration. Every company still needs its own reviewed draft and attachment. No one has authorized a purchase, a live sequence, a test message, a real email, an external alert or deployment by running these commands.

## Prepare the test

1. Follow [the setup instructions](README.md). Obtain written confirmation of endpoint access, the controlled inbox list, designated sender and alert channel. Include the account administrator and Ayaan in the emergency drill. Check the sender's identity and reply mailbox and turn tracking off. Record the exact active sequence revision, field mapping, ruleset, schedule and step mode.
2. Run `npm run verify:outreach`. Save the command, code revision, exit status, timestamps and selected test output. Recheck the signed packet export using the actual editable sources. Review every claim and case name, including alternate and anonymous client names. A valid test PDF demonstrates the mechanics only.
3. Authorize test messages in the controlled environment through the required separate approvals. The observer only reads. It cannot start or stop a campaign. For any action on Rahil's behalf, show the complete exact messages, To, Cc, Bcc, subject and attachments. Obtain explicit draft approval and a separate final permission in two separate replies. Any change restarts the process.
4. Save independent evidence for each scenario. Capture actual provider state, delivery and alert times, including time zones. Treat absent timestamps, a dashboard mock, provider documentation or a queued job as an incomplete observation. Use the actual inbox to verify a PDF and thread. An attachment count cannot identify a particular file.

## Results to collect

The right column identifies the minimum evidence surface allowed by the import gate. A release reviewer must still check the result itself.

| Test | Controlled action and pass criterion | Evidence |
| --- | --- | --- |
| T1 | Import two case and whitespace variants of one inbox. One contact and one recorded merge remain. | Isolated database |
| T2 | Give a company three contacts. Confirm title selection and provider refusal of concurrent enrollment for the second. | Controlled Apollo |
| T3 | Classify a consultancy, law firm, agency and investor. Check a reason on each exclusion. | Isolated database |
| T4 | Use unverified, generic and stale addresses. Confirm no enrollment, including in Apollo. | Controlled Apollo |
| T5 | Give a company seven employees. It is cut before a paid person lookup. | Isolated database |
| T6 | Tie two otherwise eligible scores. Confirm alumni priority, five-point promotion and the tier cap. | Isolated database |
| T7 | Insert prohibited pricing, compensation phrases and invented numbers in editable copy. Confirm each block. | Isolated database |
| T8 | Blank the Tier A opening or edit it under a different author. Both fail review. | Isolated database |
| T9 | Withhold approval, then alter an approved record. No contact creation, update or enrollment for either. Check the verified sender and delegated paths separately. Reject a mismatched sender or missing delegation evidence. A protected account requires both separate confirmations. | Controlled Apollo |
| T10 | Approve on one day and check actual delivery on the next business day, in each tested time zone. The link opens the exact approved PDF, there is no attachment, and no second email arrives in the following week. | Controlled Apollo |
| T11 | List a weekday as a holiday in Apollo and in the settings. Inspect provider activity and controlled inboxes. No sends that day, and a company approved before it is emailed the next business day. | Controlled Apollo |
| T12 | Reply after step 1. The dashboard shows Replied, Ayaan receives the alert within 15 minutes and later steps never arrive. | Controlled Apollo |
| T13 | Have a controlled colleague at the account reply instead. Confirm the account stop and the same alert deadline. | Controlled Apollo |
| T14 | Send a controlled automatic absence response. The contact remains paused with no automatic resume or later sends. | Controlled Apollo |
| T15 | Use a controlled hard-bounce route. The bounce closes the first contact, stops future steps and permits a new review. | Controlled Apollo |
| T16 | Queue ten test contacts, request emergency stop and record the times. Verify provider deactivation and zero deliveries in all ten inboxes. | Controlled Apollo |
| T17 | Repeat the same sync, including replay after a lost response. Compare provider enrollments, messages, tasks, reply alerts and local IDs. | Controlled Apollo |
| T18 | Choose a software use case and a manufacturing process in one batch. Check the two corresponding packet choices. | Isolated database |
| T19 | Try an unresolved placeholder, a misspelling and an altered PDF. Then inspect correct exports from both approved decks, including cover, back and exact sender. | Reviewed PDF |
| T20 | Review a medtech hardware case. Check industry, service, packet, outcome ordering and client names against the case library and attached deck. | Isolated database |
| T21 | Attempt to speak for the University or imply a past conversation. Check both errors. | Isolated database |
| T22 | Use actual controlled sign-ins. A PM can create a lead, edit assigned work and cannot edit a different PM's record. Check direct requests and the UI. | Controlled workspace |
| T23 | Change a sourced field as a VP, refresh the audit, check the lock, reject a provider-field edit and verify history and stale-edit protection. | Controlled workspace |
| T24 | Move a replied company to Call booked. Inspect the matching contact stage in Apollo after sync. | Controlled Apollo |
| T25 | Revoke only a dedicated disposable test key. Verify the red warning and delivery of the two-run alert to both administrators. Restore a new scoped key and verify recovery. | Controlled Apollo |

Also verify stop and unsubscribe requests survive retention cleanup and repeated imports. Run a delivery where the recipient or company has an older archived contact. Check subscription usage before and after, relay outage recovery and behavior when the mailbox has already committed the next day's capacity.

**Date constraint.** A virtual clock cannot establish real delivery days. Do not certify T10 or T11 solely from a simulation. Keep delivery blocked until the evidence is sufficient.


## Check automatic sending in the test account

These behaviors come from Apollo's documentation or are assumed. None has been observed in an account. Confirm each one with controlled inboxes before the first live company.

1. Enrolling a contact makes Apollo send email 1 by itself inside the schedule, with no manual task.
2. The packet link arrives unchanged. A rewritten domain means click tracking is on. Turn it off.
3. The sequence finishes after its one email. Nothing else arrives, including after a reply, bounce or opt-out.
4. The delivered subject, body, footer address and sender match the approved copy. An added signature must appear as a mismatch.
5. The From name recipients see is the neutral club name, for companies signed by each VP. The body and the PDF name the right VP. Check on a phone and a computer.
6. A reply to a hand-sent email in the same mailbox changes nothing in the automatic sequence or its contacts.
7. Withdrawing the approval makes the packet link return Not found.
8. **Stop all emails** deactivates the sequence, and every controlled inbox stays empty afterward.

## Read the test account without sending

The [observer](observe.ts) has five kinds of read requests. It checks the profile, test sequence, mailbox, label contacts and outreach messages. It refuses a mismatched team, sequence, user, mailbox, address or unexpected recipient. Never point this command at production.

Make a private 0600 test plan with `team`, `user`, `sequence`, `sequenceName` (include the separate word TEST), `label`, `mailbox`, `sender`, `hourlyRequests`, `controlledInboxes: true`, `test: true` and `targets`. Each target specifies `contact` (Apollo ID), `recipient`, `zone`, the exact `subject` and a `scenario`. Available scenarios are `calendar`, `negative`, `reply`, `colleague`, `out-of-office`, `bounce`, `kill`, `stage` and `opt-out`. A negative control may have a null contact ID. For a stage check include `expectedStage` as an Apollo ID. Never place the plan in git.

Use `npm run --silent outreach -- hash "$TEST_PLAN"` to get the file digest. Pin it in the test secret store under `MECG_OUTREACH_TEST_PLAN_DIGEST`. Use the test observer settings in the runbook. Choose a new output filename for every observation.

```sh
npm run --silent outreach -- observe "$TEST_PLAN" "$OBSERVATION"
```

This reports findings by input index, omitting names, contact IDs, subjects, addresses and reply content. It cannot prove that a missing item was never sent, an alert was received or a particular PDF reached a recipient. Reconcile each result with the original evidence before writing a receipt.

## Submit the reviewed bundle

Store one distinct evidence file per test in a private directory, with 0600 files and a 0700 directory. The bundle is a private JSON object. The exact validation rules are in [provision.ts](provision.ts).

| Field | Meaning |
| --- | --- |
| `manifest` | Current release manifest returned by `bind` or `inspect`. This is different from the account binding digest. |
| `reviewer` | Active approver UUID after the reviewer has actually checked the results |
| `testSequence` | Controlled TEST sequence ID, different from the live sequence |
| `controlledInboxes`, `testOnly` | Both true |
| `results` | Exactly 25 distinct records, one for each of T1 through T25 |
| Each result | `test`, `verdict` equal to `pass`, `file` (basename), `sha256`, `checkedAt` and `expiresAt` (ISO instants with offsets), `observed` (12–900 characters) and `surface` |
| `surface` | `isolated-database`, `controlled-apollo`, `reviewed-pdf` or `controlled-workspace` as listed above |

Never turn generated fixtures into release evidence. The evidence importer checks integrity, completeness, timestamps, declared test surface, reviewer and manifest. It cannot judge the truth of an operator's attestation. Keep the reviewed originals with the board. On the paused production instance only, run `npm run --silent outreach -- evidence "$BINDING" "$BUNDLE" "$PROOF_DIR"` using the owner identity. Review the resulting blocks. Ayaan must sign the release in Settings and an administrator must explicitly enable enrollment. Verify approved mailbox capacity and the individual delivery permissions again before running a connected worker.

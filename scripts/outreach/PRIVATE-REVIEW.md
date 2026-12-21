# Private company review

Use this path to prepare a local review for the consulting board. It never writes to a provider, campaign table or the site's packaged snapshot. The board can run offline, with no provider account, server or key. A link to a source opens the publisher in a separate tab when a reviewer chooses it.

## Inputs and limits

Start in the website checkout with Node 24, the locked project dependencies and Python 3. The HTML exporter also needs `esbuild` on PATH. The review build used esbuild 0.28.2 from a separate private tool directory.

Use absolute paths. `ENGINE`, `REVIEW` and `RELATED` have the meanings in [DIRECTORY.md](DIRECTORY.md). Keep the original saved page files and `directory/reviews.psv` at the same bank paths as the original export. `NOTES` points to the private, curated inputs for this edition. `OUT` must be a new private directory outside this checkout. `LEDGER` points to the authorized private prior-contact ledger. The audit reads the email domain only to retain restrictions. It never exports ledger entries. Do not substitute an empty ledger to pass a check.

The first pass verifies the original snapshots. The second attaches evidence, possible updates and next steps. The final comparison uses `SCREEN`, the authorized private W27 evidence JSON Lines file for the same IDs, domains, review date and retention cutoff. Do not copy this source into the kit or the website. It contains contact information. Run the steps together on the same UTC day. Regeneration is time sensitive. An expired source, missing review or changed decision calls for checking the original evidence. Keep the old dates. Do not backdate a new capture or make a discarded source look current.

```sh
set -eu
umask 077
mkdir -m 700 "$OUT"
python3 -B scripts/outreach/directory.py "$ENGINE" "$REVIEW" "$RELATED" \
  "$OUT/base.json" --assessments "$NOTES/assessments.psv"
python3 -B scripts/outreach/check_directory.py "$ENGINE" "$OUT/base.json"
python3 -B scripts/outreach/audit.py "$ENGINE" "$OUT/base.json" "$OUT/first-pass.json" \
  --require-complete --prior-ledger "$LEDGER" \
  --questions "$NOTES/discovery.psv" --screens "$NOTES/outside.psv" \
  --flags "$NOTES/flags.psv" --casebook "$NOTES/casebook.json" \
  --listings "$NOTES/yc-full.json" --listings "$NOTES/wikidata-full.json" \
  --gaps "$NOTES/gaps.json" --families "$NOTES/families.json" \
  --archived "$NOTES/restricted.json" --secondary "$NOTES/secondary.json" \
  --staff "$NOTES/staff.json" --projects "$NOTES/projects.json" \
  --publications "$NOTES/publications.json" --plans "$NOTES/plans.json" \
  --angles "$NOTES/angles.json" --campus "$NOTES/campus.json" \
  --comparisons "$NOTES/comparisons.json" --staffing "$NOTES/staffing.json" \
  --refresh-leads "$NOTES/signals.json"
python3 -B scripts/outreach/check_directory.py --require-complete "$ENGINE" "$OUT/first-pass.json"
python3 -B scripts/outreach/reconcile.py --rechecks "$NOTES/rechecks.json" "$OUT/first-pass.json" "$SCREEN" "$OUT/audited.json"
python3 -B scripts/outreach/reconcile.py --check --rechecks "$NOTES/rechecks.json" "$OUT/first-pass.json" "$SCREEN" "$OUT/audited.json"
node scripts/outreach/export-local.mjs "$OUT/audited.json" "$OUT/MECG-outreach.html"
node --import ./scripts/esm-loader.mjs scripts/outreach/review-kit.mjs "$OUT/audited.json" "$OUT/reports"
mv "$OUT/MECG-outreach.html" "$OUT/reports/MECG-outreach.html"
```

Keep the HTML beside the briefs for direct company links. In Companies, typing a hash followed by a numeric ID clears other filters and finds that exact record. The HTML contains the full compressed research file. Compression, a content security policy and expiry in the interface do not encrypt or erase it. Keep this copy, its reports, raw notes and decision files private. Remove copies by the earliest retention cutoff, including any earlier deletion requirement. Never save a directory export, review file, source text, packet, recipient, outcome or ledger in the site checkout. Do not call the packaging script in this workflow.

## Updating the evidence

1. Revisit the original publisher and confirm the company, operating unit, date and precise passage in context. Respect robots rules and access restrictions. A profile or a page edited recently cannot establish the date of an event. Leave missing information unknown.
2. Use [REVIEW.md](REVIEW.md) for the individual assessments, saved passages and research prompts. Check earlier holds, ownership, program overlap, prior contacts, category exclusions and staffing independently. A new fact cannot lift a hold.
3. For a newly captured article, keep a temporary same-domain capture named `<domain>.json` per replacement. It must follow the existing page snapshot format. Run `python3 -B scripts/outreach/publications.py "$CAPTURES" "$NOTES/publications.psv" "$NEW_RECEIPTS"` with the columns defined in `publications.FIELDS`. The command requires a different output path. Check the result and conflicts before replacing the corresponding receipt. The short receipt can detect a later mismatch. Only the capture step compares the quote and date to the full text. A receipt cannot prove publisher authenticity.
4. Use a second, different company page to find existing features or prior work. In `comparisons.json`, retain the link, a short phrase to locate, checked date, observation, question and the `plan_anchor` of the original claim. Classify the comparison as `context`, `narrow` or `overlap`. An overlap removes the idea from the first review group. A second page from the same publisher is not independent corroboration.
5. Check current staffing for every recent idea. In `staffing.json`, use `gap` when no number can be supported. Otherwise distinguish the company, wider group, a team, one site or uncertain coverage. Preserve the article date separately from the search date. Counts of customers, users, students, contractors or contributors cannot substitute for employees.
6. `signals.json` holds optional update leads. Each must link to a separate company page, include a newer date, name its basis, record a short phrase from the page and ask a different question. Keep proposed release dates, edited pages and partial dates separate from publication dates. These suggestions change neither the review status nor any freshness count. To promote one, first validate the actual dated article and re-evaluate all affected evidence, project fit, restrictions and prior decisions.
7. Recreate anchors only after revisiting the underlying claim. The checker binds assessments to the saved evidence. A changed company record invalidates its prior review version. When testing, use the synthetic fixtures and an isolated output directory.

## Repeating the page checks

For a fresh edition first run reconciliation without `--rechecks` to a separate intermediate file. For each open project save a fresh, permitted company page in the same local snapshot format as `pilot.py`. Name the files `<id>primary.json` and, where applicable, `<id>comparison.json`. For every possible update include `<id>suggestion.json`, including those on background records. Preserve access failures in the capture as an issue. Do not work around publisher restrictions. If the quote has left a listing, a direct `<id>article.json` from the same company can show the identical passage and date. The original listing stays visible.

Run `python3 -B scripts/outreach/recheck.py "$INTERMEDIATE" "$CAPTURES" "$NEW_RECEIPTS"` with a new output path. Use these receipts for both final reconciliation commands. Only the first step examines raw text. A later repeat check tests receipt integrity, coverage and record versions. Its digest cannot establish the truth of a claim. The primary match requires a nearby date. Comparison pages and possible updates use phrase checks only. A proposed date still needs review. Source failures have their own queue. A failed primary check removes a project from the current counts. A failed comparison requires a manual check before recording fit. Neither a successful nor a failed match resets a review date.

## Comparing the two files

The second W27 review can add a restriction or require another check. It cannot undo a previous restriction. A reported count below 10 pauses the paid project review pending a current check. If a team estimate, title band, website or activity is unresolved, a proposed idea leaves the first group. A reviewer must still check authority and whether any company channel is suitable.

The comparison retains company-level evidence for records that the other file marked for review. It uses a date or presence flag for role references and a separate channel indicator. It leaves names, titles of individuals, contact links, addresses, mailbox checks, scores and the raw contact file out. A link may point to a company publication or job board. The original role and channel entries stay in the private W27 file, keyed by company ID. The two screens share sources and are model judgments. They cannot establish a response rate or substitute for independent human review.

## Checking the result

```sh
python3 -B scripts/outreach/test_synthetic_audit.py
node --experimental-test-module-mocks --import ./scripts/esm-loader.mjs --test 'src/app/admin/consulting/research/*.test.ts'
```

Check that the URL and phrase lead to the right passage, the dates still support the project, and records on hold cannot become eligible. Test the file offline, including a small screen, a saved review, conflicting imports, an expired source and an empty campaign history.

Full-directory batches use ascending numeric ID, 50 records per batch. Other lists overlap them. The companion files are dated snapshots. The HTML recomputes freshness each UTC day. A suggested five-group split balances batch counts and open records. It assigns no reviewers. Import only anonymous first-attempt summaries into Replies. A source match, review decision or campaign result cannot authorize outreach.

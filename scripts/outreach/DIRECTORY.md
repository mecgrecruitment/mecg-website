# Board research directory

The private Consulting hub links to /admin/consulting/research. This is a versioned, read-only snapshot independent of Apollo and the editable campaign tables. Existing active board access is checked by the server before reading the private file. No contact lists, email drafts or provider credentials are included. The HTML offline copy contains the same research and must stay in the private operations folder. Never place it in public assets or Git.

## Coverage

The export includes every unexpired legacy organization, even excluded companies, old community prospects and rows without a score. A/B is the November paid-track shortlist without a recorded campaign conflict. The directory does not requalify these companies. Groups overlap. Exclusions, conflicting names, separate nonprofit records and parent issues are flagged for review. This is not a complete current client history or suppression ledger.

The first pass checks the historical evidence field against saved profiles using the original normalizer. Only retained quotes are in scope. This is a consistency check, not a new estimate of accuracy. The refresh uses selected same-domain HTTPS public pages for prospects. A/B company websites use their saved about, home, news and careers URLs. For YC records, the refresh uses the company homepage, not the YC directory. Other eligible companies use one URL. The scraper consults the legacy engine's robots rules. Redirects and addresses outside the allowed URL policy are flagged. The headline compares fresh matches to all retained quotes, including skipped companies. A mismatch may mean the quote came from a different source. The first-party page could also have changed.

Astra-reviewed notes and the follow-up aliases are private inputs from T3. Additional decisions in directory/reviews.psv follow REVIEW.md with source position in directory/pages. “Source found” means that readable text was captured. The rule-based prompts are research questions triggered by terms in the linked passage. They cannot establish a project need, recipient, fit or consent. Keep leads out of enrollment until separately verified. This page has no send or provider write operation.

## Regeneration

Use Python 3, Node 24 and private absolute paths. ENGINE points at the private legacy engine folder with engine/common.py and data/outreach.db. BANK points at its data/w27-bank folder. REVIEW and RELATED are the reviewed T3 JSON versions, not raw HTML. DIRECTORY_KEY_FILE points to the authorized consulting hub key for the target environment. The packaging script derives a separate key for this file. Never reuse the production hub secret for a preview.

```sh
umask 077
mkdir -p "$BANK/directory/pages"
python3 -B scripts/outreach/refresh_directory.py "$ENGINE" "$BANK/directory/pages"
python3 -B scripts/outreach/refresh_directory.py "$ENGINE" "$BANK/directory/pages" --remaining
python3 -B scripts/outreach/directory.py "$ENGINE" "$REVIEW" "$RELATED" "$BANK/directory/findings.json"
python3 -B scripts/outreach/check_directory.py "$ENGINE" "$BANK/directory/findings.json"
node scripts/outreach/package-directory.mjs "$BANK/directory/findings.json" "$DIRECTORY_KEY_FILE"
```

Refresh resumes from the existing snapshot directory. Archive previous inputs outside Git before a fresh run. Recheck page positions and decisions against new source text. Keep original review dates distinct from the export date. A release needs a new encrypted bundle and the corresponding runtime CONSULTING_HUB_KEY in the authorized deployment. Missing key hides the link and denies the route. Do not grant access or schedule recurring runs as part of a refresh.

## Local review edition

For the full evidence audit, dated worklists, offline decisions and anonymous response analysis, follow [PRIVATE-REVIEW.md](PRIVATE-REVIEW.md). This path leaves the packaged website snapshot unchanged. It uses the optional ten-field supplement in [REVIEW.md](REVIEW.md). Archived checks preserve restrictions and do not imply a current website visit or a human review.

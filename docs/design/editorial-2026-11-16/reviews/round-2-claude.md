# MECG editorial integration: round 2, seat `claude`

Reviewer: Claude Opus 5.5 (`claude-opus-5-5`). Independent work, no delegates. Read-only except for this file.

**Manifest.** `manifest.json` has SHA256 `94ea4275ca342883340955dcf295d772156fd51cd3378513997f55aef8871f76`, which matches the brief. I re-hashed all 393 entries: 0 missing, 0 mismatched. These files are outside the manifest:
- `BRIEF.md` and `manifest.json`;
- `evidence/reviews/delegates-round-1.json`;
- `evidence/reviews/round-1-{claude,gemini,sol}.md`. These copies are byte-identical (`cmp`) to the hashed `reviews/round-1-*.md`.

**Read.** BRIEF, all three round-1 reports, FINDINGS.md, PRODUCER.md, EDITORIAL, CURRENT-IDENTITY, LANGUAGE, changed-source.json, the exact `task.diff` (8 files), `public-editorial.css` as built, `research-canvas.tsx`, `work/page.tsx`, `marketing-section.tsx`, `scripts/editorial/marketing.py`, `campaign.css` and `scene-checks.mjs`. Final logs and JSON results: build passes; parity has 0 mismatches; 248/248, 114/114 focus, 40/40, 45/45, 29/29 and 46/46 recomputed from the JSON and logs.

**Images inspected at native size.** I made crops and pixel samples with ImageMagick.
- Home at 1440/1024/768/390/320 (opening and explorer together).
- All 10 service states.
- The whole Work page plus step crops at all five widths, and the Work closing.
- Contact at 1440, error/success viewports, and focus at 1440/390.
- Join at 1440/390/320 and Team at 1440.
- The ground colours down the page edge of every Join/Team/Work/Home/Contact width.
- The original baseline and round-1 counterparts, and all three Granola captures including `granola-lifecycle.png`.
- All three marketing native PNGs, the 390px feed PNGs and the overview. I parsed all marketing HTML with a stack parser.

**Not verified:** a live browser run, a real device, cross-engine rendering, a screen reader, 200% zoom, live email, the conditional recruitment form, photo rights.

## Verdicts

| Surface | Verdict | Score |
|---|---|---|
| Website | **REVISE** (one narrow item) | **8/10** |
| Marketing v3 (corrected) | **APPROVE** | **8/10** (recruitment 8, project question 8, engagement 8) |

Council scores do not establish that Rahil accepts the work aesthetically, and they do not authorize publication.

## Round-1 required findings: status

| Finding | Status | Evidence |
|---|---|---|
| SOL-W01 / C-W5 / GEMINI-3 (Work) | **Resolved** | The hero document is gone (`work-768` top is text, then photo and facts), so no art can intersect a disclaimer. The handoff drawing appears only under step 04, at all five widths. "How an engagement works" is a full-bleed blue chapter. Step numbers, "You get:" and the rules are white or `#ffffff70`, not navy-on-blue. Directory, questions and closing sit on paper. The closing is unboxed: a top rule, no fill, no shadow (`identity.css` already zeroes `shadow-lift`). Page-edge scan at 1440: paper, then blue y3040–3920, then paper, then the footer. No blue box stacks on the footer. |
| SOL-W02 / C-W3 / GEMINI-1 (Contact) | **Resolved** | A 3px blue edge is visible at 1440 and 390. The fields are inset 32px (1440) and 24px (390), and the fields are white with a rule border. The focus ring on Email stays inside the panel at both widths, so it no longer pokes onto paper. The error and success messages sit 24px under the button inside the panel. Scene checks assert computed padding (24/32), a 3px border, `rgb(37,79,159)` and white at all five widths. The replacement cohesion test asserts that panel x equals title x and field inset equals padding plus border. That is stricter than the old ≤1px alignment check, not weaker. |
| SOL-W03 / C-W1 / C-W2 / C-W6 (Home hero) | **Resolved** | At 1440 the PwC photo takes the full column, 600×380. The 420px white slip crosses its lower edge by about 48px, with no blue edge, dog-ear or sticker. At 390 and 320 the photo is 240px tall with a 24px overlap. Faces are clear of the slip at every width. No Strategy question appears in the hero; "Where should we grow next?" first appears in the explorer. "30+ organizations since 2023." sits under the CTAs at all widths (y≈560 at 390). See residual R2 for the content of the slip. |
| C-W4 / GEMINI-4 (Join/Team) | **Partly resolved** | The benefits-to-responsibility gap is ≈50px at 1440 and ≈32px at 320. The chair is 140px (1440) or 88px (phone), next to the heading. The repeated eligibility intro is removed. Join at 320 has no overflow. Team is continuous paper at all five widths (page-edge scan finds no white), so the split in the middle of the photo is gone. **Still open:** the Join grounds. See W-R1. |
| C-W7 (explorer) | **Resolved** | At 1440 the panel is about 380px tall, not 590. The CTA sits ≈35px under the copy. The art spans the right column with its top near the heading. No dead band. |
| C-W8 (selector question lines) | **Resolved** | At ≥1024 each tab shows its 14px muted question under the title. Phone keeps two-column categories without questions, which is acceptable. |
| GEMINI-5 (capture/HTML hygiene) | **Resolved** | All 10 service captures show the full note "A possible starting point… define the scope together." with nothing clipped. Compare round-1 `service-Strategy-320`, which was cut off. All three HTML originals are balanced and `footer`'s parent is `main`. `campaign.css` is 28 lines with no dead `.engagement .marketing-object` rule or duplicate document rules. |
| C-M1 / GEMINI-2 (engagement) | **Resolved** | Document title 44px MECGDisplay at weight 560, support 34px, label 34px. The arrow pixel at (1116, 532) is `#FFFFFF` on `#254F9F`. The card ends y≈357 and the rule sits at y≈460, more than 100px of clearance. In the feed, the title is ≈14px and the support ≈11px. That reads as a document, not a blank box. |
| C-M2 (project question) | **Resolved** | The full Strategy sentence and the disclosure are both 44px. The sheet fits its content and the map. The gap from sheet to rule is ≈72px, not a 150px dead band. |
| C-M3 (recruitment) | **Resolved** | The chair (x≈120–228) sits under the eligibility copy. The photo starts at x=516, so they don't touch, and no person is covered. |

## Website: remaining required item

### W-R1. Medium-low: Join still alternates paper and white, and the repair added a paper box inside white margins

- **Evidence.** Page-edge colour transitions in `screens/join-*.png`:
  - 1440: paper y640, **white y3080–3480**, paper, **white y4960–5120**, blue footer.
  - 1024, 768, 390 and 320 show the same two white bands.
- **First band: `#prepare` ("A little preparation helps.").** It is a full-bleed white section between paper "What we look for" and the paper placements. Gemini named `#prepare` explicitly in round 1. It is not in the corrective selector list.
- **Second band: a regression.** `public-editorial.css:131` paints `.public-handoff` paper. That element is the centred max-width handoff, not the full-width section, and Join's page root is still white, because the root paper rule at line 2 lists `.home-page, .identity-work, .identity-team, .identity-contact` but not `.identity-join`. The result is a 1200px paper box with white margins directly above the blue footer, at every width (`join-1440` y≈4940–5120; `join-390` bottom).
  - In round 1 that band was uniformly white, so this inset is new in the corrective pass.
  - Team does not show it because Team's root is paper.
- **Why it blocks.** EDITORIAL says "Join: … paper underlying sections". The brief claims "consistent paper sections". No scene check asserts Join ground continuity: the five Join checks cover only responsibility separation, so the claim is unproven.
- **Fix.**
  - Add `.identity-join` to the root paper rule, or give `#prepare` and the Join root `var(--color-paper)`. Either one also makes the handoff inset disappear.
  - Add a ground-continuity assertion for Join, sampling section backgrounds the way the Team fix is evidently covered.
  - Recapture Join at all five widths.
- No other page needs to change for this.

## Residuals and optional preferences (not blockers)

- **R2. Low: the hero slip repeats the blue chapter's facts.** "Pro bono. One semester. / A team of 6–8 / NDAs supported" in the hero slip matches the `SEMESTER_FACTS` list in "How a project works" (Cost / Length / Team / Confidentiality) almost word for word. On a 390 phone the two are about 1.6 screens apart. It is true and far less damaging than repeating the fictional Strategy brief. I proposed this content myself in round 1, so I record it as a pacing cost, not a defect. If refined, keep the slip and drop or shorten the list in the blue chapter, or give the slip only the two facts the list lacks.
- **R3. Low: "30+" appears three times in the first desktop viewport** (hero proof line, the "30+ Organizations" stat, the partner footnote). The structure was already in the baseline.
- **R4. Low, preference: phone explorer.** At 390 and 320 the art sits between the copy and the CTA, so "Discuss this question" is ≈240px below the copy. Desktop has the 32px relation; phone does not. Putting the art after the action note would keep it.
- **R5. Pre-existing:**
  - Home 768: the "Recommend and hand off" step label overflows its 72px track by ≈13px, into the gutter (`home-768` x≈720–733). Same grid in round 1.
  - At 320 the "Discuss this question" button wraps to two lines, as in the baseline.
  - Work and Join subnav at 768/1024 start at x=24 against x=40 content.
  - "Your part in the work." uses a light non-Archivo heading.
- **R6. Marketing token drift:** `campaign.css` disclosure colour `#526480` against canonical muted `#52627c`. Contrast is unaffected (about 6:1 on white). Prefer the token.
- **R7. Marketing, preference:**
  - Engagement: the card's top (y=64) aligns with the canvas margin rather than with the logo or title, and the lower-right blue quadrant is empty. That is acceptable for a link card.
  - Recruitment: the chair floats about 90px below the photo's bottom edge, a loose relation but clean.
  - The project-question map is centred inside a left-aligned document.

## Reference and baseline comparison

**Against the rejected baseline.** The site now reads as one paper ground with three deliberate events: the Home investigation chapter, the Work engagement chapter and the Join invitation. The baseline was a white page with a navy conveyor machine and boxed explorer rows. Round 1 had stamped the same bordered sheet into three places. That is gone: the bordered document now appears only in the explorer and on Contact. That is the relationship-level integration the brief asked for, not merely shared tokens.

**Against Granola.**
- The Granola hero gives a dominant readable surface a reason to sit over material. MECG now lets real people be the material and keeps the annotation small and factual. That is an honest adaptation for a service company, and it does not copy Granola's product-window trope.
- The lifecycle capture (small left index, large right stage, one ground) maps onto the Home process chapter (facts left; index tabs and stage right) and onto the explorer (horizontal index over one stage).
- Granola's index is a vertical left column, and MECG's is horizontal tabs. That is a reasonable departure given MECG's five categories, and it is not a defect.
- MECG identity is preserved: gear, Archivo/Source Sans, blue/orange, titles ≤64px.

**Marketing.** Before: the round-1 set, which had an invisible arrow, an unreadable card, a cut Strategy sentence and a chair on people. All of those are fixed in the exported pixels. The three images now share paper/blue grounds, document relations and footers with the website's own roles. Each carries one message. The engagement card visibly matches the white "What you leave with" slip on the site's blue chapter.

## Proof assessment and missing proof

- **Receipts.** All are consistent with the brief. The 247/248 failure at Join 320 (flex overflow) and the 45/46 failure on the old Contact alignment are retained, and their fixes are correct. In the Contact case, the expectation was made more exact, not looser.
- **Missing: Join ground continuity.** No assertion covers it (see W-R1). This is exactly the class of material relation that round 1 showed can pass every suite while being visibly wrong.
- **Missing: a dedicated prefilled-on-arrival screenshot for Contact.** Prefill is asserted by `inputValue` at five widths. The success viewport shows the restored prefilled Subject and Message ("Data Analytics project inquiry" / "Example question we started from: What is our data telling us?"). That is enough for this scope.
- **Inherited limits.** Chromium/Linux only. Contact POSTs were intercepted. Recruitment uses an invalid-provider fixture. No real device, cross-engine run, screen reader, 200% zoom or live email. Photo rights were not reverified. The reference captures are private study material.

## Disagreements

- **With the producer's summary.** "Join … paper default sections" overstates the result: two white bands remain, and one of them is new. Everything else in the corrective summary matches the pixels I inspected.
- **With Gemini (ledger dispute).** The ledger is right. The current computed-style assertions and the visible 3px edge settle the Contact question.
- **With Sol's initial marketing approval.** It did not cover the defects that the corrected export now fixes. My approval applies to the corrected export, not the original.
- **On the verdict.** I do not ask for a rollback to the baseline or a new identity exploration. The website REVISE is one CSS rule plus one assertion plus a Join recapture. A confirmation round can be scoped to Join alone.

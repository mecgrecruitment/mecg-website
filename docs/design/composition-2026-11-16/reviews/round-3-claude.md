# MECG composition: round 3, confirmation of the authorized residual fixes (seat: claude)

design-owner: client:MECG because the packet's docs/brand files own this identity. This is a review only.
Reviewer: Claude Opus 5.5 (claude-opus-5-5). I did the review myself, with no delegates. I wrote nothing except this file.

## Verdicts

| Surface | Verdict | Score | Round 2 |
|---|---|---|---|
| Website composition | **APPROVE** | **8.0/10** | REVISE 6.5/10 |
| Marketing applications | **APPROVE** | **8.5/10** | REVISE 7.5/10 |

- **Website.** All five residuals I could not approve in round 2 are fixed, and I can see each fix in the current images:
  - the headline space;
  - containment of the selector text at 320 in all five states;
  - alignment of the Work subgrid;
  - the loaded Work art at 320.

  The fixes are small, they are in the right place, and the checks are tightened, not loosened. The minor items carried over from round 2 are still there; they did not block then and do not block now.
- **Marketing.** The disclosure now equals the body size. The map was reduced to 620px and clears the footer rule. Recruitment and engagement are unchanged from round 2.
- **Scope of approval.** It covers these local Chromium/Linux artifacts only. It does not cover publication, institutional acceptance, assistive technology, cross-engine or physical-device behaviour, live email, or the unchanged conditional recruitment form, which was not rerun.

## Packet verification

- `manifest.json` SHA-256 = `0a6b1998a726135abd4355a2f045782a6c6c603967c3b5f8db4b9694ceda98d8`. This matches the brief.
- 987/987 listed files are present, and every hash matches.
- The only unlisted files are `manifest.json`, `BRIEF.md` and the `evidence/reviews/*` administration files. The brief excludes all of them. The prior round-1 and round-2 reports are in the manifest and their hashes match.
- `followup.diff` against `followup-baseline/` touches only the five files in `followup-changed-source.json`, plus the two-line change to `campaign.css`, which I diffed myself.
- File timestamps put the runs in a consistent order:
  1. source edits, 19:43:36;
  2. `build-followup.log`, 19:44:14;
  3. `residuals-followup.log` and the `work-steps-*` captures, 19:44:36–39;
  4. the superseded `verify-followup.log`, 19:44:51, which shows 219/220 because of `project-question copy clears footer` (copy 1184 vs footer 1180);
  5. the final `campaign.css`, 19:45:20;
  6. the marketing re-export, 19:45:21;
  7. `verify-followup-final.log`, 19:45:29, at 220/220;
  8. the screens, 19:45:22–35;
  9. `interaction-followup-final.log` and `public-regression-followup-final.log` (46 passed).

  The captures I judged therefore come from the final source.
- Artwork is unchanged:
  - `public/brand/working-materials/{handoff,join,research,strategy}.svg` and `output/.../art/*.svg` are byte-identical to the prior kit;
  - the three `*-crop.svg` files differ from their originals only in the root `viewBox`;
  - `tokens.json` and `language-tokens.css` are identical to the prior kit.

  The follow-up therefore made no change to asset geometry or identity.
- Images I looked at, in native size or 2× crops:
  - current Home at 1440, 390 and 320 (hero and explorer);
  - all ten service crops at 320 and 390, side by side;
  - `work-steps` at 1440, 1024, 768, 390 and 320;
  - full `work-320.png`, compared with `before/work-1440.png` against the current 1440;
  - native and feed `project-question`, native `recruitment` and `engagement`, and `marketing-overview.png`;
  - focus proofs `home-paper-1440` and `home-paper-390`.

  I made the crops in my own scratch folder, outside the packet.

## Residuals

| ID | Status | Evidence |
|---|---|---|
| **CL2-01 / GEMINI-R2-02** headline space | **Resolved** | See below. |
| **CL2-02 / SOL-W01 / GEMINI-R2-01** text containment at 320 | **Resolved** | See below. |
| **CL2-03** Work subgrid alignment | **Resolved** | See below. |
| **Work 320 loaded art** (CL2-03 proof gap / SOL-V01) | **Resolved** | See below. |
| **M2-01** disclosure equals body | **Resolved** | See below. |

**CL2-01 / GEMINI-R2-02: headline space.**
- The source is now `Pro bono consulting, <br />from` (`src/app/(marketing)/home/page.tsx:32`).
- In the current images the line breaks after "consulting," at 1440 ("Pro bono / consulting, / from Michigan."), at 390 ("Pro bono consulting, / from Michigan.") and at 320. Without the space, "consulting,from" is one word that cannot break, and in round 2 it rendered on one line. The break at this point therefore shows the space is present.
- The regression test is exact again: `toHaveText("Pro bono consulting, from Michigan.")` (`tests/e2e/public-journeys.spec.ts:101`). It normalises whitespace but cannot pass on a missing space.
- `residual-checks.json` adds a normalised `innerText` equality check at all five widths, 5/5.

**CL2-02 / SOL-W01 / GEMINI-R2-01: text containment at 320.**
- The source change is `height: auto` with `min-height` of 96px, or 80px at ≤767px (`public-composition.css:12,54`).
- In the 2× crops of all five `service-*-320.png` files, every title and question sits inside its own rules, in every selection state. "Operations & / Management / Could this process work / better?" now has a 139px row. The 390 crops are clean as well.
- At 1440 the rows stay at 96px and are independent of the 488px panel. The bounds in `residual-checks.json` show 96/96/96/96/96.
- The new check measures the actual `Range.getClientRects()` of every visible title and question against its button. It runs at 1440, 1024, 768, 390 and 320 for all five selections, 25/25. Because the buttons are grid rows, containment also means no row overlaps the next.

**CL2-03: Work subgrid alignment.**
- The art is now inside the step-04 "You get" paragraph, the fourth subgrid row. The flex override is removed and each step keeps its original four children.
- In `work-steps-1440`, the numbers, titles, bodies and "You get" lines of all four steps align. The 1440 spacing matches `before/work-1440.png`.
- In `work-steps-1024`, all four titles share a top edge, even though "Recommend / and hand off" wraps. At 768 the titles align in pairs.
- The receipts show four equal heading tops at 1440 and at 1024, and pairs at 768.

**Work 320 loaded art (CL2-03 proof gap / SOL-V01).**
- `BrandArtwork` now has `loading="eager"`.
- Full `work-320.png` shows the Handoff drawing under step 04. So do `work-steps-390` and `work-steps-320`.
- `Work handoff loaded` passes at all five widths (`complete && naturalWidth > 0`).

**M2-01: disclosure equals body.**
- In `campaign.css` the disclosure is set to `font-size:44px`, the same as `.campaign-description p` at 44px. The colour stays muted (#526480, about 5.8:1 on #f5f8fd).
- The template's actual copy is "Example question, not a past client result." (`project-question.html`).
- In the native export and in `project-question-feed.png`, the disclosure line is visibly the same size as the explanation.
- The map is now 620px wide. Its bottom sits about 55px above the footer rule at 1180, and the final verify passes the footer clearance check.
- COMPOSITION.md:17 now records the native type roles: square and portrait 100/44/36, landscape 72/40/36, and "Disclosure always equals the explanation size."

No test was loosened to accept a known failure. The `\s*` regex was replaced with the exact string. The only failing log, `verify-followup.log`, is superseded by the final 220/220 run after the map change, which is what FOLLOW-UP.md says.

## New regressions

There are no material new regressions. Smaller notes, none of which block:

- **R3-N1 · Minor, phone.** On phones, a pre-existing rule (`public-responsive.css:27`) hides the selected row's question. Rows now size to their content, so selecting a service shrinks that row (at 320, from 139px or 114px to 80px), and the rows below shift by up to about 34px. In round 2 every row was a fixed 80px. This is a modest, expected result of letting content drive the rows, and the brief explicitly asked for that. If it matters, keep the question visible in the selected state, or reserve its height.
- **R3-N2 · Optional, Work at 1440.** The drawing in step 04's result row also makes that row taller in steps 01–03, leaving about 150px of white space under them. The SVG's internal whitespace also indents the drawing about 40px from the column edge. It reads as belonging to the hand-off. A slightly smaller drawing aligned to the left edge would tighten it.
- **Capture artifact, not a product defect.** In `work-steps-390.png` and `work-steps-320.png`, the sticky header covers step 01's body, because element screenshots scroll the element under the header. The full-page `work-320.png` and `work-390.png` show step 01 clean.

## Proof limits

- **The 320 text-spacing check is weak.** With `height:auto`, the `scrollHeight <= clientHeight` test is close to always true, and it checks neither text rects nor horizontal overflow under the added letter spacing. Auto height cannot clip vertically, and the longest single word ("Development") fits easily, so I see no real risk. But this receipt is not strong evidence for WCAG 1.4.12. 200% zoom is not captured either.
- **The 768 and 1024 explorer layouts are measured, not imaged.** Their containment rests on `residual-checks.json`, which shows rows of 96–139px with text inside. I saw no screenshot of the explorer at those widths.
- **Other limits.** Chromium/Linux only, with intercepted contact POSTs. The recruitment form was not rerun. No assistive-technology, cross-engine, physical-device, live-email, institutional or publication approval.

## Round-2 minor items, unchanged (outside this follow-up's scope, not blocking)

- **CL2-04.** The Join "Why join MECG?" cluster is still cramped at 1440.
- **CL2-05.** The explorer action and note are still centred inside a left-aligned card. This is visible in `home-paper-1440`.
- **CL2-06.** The hero line "30+ organizations since 2023." still looks like a link and repeats the stat directly below it.
- **Documentation drift (Minor).** LANGUAGE.md:61 still says 76/40/32 at 1080 and 64/44 for landscape. COMPOSITION.md:17 now records the authored campaign roles, 100/44/36 and 72/40/36, as medium-specific extensions. One sentence in LANGUAGE.md pointing to COMPOSITION.md would remove the conflict.
- **Optional (320, not a regression).** "Discuss this question" wraps to two lines inside the panel button.

## Marketing optional preferences (carried over)

- **M2-O1.** The recruitment chair floats; anchoring it toward the rule would strengthen the "seat" idea.
- **M2-O2.** "One academic / semester." wraps early because of `max-width:15ch`.
- **M2-O3.** The engagement destination text is about 13px at feed size.
- **CL-O2.** The Handoff top sheet still reads a little like a blue "X" at small sizes.

## What the scores reflect

- **Website 8.0.** The hero offer, real photography, early proof, the linked question composition and the established Work rhythm are all intact. The three defects I saw in round 2 are gone. Points come off for the unaddressed minor items above (CL2-04, CL2-05, CL2-06), the small selection shift on phones, and the modest overall ambition of Home relative to the article's reference. That last point is the user's call, not a defect.
- **Marketing 8.5.** All three compositions are clean, truthful and readable at feed size. The disclosure now carries full body weight. What remains is optional refinement.

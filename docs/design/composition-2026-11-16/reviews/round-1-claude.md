# MECG integrated composition — round 1 — seat: claude

design-owner: client:MECG because the packet's docs/brand files own this identity. This is a review only.
Reviewer: Claude Opus 5.5 (claude-opus-5-5). Independent. No delegates. Read-only except this file.

## Verdicts

| Surface | Verdict | Score |
|---|---|---|
| Website composition (Home, Work, Join, Contact) | **REVISE** | **5/10** |
| Matching marketing applications (v2) | **REVISE** | **6/10** |

**Short version.** Contact is better: the filler art is gone. The service explorer's whole-card link is a real step towards the article: the question, object and destination change together. Everywhere else the user's complaint still holds. The site is still art placed in boxes. The same "paper card with a blue top rule, a label, an object and a caption" module now appears four times: the Home hero, the Home explorer, the Work intro and the Join intro. None of the objects interacts with the type, crosses the grid or carries any content. Several changes are measurable regressions from the baseline:
- the hero offer is less clear;
- the real photography is gone from the Join hero;
- client proof has moved about 2,000px further down;
- the explorer's list rows are stretched by the art.

Marketing v2 is about 96% pixel-identical to the prior kit, so it does not yet show a new composition.

## Packet verification

- `manifest.json` SHA-256 = `4198566873cc57f1d7c5de1e4c5d75f03faac68d98223820168deffaf6f8207a` (matches).
- All 241 listed files exist and every hash matches. The only files on disk that are not listed are `manifest.json`, `BRIEF.md` and `evidence/reviews/COUNCIL.md`, as the brief describes.
- Viewed natively, with full-page plus 1440×1100 and 390×1400 crops:
  - home, work, join and contact at 1440 and 390, after and before;
  - focus proofs `home-paper-1440` and `join-hero-390`;
  - `marketing-overview.png` for v2 and the prior kit;
  - all three v2 PNG exports at native size;
  - all four frames of the brief, strategy, join and handoff objects, rasterised side by side.
- Pixel diff, prior kit against v2 (ImageMagick `compare -metric AE -fuzz 2%`): recruitment 3.6%, project-question 3.4%, engagement 3.8% of pixels changed.
- Logs:
  - `build-final.log`: Webpack production build, `Running TypeScript … Finished`.
  - `build-source-parity.json`: `mismatches: []`.
  - `verify-final.log`: 214/214, with routes at 1440/768/390/320.
  - `interaction-checks.json`: all 17 pass.
  - `public-regression-complete.log` (19:08, after the 19:07 final build): 46 passed. The file named `public-regression-final.log` (19:06) records 2 failures on the `\.Our` regex. The later "complete" run supersedes it, but the file names are misleading.

## Required defects — website

**CL-01 · Major · The hero no longer states the offer**
- File: `src/app/(marketing)/home/page.tsx`, h1.
- What you see: the h1 went from "Pro bono consulting, from Michigan." to "Your next question. / Our working brief." At 1440 it sets as four lines at 76px. The offer (pro bono, University of Michigan, semester) is now only in 18px grey body text.
- "Our working brief" is consultancy jargon and reads ambiguously. Normally the client writes the brief, so a first-time organisation can't tell what MECG is from the headline. The brief explicitly asks whether the public offer is understandable. On the headline alone it is less so than the baseline.
- Correction: make the headline state the offer in plain words, using existing facts. Either keep the baseline headline, or use something like "Pro bono research for your next question." Let the object and the explorer carry the "question" idea.
- Baseline comparison: the before headline told you what MECG is in four words.

**CL-02 · Major · The hero sheet is a second copy of the explorer card, not one sequence**
- File: `home/page.tsx`, `.hero-working-sheet`.
- What you see: at 1440 the hero sheet is a 625px paper card. Its object fills about 40% of the card's height, and the rest is empty paper between "01 / Start with a question" and "A question worth working on. →". About 100px below it the explorer opens with an almost identical card (blue top rule, paper, object, ruled footer). At 390 the sheet adds 365px of decoration between the CTAs and the explorer.
- This is repetition, not a sequence. The brief object never becomes the strategy map, and the hero card shows no question.
- The card is a 625px link whose only job is to jump to `#project-questions`. That makes a third call in the hero, competing with "Discuss a project".
- Accessibility: the link's `aria-label="Explore business questions"` does not contain its visible text "A question worth working on." This is a WCAG 2.5.3 label-in-name failure: speech-input users can't activate it by what they see.
- Correction: pick one.
  - (a) Drop the hero sheet. Move the explorer up so the first screen is headline, then the explorer: one object, one card.
  - (b) Make the hero sheet the explorer's first state. It shows the Strategy question text with its object, and the list sits under or beside it, so there is one sheet across both sections.
  - Either way, the accessible name must include the visible text.
- Missing proof: no test checks label-in-name.

**CL-03 · Major · The art stretches the explorer's list rows**
- Files: `public-home.css:25,32` and `public-composition.css:21`.
- What you see: the panel spans `grid-row: 1/6` against `repeat(5,minmax(80px,auto))`. The object at 82% width has grown the panel from about 522px (baseline) to about 830px. Each topic row is therefore stretched from about 104px to about 167px.
- Inside each row the category name sits at the top and its question floats about 70px lower beside a lone arrow. The list now reads as a sparse table, and the whitespace hurts: the art is setting the list's rhythm.
- Correction: stop the rows sharing the panel's height. For example, use `grid-template-rows: repeat(5,auto) 1fr` with the panel at `1/7`, or `align-content:start` on the list column. And/or cap the object height (around 340–380px) so the panel is about as tall as the list.
- Missing proof: no check covers row height or the title-to-question gap.

**CL-04 · Moderate · Numbered labels break LANGUAGE.md and add noise**
- Files: `home/page.tsx`, kickers and `.sheet-label`.
- LANGUAGE.md: "don't add numbered labels or more introductory slogans."
- What you see:
  - New labels "01 / Start with a question", "01 / Your question", "02 / The investigation" and "03 / The people".
  - "01" appears twice in the first two screens.
  - On one screen there are now three separate 01 sequences: section 01, topics 01–05 and engagement steps 01–04.
  - The numbering stops at 03. The proof and placement sections have no number, so the "story" numbering doesn't match the page.
- Correction: remove the numeric prefixes and keep the words. Or amend LANGUAGE.md with a rationale and number every story section consistently.

**CL-05 · Moderate · The 76px website h1 breaks the canonical type range, and no check covers it**
- File: `public-composition.css`. Home `.home-cover h1` and `.identity-join … h1` use `clamp(44px,5.4vw,76px)`, which renders 76px at 1440.
- LANGUAGE.md sets website public titles at 40–64px with "no full-page billboard headings". 76px is the marketing size at 1080. The 214 checks record h1 *width*, not size, so they did not catch this.
- Correction: cap at 64px, or amend LANGUAGE.md and the JSON with an explicit composition exception.

**CL-06 · Moderate · Join hero: an empty chair in a card replaces people and the brand surface**
- Files: `join/page.tsx` and `PageIntro tone="paper"`.
- Baseline: a brand-blue hero with a warm, real group photo, "A chapter to learn with, on and off campus." That is the strongest recruitment evidence on the page, and CURRENT-IDENTITY and PRODUCT both rank real member photography highly.
- After: a white card holding an empty chair, with the caption "Every major. A different perspective."
  - For a student deciding whether to join, an empty chair reads as a vacancy, or as nobody being there. It is weaker than people.
  - The hero (paper) and the status band "This cycle's dates" (paper) now run together, separated only by a hairline. The availability state loses its own band.
  - The site now has no blue surface anywhere except the footer.
- Correction: keep a real community photograph in the Join hero. If the chair stays, connect it to eligibility ("Open to every major", "No experience required") or to "What we look for", rather than putting it in a card as the hero image. Restore a clear surface change between the hero and the status band.
- Disagreement: the brief lists "Join chair uses the same structure" as intent. I am judging the rendered result against the baseline, not the intent, and in this case the structure lowers persuasion.

**CL-07 · Moderate · Proof is orphaned and much further down the page**
- File: `home/page.tsx`, section order.
- What you see: the stats and the client logos (General Motors etc.) now sit directly under the "02 / The investigation" FAQs. They have no visible heading, and "A few of our clients" reads as a footnote to the process section.
- First appearance of proof:
  - desktop: about 770px before, about 2,720px after;
  - phone: about 840px before, about 3,580px after.
- The question → investigation → evidence order is authorised. But "evidence" has no visible section of its own, so the story doesn't read.
- Correction: give the evidence its own visible heading in the sequence. Add one factual proof line near the hero using existing facts (e.g. "30+ organizations since 2023, including General Motors").

**CL-08 · Moderate · Work intro: a decorative card disconnected from the page**
- File: `work/page.tsx`, `PageIntro aside`.
- What you see: the "The handoff" card holds an object with the inert caption "Research → recommendation". The caption is styled like Home's link footer but isn't a link.
- The card pushes the photo and stats down by about 260px on desktop. On phone it adds about 330px between "See example questions" and the jump nav.
- Nothing else on Work uses the language. Step 04 "Recommend and hand off" carries no object. "Questions clients bring us" lists the same five questions as the Home explorer but with no object or selection relation. This is the "art placed in a box" pattern in its plainest form.
- Correction: anchor the handoff object to step 04 or the closing CTA ("Have a decision coming up…"), or let the Work questions list reuse the explorer composition. If it stays in the intro, take it out of a card and make it smaller.

## Required defects — marketing

**CL-M1 · Moderate · v2 is the prior kit with an 8px rule: relations unchanged, recruitment object undersized**
- Files: `output/mecg-composition-v2/language.css` (the only additions are a paper background, `border-top:8px`, h1 tracking and footer 36px) and `recruitment.html` (only the CTA copy changed).
- Measured change against the prior kit: 3.4–3.8% of pixels.
- The layout is the same as before: copy top-left, object floating bottom-right with no relation to the copy or the rule.
- The claim of a "large semantic object" fails on recruitment. The chair is about 210px wide (19% of 1080), the top-right quadrant is empty, and in the overview the chair shrinks to roughly icon size.
- The website itself needs revision (CL-01, CL-06), so these "matching" exports must follow whatever the website settles on.
- Correction: after the website repair, anchor each object to the composition. For example, the chair is about 40% of the width and sits *on* the ruled footer line, and the map aligns to the copy block. Re-export.
- Missing proof: a feed-width crop of each PNG on its own, not only the 3-up overview.

## Optional preferences

- **CL-O1:** The four "material" frames differ only by small hairline shifts (verified by rasterising all frames). At 125ms per pose this reads as a flicker rather than a change of state. Use fewer, more distinct poses, or a single 150ms nudge.
- **CL-O2:** On the handoff object the top sheet reads as a large blue "X" at card and feed size, which can look like "rejected" next to "Research → recommendation". This is an asset-level note, not a demand to redesign the identity.
- **CL-O3:** The explorer CTA went from a filled blue button to a text link. The whole-card link is good, but the visible affordance is weaker than in the baseline.
- **CL-O4:** The hero object uses lazy `next/image` with no priority, although it is above the fold. All four frames of every object are downloaded on touch devices, where they never play.
- **CL-O5:** The sheet captions ("A question worth working on.", "Every major. A different perspective.") are slogans that add little. They also conflict with LANGUAGE.md's "no more introductory slogans".

## Unrelated / pre-existing

- **CL-P1:** Topic rows that are not selected show a diagonal ↗, which suggests leaving the page, but they are in-page toggles. The baseline has the same.
- **CL-P2:** The degraded fixture states ("Availability is unconfirmed", "We couldn't load this cycle's dates") appear in both sets. They come from the fixture, not this task.
- **CL-P3:** In the `home-paper-1440` focus capture the header is shifted about 26px down, with a paper band above it. This is a capture artifact affecting evidence quality, not the product.

## Proof gaps

- There are no 320px screenshots in the packet; 320 is covered only by automated checks.
- The material sequence is proven by computed style only. No mid-hover frame capture shows that the motion is visible.
- The Granola pp32–35 source is not in the packet, so "gels like the article" can't be checked against the reference. I judged it against the stated intent and the baseline only.
- No check covers h1 size, row height, label-in-name, or where proof sits in the order.
- Chromium/Linux only. No screen reader or physical device, as PRODUCER.md already states.

## What works (kept to avoid regressions)

- Contact is cleaner and more task-focused without the speech-bubble art.
- In the explorer, the whole panel is one link, the question-bearing contact URL works for all five topics, selection keeps button semantics, and the focus ring wraps the whole panel visibly.
- The motion is finite, plays only for fine pointers, and is static for touch and reduced motion (interaction checks).
- The production build passes type checks and source parity is clean.
- The test edits match the authorised headline and photo changes and don't weaken behaviour coverage.

## Disagreements with the producer's framing

- "Hero and service explorer form one visual sequence": what renders is two near-identical cards stacked (CL-02).
- "Work and Join reuse the same composition": they reuse a *card*. The relations (question → object → destination) exist only in the Home explorer (CL-08).
- "Marketing applies the same relations": it applies the same *frame* (rule plus paper) to an unchanged layout (CL-M1).

## Minimum repair for the one shared round

CL-01, CL-02 and CL-03 (merge or remove the hero sheet; stop the row stretch), then CL-04, CL-05, CL-06, CL-07 and CL-08, then re-export the marketing for CL-M1.

Re-capture Home, Work and Join at 1440, 390 and 320, plus a mid-hover frame. Add checks for:
- h1 at most 64px;
- topic row height at most about 110px at 1440;
- the hero accessible name containing its visible text.

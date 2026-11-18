# MECG integrated composition: round 2, final scoped confirmation (seat: claude)

design-owner: client:MECG because the packet's docs/brand files own this identity. This is a review only.
Reviewer: Claude Opus 5.5 (claude-opus-5-5). Independent. No delegates. Read-only except this file.

## Verdicts

| Surface | Verdict | Score | Round 1 |
|---|---|---|---|
| Website composition (Home, Work, Join, Contact) | **REVISE** | **6.5/10** | REVISE 5/10 |
| Marketing applications (mecg-composition-v2) | **REVISE** | **7.5/10** | REVISE 6/10 |

**Short version.**
- The shared repair dealt with every round-1 finding I raised, and the improvement is real:
  - The hero offer, real photography and early proof are back.
  - There is one linked question composition, matching the relation in the article's pp32–33.
  - The numbering and slogans are gone, and the title ceiling is restored.
  - The marketing is a genuinely new set of compositions.
- But the repair introduced three new defects you can see in the renders. Each is caused by a specific line in the diff, and none is caught by the checks:
  1. The Home h1 now reads **"consulting,from"** at every width.
  2. At **320px** the fixed-height service selectors overlap their own text.
  3. The Work step-04 drawing **breaks the four-column subgrid** that LANGUAGE.md says must stay.
- Marketing has one small rule regression: the "not a past client result" disclosure was shrunk below body size.

None of these needs a redesign; each is a few lines. But I cannot approve a hero headline with a visible typo, or a primary control whose text collides at a width the contract requires. Exhausting the one repair doesn't change that. This dissent goes back to the owner; I am not asking for another loop.

## Packet verification

- `manifest.json` SHA-256 = `8ff2b4c8b459caa4166d1a9624af62440d038b937754da66b83672c339802934` (matches the brief).
- All 298 listed files are present and every hash matches. The only files on disk that aren't listed are `manifest.json`, `BRIEF.md` and the six `evidence/reviews/*` administration files, all excluded by the brief.
- Logs I read:
  - `build-repaired.log`: Webpack production build.
  - `build-source-parity.json`: `mismatches: []`, `env_files_copied: false`.
  - `verify-confirmation.log` (19:30): 220/220. `verify-repaired-final.log` (19:29) shows the superseded engagement-footer failure, as PRODUCER.md says.
  - `interaction-checks.json`: 29/29.
  - `public-regression-repaired-complete.log` (19:31:43): 46 passed. The `public-regression-confirmation.log` failures (19:31:10) are superseded, as declared.
  - `source-checks-repaired.json`: an ESLint receipt with exit 0. It records only that one command.
- Images I inspected natively, using native-size crops for tall pages:
  - current Home, Work and Join at 1440, 390 and 320, and Contact at 1440, 390 and 320;
  - the round-1 and baseline equivalents for comparison;
  - all ten service crops (five services at 320 and 390), each enlarged 2× at 320;
  - `motion-mid-play.png`, plus all four strategy frames rasterised side by side;
  - focus proofs `home-paper-1440/390`, `join-hero-390` and `work-closing-390`;
  - native recruitment, project-question and engagement exports, their individual `-feed.png` files, the new overview and the prior-kit overview;
  - article pages 32–35.
- I confirmed the crop SVGs differ from their originals only in the root `<svg>` viewBox; the bodies are byte-identical. The 390px feed files match a downscale of the natives (the project-question file differs on 0.2% of pixels, the other two on effectively none).

## Round-1 findings: status

The "Status" column is my judgment of the current artifacts. The Gemini and Sol rows are my reading of their findings; their own seats decide.

| ID | Status | Evidence |
|---|---|---|
| CL-01 hero offer | **Resolved**, but see CL2-01 | The baseline h1 "Pro bono consulting, from Michigan." and the student-led note are restored. |
| CL-02 duplicate hero sheet / label-in-name | **Resolved** | No hero sheet. The link is named by `aria-labelledby` "Discuss this question" + the question, and described by the approach. The visible action text is in the name. |
| CL-03 rows stretched by art | **Resolved at 1440/390; regressed at 320** (CL2-02) | Rows are 96px at 1440 and 80px at 390, independent of the panel. But the fix uses a fixed `height`. |
| CL-04 numbered labels | **Resolved** | The `01 /` prefixes are gone. The kickers are now "The investigation" and "The people", with "Your question" hidden. These are words, not numbers. |
| CL-05 76px h1 | **Resolved** | The h1 is 64px at 1440 and 38px on phones, and this is tested. |
| CL-06 Join hero | **Resolved**; minor residue CL2-04 | The blue hero, real Chicago photo and caption are restored, and the status band is a distinct paper band. The chair now sits beside eligibility in "Why join MECG?". |
| CL-07 proof position | **Resolved** | "MECG at a glance" is a visible heading. Proof is at y≈721 at 1440 and ≈865 at 390, before the explorer, and this is tested. |
| CL-08 Work intro pseudo-card | **Resolved in intent; placement regresses** (CL2-03) | The intro card is gone and the art is at step 04. |
| CL-M1 marketing unchanged | **Resolved**; see M2-01 | `campaign.css` defines new geometry. The chair and map are about twice their former area, and the engagement art sits inside the 64px margin. |
| CL-O3 weak explorer CTA | **Resolved** | The filled blue action is restored. |
| GEMINI-R1-01 box repetition / inert hover | Resolved | `material-scene` now exists only on the explorer's link (grep). |
| GEMINI-R1-02 aria-label masking / footer | Resolved (name). Footer alignment: see CL2-05. | |
| GEMINI-R1-03 duplicate numbering | Resolved | |
| GEMINI-R1-04 proof / photography | Resolved | The Chicago photo is back in the people section, and the PwC photo is back in the hero. |
| GEMINI-R1-05 marketing collisions / margins / footer / gutters | Resolved | Text and object no longer overlap. The lower-left void is gone. The engagement art is at `right:64px`. The footer is 36px on all three, because `campaign.css` loads last at equal specificity. The overview has 24px white gutters. |
| SOL-W01 exhibition space | Resolved | No hero sheet, compact rows and early proof. On phones all five selectors come before the example. |
| SOL-W02 student-led qualification | Resolved | The first-screen copy says "student-led consulting group at the University of Michigan". |
| SOL-W03 Join belonging | Resolved | Real members are back in the hero. |

Proof gaps from round 1 are now covered: 320 captures, a mid-play frame, article pp32–35, and assertions for h1 size, row height, label-in-name and proof order. The new gaps are listed below.

## New required defects: website

**CL2-01 · Moderate · The Home h1 renders "consulting,from" with no space**
- Trigger: the task diff (`evidence/task.diff:25–26`) changes `Pro bono consulting, <br />from` to `Pro bono consulting,<br />from`. `public-home.css:5` and `home.css:101` set `.home-cover h1 br { display:none }`, so no visual break or space remains.
- What you see: native crops of `screens/home-1440.png`, `home-390.png` and `home-320.png` all read "Pro bono / consulting,from / Michigan." This is the single most prominent line on the site, at every width. Baseline and round 1 had the space.
- Why the checks missed it: `public-journeys.spec.ts:101` uses `/Pro bono consulting,\s*from/`, and the accessible name inserts whitespace at `<br>`. The test was loosened rather than the markup corrected.
- Correction: restore the space (`consulting, <br />from`). Assert on `innerText` or the rendered text, not on the accessible name.
- Missing proof: a recapture of the hero at 1440/390/320.

**CL2-02 · Major · At 320px the service selector text overflows into neighbouring rows**
- Trigger: `public-composition.css:12` sets `.service-selectors > button { min-height:96px; height:96px }`, and at ≤767px `height:80px`. At 320, "Operations & Management" wraps to two lines and every question wraps to two lines, giving three or four lines in an 80px box.
- What you see, in `screens/home-320.png` around y≈1900–2300 and in all five `service-*-320.png` crops (enlarged 2×):
  - "better?" prints over the 03 divider and onto "Data Analytics";
  - "next?", "us?" and "first?" cross into the next row's border;
  - "Operations &" sits on the 02 divider.
- This happens in every selection state, in the main interactive control on a width the contract names.
- Why the checks missed it:
  - `interaction.mjs:22–23` records `rows:[80,80,80,80,80]` at 320 and passes. A fixed height always satisfies `≤110`.
  - The only overflow checks (`verify.mjs:13`, `public-journeys.spec.ts:111–131`) test horizontal `scrollWidth`.
  - The ≤110px assertion helped cause the defect.
- The same fixed height probably overflows at 200% text zoom or with user text-spacing overrides (WCAG 1.4.4/1.4.12) at any width. It may also overflow at the 768–1023 desktop-grid widths, where the `.7fr` column is narrow. Neither case is captured, so I list both only as missing proof.
- Correction: use `min-height` only, with no fixed `height`. Rows stay independent of the panel because the panel is already a sibling (`grid-template-rows:auto`, `align-content:start`). If the ≤110px target matters at 1440, keep it as an assertion at 1440 only. Add a vertical check: each button's `scrollHeight <= clientHeight`, and no child rect crosses the button rect.
- Missing proof: 320 and 768 recaptures of the selectors, plus the vertical-overflow assertion.

**CL2-03 · Moderate · The Work step-04 drawing breaks the engagement subgrid**
- Trigger: `work/page.tsx` inserts `<BrandArtwork className="handoff-step-art">` as an extra child of the step-04 `<li>`, which is `sm:row-span-4 sm:grid sm:grid-rows-subgrid`. Step 04 now has five children in a four-row subgrid.
- What you see, in `screens/work-1440.png` around y≈3050–3700 against `before/work-1440.png`:

  | Element | Steps 01–03 (current) | Step 04 (current) | All four steps (baseline) |
  |---|---|---|---|
  | Title | y≈247 | y≈379 | y≈284 |
  | Body | y≈332 | y≈420 | y≈357 |
  | "You get:" line | y≈508 | y≈521 | y≈518 |

- Steps 01–03 also gain inflated gaps. LANGUAGE.md: "Existing Work engagement-step geometry retains its established grid/subgrid spacing." The art is about 110px wide and visually indented about 40px from the column edge because of the SVG's internal whitespace, so it reads as an icon dropped into one cell rather than part of the step.
- Correction (pick one):
  - put the art inside an existing row, for example in the number row beside "04";
  - give all four steps an art row and leave it empty for 01–03;
  - place the art after the step list, beside the closing "Have a decision coming up…" CTA.
- Missing proof: a 1440/1024 crop showing the four steps aligned. Also, the art is blank in `screens/work-320.png` (around y≈5800) although it shows at 390. This is probably lazy `next/image` loading during a full-page capture, not a product bug, but the 320 proof doesn't show it.

## Website: lower-severity items (not blocking alone)

- **CL2-04 · Minor · Join "Why join MECG?" cluster is cramped at 1440.** `.membership-invitation` (flex, `align-items:center`, chair 200px) sits inside the existing narrow left column.
  - The heading now wraps to two lines.
  - The eligibility line's measure shrinks to about 160px, giving four lines of 2–3 words each.
  - Because of the vertical centring, the heading no longer top-aligns with "Do work that leaves the classroom".
  - The sentence also repeats the hero copy almost verbatim.
  - Correction: `align-items:start`, and stack the chair below the text or let the text span the column. Phones look fine.
- **CL2-05 · Minor · The explorer action is centred while the rest of the composition is left-aligned.** In `home-1440.png` and `motion-mid-play.png`, the question, approach and rule align left at x≈593, the object sits right, and the button and note are centred (x≈826–1054). That gives three alignment axes in one card. Correction: align the action and note with the text column. Phones are already left-aligned.
- **CL2-06 · Minor/optional · The hero proof line looks like a link.** "30+ organizations since 2023." is 14px semibold blue, directly under the blue "For students: Join MECG →" link, but it isn't a link. It also duplicates the "30+ Organizations" stat about 60px below. Correction: set it in muted ink, or drop it now that the proof band follows directly.

## New required defect: marketing

**M2-01 · Moderate · The example disclosure was shrunk below body size**
- Trigger: `campaign.css` sets `.campaign-description p { font-size:44px }`, while `.project-question .disclosure { font-size:36px; color:#526480 }`. In the prior kit the disclosure used `--mecg-marketing-body`, the same size as the body.
- LANGUAGE.md: "Essential qualifications such as the example disclosure stay at body size."
- What you see: in `png/project-question.png` the disclosure "Example question, not a past client result." is noticeably smaller and greyer than the line above. In `project-question-feed.png` it is about 13px against a 16px body.
- This is the line that keeps the card truthful, and the repair demoted it.
- Correction: set the disclosure to the body size, with muted colour if wanted, and re-export.
- Related documentation drift (Minor): `campaign.css` uses a 100px headline and 44px body at 1080, while LANGUAGE.md still prescribes 76/40/32. COMPOSITION.md says "explicit type" but records no values. Record the campaign scale or reconcile it.

## Marketing: what now works

- **Recruitment:** eligibility copy and a much larger chair sit side by side, in separate columns with no overlap. The footer has room.
- **Project question:** this is the strongest of the three. The large map is centred under the explanation, has a clear object and question relation, and still reads at 390.
- **Engagement:** the Handoff drawing sits inside the 64px margin with clear space above the rule.
- **Overview:** the 24px white gutters separate the tiles correctly, and the separate 390px files exist.

Optional marketing preferences (not required):
- **M2-O1:** the recruitment chair floats with an empty area above it on the right and about 95px of space before the rule. Anchoring it to the rule would strengthen the "seat at the table" idea.
- **M2-O2:** on engagement, "One academic / semester." wraps at `max-width:15ch` despite free width.
- **M2-O3:** at 390, the engagement destination text is about 13px; Sol noted the same.
- **CL-O2 (carried over):** the Handoff top sheet still reads as a blue "X" at feed size.

## Optional preferences (carried over)

- **CL-O1:** the four material frames differ on 1.2–1.5% of pixels, mostly short tick marks on the right panel (rasterised strategy frames 0–3). `motion-mid-play.png` proves frame 1 is shown, but it is hard to tell from rest at normal size. The ledger keeps the style deliberately, so this stays optional.
- The new "The people" kicker directly above "The people on your team" is an echo. It isn't numbered and isn't a slogan, so it is acceptable.

## Pre-existing and unrelated (not this task)

- **P1:** on phones `public-responsive.css:29` hides `.home-example-label`, so the selected example has no "Example question · X" line at 390/320. This rule isn't in the task diff. The "A possible starting point…" note remains. Worth fixing now that the example comes after the list on phones, but it is pre-existing.
- **P2:** in the stats grid on phones, the "70+" and "30+" baselines don't line up because the label wraps. This is the same in `before/home-390.png`.
- **P3:** the degraded recruitment fixture ("Availability is unconfirmed", "We couldn't load this cycle's dates") is unchanged and intentional.
- **P4:** in focus captures the header is offset by a paper band, which is a capture artifact.

## Missing proof (beyond the items above)

- A vertical text-overflow assertion for the selectors, and 768/1024 captures of the explorer and the Work steps.
- 200% zoom or text-spacing behaviour of the fixed-height rows. This is not claimed and not tested.
- Phone scroll behaviour after tapping a lower selector: whether the changed example is visible without scrolling is not shown.
- Chromium/Linux only. No Safari/Firefox, physical device, screen reader, institutional acceptance or publication, as PRODUCER.md states.

## Article comparison (secondary)

With pp32–35 now in the packet, I'm narrowing my round-1 "art in boxes" framing. The article itself puts objects in tiles. What it adds is a strict relation: each tile's object belongs to one destination, the whole card is the link, and the object plays on hover. The repaired explorer now has that relation:
- the question, approach, object and Contact URL change together;
- the card is one link with a filled action;
- motion is finite, plays only for fine pointers, and is static for touch and reduced motion.

The Work and Join drawings are static explanatory illustrations with no fake affordance, which is consistent with the sign-in panel on p34. The result is honest and modest: Home is largely the baseline plus one well-made linked composition. Whether that is enough "gel" for the user is their judgment. I'm not making it a required finding, because the council asked for most of the baseline content to be restored.

## What would move each verdict to APPROVE

- **Website:** fix CL2-01, CL2-02 and CL2-03, and recapture Home at 1440/390/320 and Work at 1440/320. Add the vertical-overflow check and a rendered-text h1 check. CL2-04 and CL2-05 are recommended, not blocking.
- **Marketing:** fix M2-01 and re-export. I don't need a further composition review for that one property change.

No repair loop remains. These items go back to the owner as dissent, not as a request for another round.

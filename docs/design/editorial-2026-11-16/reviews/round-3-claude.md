# MECG editorial integration: round 3 (final Join confirmation), seat `claude`

Reviewer: Claude Opus 5.5 (`claude-opus-5-5`). I did the work myself, with no delegates. Read-only except for this file. This is a narrow confirmation of the one required Join finding, not a new art-direction pass.

## Verdicts

| Surface | Verdict | Score |
|---|---|---|
| Website | **APPROVE** | **8.5/10** (round 2: REVISE 8/10, with one narrow item) |
| Marketing | **Round-2 APPROVE carries** (8/10, not re-scored) | Byte parity confirmed below |

These scores are a model review. They do not establish Rahil's aesthetic acceptance, institutional approval or release authority.

## Manifest and scope

- `manifest.json` SHA256 is `7fa07fc38b634f207ecf7edb97d05b219b07610d4c8e6b45edf04d2e024e89fe`, which matches the brief. I re-hashed all 412 entries: 0 missing, 0 mismatched. The only files outside the manifest are `BRIEF.md`, `manifest.json` and the evolving `evidence/reviews/*` admin copies. That matches the stated exclusions.
- I compared this manifest with the round-2 packet's manifest:
  - `output/`, `before-marketing/`, `public/`, `authority/` and `tests/` have 0 changed, 0 new and 0 removed files.
  - `src/` has exactly one changed file, `src/app/public-editorial.css`.
  - `scripts/` has one new file, `scripts/editorial/join-ground.mjs`.
- A direct `diff` of `public-editorial.css` between round 2 and round 3 gives exactly the three lines in `evidence/join-final.diff`. They are one comment plus `[data-marketing] .identity-join, [data-marketing] .identity-join #prepare { background: var(--color-paper); }`. No other product source changed, and Contact source is unchanged.

## Findings closed

| ID | Status | Basis |
|---|---|---|
| **R2-SOL-W01** | **Resolved** | See the cascade, computed and pixel evidence below. |
| **W-R1** (my round 2) | **Resolved** | Join's root is now paper, so the 1200px paper handoff no longer sits inside white margins. `#prepare` is no longer white. A ground-continuity assertion now exists, and Join was recaptured at all five widths. |
| **GEMINI-4** | **Resolved** | The residual Join grounds are fixed. The Team part was already resolved in round 2. |

**Cascade.** `[data-marketing] .identity-join #prepare` has specificity (1,2,0). It beats the old `public-pages.css:81` rule `[data-marketing] #prepare { background: white }`, which has (1,1,0), regardless of load order. The `.identity-join` rule paints only the page root and does not reach any descendant. The blue intro (`public-editorial.css:57`) and any navy-toned section therefore keep their own backgrounds.

**Computed evidence** (`join-ground-checks.json`, 5/5 Join entries):
- At 1440, 1024, 768, 390 and 320, the main, `#prepare`, closing, closing parent and outside point all compute to `rgb(245, 248, 253)` (`#f5f8fd`), with no overflow.
- The outside point is sampled at x=5, which is outside the closing box at every width (closing left edge = 120/48/48/24/24).
- I read `join-ground.mjs`. The assertion walks up from `elementFromPoint` to the first non-transparent paint, so it measures what is actually painted rather than a declared class. The test is sound.

**Independent pixel evidence.** I made my own ImageMagick scans of `screens/join-{1440,1024,768,390,320}.png`.
- **Left edge (x=3).** Every width has the same sequence: paper header, blue hero, then paper until the blue footer. The only breaks are three 1px `#D8E1ED` rules: below the hero, below the index subnav, and above "Beyond MECG". There are 0 `#FFFFFF` pixels in the column at any width.
- **Right edge** (x=w−4, at 1440/390/320): the sequence is identical.
- **Closing crops.**
  - `join-closing-*.png` has only `#F5F8FD` in both 20px gutters at every width.
  - At 390, the last row of the crop is footer blue, which is a `ceil` rounding of the crop height and not a page defect.
  - The handoff's inset top rule is now the only mark at content width, which is the intended reading.

**Visual check.** I viewed the full pages at 1440/1024/768 and the lower halves at native 390/320. Paper runs continuously through:
- the cycle-status band;
- the index;
- Why join, the responsibilities block, evaluation, and the photo with "What we look for";
- "A little preparation helps.";
- the placements strip and the FAQ;
- the "Meet the people you'll learn with." closing, straight into the blue footer.

The blue hero is unchanged. I see no white band and no boxed inset. The fixture runs with an invalid provider, so the navy conditional recruitment form does not render and I cannot see it. Its source and selectors are untouched, and the new root rule cannot override a section's own background.

## Contact proof gap (nonblocking): now covered

`screens/contact-prefilled-focus-{1440,390,320}.png` show both of these in one frame:
- the prefilled blue question card ("Your question · Strategy / Where should we grow next?");
- the focused Name field with its blue ring, alongside the prefilled Subject and Message.

The question card sits fully below the header, and the ring sits inside the white sheet with clear inset at 320. The 6 matching assertions pass: `:focus-visible`, a 2px `rgb(37, 79, 159)` outline, the field ±6px inside the panel, and the question inside the viewport below the header.

## Receipts I checked

- `build-join-final.log`: Webpack compiled successfully and TypeScript finished. The `ci.invalid` ENOTFOUND messages are the disclosed invalid-provider fixture.
- `build-source-parity.json`: 0 mismatches.
- `source-checks-join.json`: ESLint passes on `join-ground.mjs` (exit 0).
- `join-ground-checks.json`: 11/11 pass.
- `public-regression-join.log`: 46 passed.
- The earlier 248/40/45/29 suites are, as the brief says, recorded relationships from round 2, not reruns. I agree that a CSS-only, Join-scoped background change does not invalidate them. I did not rerun anything myself.

## Marketing

`output/` and `before-marketing/` are byte-identical to the round-2 manifest (0 changed, new or removed). My round-2 marketing **APPROVE, 8/10** therefore carries unchanged. I did not reassess it and give no new score.

## Kept separate (pre-existing or optional, not blocking)

- The Work and Join subnav starts at x=24 against x=40/48 content at 768/1024. It is still visible in `join-1024.png`, it was pre-existing in round 2, and it was not touched.
- The light weight of "Your part in the work." is a pre-existing choice that Gemini noted.
- The cycle-status band and index used to inherit white and are now paper. This follows from the fix and reads consistently. I raise no objection.

## Not verified

A live browser run by me, a real device, cross-engine rendering, a screen reader, 200% zoom, live email delivery, the conditional recruitment form (not rendered under the fixture), photo rights, and institutional or Rahil aesthetic acceptance. All evidence comes from the producer's local headless Chromium on Linux, with intercepted Contact POSTs.

Process note: a local design-guard hook flagged the frozen client file `public-editorial.css` when I read it. Per the brief, I made no source edits. This file is the only one I wrote.

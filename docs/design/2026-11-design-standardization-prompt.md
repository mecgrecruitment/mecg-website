# Hill climb prompt: standardize the public site's design and make it look better

Paste everything below the line into a new session, started in `~/scratch/mecg-website/integration` (branch `design/public-site-uplift`, head `ebdadc9` or later).

---

Run a council hill climb on the MECG public website to standardize its design system and lift every UI grouping (listed in step 4) to 10/10 from all three reviewers. The job has two halves, and both count:

- **Consistent:** one way to do each thing. That means one type scale, one colour set, one spacing rhythm, and one version of each UI element, used the same way on every page and checked against best practice for the web and for iPhone Safari (Apple HIG where it applies to a website).
- **Better looking:** each page should look like the work of a top design studio, not a tidy template. That means confident type contrast, a clear focal point on every screen, deliberate composition, generous and purposeful white space, strong photo treatment, and polished details. A page that is consistent but plain is not a 10.

## Scope

- In scope: the public marketing pages in `src/app/(marketing)/**` (`/home`, `/work`, `/work/[slug]`, `/team`, `/join`, `/contact`), the front-door screens (404, login, access denied), and the shared components they use (`src/components/*`, `globals.css`, `home.css`, `work/work.css`, `team/team.css`).
- Out of scope: private workspace routes (`/admin`, `/member`, `/apply`, `/applicant`). Do not change a shared token in a way that changes a workspace screen. If a fix needs that, list it for the owner and leave it.
- Keep the identity: blue `#254f9f`, orange `#fe904d` / ink `#a83e0b`, cool paper `#f5f8fd`, Archivo for display, the system stack for body text.
  - **Within the identity, everything visual is open to improvement:** sizes, weights, widths and Archivo's variable axes, composition and grids, section order and rhythm, crops and photo treatment, the depth and light of the lit card, tints and neighbouring blues derived from the palette, borders, shadows, and the detail of every element.
  - **Owner proposals:** replacing a brand colour or typeface, or adding a new typeface, is a proposal for the owner. Show it as a rendered before-and-after comparison, and do not make it as an edit.

## Read first

1. `AGENTS.md`, then the relevant guides in `node_modules/next/dist/docs/` (this Next.js differs from training data).
2. `docs/DESIGN.md` §0 (tokens and current rules: they win over older sections), `docs/PRODUCT.md` (no invented facts).
3. `scripts/design-tokens.mjs` (what `npm run lint` already enforces).
4. The `art-director` skill, used for each page's visual direction, and the `design-system-workflow` companion, used for the system.
5. `~/scratch/mecg-website/council/LEDGER.md` (findings already decided in rounds 1 and 2; do not re-open rejected items without new evidence).

## Step 1: audit (before any edit)

Measure, don't guess. Write `~/scratch/mecg-website/standardize/AUDIT.md` with counts from the source **and** from rendered pages (computed styles via Playwright at 390px and 1440px):

- **Type:** every distinct font-size, line-height, weight, letter-spacing and word-spacing in use, per family. Flag raw pixel sizes (`text-[28px]`, `text-[2.5rem]`, `clamp(...)` one-offs) and headings at the same level that render at different sizes on different pages.
- **Colour:** every distinct text, background, border and shadow colour, including opacity variants (`/70`, `/90`). Flag contrast below 4.5:1 (body) or 3:1 (large text, UI edges).
- **Spacing:** every distinct padding, margin and gap, and section top/bottom spacing per page. Flag values off the 4px rhythm and sections that use different spacing for the same role.
- **Radius, elevation, borders:** distinct values and where each is used.
- **Elements:** an inventory of every variant of each UI element, with file and line: primary/secondary buttons, text links, arrows, kickers/section labels, headings (h1/h2/h3), page intros, cards (`public-lit`, project cards, tiles), lists and rule lines, FAQ disclosures, form fields, errors and hints, the header and phone menu, the footer, the page hand-off. Two things that do the same job but look or behave differently count as two variants.
- **Touch and gestures:** tap targets under 44×44pt, missing pressed states, hover-only feedback, anything that blocks pinch-zoom, scroll or Safari's back swipe, `100vh` instead of `dvh`, fixed elements that fight the toolbar.

- **Visual quality:** screenshot every page at 390px and 1440px and write an honest critique of each first screen and each section. Cover what draws the eye first, whether the hierarchy reads in three seconds, where it looks generic or template-like, where it feels crowded or empty, how weak the photos and crops are, and where the details are unfinished.

Report the headline numbers (for example "23 font sizes, 11 heading treatments, 4 button variants"). These are the before baseline.

## Step 2: the standard

Propose the target system as a short spec in the same folder (`STANDARD.md`):

- A named type scale (display, h1, h2, h3, lead, body, small, label) with rem sizes, fluid ranges where needed, line-heights and tracking. Every heading of the same role uses the same step on every page.
- The colour roles for public pages (ink, muted, on-dark, rule, tint, lit, action), mapped to existing tokens. No new colour unless a role has none.
- A spacing scale and fixed section rhythm (section padding per breakpoint, heading-to-body gap, block gaps).
- One spec per element from the inventory: anatomy, sizes, states (rest, hover on pointer devices only, pressed, focus-visible, disabled, error, loading where relevant), Reduce Motion behaviour, and the component that owns it. Where two variants exist, pick one and say why.

Then put the spec to the council (Claude, GPT Sol, Gemini) before building. Adopt points that two of three agree on or that come with evidence; record every point and its decision in `LEDGER.md`.

## Step 2b: visual direction

Use `art-director` to set each page's direction before building.

- **Home first screen:** explore up to three directions, all inside the identity. Render each at 390px and 1440px and put them to the council. The winner sets the bar for the other pages.
- **Every other page:** name one committed composition idea, one focal point per screen, and the single moment that makes it memorable.
- **Record:** write the chosen direction into `STANDARD.md`, so the look is a rule and not a matter of taste each round.

## Step 3: build

- Make each standard a shared token, class or component, then replace every one-off with it. Prefer deleting variants over adding options.
- Extend `scripts/design-tokens.mjs` so the lint fails on drift the standard rules out (raw type sizes, off-scale spacing, ad-hoc arrows or buttons), within public files only.
- Update `docs/DESIGN.md` §0 with one dated current rule that states the standard and what it supersedes.
- Small commits, one concern each. Do not push, deploy, open a PR or apply migrations.

## Step 4: hill climb

### UI groupings

Grade these groupings, each as a whole across every page where it appears:

1. **Typography:** the type scale, headings h1–h3, body, lead, small text, labels and kickers, line length and wrapping.
2. **Colour:** colour roles, contrast, the lit card, tints, rules and dark sections.
3. **Spacing and layout:** section rhythm, grids, alignment, gaps, and the breakpoints from 390px to 1440px.
4. **Navigation:** the header, its condensed state, the current-page marker, the phone menu, the footer and the page hand-off.
5. **Buttons and links:** primary and secondary buttons, text links, arrows, and their pressed, hover, focus and disabled states.
6. **Cards and lists:** the lit question card, project cards, the logo wall, question rows, engagement steps and portraits.
7. **Disclosures and interactive selectors:** FAQ disclosures, the home question explorer and the process step selector.
8. **Forms:** fields, labels, hints, the Required marker, inline errors, the submit, and the success and failure messages.
9. **Imagery:** photo crops, the poster words, captions and alt text.
10. **Motion:** entrances, reveals, page transitions, the question-card morph, scroll moments and Reduce Motion.
11. **Touch and gestures on iPhone:** tap targets, pressed feedback, scrolling, pinch-zoom, Safari's back swipe, the toolbar and `dvh`, and keeping the keyboard from covering fields.
12. **Accessibility:** VoiceOver names and order, focus order and visibility, live regions, 200% text size and Windows High Contrast.
13. **Visual quality, per page:** score `/home`, `/work`, a case study, `/team`, `/join`, `/contact` and the 404 separately, at both widths. Judge whether the page is beautiful and memorable, has a clear focal point and hierarchy, has a deliberate composition, and is polished in its details. Judge it against the best studio and product sites, not against the site's own earlier version. Each page counts as its own grouping in the stop rule.

### Each round

1. Capture every in-scope page at 390px (iPhone 15 emulation, touch) and 1440px, with and without Reduce Motion, plus at 200% root text size, and the key states (menu open, explorer row chosen, FAQ open, form errors).
2. Ask each council member to score **each grouping, with grouping 13 scored once per page** from 1 to 10 against the standard and best practice for the web and iPhone Safari. A score below 10 must list each defect that holds the grouping back. Each defect needs the page, the element, the viewport or state, and how to reproduce it. A score below 10 that names no reproducible defect counts as 10. For visual quality, a defect is a specific, visible problem shown in a named screenshot. One example: "on /team at 390px, the first screen has no focal point: the portraits, poster word and headline are the same visual weight". "Could be more premium" is not a defect.
3. Verify each claimed defect yourself with a measurement or screenshot before fixing it. Record in `LEDGER.md` the decision on every defect: fixed, did not reproduce, or conflicts with a rule in `DESIGN.md` or `PRODUCT.md`. A defect that does not reproduce, or that would break a rule, no longer counts against its grouping.
4. Fix, re-run the checks, re-capture, and start the next round with a scorecard: each grouping's score from each reviewer, compared with the last round.

### When to stop

Stop only when **every grouping gets 10 from all three reviewers** in the same round. There is no round limit. Keep going until that happens.

- **Seat failure:** if a council seat fails on quota or an error, retry it. If it still fails, use the closest available model from the same provider and name it in the scorecard. A replacement seat's 10 counts only if the other two found no reproduced defect in that grouping.
- **Owner decisions:** if a grouping is held below 10 only by defects that need an owner decision, list them in "Owner decisions" and keep climbing the other groupings. Examples are a change to the identity, a token change that affects the workspace, or missing content. Report back with those decisions, and resume once the owner answers.

## Checks on the final commit

- `npm run lint`, `npm test`, `npx tsc --noEmit`, a production build. Heavy work goes through `/usr/bin/python3 /home/rahil/.t3/projects/main/scripts/workload_budget.py run --project mecg-website -- <cmd>`.
- The browser e2e suite, including `tests/e2e/public-motion.spec.ts`. Fix the known stale test ("students can find preparation materials" looks for a heading that no longer exists).
- The after numbers from step 1, next to the before numbers.

## Report back

- Before and after counts (font sizes, colours, spacing values, variants per element).
- The scorecard from every round: each grouping's score from each reviewer, and what each round fixed.
- Before-and-after screenshots of every page's first screen at both widths, and of the five most changed elements.
- What could not be verified (real iPhone Safari, VoiceOver, states that need the database).
- Owner decisions you need: identity proposals, workspace-affecting token changes, missing content.

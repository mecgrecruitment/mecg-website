# Independent Council Review — Round 1 (Seat: Gemini)

- **Seat**: `gemini` (`gemini-4-argon`)
- **Packet Root**: `/home/rahil/.t3/projects/main/data/mecg-composition-review-20261116-r1`
- **Manifest Verification**: Verified `manifest.json` SHA256 `4198566873cc57f1d7c5de1e4c5d75f03faac68d98223820168deffaf6f8207a` across all `241` listed files (`0` mismatches).
- **Native Visual Inspection Completed**:
  - Website current renders (`evidence/screens/`): `home-1440.png`, `home-390.png`, `work-1440.png`, `work-390.png`, `join-1440.png`, `join-390.png`, `contact-1440.png`, `contact-390.png`, `contact-error-390-viewport.png`, `contact-success-390-viewport.png`, `team-1440.png` (plus 1:1 native section crops for tall pages).
  - Website baseline renders (`evidence/before/`): `home-1440.png`, `home-390.png`, `work-1440.png`, `work-390.png`, `join-1440.png`, `join-390.png`, `contact-1440.png`, `contact-390.png`.
  - Focus & specimen renders (`evidence/focus/`, `evidence/marketing/`): `home-paper-1440.png`, `home-paper-390.png`, `join-hero-1440.png`, `join-hero-390.png`, `contact-input-1440.png`, `contact-input-390.png`, `footer-1440.png`, `footer-390.png`, `home-conveyor-1440.png`, `home-conveyor-390.png`, `work-closing-1440.png`, `work-closing-390.png`, `specimen-1440.png`, `specimen-390.png`.
  - Marketing v2 (`output/mecg-composition-v2/`) vs. prior kit (`before-marketing/`): `marketing-overview.png`, `png/recruitment.png`, `png/project-question.png`, `png/engagement.png`.

---

## Verdicts & Scores

| Scope | Verdict | Score | Summary |
| :--- | :--- | :--- | :--- |
| **Website Composition** | **REVISE** | **5.8 / 10** | The revision still places medium-sized isometric SVGs inside formulaic bordered boxes (`.hero-working-sheet`, `.intro-working-sheet`) with large internal dead space, introduces conflicting `01` numbering on Home against `LANGUAGE.md`, breaks screen-reader link naming on the full-card service explorer via a static `aria-label`, and demotes real member/client proof below two screenfuls of abstract illustrations. |
| **Marketing Applications** | **REVISE** | **5.0 / 10** | `output/mecg-composition-v2` is nearly identical to `before-marketing` (only adding an `8px` top blue border, `-0.045em` headline tracking, a CTA label tweak on `recruitment.html`, and a `36px` footer font rule that fails on `engagement.html` due to CSS specificity). The illustrations remain small corner-dropped clip-art with copy collision on `recruitment.png`, a large lower-left void on `project-question.png`, a `12px` right-edge breach on `engagement.png`, and fused tiles in `marketing-overview.png`. |

---

## Executive Assessment Against the User's Rejection

The user rejected the prior pass because **"assets exist but their use on the site is poor; wants everything to gel like the supplied Granola article."**

1. **Is this still art placed in boxes?**
   **Yes.** Rather than integrating the objects into a cohesive typographic and spatial field, the revision wraps the same 800×680 SVGs inside a repeated three-part container formula: a `3px` blue top border, a `14px` top-left label, a centered SVG floating in a tall box, and a `1px` ruled bottom caption bar (`.hero-working-sheet` on Home; `.intro-working-sheet` on Work and Join). On `home-1440.png`, because `.hero-working-sheet` stretches across `grid-row: 1/3` with `justify-content: space-between` and `brief.svg` has generous internal SVG padding, the clipboard floats as an isolated island in a tall pale-blue rectangle with wide vertical voids above and below it. On `work-1440.png` and `join-1440.png`, `.intro-working-sheet` sits as a stark white box inside the paper hero band, visually mimicking Home's clickable hero card even though it is a non-interactive `<div>`.
2. **Does repetition/whitespace help or hurt?**
   **It hurts in the hero/intro zones.** Stamping the exact same top-rule + micro-label + centered-SVG + bottom-rule box across Home Hero, Home Service Explorer, Work Intro, and Join Intro feels mechanical rather than editorial. On Home at `1440px`, the user sees two large bordered working-sheet boxes stacked on the right side of the first two sections (`brief.svg` right above `strategy.svg`), while the left side of the Service Explorer has ~260px of empty whitespace beneath the 5th topic button.
3. **Is the public offer understandable?**
   **It is less immediately credible than baseline.** Baseline Home opened with a direct proposition (`Pro bono consulting, from Michigan.`), a real photo of 16 MECG students at PwC Chicago, and immediate factual proof (`70+ Members`, `30+ Organizations`, `General Motors`, `Koops Automation`, etc.). The revision replaces the headline with an abstract slogan (`Your next question. Our working brief.`), replaces the hero photo with an abstract clipboard box, deletes the candid Chicago River community photo (`chicago-community-2026.jpeg`) from Home, and pushes the stats and client logos ~2,200px down the page (below both the Service Explorer and the 4-step Process/FAQ section).

---

## Required Defects

### `GEMINI-R1-01` — Formulaic "Working-Sheet" Box Repetition & False Interactive Affordance on Work/Join Intros
- **Severity**: High (Website Composition)
- **Files / Observable Triggers**:
  - `src/app/public-composition.css:5-11` (`.hero-working-sheet`, `.working-object`)
  - `src/app/public-composition.css:30-43` (`.intro-working-sheet`, `.material-scene:is(:hover,:focus-within)`)
  - `src/app/(marketing)/home/page.tsx:40-44`
  - `src/app/(marketing)/work/page.tsx:47`
  - `src/app/(marketing)/join/page.tsx:59`
  - Rendered evidence: `evidence/screens/home-1440.png`, `evidence/screens/work-1440.png`, `evidence/screens/join-1440.png`, `evidence/screens/home-390.png`, `evidence/screens/work-390.png`, `evidence/screens/join-390.png`
- **Problem**:
  1. **Still art in a box**: `.hero-working-sheet` (`home-1440.png`) stretches across `grid-row: 1/3` (`justify-content: space-between`) with `brief.svg` inside an `800/680` container, leaving large empty vertical bands between the `14px` top label (`01 / Start with a question`), the clipboard illustration, and the bottom rule (`A question worth working on. →`).
  2. **White-box-in-paper-band on Work and Join**: On `/work` and `/join`, `PageIntro` already renders a full-width paper surface (`bg-public-ground`), so `.intro-working-sheet` (`background: white; padding: 24px; border-top: 3px solid var(--color-mecg-blue)`) appears as a boxed white card pasted into the right column rather than an integrated illustration.
  3. **False interactive affordance & unreachable keyboard state**: On `/home`, `.hero-working-sheet` is an `<a>` link with `.sheet-label`, `<WorkingObject />`, and `.sheet-foot`. On `/work` and `/join`, `.intro-working-sheet` uses the exact same visual anatomy (even rendering `Research → recommendation` in `.sheet-foot` on `/work`) and attaches `.material-scene`, which triggers the 4-frame hover animation and `.sheet-foot svg` translation on mouse hover—even though `.intro-working-sheet` is a non-interactive `<div>` with no destination and no focusable element (so keyboard users can never trigger `:focus-within` on Work or Join, contradicting `COMPOSITION.md:7`).
- **Correction**:
  - Stop wrapping every page intro object in a pseudo-card with a top micro-label and bottom ruled footer bar. Reserve the interactive ruled-footer sheet pattern for actual interactive links (such as the Service Explorer card).
  - On `/work` and `/join` (if an illustration is kept rather than documentary photography), let the object sit directly on the intro surface or pair with real factual metadata without a fake card header/footer, and remove `.material-scene` hover animation from non-interactive `<div>` containers (or make them genuine links if an interactive handoff is intended).

---

### `GEMINI-R1-02` — Full-Card Link `aria-label` Masks Service Question Content & Unbalanced Action Footer
- **Severity**: High (Website Accessibility, Interaction & Composition)
- **Files / Observable Triggers**:
  - `src/components/home-project-explorer.tsx:29-42`
  - `src/app/public-composition.css:17-26`
  - Rendered evidence: `evidence/focus/home-paper-1440.png`, `evidence/focus/home-paper-390.png`, `evidence/screens/home-1440.png`
- **Problem**:
  1. **Accessible name regression**: `src/components/home-project-explorer.tsx:29` wraps the entire right-hand service card in:
     ```tsx
     <Link className="question-composition material-scene" aria-label="Discuss this question" href={`/contact?subject=...`}>
     ```
     Per the W3C Accessible Name and Description Computation specification, setting `aria-label="Discuss this question"` on the `<a>` element completely overrides its descendant text (`Example question · Strategy`, `<h3>Where should we grow next?</h3>`, `<p>Explore customers, competitors...</p>`, and `A possible starting point...`). A keyboard/screen-reader user tabbing from the topic buttons to the link hears only `"Discuss this question, link"`, losing the question and approach inside the link, and every service tab produces the exact same generic link accessible name.
  2. **Weakened CTA & lopsided footer layout**: In `before/home-1440.png`, `Discuss this question →` was a high-contrast primary-style blue button (`background: var(--color-mecg-blue); color: white; padding: 12px 24px`). In `public-composition.css:22-24`, `.button-light` was stripped to unpadded blue text (`background: transparent; padding: 0`) inside `.home-question-actions { display: flex; gap: 12px; }`. At `1440px` (`evidence/focus/home-paper-1440.png`), `Discuss this question →` sits on the left, `A possible starting point. We'll define the scope together.` wraps into a narrow two-line block in the middle-left, and the right third of the footer bar is empty—clashing with the `justify-content: space-between` layout used in `.sheet-foot` right above it.
  3. **Negative-margin object crowding**: `.home-question .working-object { width: 82%; justify-self: end; margin-block: -24px -16px; }` (`public-composition.css:21`) pulls the 800×680 SVG box into the paragraph above and footer rule below; only the internal whitespace of the SVG prevents visible stroke collision.
- **Correction**:
  - Remove `aria-label="Discuss this question"` from `<Link className="question-composition">` (or use `aria-labelledby={`${headingId} ${ctaId}`}`) so the link's accessible name includes the selected question and CTA (`"Where should we grow next? — Discuss this question"`).
  - Align `.home-question-actions` across the full width (`justify-content: space-between; align-items: center`) or restore a clear button/pill affordance for `Discuss this question →` so the primary action and the scope note are visually balanced.

---

### `GEMINI-R1-03` — Conflicting & Duplicate Section Numbering (`01` → `01` → `01`) Violates `LANGUAGE.md`
- **Severity**: Medium-High (Website Hierarchy & Spec Compliance)
- **Files / Observable Triggers**:
  - `docs/brand/LANGUAGE.md:37`: *"Existing section labels remain meaningful route context; don't add numbered labels or more introductory slogans."*
  - `src/app/(marketing)/home/page.tsx:41, 49, 57, 74`
  - `src/app/public-composition.css:13`
  - Rendered evidence: `evidence/screens/home-1440.png`, `evidence/screens/home-390.png`
- **Problem**:
  - Against `LANGUAGE.md:37`, the diff introduces numbered kickers (`01 / Start with a question`, `01 / Your question`, `02 / The investigation`, `03 / The people`) that collide with existing numbered lists inside those very sections:
    - Hero sheet label: `01 / Start with a question`
    - Next section kicker immediately below: `01 / YOUR QUESTION`
    - First service selector button immediately below that: `01 Strategy`
    - Next section kicker (`How a project works`): `02 / THE INVESTIGATION`, right next to process step `01 Explore fit`
  - On `home-390.png`, a mobile user sees `01 / Start with a question`, `01 / YOUR QUESTION`, and `01 Strategy` stacked within ~250px of vertical scroll.
- **Correction**:
  - Remove the `01 /`, `02 /`, `03 /` prefixes from `.sheet-label` and `.home-kicker` on Home (restoring clean semantic labels per `LANGUAGE.md:37` such as `Where we can help`, `The engagement`, `Our chapter`), leaving the `01–05` and `01–04` numbering exclusively to the interactive service and process step lists.

---

### `GEMINI-R1-04` — Loss of Above-the-Fold Credibility Proof & Removal of Documentary Community Photography
- **Severity**: Medium-High (Website Story, Hierarchy & Identity Preservation)
- **Files / Observable Triggers**:
  - `src/app/(marketing)/home/page.tsx:33-92`
  - `src/app/(marketing)/join/page.tsx:59`
  - `docs/brand/CURRENT-IDENTITY.md:7` (*"clear factual headings, real member photographs, readable typography"*)
  - Rendered evidence: `evidence/before/home-1440.png` vs. `evidence/screens/home-1440.png`; `evidence/before/join-1440.png` vs. `evidence/screens/join-1440.png`
- **Problem**:
  - **Concrete baseline comparison (Home)**: Baseline `before/home-1440.png` stated what MECG is in the `<h1>` (`Pro bono consulting, from Michigan.`), showed 16 real students at PwC in the hero, and immediately substantiated the offer with `70+ Members`, `30+ Organizations`, `2023 Founded`, `All Majors`, and 6 real client logos (`General Motors`, `Glo Skin Spa`, `Koops Automation`, etc.) at `y = 640px`. In `screens/home-1440.png`, the `<h1>` is replaced with an abstract tagline (`Your next question. Our working brief.`), the hero photo is replaced by `brief.svg`, and the factual stats/client logos are buried below both the Service Explorer and the Process/FAQ section (`y ≈ 2,450px` at `1440px`; `y ≈ 3,500px` at `390px`).
  - **Loss of `chicago-community-2026.jpeg` on Home**: Moving `members-professional.jpeg` (the formal corporate PwC lobby lineup) into `.home-community` displaced `chicago-community-2026.jpeg` ("The chapter in Chicago"), which was removed from Home altogether—even though `.home-community` copy specifically talks about *"time together around Ann Arbor"* and chapter life.
  - **Concrete baseline comparison (Join)**: Baseline `before/join-1440.png` greeted prospective student applicants with a warm, real group photo (`chicago-community-2026.jpeg`, *"A chapter to learn with, on and off campus."*). `screens/join-1440.png` replaces those real students with a cold isometric drawing of an empty chair (`join.svg`) in a white box.
- **Correction**:
  - Keep factual credibility (`70+ Members`, `30+ Organizations`, client logos) high on Home (immediately after the hero or integrated with the opening sequence) so prospective clients see real proof before scrolling through two interactive widgets.
  - Restore real documentary photography to the Join hero (or pair the Join intro with real members rather than an empty chair box) and preserve `chicago-community-2026.jpeg` for the community section.

---

### `GEMINI-R1-05` — Marketing Applications (`mecg-composition-v2`) Fail to Fix Corner-Clip-Art Placement, Collisions, and Specificity
- **Severity**: High (Marketing Applications)
- **Files / Observable Triggers**:
  - `output/mecg-composition-v2/language.css:6, 26-28`
  - `output/mecg-composition-v2/recruitment.html`, `project-question.html`, `engagement.html`
  - `scripts/composition/render.mjs:11-12`
  - Rendered evidence: `output/mecg-composition-v2/marketing-overview.png`, `output/mecg-composition-v2/png/recruitment.png`, `output/mecg-composition-v2/png/project-question.png`, `output/mecg-composition-v2/png/engagement.png` vs. `before-marketing/`
- **Problem**:
  1. **Minimal diff from `before-marketing`**: Comparing `before-marketing` and `output/mecg-composition-v2` shows that zero object coordinates, sizes, or layout grids were updated. The only CSS changes were adding `border-top: 8px solid var(--mecg-color-blue)` to `.marketing-artboard`, changing `.marketing-copy h1` letter-spacing/weight, and adding `.marketing-artboard footer strong, .marketing-artboard footer span { font-size: 36px }`.
  2. **Horizontal copy/illustration overlap in `recruitment.png` (`1080×1080`)**: `.marketing-copy > p` (`max-width: 28ch` at `40px`) extends horizontally to `x ≈ 620px` on line 3 (`"previous consulting experience"`), while `.marketing-object` (`width: 470px; right: 48px; bottom: 180px`) spans `x = 562px..1032px` and `y = 500px..900px`. The text block and the chair's bounding region crowd the center while leaving a large empty pocket above the chair on the right and below `"required."` on the left.
  3. **Unbalanced quadrant void in `project-question.png` (`1080×1350`)**: All text is stacked in the upper-left, while `strategy.svg` (`width: 620px; right: 48px; bottom: 156px`) sits in the lower-right, leaving a ~340×380px empty hole in the lower-left quadrant above the footer rule.
  4. **Right-margin violation & CSS specificity bug in `engagement.png` (`1200×630`)**:
     - `.engagement .marketing-object` sets `right: 12px` (`language.css:6`), breaking the `64px` horizontal safe margin used by the header, copy, and footer rule.
     - Line 28 adds `.marketing-artboard footer strong, .marketing-artboard footer span { font-size: 36px }` (specificity `0,1,2`), which fails to override `.engagement footer strong, .engagement footer span { font-size: 32px }` on line 6 (specificity `0,2,1`). Thus `engagement.png` still renders a `32px` footer while the other two cards render `36px`.
  5. **Tile bleeding in `marketing-overview.png`**: `scripts/composition/render.mjs:11-12` composites the three `390px`-wide cards at `left: i * 390` (`0px` gap) onto a `#f5f8fd` background identical to `.marketing-artboard`'s `#f5f8fd` background. In `output/mecg-composition-v2/marketing-overview.png`, the three cards merge into a single seamless `1170×488` sheet with one continuous `8px` blue top bar, and the shorter `recruitment` (`390×390`) and `engagement` (`390×205`) cards appear to have huge blank `#f5f8fd` bottoms.
- **Correction**:
  - Give each marketing format a true two-zone or editorial working-sheet composition where the object has deliberate structural scale and clear separation from the copy column (no `x`-overlap in `recruitment.png`, no lower-left void in `project-question.png`, and `right: 64px` alignment in `engagement.png`).
  - Fix the footer font-size specificity in `output/mecg-composition-v2/language.css` so `.engagement` matches the intended scale.
  - Add a contrasting background or visible gap/border between tiles in `scripts/composition/render.mjs` when generating `marketing-overview.png`.

---

## Optional Preferences

### `GEMINI-R1-OPT-01` — Mobile Service Explorer Double Blue/Orange Border Step (`<=767px`)
- **Files / Observable Triggers**: `src/app/public-responsive.css:26`, `src/app/public-composition.css:16-17`, `evidence/screens/home-390.png`, `evidence/focus/home-paper-390.png`
- **Observation**: On mobile (`390px`), the active topic button (`01 Strategy`) has `border-left: 3px solid var(--color-mecg-orange)`, and the expanded panel directly beneath it (`.home-question.public-lit`) has both `border-top: 3px solid var(--color-mecg-blue)` (`public-composition.css:17`) and an inherited `border-left: 2px solid var(--color-mecg-blue)` (`public-responsive.css:26`). Removing the inherited `border-left` on `.home-question.public-lit` at `max-width: 767px` (or matching the left accent) would make the mobile accordion cleaner.

### `GEMINI-R1-OPT-02` — Unselected Topic Selector Arrow Direction (`↗`) and Column Height Mismatch
- **Files / Observable Triggers**: `src/components/home-project-explorer.tsx:22`, `src/app/public-home.css:28-29`, `evidence/screens/home-1440.png`
- **Observation**: Unselected topic buttons render `↗` (which conventionally denotes an external link) and rotate `45deg` to `→` when selected. Using `→` consistently (or a subtle horizontal shift on selection) and aligning the 5-row topic list height with the right-hand `.question-composition` panel would improve desktop visual balance.

---

## Unrelated Pre-Existing Items

### `GEMINI-R1-PRE-01` — Duplicate `.contact-layout` Grid Rule & Address Block Vertical Gap
- **Files / Observable Triggers**: `src/app/public-pages.css:85, 90`, `evidence/screens/contact-1440.png`
- **Observation**: `public-pages.css` declares `.contact-layout` twice (lines 85 and 90) and places `.contact-address` in `grid-row: 3` below `.contact-form-panel` (`grid-row: 1/3`), creating a noticeable vertical gap below the `Send message` button on desktop. Removing `<BrandArtwork name="contact" />` in this task actually improved the left column spacing compared to `evidence/before/contact-1440.png`.

### `GEMINI-R1-PRE-02` — Unconfirmed Recruitment Availability Banner in Local Build Fixtures
- **Files / Observable Triggers**: `src/app/(marketing)/join/page.tsx:61, 66-74`, `evidence/screens/join-1440.png`
- **Observation**: Because the local build intentionally runs without live Supabase credentials, Join renders the degraded status (`Availability is unconfirmed`). This is expected fixture behavior documented in `PRODUCER.md`.

---

## Missing Proof & Verification Gaps

1. **Unverified `.question-composition` and `.intro-working-sheet` motion/focus in `scripts/composition/interaction.mjs`**:
   - `scripts/composition/interaction.mjs:5-10` only tests hover and focus animation on `.hero-working-sheet` on `/home`. It never tests hover/focus animation on `.question-composition` (Service Explorer card), nor does it inspect `.intro-working-sheet` on `/work` or `/join` (which would have caught that `.intro-working-sheet` is a non-focusable `<div>` where `:focus-within` never triggers).
2. **Accessible name quality check on `.question-composition`**:
   - `scripts/composition/interaction.mjs:14` checks `region.getByRole('link', { name: 'Discuss this question' })`, which passed *only* because `aria-label="Discuss this question"` overwrote the entire card's accessible text (`GEMINI-R1-02`).
3. **Documented environment limits (acknowledged, non-blocking)**:
   - Chromium/Linux headless captures and intercepted `/api/contact` responses only; no physical device, Safari/WebKit, Firefox, assistive-technology screen-reader run, or conditional interest-form fixture rerun in this task.

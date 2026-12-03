# Independent Council Review — Round 1 (Gemini)

- **Reviewer:** Gemini (`gemini-4-argon`, high reasoning/effort)
- **Packet Root:** `/home/rahil/.t3/projects/main/data/mecg-language-review-20261116-r1`
- **Verified Manifest:** `manifest.json` SHA256 `d131412b3e86c9b559f9099e6e6f48ccf351aaf3e8ea17846da894882a36e75f` (197 files verified)
- **Scope:** Shared website and marketing design language (`src/design/mecg-language.json`, generated CSS, ordered `public-*.css` split, `BrandArtwork`, `PublicArrow`, Contact/Home/Work updates, `ResourcesPage` build-type boundary fix, and `output/mecg-design-language-v1/` specimen + marketing templates/exports) reviewed against `baseline-source` and `evidence/task-baseline.diff`.

---

## Verdicts & Score

- **Score:** **8.2 / 10**
- **(a) Local Implemented Public UI Language Verdict:** **REVISE**
- **(b) Local Marketing Kit Verdict:** **APPROVE** *(with optional non-blocking refinements GEM-04 and GEM-05)*

### Executive Summary
The shared design language architecture is well-engineered, restrained, and faithful to the working-chapter MECG identity. Splitting the monolithic public stylesheet into ordered responsibility modules (`studio-craft.css`, `public-home.css`, `public-pages.css`, `public-responsive.css`, `public-language.css`) while driving shared tokens from a single canonical JSON (`src/design/mecg-language.json`) with `--check` drift enforcement is clean and maintainable. Visual inspection of the 1440px and 390px renders across Home, Work, Contact, Team, and Join confirms clear typographic hierarchy, well-proportioned spacing, preserved documentary photography, and cohesive integration of the reviewed SVG working-materials artwork. The marketing kit (`index.html` specimen and the three 1080×1080, 1080×1350, and 1200×630 compositions) reads crisply at both native resolution and 390px feed width, with accurate copy provenance and explicit example disclosures.

However, the public UI language requires a targeted revision pass before approval because a broad `:focus-visible` rule in `src/app/public-language.css` overrides the existing surface-aware focus rules in `globals.css` and `studio.css`, causing focus rings to disappear (1:1 contrast) on blue/dark public surfaces (both the producer-observed Client Services closing panel and the Join hero/dark surfaces). In addition, two minor cross-surface consistency gaps in `PublicArrow` adoption and mobile gutter tokens should be closed during the shared repair pass.

---

## 1. Required Defects (Must Fix in Shared Repair)

### GEM-01 (corroborates P-01 and expands to all blue/dark `[data-marketing]` surfaces) — High — Spec / Accessibility
- **Location:** `src/app/public-language.css:9-10`, affecting `src/app/(marketing)/work/page.tsx:152-158`, `src/app/(marketing)/join/page.tsx:58-62`, and `src/app/(marketing)/join/page.tsx:166-172` (plus `src/app/(marketing)/work/[slug]/page.tsx:104`).
- **Observable Trigger:** Keyboard-tabbing (`:focus-visible`) to interactive controls inside coloured or dark public sections outside `.identity-footer`:
  1. **Client Services (`/work`) closing CTA:** `section[aria-labelledby="closing-title"] .public-lit a.button-primary` ("Discuss a project") sits on a `#254f9f` (`rgb(37, 79, 159)`) `.public-lit` background and receives a `2px solid #254f9f` outline with `4px` offset (**1:1 contrast**, invisible; confirmed in `evidence/focus-probe.json`).
  2. **Join (`/join`) blue hero (`PageIntro tone="blue"`):** The primary CTA (`a.button-primary`), status recovery link (`a[href="#recruitment-status"]`), and secondary anchor (`a[href="#how-we-evaluate"]`) sit on `bg-mecg-blue` (`#254f9f`) and receive the same `#254f9f` focus outline (**1:1 contrast**, invisible).
  3. **Navy `MarketingSection` (`tone="navy"` on `/join#recruitment-updates` and `/work/[slug]`):** Controls inside `[data-marketing] [class~="bg-public-deep"]` receive `#254f9f` outlines against `#142c57` (**1.38:1 contrast**, failing WCAG 2.2 SC 1.4.11 3:1 non-text contrast).
- **Root Cause (Standards / Cascade):** `globals.css:134-143`, `globals.css:671`, and `studio.css:2` previously provided surface-aware focus rules (`.public-lit :focus-visible { outline-color: white; }`, `[class~="bg-mecg-blue"] :focus-visible { outline-color: white; }`, `[class~="bg-public-deep"] :focus-visible { outline-color: var(--color-mecg-orange); }`). Because `public-language.css` is imported last in `src/app/(marketing)/layout.tsx` and uses `[data-marketing] :is(a,button,input,textarea,select,summary):focus-visible { outline: 2px solid var(--color-mecg-blue); outline-offset: 4px; }` (specificity `(0,2,0)`), it clobbers all earlier `(0,2,0)` surface overrides except `.identity-footer :focus-visible`.Meanwhile, `.public-lit` is overridden to a light `--color-paper` background on Home (`.home-question.public-lit`) and transparent on Work/Join `dl.public-lit`, so a blanket `.public-lit :focus-visible` white outline would break Home's service explorer CTA.
- **Concrete Correction:**
  1. In `src/app/public-language.css` (after line 10), restore explicit on-colour focus roles for actual blue and dark surfaces while keeping light-surface `.public-lit` variants (`dl.public-lit`, `.home-question.public-lit`, `.join-evaluation-support > .public-lit`) on `--color-mecg-blue`:
     ```css
     [data-marketing] :is([class~="bg-mecg-blue"], .public-lit:not(.home-question):not(dl)) :focus-visible { outline-color: var(--color-mecg-white, white); }
     [data-marketing] .join-evaluation-support > .public-lit :focus-visible { outline-color: var(--color-mecg-blue); }
     [data-marketing] :is(.identity-footer, [class~="bg-public-deep"], [class~="bg-mecg-navy"]) :focus-visible { outline-color: var(--color-mecg-orange); }
     ```
  2. Update `docs/brand/LANGUAGE.md` (line 43) to document the white/orange on-colour focus roles alongside the light-surface blue role.
- **Missing Proof:** Add a Playwright check in `scripts/design-language/verify.mjs` that focuses both the `/work` closing CTA (`#closing-title` section link) and the `/join` blue hero CTA, verifying computed `outlineColor` contrasts at $\ge 3:1$ against the parent surface background while simultaneously verifying that Home's `.home-question.public-lit .button-light` retains its blue focus ring against paper.

---

### GEM-02 — Low — Spec / Component & Motion Consistency
- **Location:** `src/components/home-project-explorer.tsx:34` and `src/app/(marketing)/work/page.tsx:118`.
- **Observable Trigger:**
  1. In `HomeProjectExplorer` (`src/components/home-project-explorer.tsx:34`), the primary panel action `"Discuss this question"` still renders a raw inline `18×18` `strokeWidth="1.5"` SVG arrow instead of `<PublicArrow />`, even though line 5 of the same file imports `PublicArrow` and uses it on line 23.
  2. In `WorkPage` (`src/app/(marketing)/work/page.tsx:100, 108, 118`), replacing the Unicode `→` with `<PublicArrow />` on the five capability rows (line 100) removed the hover translation class (`transition-transform duration-150 group-hover:translate-x-1.5`) because `.button-*` hover rules in `public-responsive.css:3` do not target capability list links, whereas the第六 row (`"Tell us your question anyway"`, line 118) kept a raw Unicode `→` with `group-hover:translate-x-1.5`. Visually in `evidence/screens/work-1440.png` and `work-390.png`, the first five rows show the 20px SVG `<PublicArrow />` while the sixth row in the same list shows a smaller text glyph `→` with different hover behavior.
- **Concrete Correction:**
  1. Replace the inline `18×18` SVG in `src/components/home-project-explorer.tsx:34` with `<PublicArrow />`.
  2. Replace the raw `→` in `src/app/(marketing)/work/page.tsx:118` with `<PublicArrow />` and apply consistent hover feedback across all six `#capabilities` list links.
- **Missing Proof:** Assert in `verify.mjs` or DOM inspection that `#capabilities ol a svg` is present on all 6 capability links and `.home-question-actions .button-light svg` matches the 20×20 `PublicArrow` geometry.

---

## 2. Optional Preferences / Non-Blocking Craft Polish

### GEM-03 — Low (Standards / CSS Token Hygiene) — Hardcoded `48px` and `--text-xs` in `public-responsive.css`
- **Location:** `src/app/public-responsive.css:18, 65, 74, 75` and `src/app/public-language.css:26`.
- **Observation:**
  1. In `public-responsive.css` lines 65, 74, and 75, mobile container widths are written as `width: calc(100% - 48px)` instead of `width: calc(100% - 2 * var(--mecg-gutter))`, whereas desktop rules in `public-pages.css` use `2 * var(--mecg-gutter)`.
  2. In `public-responsive.css:18`, `.home-cover-photo figcaption` sets `font-size: var(--text-xs)`, which is immediately overridden by `public-language.css:26` (`font-size: var(--mecg-type-caption)`). Also, `public-language.css:29-31` duplicates the `@media (max-width: 767px)` `.home-cover` rules already present in `public-responsive.css:14-18`.
- **Recommendation:** Consolidate the duplicated mobile `.home-cover` rules and use `2 * var(--mecg-gutter)` consistently if touching those files during the repair pass.

### GEM-04 — Low (Marketing Specimen Polish) — Paper Swatch Boundary on Paper Ground
- **Location:** `output/mecg-design-language-v1/language.css:5` (`body { background: var(--mecg-color-paper); }` and `.swatch`).
- **Observation:** In `evidence/marketing/specimen-1440.png` and `specimen-390.png`, the `body` of `index.html` uses `--mecg-color-paper` (`#f5f8fd`). Under **Foundations**, the fourth color swatch (`paper #f5f8fd`) has no border, making the `120px`-tall swatch rectangle completely invisible against the `#f5f8fd` page background (it reads as an empty gap above the label `paper #f5f8fd`). Similarly, `docs/brand/LANGUAGE.md:39` states *"White is the main reading surface; paper groups related working material"*, whereas the specimen page uses paper for the whole page body.
- **Recommendation:** Either add `border: 1px solid var(--mecg-color-rule)` to `.swatch` in `output/mecg-design-language-v1/language.css` (or set the specimen `body` background to `--mecg-color-white`) so the `paper` swatch is visibly bounded.

### GEM-05 — Low (Marketing Specimen Polish) — Arrow Sizing in `marketing.mjs` vs `LANGUAGE.md`
- **Location:** `scripts/design-language/marketing.mjs:14` vs `docs/brand/LANGUAGE.md:41`.
- **Observation:** `LANGUAGE.md:41` specifies *"Buttons: 48px minimum height, 12px/24px padding, 4px corners, 16px semibold copy, one 20px arrow system."* In `marketing.mjs:14`, the shared `arrow` constant is hardcoded at `width="24" height="24"` (which is fine when scaled to `40px` in `.marketing-artboard footer svg`, but renders at `24px` inside the specimen's 16px buttons and links in `index.html`).
- **Recommendation:** Optional: size `.specimen :is(.primary, .secondary, a) svg` to `20px` in `output/mecg-design-language-v1/language.css` to match the website's `PublicArrow` component.

---

## 3. Pre-Existing / Unrelated Observations (Out of Task Scope — Do Not Count Against Verdict)

- **DEV Overlay / Unconfigured Fixture Fallback on `/join`:** In `evidence/screens/join-1440.png` and `join-390.png`, the recruitment status banner displays *"This cycle's dates — We couldn't load this cycle's dates."* This is the expected, truthful fallback when running against the isolated `ci.invalid` Supabase fixture without `.env` credentials (`CONTRACT.md:26`), and noticeably cleaner than the baseline captures which showed a Next.js dev error pill.
- **Full-Page Sticky Header Offset in Interaction Captures:** In `evidence/screens/contact-error-390.png` and `contact-success-390.png`, the sticky header appears mid-image over the `Email` field because Playwright's `fullPage: true` screenshot was captured while the viewport was scrolled to the form submission area. As documented in `PRODUCER-FINDINGS.md`, `contact-390.png` proves normal top-of-page rendering and this is a known full-page stitch artifact, not duplicate navigation.
- **`ResourcesPage` Type Boundary Change:** Verified `src/app/member/resources/page.tsx` and `resources.test.ts` against `baseline-source`. Removing the `= {}` default parameter on the Next.js page component and passing `{}` in direct unit test calls is a minimal, sound fix for Next.js 16 `PageProps` type generation and does not alter authentication or resource filtering.

---

## 4. Verification & Visual Inspection Summary

- **Manifest & Integrity:** Verified `manifest.json` SHA256 matches `d131412b3e86c9b559f9099e6e6f48ccf351aaf3e8ea17846da894882a36e75f` with 197 tracked files. Byte parity confirmed between `src/design/mecg-language.json` ↔ `output/mecg-design-language-v1/tokens.json` and `src/app/language-tokens.css` ↔ `output/mecg-design-language-v1/language-tokens.css`.
- **Desktop & Phone Route Captures Inspected:**
  - `home-1440.png` & `home-390.png` vs `baseline/home-1440.png` & `baseline/home-390.png`: Improved spacing rhythm, unified `PublicArrow` on hero and topic rows, clean placement of `strategy.svg` inside the `.home-question` paper panel without crowding copy or actions.
  - `work-1440.png` & `work-390.png` vs `baseline/work-1440.png` & `baseline/work-390.png`: Clean editorial hierarchy; section spacing and capabilities list rhythm are balanced (subject to GEM-01 focus fix on closing panel and GEM-02 arrow consistency on the 6th capability item).
  - `contact-1440.png`, `contact-390.png`, `contact-error-390.png`, `contact-success-390.png` vs `baseline/contact-1440.png` & `baseline/contact-390.png`: Desktop intro pairs cleanly with `contact.svg` working-materials illustration; mobile hides the decorative illustration (`display: none`) to keep the form immediately reachable; 48px control height, 4px radius, error alert, and success reset states are verified.
  - `team-1440.png`, `team-390.png`, `join-1440.png`, `join-390.png`: No layout or overflow regressions; subgrid portrait cards and editorial lists remain intact (subject to GEM-01 focus ring fix on Join's blue cover and navy section).
- **Marketing Kit & Specimen Captures Inspected:**
  - `marketing-overview.png` (390px feed simulation) and native `png/recruitment.png` (1080×1080), `png/project-question.png` (1080×1350), `png/engagement.png` (1200×630): All three compositions maintain strong visual hierarchy, generous safe margins, zero text/artwork collisions, and clear legibility at 390px feed width. Copy is grounded in existing public truth, recruitment stays evergreen without invented deadlines, and the Strategy card clearly displays `"Example question, not a past client result."` at body scale (`40px`).
  - `specimen-1440.png` & `specimen-390.png`: Accurately documents tokens, spacing scale, typography, interactive states, and marketing templates with zero horizontal overflow at 390px.

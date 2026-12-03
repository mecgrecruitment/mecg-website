# Independent Council Review — Round 1 (Seat: `gemini`)

- **Seat**: `gemini` (`gemini-4-argon`)
- **Packet path**: `/home/rahil/.t3/projects/main/data/mecg-editorial-review-20261116-r1`
- **Manifest verification**: `manifest.json` SHA256 verified as `abd01b6e9f0666ed815a8c8101773d25796e23b9e3ee0e7f89cd8ccbccd8d4e0` (`323` tracked files, `0` hash mismatches on disk).
- **Changed source scope verified**: `src/app/(marketing)/home/page.tsx`, `src/app/(marketing)/layout.tsx`, `src/app/(marketing)/work/page.tsx`, `src/app/public-editorial.css`, `src/components/logo-conveyor.tsx`, `src/components/research-canvas.tsx`, plus `output/mecg-editorial-v3/*` and `scripts/editorial/*`.

---

## Verdicts & Honest Scores

| Scope | Verdict | Score | Summary |
|---|---|---:|---|
| **Website Composition & Editorial Integration** | **REVISE** | **7.6 / 10** | Home is a substantial editorial leap forward—the layered hero `ResearchCanvas` over the PwC photograph, the horizontal/2-column service selector index above a single linked research brief, the full-bleed brand-blue investigation chapter, and the quiet paper placement strip genuinely cohere. However, Contact introduces a high-severity visual regression (`.contact-form-panel` has a white background and `3px` blue left border on a paper page with `padding: 0`, so all labels/inputs/buttons collide at `0px` against the blue border and container edges), Work duplicates the Handoff brief and SVG in both the hero and Step 04, and Team/Work/Join still split arbitrarily between paper and white section grounds (including a mid-photograph background split on Team). |
| **Marketing Applications (`output/mecg-editorial-v3`)** | **REVISE** | **6.8 / 10** | The conceptual shift—pairing real Chicago chapter photography with the chair in `recruitment`, framing `project-question` as a white research sheet on paper with a body-sized (`44px`) disclosure, and using a blue consulting offer with an illustrative handoff card in `engagement`—is much stronger than `before-marketing`. However, `engagement.png` has two concrete rendering bugs in `campaign.css`: its footer arrow `<svg>` renders in `#254f9f` on a `#254f9f` background (`1.0:1` contrast, completely invisible), and `.document-title` (`"A recommendation you can act on."`) declares `font-family: Archivo, sans-serif` instead of the self-hosted `@font-face` name `MECGDisplay`, falling back to regular-weight system sans-serif. In addition, `recruitment.html` and `project-question.html` leave `<div class="campaign-body">` unclosed before `<footer>`. |

---

## Direct Visual Comparison: Granola Reference, Rejected Baseline (`before`), and Current Renders

### 1. Reference Transfer (`evidence/reference/granola-hero.png`, `granola-color-transition.png`, `SOURCES.md`)
- **What Granola actually does**: In `granola-hero.png`, a readable product note window (`Q3 GTM sync`) with real structured typography sits directly over tactile collage/photographic layers on a sustained quiet ground, anchored by a clear left-column proposition and CTA. Further down (`granola-color-transition.png` and the lifecycle index noted in `SOURCES.md`), the page uses a compact index paired with a single primary content stage and deliberate full-bleed color shifts to pace the scroll—without turning every paragraph into an outlined card.
- **How MECG translates the method**:
  - **Home (`evidence/screens/home-1440.png` .. `home-320.png` vs `evidence/before/home-1440.png` .. `home-320.png`)**: In the rejected baseline (`before/home-1440.png`), the hero was a standard two-column split (text left, plain photo right), the service explorer stacked five tall boxed rows next to a grey-blue panel, `"How a project works"` sat on the same light background as everything else, and `"Where our members go next"` dropped into a heavy dark-navy mechanical conveyor widget with fake rollers (`"Pause belt"`). In the current revision (`screens/home-1440.png`), those disparate parts finally read as one story onHome:
    1. **Hero**: `ResearchCanvas` layers a white illustrative Strategy brief (`"Where should we grow next?"` with `01 Customers`, `02 Competitors`, `03 Positioning` and explicit `"Illustrative brief, not a client deliverable."` disclosure) across the real PwC Chicago documentary photo, with the original clipboard artwork crossing the lower-right edge.
    2. **Early Proof**: `"MECG at a glance"` (`70+ Members`, `30+ Organizations`, `2023 Founded`, `All Majors`) and client logos follow immediately on the same `#f5f8fd` paper ground with thin hairline dividers instead of card boxes.
    3. **Service Index & Linked Brief**: Switching `.service-selectors` to a 5-column horizontal index on desktop (`1440px`/`1024px`/`768px`) and a 2-column grid on mobile (`390px`/`320px`) above a single white `.question-composition` sheet (`border-left: 3px solid var(--color-mecg-blue)`) eliminates the competing two-column boxiness of `before/home-1440.png`. All five service states (`service-Strategy-390.png`, `service-Operations-390.png`, `service-Data-390.png`, `service-Product-390.png`, `service-Marketing-390.png` and `320px` equivalents) preserve readable hierarchy, whole-card link affordance, and finite 4-frame (`500ms` total / `125ms` per pose) hover/focus animation (`evidence/motion-mid-play.png`).
    4. **Investigation Chapter & Placements**: Turning `.home-process` (`"How a project works"`) into a full-bleed brand-blue (`#254f9f`) chapter with a crisp white `"What you leave with"` handoff callout creates a genuine chapter break. Removing the dark navy mechanical frame/rollers from `.logo-conveyor` (`"Pause logos"` on `--color-paper` with `data-mecg-surface="working"` and blue focus ring in `focus/home-conveyor-1440.png`) eliminates the single most jarring visual mismatch from the prior site.
  - **Join (`evidence/screens/join-1440.png` .. `join-320.png` vs `evidence/before/join-1440.png`)**: Keeps the strong blue invitation hero with real chapter photography, and improves `"Why join MECG?"` by placing the chair artwork beside the heading/eligibility lead and opening the three membership reasons (`Do work that leaves the classroom`, `Build the fundamentals`, `Learn across majors`) into a balanced 3-column desktop grid on `--color-paper`.
  - **Where the whole-site integration still breaks down (`Work`, `Team`, `Contact`, and `Marketing v3`)**: See Required Defects `GEMINI-1` through `GEMINI-5` below.

---

## Required Defects (Must Fix for Approval)

### `GEMINI-1` — High (Website / Contact Page): `.contact-form-panel` renders as a white bordered sheet on `--color-paper` with `padding: 0`, causing all labels, inputs, focus rings, and the submit button to collide with the `3px` blue left border and sheet edges
- **Files**:
  - `src/app/public-editorial.css` (lines 67, 138)
  - `src/app/public-pages.css` (line 94)
- **Observable trigger / Visual evidence**:
  - `evidence/screens/contact-1440.png`, `contact-1024.png`, `contact-768.png`, `contact-390.png`, `contact-320.png`
  - `evidence/screens/contact-error-390.png`, `contact-error-390-viewport.png`, `contact-success-390.png`, `contact-success-390-viewport.png`
  - `evidence/focus/contact-input-1440.png`, `focus/contact-input-390.png`
- **Problem**:
  - In `public-pages.css:94`, `[data-marketing] .identity-contact #message .contact-form-panel` was given `padding: 0; border: 0; border-radius: 0; box-shadow: none;` when the Contact page background was white (`before/contact-1440.png`).
  - `public-editorial.css:67` changed `.identity-contact` to `background: var(--color-paper)` (`#f5f8fd`), and `public-editorial.css:138` styled `[data-marketing] .identity-contact .contact-form-panel` with `border-left: 3px solid var(--color-mecg-blue); background: white;`—turning the form panel into a visible white document sheet on paper **without restoring internal padding**.
  - As a result, at every viewport (`1440px` down to `320px`), the `"Name"`, `"Subject"`, and `"Message"` labels, the left borders of the input fields, the helper text, the error/success status text, and the `"Send message"` button sit at `0px` from the `3px` blue left rule and `0px` from the top, right, and bottom edges of the white sheet. When `"Email"` is focused (`focus/contact-input-1440.png`, `focus/contact-input-390.png`), its `2px` focus ring (`outline-offset: 4px`) protrudes outside the right edge of the white panel onto the paper background.
- **Concrete correction**:
  - In `src/app/public-editorial.css`, add explicit internal padding to `[data-marketing] .identity-contact #message .contact-form-panel` matching the other white document surfaces (e.g., `padding: 32px 36px;` on desktop/tablet and `padding: 24px;` inside `@media (max-width: 767px)`).

### `GEMINI-2` — High (Marketing v3 / `engagement`): Footer arrow SVG is invisible (`#254f9f` on `#254f9f`, `1.0:1` contrast) and `.document-title` uses unmapped `font-family: Archivo, sans-serif` instead of `MECGDisplay`, falling back to regular system sans-serif
- **Files**:
  - `output/mecg-editorial-v3/campaign.css` (lines 30–32, 37, 42)
  - `output/mecg-editorial-v3/language.css` (lines 2, 22)
  - `output/mecg-editorial-v3/engagement.html` (line 1)
- **Observable trigger / Visual evidence**:
  - `output/mecg-editorial-v3/png/engagement.png`
  - `output/mecg-editorial-v3/png/engagement-feed.png`
  - `output/mecg-editorial-v3/marketing-overview.png`
  - `evidence/marketing/specimen-1440.png`, `evidence/marketing/specimen-390.png`
- **Problem**:
  1. **Invisible footer arrow (`1.0:1` contrast)**: `output/mecg-editorial-v3/language.css:22` sets `.marketing-artboard footer svg { color: var(--mecg-color-blue) }` (`#254f9f`). In `campaign.css:30-32`, `.marketing-artboard.engagement` sets `background: #254f9f; color: white` and overrides `footer strong` and `footer span` to `color: white`, but omits `footer svg`. Because the `<svg>` in `engagement.html` uses `stroke="currentColor"`, the right arrow at the bottom-right of `engagement.png` and `engagement-feed.png` renders in `#254f9f` on `#254f9f` and disappears completely.
  2. **Broken display font on `.document-title`**: In `output/mecg-editorial-v3/language.css:2`, the self-hosted Archivo variable font is registered as `@font-face { font-family: MECGDisplay; ... }`. However, `campaign.css:37` styles `.marketing-artboard.engagement .document-title` (`"A recommendation you can act on."`) with `font-family: Archivo, sans-serif;` and no `font-weight: 560`. Because no `@font-face` named `Archivo` exists in the standalone marketing kit, Chromium falls back to regular-weight (`400`) system sans-serif in `engagement.png` and `engagement-feed.png`, visually clashing with `"Pro bono consulting."` on the left and with `.research-question` on the website.
- **Concrete correction**:
  - In `output/mecg-editorial-v3/campaign.css`:
    1. Include `.marketing-artboard.engagement footer svg` in the `color: white` rule on line 32.
    2. Set `.marketing-artboard.engagement .document-title { font-family: MECGDisplay, Arial, sans-serif; font-weight: 560; letter-spacing: -.025em; }`.
    3. Re-run `node scripts/editorial/render.mjs` and `node scripts/editorial/verify.mjs`.

### `GEMINI-3` — Medium (Website / Work Page): `/work` duplicates the Handoff deliverable list and `handoff` SVG artwork in both the hero `ResearchCanvas` and Step 04, and alternates section backgrounds between paper and white
- **Files**:
  - `src/app/(marketing)/work/page.tsx` (lines 45, 58–63, and Step 04 in `#process`)
  - `src/components/research-canvas.tsx` (lines 232–245)
  - `src/app/public-editorial.css` (lines 67, 126–133)
- **Observable trigger / Visual evidence**:
  - `evidence/screens/work-1440.png`, `work-1024.png`, `work-768.png`, `work-390.png`, `work-320.png`
  - `evidence/screens/work-steps-1440.png`, `work-steps-1024.png`, `work-steps-768.png`, `work-steps-390.png`, `work-steps-320.png`
- **Problem**:
  1. **Duplicate handoff copy and artwork on the same page**: The `/work` hero now renders `<ResearchCanvas variant="handoff" />` with `"The handoff / A recommendation you can act on. / 01 Decision brief / 02 Supporting files / 03 Implementation plan / The evidence, its limits, and the practical next steps."` and `<BrandArtwork name="handoff" />`. Lower on the same page under `"How an engagement works"`, Step `04 Recommend and hand off` repeats almost verbatim `"We present the recommendation, its limits, and the practical next steps the client can take. You get: A decision brief, supporting files, and implementation plan."` and renders `<BrandArtwork name="handoff" className="handoff-step-art" />` a second time. In `work-steps-1440.png` and `work-steps-1024.png`, that second illustration hangs beneath column 04 alone while columns 01–03 have empty space below their `"You get:"` lines.
  2. **Broken paper continuity on `/work`**: `EDITORIAL.md` states: *"Continuous paper connects navigation, offer, evidence, service selection and people; white is reserved for readable briefs/forms."* On `/work`, `MarketingSection` defaults to `bg-white` for `"Organizations we’ve worked with"`, `"How an engagement works"`, `"A few practical questions"`, and the closing CTA band wrapper, producing a paper → white → paper → white zebra stripe rather than a continuous paper ground with white reserved for readable documents.
- **Concrete correction**:
  - Since `<ResearchCanvas variant="handoff" />` in the `/work` hero now carries the Handoff illustration and deliverable breakdown, either remove the duplicate `.handoff-step-art` illustration from Step 04 (keeping the 4 process columns clean and bottom-aligned, or updating the residual check accordingly) or differentiate the hero sheet from Step 04; and apply `background: var(--color-paper)` to the non-blue `/work` sections so white is reserved for the readable document sheet.

### `GEMINI-4` — Medium (Website / Team & Join Pages): Team cover photograph splits mid-image from `--color-paper` to `#ffffff` white, and Team/Join sections alternate between paper and white despite `EDITORIAL.md`
- **Files**:
  - `src/app/public-editorial.css` (lines 67, 137, 188)
  - `src/app/(marketing)/team/page.tsx` (lines 15–30, 55, 72)
  - `src/app/public-pages.css` (lines 81, 101)
- **Observable trigger / Visual evidence**:
  - `evidence/screens/team-1440.png`, `team-1024.png`, `team-768.png`, `team-390.png`, `team-320.png`
  - `evidence/screens/join-1440.png`, `join-1024.png`, `join-768.png`, `join-390.png`, `join-320.png`
- **Problem**:
  - On `/team` (`team-1440.png`), `public-editorial.css:137` sets `.identity-team-intro { background: var(--color-paper); }`, while `.team-chapter-cover` and `#board` remain on `#ffffff` white (because `identity.css` / `team/page.tsx` overlap `.team-chapter-cover` across the bottom of `.identity-team-intro`). Visually, the background behind the chapter formal photo switches abruptly from `#f5f8fd` paper to `#ffffff` white about one-third of the way down the photograph, then stays white through `"Your executive board"`, switches back to `#f5f8fd` paper for `"The rest of the chapter"`, and switches back to `#ffffff` white for `"Find your place in the chapter"`.
  - Similarly, on `/join` (`join-1440.png`), `public-pages.css:101` forces `.join-page-index { background: white }` and `public-pages.css:81` forces `#prepare { background: white }` (overriding `tone="paper"` in `join/page.tsx:155`), alternating paper and white across sections that are not document sheets.
- **Concrete correction**:
  - In `src/app/public-editorial.css`, extend `background: var(--color-paper)` across `.team-chapter-cover`, `#board`, `.join-page-index`, `#prepare`, the Join FAQ section, and `.public-handoff` so the paper ground is continuous across Team and Join as specified in `EDITORIAL.md`.

### `GEMINI-5` — Low (Marketing v3 HTML Markup & CSS Hygiene): Unclosed `<div class="campaign-body">` in `recruitment.html` and `project-question.html`, dead/overridden rules in `campaign.css`, and `1000px` viewport clipping in `interaction.mjs` element captures at `320px`
- **Files**:
  - `output/mecg-editorial-v3/recruitment.html` (line 1)
  - `output/mecg-editorial-v3/project-question.html` (line 1)
  - `output/mecg-editorial-v3/campaign.css` (lines 23, 33, 35–43)
  - `scripts/editorial/interaction.mjs` (lines 21, 25)
- **Observable trigger / Evidence**:
  - HTML source of `recruitment.html` and `project-question.html`; CSS source of `campaign.css`; bottom edge of `evidence/screens/service-Strategy-320.png` and `service-Product-320.png`.
- **Problem**:
  1. In both `recruitment.html` and `project-question.html`, `<div class="campaign-body">` is opened before `<div class="campaign-description">` and is never closed before `<footer>`, causing the HTML parser to implicitly nest `<footer>` inside `.campaign-body`.
  2. In `output/mecg-editorial-v3/campaign.css`, lines 33 and 39 style `.marketing-artboard.engagement .marketing-object` even though `engagement.html` has no `.marketing-object`, and lines 41–43 immediately re-declare and override `.campaign-document`, `.document-title`, and `.campaign-document ul` from lines 35–38.
  3. In `scripts/editorial/interaction.mjs:21-25`, `page.setViewportSize({width: 320, height: 1000})` is used when taking element screenshots of `.home-explorer`, clipping the bottom line `"A possible starting point. We’ll define the scope together."` in `service-Strategy-320.png` and `service-Product-320.png` (full-page `home-320.png` confirms the text is not clipped in the page layout itself).
- **Concrete correction**:
  - Close `<div class="campaign-body"></div>` before `<footer>` in `recruitment.html` and `project-question.html` (ensuring `project-question` keeps its white sheet styling on `.campaign-body`), consolidate duplicate rules in `campaign.css`, and increase the viewport height in `interaction.mjs` before calling `.locator('.home-explorer').screenshot()`.

---

## Optional Preferences (Non-Blocking Art-Direction Polish)

- **`GEMINI-OPT-1` (Home Hero `ResearchCanvas` photo crop & caption placement)**: In `evidence/screens/home-1440.png`, `.research-people` (`height: 240px`) is overlapped by `.research-sheet` (`margin-top: -64px`), leaving `176px` of visible height above the sheet and cropping the lower half of the group on the left, while the `MECG at PwC, Chicago` badge sits inside the top-right corner of the image. Increasing `.research-people` height slightly (`260px`–`280px`) or placing the caption flush outside the top/bottom-right edge of the photo would let the documentary photograph breathe more naturally.
- **`GEMINI-OPT-2` (Visual kinship between `engagement.png` handoff card and website `ResearchCanvas`)**: In `output/mecg-editorial-v3/png/engagement.png`, `.campaign-document` is a plain white rectangle with unnumbered list items, whereas `.research-sheet` on the website uses a `3px` accent border, a folded top-right corner, and `01 / 02 / 03` hairline rows. Adding the `01 / 02 / 03` hairline structure (and/or the left accent rule and `"Illustrative brief, not a client deliverable."` note) to `.campaign-document` would make `engagement.png` feel unmistakably like the same document family as `project-question.png` and the website hero.

---

## Unrelated Pre-Existing Issues & Verification Boundaries

- **`GEMINI-PRE-1` (Photography rights)**: Documentary photographs in `public/mecg/*` and `output/mecg-editorial-v3/photography/*` are existing project assets; underlying portrait/trademark/member release rights were not newly verified in this task (documented in `BRIEF.md` and `PRODUCER.md`).
- **`GEMINI-PRE-2` (Local test harness & environment boundaries)**: All automated proofs (`verify-complete.log` `250/250`, `residuals-complete.log` `40/40`, `scene-checks-complete.log` `23/23`, `interaction-complete.log` `29/29`, `public-regression-complete.log` `46/46`) ran against local headless Chromium on Linux (`127.0.0.1:3157`) with `E2E_LOCAL_HTTP=1`, an invalid Supabase provider (exercising the degraded `"We couldn’t load this cycle’s dates"` state on `/join`), and locally intercepted `/api/contact` POST requests. Cross-engine rendering (Safari/WebKit, Firefox), physical mobile devices, assistive technology / screen-reader announcement flow, `200%` browser zoom reflow, live email delivery, and the conditional `/join` interest form when an active closed cycle is returned by Supabase remain unverified in this packet.

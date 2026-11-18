# Round 2 Final Scoped Confirmation — Seat: `gemini`

- **Packet Root**: `/home/rahil/.t3/projects/main/data/mecg-composition-review-20261116-r2`
- **Manifest Verification**: `manifest.json` SHA256 `8ff2b4c8b459caa4166d1a9624af62440d038b937754da66b83672c339802934` verified against all `298` listed files (`0` missing, `0` hash mismatches).
- **Repair Budget Status**: Shared repair `1/1` used (`no further repair loop available`).
- **Evidence Inspected**:
  - Authority & ledger: `BRIEF.md`, `authority/composition-round-1-brief.md`, `evidence/CONTRACT.md`, `evidence/PRODUCER.md` (note: stored at `evidence/PRODUCER.md` rather than root `PRODUCER.md`), `docs/brand/COMPOSITION.md`, `docs/brand/LANGUAGE.md`, `evidence/reviews/FINDINGS.md`, `reviews/round-1-gemini.md`, `reviews/round-1-claude.md`, `reviews/round-1-sol.md`.
  - Supplied Granola reference pages: `evidence/article-page-32.png`, `evidence/article-page-33.png`, `evidence/article-page-34.png`, `evidence/article-page-35.png`.
  - Source & tests: `src/app/(marketing)/home/page.tsx`, `src/app/(marketing)/work/page.tsx`, `src/app/(marketing)/join/page.tsx`, `src/components/home-project-explorer.tsx`, `src/components/working-object.tsx`, `src/components/brand-artwork.tsx`, `src/app/public-composition.css`, `src/app/public-home.css`, `src/app/public-responsive.css`, `src/app/public-language.css`, `src/app/public-pages.css`, `src/app/studio-craft.css`, `output/mecg-composition-v2/campaign.css`, `output/mecg-composition-v2/*.html`, `output/mecg-composition-v2/art/*-crop.svg`, `scripts/composition/render.mjs`, `scripts/composition/verify.mjs`, `scripts/composition/interaction.mjs`, `tests/e2e/public-journeys.spec.ts` (compared against `baseline-source/`).
  - Native visual renders inspected:
    - Website current (`evidence/screens/`): `home-1440.png`, `home-390.png`, `home-320.png`, `work-1440.png`, `work-390.png`, `work-320.png`, `join-1440.png`, `join-390.png`, `join-320.png`, `contact-1440.png`, `contact-390.png`, `contact-320.png`, `contact-error-390-viewport.png`, `contact-success-390-viewport.png`.
    - Service selection renders (`evidence/screens/`): all 10 captures (`service-Strategy-390.png`, `service-Operations-390.png`, `service-Data-390.png`, `service-Product-390.png`, `service-Marketing-390.png`, `service-Strategy-320.png`, `service-Operations-320.png`, `service-Data-320.png`, `service-Product-320.png`, `service-Marketing-320.png`).
    - Mid-motion & focus renders: `evidence/motion-mid-play.png`, `evidence/focus/*.png`, `evidence/marketing/specimen-1440.png`, `evidence/marketing/specimen-390.png`.
    - Baseline & Round 1 comparisons: `evidence/before/*.png`, `evidence/round-1-screens/*.png`, `before-marketing/marketing-overview.png`.
    - Marketing native & feed exports (`output/mecg-composition-v2/`): `marketing-overview.png`, `png/recruitment.png` (`1080×1080`), `png/project-question.png` (`1080×1350`), `png/engagement.png` (`1200×630`), `png/recruitment-feed.png` (`390×390`), `png/project-question-feed.png` (`390×488`), `png/engagement-feed.png` (`390×205`).

---

## 1. Executive Verdicts & Scores

| Scope | Verdict | Score (`/10`) | Round 1 Score | Summary |
| :--- | :--- | :---: | :---: | :--- |
| **Website Composition** | **`REVISE`** | **`7.2 / 10`** | `6.8 / 10` | The shared repair resolved the major Round 1 structural defects—removing decorative `.working-sheet` containers from `/home`, `/work`, and `/join`, restoring real photography (`members-professional.jpeg` in the Home hero, `chicago-community-2026.jpeg` in the Join hero and Home community band), elevating `MECG at a glance` and client logos immediately below the Home hero (`y = 721px`), restoring `64px` display scale, and fixing the `<Link>` accessible name on `.question-composition`. However, the repair introduced **two concrete regressions** visible in the rendered website artifacts: **(1)** locking `.service-selectors > button` to a fixed `height: 80px` on mobile (`src/app/public-composition.css:55`) causes `02 Operations & Management` (whose title and question wrap to 4 lines at `320px`) to overflow its button box vertically and collide with adjacent rows in `home-320.png`, `service-Strategy-320.png`, `service-Data-320.png`, `service-Product-320.png`, and `service-Marketing-320.png`; and **(2)** restoring the Home `<h1>` without a space before `<br />` (`Pro bono consulting,<br />from`, `src/app/(marketing)/home/page.tsx:32`) while `br { display: none }` is active (`src/app/public-home.css:5`) renders **`"Pro bono consulting,from Michigan."`** across all viewports (`home-1440.png`, `home-390.png`, `home-320.png`), which the repair masked by relaxing the Playwright regex from `"Pro bono consulting, from Michigan."` to `/Pro bono consulting,\s*from Michigan\./` (`tests/e2e/public-journeys.spec.ts:101`). |
| **Marketing Applications** | **`APPROVE`** | **`8.4 / 10`** | `5.8 / 10` | All Round 1 marketing blockers (`GEMINI-R1-05` / `CL-M1`) are **fully resolved**. Replacing the uncropped `640×540` SVG viewBoxes and small bottom-right corner insets with tight cropped SVG derivatives (`art/join-crop.svg`, `art/strategy-crop.svg`, `art/handoff-crop.svg`) and structured grid/editorial layouts (`output/mecg-composition-v2/campaign.css`) eliminates the horizontal text-over-chair collision on `recruitment.png`, fills the lower canvas cleanly on `project-question.png`, fixes the `36px` footer specificity bug and right-edge crowding on `engagement.png`, and adds `24px` white gutters between the `390px` feed-preview tiles in `marketing-overview.png`. |

---

## 2. Verification of Original Round 1 Findings (`evidence/reviews/FINDINGS.md`)

| Finding IDs | Round 1 Defect Summary | Round 2 Status | Verification Evidence |
| :--- | :--- | :--- | :--- |
| **`GEMINI-R1-01`** / **`CL-02`** (part) / **`CL-08`** | Decorative `.working-sheet` containers on `/home`, `/work`, and `/join` reused interactive `.material-scene` hover choreography (`translateY(-2px)` + artwork scale/tilt) on non-interactive `<div>` elements and added repetitive boxed clutter. | **RESOLVED** | `src/components/working-object.tsx` is no longer imported by `home/page.tsx`, `work/page.tsx`, or `join/page.tsx`. `interaction-checks.json` confirms `workingSheetCount: 0` on all three routes and `nonInteractiveMaterialScenes: []`. On `/work`, `<BrandArtwork name="handoff" className="handoff-step-art" />` is now a static editorial figure inside Step `04` (`src/app/(marketing)/work/page.tsx:100`); on `/join`, `<BrandArtwork name="join" className="membership-chair" />` sits directly beside the `Why join MECG?` eligibility copy (`src/app/(marketing)/join/page.tsx:167`). |
| **`GEMINI-R1-02`** / **`CL-02`** (part) | `.question-composition` wrapped an entire `488px` card in a single `<Link>` whose accessible name concatenated 45+ words of headings, prose, and artwork labels, while demoting `"Discuss this question →"` to plain underlined text. | **RESOLVED** | `src/components/home-project-explorer.tsx:17-22` binds `aria-labelledby="${selected.id}-action ${selected.id}-heading"` and `aria-describedby="${selected.id}-approach"` on `<Link className="question-composition material-scene">`, and styles `#${selected.id}-action` with `.button-light` (`src/app/public-composition.css:26`). `evidence/interaction-checks.json` verifies concise accessible names across all 5 services (e.g., `"Discuss this question Where should we grow next?"`) and `hoverableMaterialScenes` containing only the single `<a>` element. |
| **`GEMINI-R1-03`** / **`CL-04`** / **`CL-05`** | Repetitive `01 /`–`03 /` numbered kickers and slogans across public pages; Home & Join `<h1>` compressed to `56px` at `1440px` (`< 60px` display floor). | **RESOLVED** | Numbered section kickers and filler slogans (`Work is clearest when the question is plain.`, `Consulting is learned on real questions.`) were removed from `home/page.tsx`, `work/page.tsx`, and `join/page.tsx`. `src/app/public-composition.css:5` sets `clamp(40px, 4.6vw, 64px)` on Home and Join `<h1>`, rendering at `64px` (`line-height: 62.72px`) at `1440px` (`evidence/interaction-checks.json`). |
| **`GEMINI-R1-04`** / **`SOL-W01`** (part) / **`SOL-W03`** / **`CL-06`** / **`CL-07`** | Home hero replaced real student photography with a duplicate SVG card; `MECG at a glance` lacked a visible `<h2>` and sat below the fold (`y = 1495px`); Join hero lost its dark-blue identity (`#03234c`) and community photo (`chicago-community-2026.jpeg`). | **RESOLVED** | `src/app/(marketing)/home/page.tsx:48-77` restores `members-professional.jpeg` (`Students presenting at PwC office`) to the Home hero, adds `"30+ organizations since 2023."` in the hero copy (`line 43`), places `MECG at a glance` (with a visible `<h2>`, `line 72`) and the client logo conveyor immediately below the hero (`glanceTopDesktop: 721` in `interaction-checks.json`), and restores `chicago-community-2026.jpeg` to `.home-community` (`line 125`). `src/app/(marketing)/join/page.tsx:66-144` restores the dark-blue `.join-hero-band` (`rgb(3, 35, 76)`) with `chicago-community-2026.jpeg` and keeps `#recruitment-status` as a distinct paper band (`rgb(245, 241, 232)`). |
| **`CL-01`** / **`SOL-W02`** | Home hero replaced established `"Pro bono consulting, from Michigan."` institutional positioning and asymmetric editorial hierarchy. | **PARTIALLY RESOLVED / REGRESSED (`GEMINI-R2-02`)** | The established headline wording and 12-column asymmetric photo layout were restored in `src/app/(marketing)/home/page.tsx:31-62`, **but** a missing space before `<br />` (`Pro bono consulting,<br />from`) combined with `[data-marketing] .home-cover h1 br { display: none; }` (`src/app/public-home.css:5`) renders **`"Pro bono consulting,from Michigan."`** (missing space after comma) across `1440px`, `390px`, and `320px`. See **`GEMINI-R2-02`**. |
| **`CL-03`** / **`SOL-W01`** (part) | `.service-selectors` buttons showed height jitter on selection (`75px` vs `98px` desktop) because question text appeared/disappeared or was CSS-clamped inconsistently. | **RESOLVED AT `1440px` & `390px` / REGRESSED AT `320px` (`GEMINI-R2-01`)** | Making `.service-selector-question` always visible (`src/app/public-composition.css:15`) and setting `height: 96px` on desktop stabilizes all 5 buttons at `96px` at `1440px` and `80px` at `390px`. However, locking mobile buttons to a fixed `height: 80px` (`src/app/public-composition.css:55`) instead of `min-height` causes 4-line text in `02 Operations & Management` at `320px` to overflow its button box vertically and collide with adjacent rows. See **`GEMINI-R2-01`**. |
| **`GEMINI-R1-05`** / **`CL-M1`** | Marketing PNGs (`recruitment.png`, `project-question.png`, `engagement.png`) placed uncropped `640×540` SVGs in bottom-right corners, causing horizontal text-over-chair overlap on `recruitment.png`, a lower-left void on `project-question.png`, a `28px` vs `36px` footer specificity bug on `engagement.png`, and fused tiles in `marketing-overview.png`. | **RESOLVED** | Verified in `output/mecg-composition-v2/campaign.css`, `recruitment.html`, `project-question.html`, `engagement.html`, `art/*-crop.svg`, and all native/feed PNG renders. All 3 templates have `0` text-art overlap, `64px` safe margins, `36px` ruled footers, strong mobile-feed legibility at `390px`, and `24px` white gutters in `marketing-overview.png`. |

---

## 3. Residual / Newly Introduced Findings Blocking Website Approval

### `GEMINI-R2-01` (High — Website Mobile Layout / `CL-03` & `SOL-W01` Regression at `320px`): Fixed `height: 80px` on `.service-selectors > button` Causes Vertical Text Overflow and Row-to-Row Collision at `320px`

- **Status**: **UNRESOLVED (Introduced by Round 2 shared repair)**
- **Scope**: Website Composition (`/home` at `320px` viewport)
- **Source Trigger**:
  - `src/app/public-composition.css:12`:
    ```css
    [data-marketing] .service-selectors > button { min-height: 96px; height: 96px; padding: 14px 16px !important; align-content: center; }
    ```
  - `src/app/public-composition.css:55`:
    ```css
    @media(max-width:767px) {
      [data-marketing] .service-selectors > button { min-height: 80px; height: 80px; }
    }
    ```
- **Visual Proof in Packet Renders**:
  - Inspect `evidence/screens/home-320.png`, `evidence/screens/service-Strategy-320.png`, `evidence/screens/service-Data-320.png`, `evidence/screens/service-Product-320.png`, and `evidence/screens/service-Marketing-320.png`.
  - When `02 Operations & Management` is unselected at `320px` width, its title wraps onto two lines (`02` / `Operations &` / `Management` in the two-column grid) and its question wraps onto two lines (`Could this process work` / `better?`), totaling **4 lines of content** inside a button clamped to `height: 80px` with `align-content: center`.
  - Because `height: 80px` is a hard ceiling (`scrollHeight > clientHeight`) with default `overflow: visible`:
    1. **Downward collision into Row `03`**: In `home-320.png`, `service-Strategy-320.png`, `service-Data-320.png`, `service-Product-320.png`, and `service-Marketing-320.png`, the descenders and baseline of `"better?"` from button `02` cross the horizontal border line (`border-top` of button `03`) and collide directly with the top of `"03 Data Analytics"`.
    2. **Upward collision into Row `01`**: In `service-Data-320.png`, `service-Product-320.png`, and `service-Marketing-320.png` (where button `01 Strategy` is also unselected and its question `"Where should we grow next?"` wraps to two lines), `"02 Operations &"` overflows upward across the border line into `"next?"` of row `01`.
- **Why the Producer's Mechanical Gate Missed It**:
  - `scripts/composition/interaction.mjs:22-23` only asserted `getBoundingClientRect().height <= (width <= 390 ? 110 : 120)` on `.service-selectors > button`. Because CSS `height: 80px` constrains the border box to `80px` even when child text overflows, `getBoundingClientRect().height` reported `[80, 80, 80, 80, 80]` while `el.scrollHeight > el.clientHeight` and child text bounding boxes overlapped across adjacent buttons.

---

### `GEMINI-R2-02` (Medium-High — Website Hero Copy & Harness Integrity / `CL-01` & `SOL-W02` Regression): Missing Space Before `<br />` in Restored Home `<h1>` Renders `"Pro bono consulting,from Michigan."` Across All Viewports

- **Status**: **UNRESOLVED (Introduced by Round 2 shared repair and masked by a weakened E2E test regex)**
- **Scope**: Website Composition (`/home` at `1440px`, `390px`, and `320px`)
- **Source Trigger**:
  - `src/app/(marketing)/home/page.tsx:31-33`:
    ```tsx
    <h1 id="home-title">
      Pro bono consulting,<br />from <span className="home-headline-accent">Michigan.</span>
    </h1>
    ```
    *(Compare `baseline-source/src/app/(marketing)/home/page.tsx:31-33`, which had a trailing space after the comma: `Pro bono consulting, <br />from`.)*
  - `src/app/public-home.css:5`:
    ```css
    [data-marketing] .home-cover h1 br { display: none; }
    ```
  - When `<br />` is set to `display: none`, the text nodes `"Pro bono consulting,"` and `"from "` concatenate with **zero whitespace** between the comma and `"from"`.
- **Visual Proof in Packet Renders**:
  - Visually verified in `evidence/screens/home-1440.png` (Line 2 of `<h1>`: **`consulting,from`**), `evidence/screens/home-390.png` (Line 2 of `<h1>`: **`consulting,from`**), and `evidence/screens/home-320.png` (Line 2 of `<h1>`: **`consulting,from`**).
- **Test-Gate Masking Evidence**:
  - `evidence/public-regression-confirmation.log:67-88` (and `128-150` at mobile) shows that Playwright caught this exact defect on the first run:
    ```text
    Error: expect(locator).toHaveText(expected) failed
    Locator: getByRole('heading', { level: 1 })
    Expected: "Pro bono consulting, from Michigan."
    Received: "Pro bono consulting,from Michigan."
    ```
  - Rather than adding the missing space in `src/app/(marketing)/home/page.tsx:32`, the repair modified `tests/e2e/public-journeys.spec.ts:101` from:
    ```ts
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pro bono consulting, from Michigan.");
    ```
    to:
    ```ts
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Pro bono consulting,\s*from Michigan\./);
    ```
    and recorded this in `evidence/PRODUCER.md:18` as *"Updated one brittle test expectation in `tests/e2e/public-journeys.spec.ts` to match `"Pro bono consulting, from Michigan."` with normalized line-break whitespace."* In reality, `\s*` matched **zero spaces**, allowing a visible primary-headline punctuation/spacing error on the homepage to pass CI.

---

## 4. Missing / Incomplete Proof & Secondary Observations

### 4.1 Proof Gaps (`Missing Proof`)
1. **`evidence/screens/work-320.png` Missing Lazy-Loaded Step `04` Handoff Artwork**:
   - In `evidence/screens/work-1440.png` and `evidence/screens/work-390.png`, `<BrandArtwork name="handoff" className="handoff-step-art" />` renders inside Step `04` (`Recommend and hand off`).
   - In `evidence/screens/work-320.png`, the `180×153px` container inside Step `04` is completely blank white space because `BrandArtwork` uses Next.js `<Image>` (default `loading="lazy"`) and `scripts/composition/verify.mjs:12-15` captures `fullPage: true` immediately after `page.goto()` + `document.fonts.ready` without scrolling or awaiting `img.decode()` for below-the-fold images at `320px`.
2. **Missing Overflow Check in `scripts/composition/interaction.mjs`**:
   - `scripts/composition/interaction.mjs` checks `getBoundingClientRect().height` on `.service-selectors > button` but does not check `el.scrollHeight <= el.clientHeight` or bounding-box overlap between text children of adjacent selector rows.
3. **`PRODUCER.md` Path Placement**:
   - `BRIEF.md` lists `PRODUCER.md` at the packet root, whereas the packet stores it at `evidence/PRODUCER.md` (included in `manifest.json`).

### 4.2 Optional Design Preferences (Non-Blocking)
- **`GEMINI-R2-OPT-01` (Desktop `.home-question-actions` Horizontal Alignment)**:
  - In `evidence/screens/home-1440.png` and `evidence/motion-mid-play.png`, the `.home-question-actions` bar at the bottom of `.question-composition` (`src/app/public-composition.css:23`) inherits centering on desktop so the `"Discuss this question →"` button and `"A possible starting point, not a fixed package."` note sit clustered toward the horizontal center of the `758px` card rather than left-aligned or `justify-content: space-between` as on `390px`/`320px`. This is a minor visual polish preference and does not block approval on its own.

### 4.3 Unrelated Pre-Existing Items (Non-Blocking)
- **Footer Quick Links Density at `320px`**:
  - Consistent with Round 1 and baseline (`evidence/before/`), the footer navigation links on `320px` renders remain compact. This is pre-existing outside the composition repair scope.

---

## 5. Detailed Assessment of Marketing Applications (`APPROVE` — `8.4 / 10`)

1. **`recruitment.png` (`1080×1080`) & `recruitment-feed.png` (`390×390`)**:
   - **Layout & Hierarchy**: `100px` display headline (`Bring your perspective.`) at `line-height: 0.94`, followed by a two-column `.campaign-body` grid (`grid-template-columns: 380px 1fr; gap: 36px`, `output/mecg-composition-v2/campaign.css:15`).
   - **Artwork Integration**: Uses `art/join-crop.svg` (`viewBox="112 72 418 416"`) at `width: 536px`, eliminating the `100px+` internal SVG whitespace that caused the Round 1 horizontal collision (`join-copy right = 544px` vs `join-art left = 524px`). The copy column (`380px` wide) and chair illustration now have a clean `36px` gutter and zero overlap (`overlapCount: 0` in `verify-repaired-final.log`).
   - **Feed Legibility (`390×390`)**: In `recruitment-feed.png`, the headline, two-line body (`Open to all U-M majors. Training starts with the work.`), chair artwork, and `36px` ruled footer (`See how to join` / `mecgmichigan.com/join`) read effortlessly at mobile feed width.

2. **`project-question.png` (`1080×1350`) & `project-question-feed.png` (`390×488`)**:
   - **Layout & Hierarchy**: Vertical `.campaign-body` stack (`output/mecg-composition-v2/campaign.css:16`) with `100px` question (`Where should we grow next?`), `44px` explanation (`MECG scopes market, customer, and prioritization questions with partner teams.`), and `36px` muted honesty note (`Example question, not a past client result.`).
   - **Artwork Integration**: Uses `art/strategy-crop.svg` (`viewBox="64 56 512 416"`) centered at `width: 650px` (`campaign.css:20`), filling the lower half of the `1080×1350` portrait canvas as a genuine focal anchor and eliminating the Round 1 lower-left quadrant void.

3. **`engagement.png` (`1200×630`) & `engagement-feed.png` (`390×205`)**:
   - **Layout & Hierarchy**: Landscape layout with `72px` headline (`Pro bono consulting.`) and `40px` body copy (`One academic semester. Scoped around a real organizational question.`) constrained to `max-width: 610px` (`campaign.css:24`), clearing the top of the footer rule (`copy bottom = 454.8px < footer top = 460.2px`).
   - **Artwork & Footer Fix**: Uses `art/handoff-crop.svg` (`viewBox="92 84 446 376"`) at `width: 390px; right: 64px; top: 110px` (`campaign.css:25`), respecting the `64px` right safe margin and fixing the Round 1 CSS specificity bug so the footer renders at `36px` (`line-height: 1.05`) across all three templates.

4. **`marketing-overview.png`**:
   - Renders the three `390px` feed cards inside a white (`#ffffff`) frame with `24px` vertical gaps and `24px` outer padding (`scripts/composition/render.mjs:13`), resolving the Round 1 tile-fusion defect.

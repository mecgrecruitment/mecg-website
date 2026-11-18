# Independent Council Confirmation — Round 2 (Gemini)

- **Reviewer:** Gemini (`gemini-4-argon`, high reasoning/effort)
- **Packet Root:** `/home/rahil/.t3/projects/main/data/mecg-language-review-20261116-r2`
- **Verified Manifest:** `manifest.json` SHA256 `dd757f5d97d3c9b4c452e2b8dec2c46d54b2c87f7cc9d7f26bab6698565d5494` (238 files verified, 0 mismatches)
- **Scope:** Scoped confirmation after the single shared repair (1/1 used). Read-only review of the revised source, canonical tokens, generated CSS, marketing specimens/exports, build/lint/test receipts, and visual captures against `baseline-source` and the Round 1 findings ledger (`evidence/reviews/FINDINGS.md`).

---

## Verdicts & Scores

| Surface | Verdict | Score |
|---|---|---|
| **(a) Implemented Local Website Language** | **APPROVE** | **9.4 / 10** |
| **(b) Local Marketing Kit (3 Exports + Specimen)** | **APPROVE** | **9.3 / 10** |

### Executive Summary
All required Round 1 defects across all three council seats (`P-01 / SOL-01 / C-01 / GEM-01`, `C-02`, `C-03`, `GEM-02 / C-05`, `M-01`, `M-02`, `M-03 / GEM-04 / GEM-05`, and `C-04`) have been cleanly and verifiably resolved within the single shared repair pass.

1. **Surface-Aware Focus Architecture (`P-01 / SOL-01 / C-01 / GEM-01 / C-03`):** `src/design/mecg-language.json` (v1.1.0) now defines canonical `surface` (`reading`, `working`, `brand`, `deep`, `navy`) and `focus` role mappings, which `scripts/design-language/tokens.mjs` compiles into `[data-mecg-surface="..."]` custom-property scopes in `src/app/language-tokens.css`. `src/app/public-language.css:9` consumes `outline: 2px solid var(--mecg-focus); outline-offset: 4px;`, eliminating selector-specificity wars. Every coloured surface (`PageIntro`, `MarketingSection`, `/work` closing panel, `SiteFooter`, `LogoConveyor`, `/contact` example-question callout, and Home's `.home-question` paper panel) declares an explicit `data-mecg-surface` attribute.
2. **Runtime Focus Proof (`C-02`):** `scripts/design-language/focus.mjs` and `evidence/focus-checks.json` record 120/120 passing computed focus-ring contrast checks across all five public routes at 1440px and 390px, including the conditional `/join#recruitment-updates` deep-surface interest form rendered via a local read-only synthetic `DRAFT` RPC fixture (`scripts/design-language/recruitment-fixture.mjs`). Visual inspection of `evidence/focus/work-closing-{1440,390}.png`, `join-hero-390.png`, `join-interest-390.png`, `home-conveyor-390.png`, `home-paper-390.png`, and `footer-390.png` confirms crisp white focus rings on brand blue (`7.78:1`), orange focus rings on deep (`6.09:1`) and navy (`8.57:1`), and blue focus rings on paper/white (`7.31:1` / `7.78:1`).
3. **Shared Arrow & Motion Consistency (`GEM-02 / C-05`):** `HomeProjectExplorer` (`src/components/home-project-explorer.tsx:215`), all six `/work#capabilities` rows (`src/app/(marketing)/work/page.tsx:108, 117`), `SiteFooter` (`src/components/site-footer.tsx:173, 182`), and `PageHandoff` now use `<PublicArrow />`, with shared hover translation and `prefers-reduced-motion: reduce` suppression in `src/app/public-language.css:37-39`.
4. **Marketing Provenance, Retitle & Specimen (`M-01`, `M-02`, `M-03 / GEM-04 / GEM-05`, `M-04`):** `src/lib/seo.ts` is included in the packet and read directly by `scripts/design-language/marketing.mjs` to derive `mecgmichigan.com/{join,contact,work}` with `destinationSource: "src/lib/seo.ts:SITE_URL"`. The 1200×630 landscape card (`png/engagement.png`) is retitled to `"Pro bono consulting."` / `"One academic semester."`, matching the supported offer without promising an unshown multi-step diagram. The specimen (`evidence/marketing/specimen-{1440,390}.png`) now renders on a white reading ground with bordered swatches for all 12 palette roles, all 5 `data-mecg-surface` focus panels (including an input on navy), explicit error and disabled input states, a 20px arrow system, and the right-aligned `+` disclosure SVG.

---

## 1. Confirmation of Original Required Findings

| Finding ID | Round 1 Trigger & Severity | Disposition | Verification Evidence in R2 Packet |
|---|---|---|---|
| **P-01 / SOL-01 / C-01 / GEM-01** | **High (Blocking, Website):** `[data-marketing] :is(...):focus-visible` in `public-language.css` overrode on-colour focus rules (`1:1` on `/work` closing CTA and `/join` blue hero; `1.38:1–2.48:1` on deep/navy sections and conveyor). | **RESOLVED** | `src/design/mecg-language.json:57-90` + `src/app/language-tokens.css:49-85` + `src/app/public-language.css:9` implement inherited `--mecg-focus` via `data-mecg-surface`. Visually confirmed in `evidence/focus/work-closing-{1440,390}.png`, `join-hero-390.png`, `join-interest-390.png`, `home-conveyor-390.png`, `home-paper-390.png`, and `footer-390.png`, plus 120/120 checks in `evidence/focus-checks.json`. |
| **C-02** | **Medium (Evidence):** Suite lacked runtime focus-contrast checks; static palette checks missed on-colour pairs; `lint.log` was 0 bytes. *(Note: Round 1 `checks.json` already contained 111 named objects, now expanded to 234).* | **RESOLVED** | `evidence/checks.json` records 234/234 named passing checks (114 in `verify.mjs` including `orange-ink/white`, `white/blue`, `white/deep` static contrast + 120 in `focus-checks.json`). `evidence/lint.log` records full command arrays, `exitCode: 0`, `stdout`, and `stderr` for `tokens.mjs --check`, `design-tokens.mjs`, `eslint`, and `resources.test.ts`. |
| **C-03** | **Medium (Language Spec, Both):** Canonical JSON lacked surface/focus roles; `LANGUAGE.md` misdescribed the blue `#254f9f` footer as dark; specimen lacked coloured surfaces. | **RESOLVED** | `src/design/mecg-language.json` owns `surface` and `focus` maps; `docs/brand/LANGUAGE.md:45, 73` accurately documents the surface matrix and identifies the footer as brand blue; `tokens.mjs --check` passes; website and marketing share byte-identical `mecg-language.json` / `tokens.json` (`sha256: a7bf38762a90...`) and `language-tokens.css` (`sha256: 771db7f81ea9...`). |
| **GEM-02 / C-05** | **Low (Website Component & Motion Consistency):** `HomeProjectExplorer` `"Discuss this question"` used an inline 18px SVG; `/work#capabilities` 6th item used a raw `→` while items 1–5 lacked hover translation; `SiteFooter` used raw `↗` glyphs. | **RESOLVED** | `src/components/home-project-explorer.tsx:215`, `src/app/(marketing)/work/page.tsx:108, 117`, and `src/components/site-footer.tsx:173, 182` all use `<PublicArrow />`. `src/app/public-language.css:37-39` applies shared hover translation and `prefers-reduced-motion` reset to `#capabilities li > a svg`. `docs/brand/LANGUAGE.md:43` scopes untouched route glyphs outside this migration. |
| **M-01** | **Medium (Marketing Provenance):** Printed URLs (`mecgmichigan.com/*`) lacked their authoritative source file in the Round 1 packet. | **RESOLVED** | `src/lib/seo.ts:3` (`export const SITE_URL = "https://mecgmichigan.com";`) and `public/logos/mecg-{color,white}.svg` are included in the packet and verified byte-identical. `scripts/design-language/marketing.mjs:4-7` parses `SITE_URL` from `src/lib/seo.ts` and records `"destinationSource": "src/lib/seo.ts:SITE_URL"` in `compositions.json`. |
| **M-02** | **Medium (Marketing Copy Clarity):** Landscape export (`png/engagement.png`) headline `"How a semester works."` promised a process that the two-sentence body did not explain. | **RESOLVED** | Retitled in `scripts/design-language/marketing.mjs:22` to `"Pro bono<br>consulting."` with body `"One academic semester."`. Visually verified in `output/mecg-design-language-v1/png/engagement.png`, `marketing-overview.png`, and `evidence/marketing/specimen-{1440,390}.png`. |
| **M-03 / GEM-04 / GEM-05** | **Low–Medium (Marketing Specimen):** Paper swatch invisible on paper ground; only 4 of 9 colours shown; no coloured surfaces, focus rings, error or disabled states; 24px arrow in specimen buttons; native `<details>` marker. | **RESOLVED** | `output/mecg-design-language-v1/language.css:5, 11-22` and `marketing.mjs:18, 29-34` set `body` to `--mecg-color-white`, add `1px solid var(--mecg-color-rule)` swatch borders across all 12 palette tokens, render all 5 surface/focus panels + navy input + error/disabled field specimens, use a 20px arrow SVG, and use the right-aligned `+` SVG disclosure icon. Visually confirmed in `evidence/marketing/specimen-{1440,390}.png`. |
| **C-04** | **Low (Website Evidence Wording):** Contact success check tested only `Name === ''` while claiming free-text input was cleared; full-page scroll captures showed sticky nav mid-image. | **RESOLVED** | `scripts/design-language/verify.mjs:30` asserts `reset.name === '' && reset.email === '' && reset.subject === contactDefaults.subject && reset.message === contactDefaults.message`. `CONTRACT.md:14` and `LANGUAGE.md:49` state this exact native-reset behavior. `evidence/screens/contact-{error,success}-390-viewport.png` and top-scrolled full-page captures (`contact-{error,success}-390.png`) eliminate sticky-header ambiguity. |

---

## 2. Confirmation of Optional Round 1 Items

- **GEM-03 (Low, CSS Token Hygiene — Partly Addressed):** `src/app/public-responsive.css:18, 65, 74, 75` now uses `var(--mecg-type-caption)` and `calc(100% - 2 * var(--mecg-gutter))`. A minor benign duplication of `@media (max-width: 767px)` `.home-cover` rules remains between `public-responsive.css:14-18` and `public-language.css:28-30` (`bottom: -28px` vs `calc(-1 * var(--mecg-space-8))` = `-32px`); `public-language.css` wins cleanly in cascade order with no visual defect.
- **M-04 (Low, Specimen Hover & Footer Arrow — Addressed):** `.primary:hover` in `output/mecg-design-language-v1/language.css:5` now keeps `background: var(--mecg-color-orange); filter: brightness(1.08)` matching the website, and `.marketing-artboard footer svg` (line 22) uses `color: var(--mecg-color-blue)` to match the action label.
- **C-06 / SOL-O1 / SOL-O2 / M-05 (Low, Retained by Documented Design Choice):** Desktop Contact illustration placement (`contact-1440.png`), 32px secondary destination scale in marketing exports, and explicit co-ownership between `mecg-language.json`, `tokens.mjs`, and authored composition CSS (`LANGUAGE.md:9`) are coherent, legible, and well within acceptable craft boundaries.

---

## 3. Remaining Objections / New Defects

**None.** No blocking or required defects remain in either `(a)` the implemented local website language or `(b)` the local marketing kit.

### Residual Non-Blocking Notes (Unrelated / Out of Scope)
- **Untouched Route Arrow Glyphs (`src/app/(marketing)/join/page.tsx`, `work/page.tsx:100`, `team/page.tsx`):** As explicitly bounded in `docs/brand/LANGUAGE.md:43` and `FINDINGS.md`, existing untouched route CTAs/links outside the modified files retain their text glyphs (`→`, `↓`) and are not claimed as part of this component migration.
- **Pre-Existing Uncommitted Baseline Details:** As noted in Round 1, the `Message` label in `contact-form.tsx` omits the `"Required"` text badge shown on `Name`/`Email`/`Subject` (unchanged from `baseline-source`), and `/work` engagement steps retain their established component-specific grid spacing (`LANGUAGE.md:29, 77`).

---

## 4. Evidence & Proof Boundaries

- **Verified in Packet:**
  - `manifest.json` SHA256 `dd757f5d97d3c9b4c452e2b8dec2c46d54b2c87f7cc9d7f26bab6698565d5494` (238/238 files match).
  - Byte-for-byte parity verified between website and marketing token/CSS/logo files.
  - Production Webpack build (`evidence/build-repaired.log`), source parity (`evidence/build-source-parity.json`), 46/46 public regressions (`evidence/public-regression.log`), 4/4 source/lint/unit-test checks (`evidence/lint.log`), and 234/234 combined verification and surface-focus checks (`evidence/checks.json`, `evidence/focus-checks.json`).
  - Direct visual inspection of all required focus captures (`evidence/focus/work-closing-{1440,390}.png`, `join-hero-390.png`, `join-interest-390.png`, `home-conveyor-390.png`, `home-paper-390.png`, `footer-390.png`), full-page and viewport screen captures (`evidence/screens/{home,work,contact}-{1440,390}.png`, `contact-{error,success}-390{-viewport,}.png`), specimen renders (`evidence/marketing/specimen-{1440,390}.png`), and marketing exports (`output/mecg-design-language-v1/marketing-overview.png`, `png/{recruitment,project-question,engagement}.png`).
- **Explicit Boundaries (Not Claimed by This Approval):**
  - Local Chromium/Linux verification against isolated production builds (`127.0.0.1:3157` and `127.0.0.1:3159` with synthetic local read-only `DRAFT` recruitment RPC and intercepted Contact POSTs).
  - Does not constitute live production deployment, Safari/Firefox/physical-device rendering proof, assistive-technology/screen-reader certification, live email delivery, social-platform crop testing, photo licensing verification, or institutional/board sign-off.

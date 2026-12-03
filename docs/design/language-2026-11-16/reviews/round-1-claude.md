# MECG shared language / round 1 / claude seat

Reviewer: Claude Opus 5.5, independent first-round seat. Read-only review of the frozen packet. No source, asset or test edits. No subagents, commits, messages or publication.

## Verdicts

| Surface | Score | Verdict |
|---|---|---|
| (a) Local implemented public UI language | **6/10** | **REVISE** |
| (b) Local marketing kit (3 exports + specimen) | **6/10** | **REVISE** |

Neither verdict is REJECT. The structure is sound: one canonical JSON generates the CSS, and the website and marketing copies are byte-identical. Identity is preserved, Contact behaviour is protected, and copy claims are mostly well sourced. The defects below can all be fixed within the one shared repair. Do not approve on the strength of 111/111 checks plus 46/46 regression tests: the suite contains no focus-visibility check, and the defect in C-01 affects more than one route.

## Packet integrity

- `sha256sum manifest.json` = `d131412b3e86c9b559f9099e6e6f48ccf351aaf3e8ea17846da894882a36e75f`. The manifest lists 197 files and every per-file hash matches (0 mismatches).
- Files on disk that the manifest does not list: `BRIEF.md`, `manifest.json` itself, and **`evidence/reviews/COUNCIL.md` (327 bytes)**. I did not read COUNCIL.md, so this review stays independent. The packet owner should confirm whether that file belongs in the frozen packet.
- Token byte parity verified: `src/design/mecg-language.json` = `output/.../tokens.json` (sha 288b9f47…) and `src/app/language-tokens.css` = `output/.../language-tokens.css` (sha 230cfe48…). The four marketing art SVGs are byte-identical to `public/brand/working-materials/`. I could not check the logo SVGs against `public/logos/`, because those files are not in the packet.
- Tooling note: the hub's `design_guard.py` PostToolUse hook printed "no design owner" warnings when I read packet CSS. This was read-only access and those files already declare `design-owner: MECG`. I took no action.

## Required defects

### C-01: High (blocking, website). The new focus rule overrides every existing on-colour focus role. P-01 is one case of a broader regression.

- **Trigger (Standards/cascade):** `src/app/public-language.css:9`, `[data-marketing] :is(a,button,input,textarea,select,summary):focus-visible { outline: 2px solid var(--color-mecg-blue) }`, has specificity (0,2,1). These pre-existing rules in the unchanged `globals.css` have specificity (0,2,0), so they all lose:
  - `globals.css:141`: `[class~="bg-mecg-blue"] :focus-visible { outline-color: white }`. Its own comment says navy/blue is under 3:1 on that field.
  - `globals.css:134-136`: `bg-mecg-navy`, `bg-mecg-navy/95` and `bg-public-deep` use orange (8.57:1 / 6.09:1).
  - `globals.css:671`: `.public-lit :focus-visible { outline-color: white }`.
  The baseline had none of these focus rules in public CSS (checked `baseline-source/src/app/studio-craft.css`), so this is a regression introduced by this task. The footer survives only because `.identity-footer :focus-visible` happens to have specificity (0,3,0).
- **Observable impact:**
  - **Work closing panel.** P-01, measured by the producer: rgb(37,79,159) ring on rgb(37,79,159), 1:1.
  - **Join hero** (`PageIntro tone="blue"` → `bg-mecg-blue`, visible in `screens/join-1440.png`). Three focus stops lose their ring: the primary "Check application availability" CTA, "View status and recovery" and "How we evaluate". The ring sits on the blue field at a 4px offset, so the contrast is #254f9f on #254f9f = **1:1**. This is the main membership task.
  - **Join "Get recruitment updates"** (`MarketingSection tone="navy"` → `bg-public-deep` #142c57, rendered when `showInterestForm`). Inputs and the button get a blue ring on #142c57 = **1.77:1**, below the 3:1 non-text minimum. The verifier fixture did not render this state, so it is unproven visually but certain from the cascade.
  - Contact and Work[slug] `.public-lit` question panels contain no focusable elements today, but the same failure applies to any future link placed in them.
- **Required fix:** make focus colour a surface role, not one global colour.
  - Recommended: a custom property that inherits through the surface, so specificity no longer matters. For example, `[data-marketing]{--mecg-focus: blue}`, `[data-marketing] :is(.bg-mecg-blue,.public-lit){--mecg-focus: white}` and `[data-marketing] :is(.bg-public-deep,.bg-mecg-navy,.bg-mecg-navy\/95){--mecg-focus: orange}`.
  - Keep `[data-marketing] .home-question.public-lit{--mecg-focus: blue}`. Home's paper panel stays paper, which avoids the producer's concern.
  - The global rule then uses `outline-color: var(--mecg-focus)`. The footer may stay orange (3.45:1 on #254f9f passes) or move to white (7.78:1) to match the other blue surfaces.
- **Missing proof:** a rendered keyboard probe of every focusable element inside a coloured surface on all five routes at 1440 and 390, including Join with `showInterestForm` true. Record outline colour against the computed background behind the offset ring, require ≥3:1, and capture native-resolution screenshots of the Work closing CTA and the Join hero CTA in their focused state.

### C-02: Medium (website evidence). The suite cannot detect C-01, and the 111 results cannot be audited.

- **Trigger:**
  - `scripts/design-language/verify.mjs` has no focus-visibility check. Its static contrast loop (line 50) tests only ink/paper, muted/paper, blue/paper, ink/orange and control-edge/paper. It never tests focus-ring/surface pairs (blue/blue, blue/#142c57, orange/blue, white/blue), orange-ink/white or white/blue text.
  - `evidence/checks.json` holds counts only (`checks:111, passed:111`, `results` is the integer 111). `verification.log` lists route names and "111/111", with no per-check names or values.
  - `evidence/lint.log` is 0 bytes and records no command or exit status.
- **Required fix:** add the C-01 probe and the missing contrast pairs, write per-check name/pass/value into `checks.json`, and record the lint command and exit code.
- **Missing proof:** a regenerated `checks.json` with named results.

### C-03: Medium (language spec, both surfaces). The canonical language cannot express the role that failed, and LANGUAGE.md describes the footer wrongly.

- **Trigger:**
  - `docs/brand/LANGUAGE.md` § Colour says "Focus uses a 2px blue outline … on light, orange on the dark footer." The rendered footer is **blue #254f9f** (`screens/*-1440.png`), not dark.
  - `src/design/mecg-language.json` has no surface roles (blue field, deep/navy field, lit panel) and no focus/on-colour roles. The surface vocabulary therefore lives only in legacy `globals.css`, which the new layer silently overrode.
  - Website and marketing are meant to share roles, but neither the JSON nor the specimen covers coloured surfaces.
- **Required fix:**
  - Add `surface` and `focus` (or `on-surface`) roles to the JSON, generated into `language-tokens.css`, and have the C-01 rule consume them.
  - Correct the footer description.
  - State which surfaces exist (white, paper, blue, deep, lit) and which text, link and focus colours belong on each.
- **Missing proof:** `tokens.mjs --check` passes with the new roles, and marketing still copies the updated bytes.

### M-01: Medium (marketing claim accuracy). The printed URLs have no source.

- **Trigger:** all three PNGs print `mecgmichigan.com/join`, `/contact` and `/work` (`scripts/design-language/marketing.mjs:16-18`, `compositions.json`). Nothing in the packet establishes that domain:
  - There is no `metadataBase`, SITE_URL or canonical host in `src/`.
  - The only "mecgmichigan" in the source is the Instagram handle `instagram.com/mecgmichigan`.
  - READ-ME's "Copy sources" list does not mention the URL.
  A wrong URL in a raster export cannot be corrected after posting.
- **Required fix:** cite the canonical public host from its authoritative source (the site's metadata/SEO config or verified DNS), record it in READ-ME and `compositions.json`, and re-export. If it cannot be verified, remove the domain and keep only the page action.
- **Missing proof:** the provenance line for the domain.

### M-02: Medium (marketing clarity). The engagement export's headline promises a process the body does not deliver.

- **Trigger:** `png/engagement.png`, "How a semester works." / "You bring the context. We bring a student team." The title promises a sequence, but the body is a two-sentence positioning line with no step, duration or outcome. At 390px feed width (`marketing-overview.png`) it reads as a slogan under a how-to heading. The site's own headings are "How a project works" (Home) and "How an engagement works" (Work). "Semester" is a new framing, even though "One academic semester" is an existing Home fact.
- **Required fix:** pick one of two options.
  - Keep the how-to title and show the four existing step names. "Explore fit · Scope the project · Build the evidence · Recommend and hand off" are already public copy.
  - Or retitle so the headline matches the paraphrase, for example by making "You bring the context. We bring a student team." the headline and moving an existing fact such as "Pro bono · one academic semester" into the body.
  Either option stays within existing public copy, with no new numbers.
- **Missing proof:** a re-exported PNG checked at native size and at 390px.

### M-03: Low-Medium (specimen, both surfaces). The specimen omits the states and surfaces where the language failed.

- **Trigger:** `evidence/marketing/specimen-1440.png` / `-390.png` and `output/.../index.html`:
  - The **paper swatch (#f5f8fd) sits on a #f5f8fd page and is invisible** at both widths.
  - Only 4 of 9 colour roles appear. orange-ink #a83e0b, muted, rule, control-edge and white are missing.
  - Components are shown only on a light ground. There is no blue/deep panel, no focus ring, no error field and no disabled field, and the `<details>` uses the native ▶ marker rather than the site's right-aligned +/chevron.
  - LANGUAGE.md makes white the main reading surface, yet the specimen sets the whole page on paper.
- **Required fix:**
  - Give the swatch an edge (or a white specimen ground) and show all nine roles with their intended pairings.
  - Add a blue-surface CTA in its focused state, a navy section with an input, an error field using the danger roles and a disabled field.
  - Match the site's disclosure affordance.
- **Missing proof:** a re-rendered specimen at 1440 and 390.

### C-04: Low (website evidence wording). "Success clears free-text input" overstates what was tested.

- **Trigger:** the `verify.mjs` success check tests only `Name === ''`. In `screens/contact-success-390.png`, Subject and Message are back to their prefilled defaults ("Data Analytics project inquiry" / "Example question we started from: …"), because `form.reset()` restores `defaultValue`. The success line is 14px muted text under an unchanged, enabled "Send message" button. CONTRACT.md says a "successful confirmed response clears text". This reset behaviour is pre-existing (this task only changed classNames and spacing in the form), but the evidence describes it inaccurately.
- **Required fix:** correct the contract and check wording ("clears entered name/email; restores the prefilled subject/question"), or test every field.
- **Optional, pre-existing:** make the success status more prominent and consider not re-filling the example question, which invites an accidental duplicate send.

## Recommended (non-blocking) improvements in this task's scope

- **C-05 (Low): the arrow system is incomplete.** LANGUAGE.md promises "one 20px arrow system". `home-project-explorer.tsx` was modified in this task but its "Discuss this question" button still uses the old inline 18px SVG. The Join hero CTA, Team, Work[slug] and the footer (≈8px ↗) still use text glyphs. Fix: migrate at least the files this task touched, and either migrate the shared footer and Join or narrow the doc's claim.
- **C-06 (Low): Contact desktop artwork pushes the task column apart.** `screens/contact-1440.png`: the new 240px `contact.svg` pushes "What happens next" about 228px lower than baseline and leaves about 340px of empty space under "Send message" in the right column. Consider placing the art after the follow-up text, shrinking it, or omitting it at desktop as you already do on phone.
- **M-04 (Low): CTA and hover roles differ between surfaces.** The website's primary action is an orange button with a `brightness(1.08)` hover. The specimen's `.primary:hover` inverts to ink/white, and marketing footers pair a blue label with an ink arrow. Align the specimen hover with the site, and use one colour for the label and its arrow.
- **M-05 (Low): `language.css` has hard-coded values.** It uses literal 32px, 24px, 470px and 180px despite the `marketing.label` and `gap` tokens, and the landscape profile (64px title / 44px body / 48–64px padding) is documented but not tokenized. Add a `marketing.landscape` group.
- The heavy decorative SVGs (`operations.svg` 261 KB, `analytics.svg` 96 KB) load on explorer selection. Consider optimizing them.

## Pre-existing / unrelated (not charged to this task)

- The Message field is required but lacks the "Required" marker that the other fields show (also in baseline).
- The Work "How an engagement works" steps keep 60–80px gaps between number, title, copy and "You get", which conflicts with the new proximity table. These may count as the documented "engagement geometry" exception. If so, say so explicitly.
- The footer meta line uses a monospace face outside Archivo/Source Sans, and on Home phone the stat values are misaligned (70+ vs 30+).
- Home question `h3` renders in light Source Sans rather than Archivo (unchanged from baseline).

## Evidence limits

- **The baseline captures came from a dev server.** The Next dev overlay "1 Issue" badge is visible, and the Home phone hero photo did not load. The current captures came from a production build, so pixel comparisons carry that asymmetry.
- Chromium/Linux only. There was no screen-reader, physical-device, platform-crop or live-email proof, and none is claimed. I did not independently re-run the build or tests. I relied on the logs plus my own source, cascade and contrast analysis (WCAG relative-luminance computation) and native-resolution crops of every listed PNG.
- Photo rights, audience acceptance and organizational approval are not established by this review.

## What I checked and confirmed sound

- Contact preserves its error association, sending lock, retry request identity and recoverable-error retention (verifier source plus the error/success captures).
- The Home explorer keeps `aria-pressed`, keyboard activation and the question-bearing contact URL. Artwork has `alt=""` and no focus stops.
- Private routes do not import the public token or composition modules. The `ResourcesPage` default-argument removal and the `({})` test calls are minimal, and the auth/filter logic is unchanged.
- Marketing copy matches the existing Join eligibility and Strategy text. The "Example question, not a past client result" disclosure appears at body size in muted ink and stays readable at 390px. The exports contain no dates, open status, numbers, people, testimonials or endorsement. Exports match their declared dimensions, and the copy clears the footers.

## Repair ledger (for the single shared repair)

1. C-01 + C-03: surface-scoped focus role in the JSON/tokens, with a cascade-independent rule and a corrected LANGUAGE.md.
2. C-02: a rendered focus probe across all coloured surfaces and routes (including Join with the interest form), the missing contrast pairs, and named per-check results.
3. M-01: a source for the URL, or remove it.
4. M-02: engagement headline and body agree, using existing copy only.
5. M-03: specimen with a visible paper swatch, all roles, and the on-colour/focus/error/disabled states.
6. C-04: corrected success-check and contract wording.

Confirmation scope after repair: focused-state screenshots (Work closing, Join hero, Join interest form, footer), the regenerated `checks.json`, the token `--check`, the re-exported engagement PNG plus the 390 overview, and the re-rendered specimen.

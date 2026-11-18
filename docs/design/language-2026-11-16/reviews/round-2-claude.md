# MECG shared language / round 2 (final scoped confirmation) / claude seat

Reviewer: Claude Opus 5.5, the same seat as round 1. I did this review myself, read-only. I made no edits other than this file, used no subagents, and made no commits, messages, publication or watchers. Scope: the one shared repair (1/1 used) and the checks it invalidated. This is not a new design exploration.

## Verdicts

| Surface | Score | Verdict |
|---|---|---|
| (a) Local implemented public website language | **8.5/10** (r1: 6) | **APPROVE** |
| (b) Local marketing kit (specimen + 3 exports) | **8.5/10** (r1: 6) | **APPROVE** |

Both approvals cover only the local UI and the local draft kit. They are not institutional acceptance, deployment, publication, photo or mark licensing, or an assistive-technology conformance claim. Neither surface has an open blocking objection. The remaining items below are Low and non-blocking. No further repair loop is available, and none is needed for these verdicts.

## Packet integrity

- `sha256sum manifest.json` = `dd757f5d97d3c9b4c452e2b8dec2c46d54b2c87f7cc9d7f26bab6698565d5494`, which matches the brief. I hashed all **238** listed files: 0 mismatches, 0 missing.
- Files on disk that the manifest does not list are exactly the declared administration set: `BRIEF.md`, `manifest.json`, `authority/round-1-brief.md`, `evidence/reviews/COUNCIL.md` and `evidence/reviews/delegates-round-1.json`. I did not read COUNCIL.md or the delegates receipt.
- Byte parity checks:
  - `src/design/mecg-language.json` = `output/.../tokens.json`.
  - `src/app/language-tokens.css` = `output/.../language-tokens.css`.
  - Both kit logos = `public/logos/*`.
  - All four kit art SVGs = `public/brand/working-materials/*`.
- `reviews/round-1-*.md` are byte-identical to `evidence/reviews/round-1-*.md`.
- Tooling note: the hub `design_guard.py` hook again printed "no design owner" warnings on read-only access to packet files that declare `design-owner: MECG`. I took no action.

## Original required findings: disposition

| ID | r1 sev | Status | Evidence I checked |
|---|---|---|---|
| **C-01** (≡ P-01, SOL-01, GEM-01) | High | **RESOLVED** | See "C-01 detail" below. |
| **C-02** | Medium | **RESOLVED** (one sub-claim withdrawn) | See "C-02 detail" below. |
| **C-03** | Medium | **RESOLVED** | The JSON gained `surface` and `focus` maps and `deep`/`danger`/`danger-wash` colours. `tokens.mjs --check` exits 0 (lint.log). LANGUAGE.md now calls the footer "blue" and has a surface matrix. The marketing copies are byte-identical. |
| **M-01** | Medium | **RESOLVED** | See "M-01 detail" below. |
| **M-02** | Medium | **RESOLVED** | The landscape card now reads "Pro bono consulting." / "One academic semester.", and both phrases are existing public facts (Home hero and process facts). The headline no longer promises a process. Checked at native 1200×630 and in the 390 overview. |
| **M-03** (≡ GEM-04/05) | Low-Med | **RESOLVED** | See "M-03 detail" below. |
| **C-04** | Low | **RESOLVED** | The check is now named "success clears Name/Email and restores prefilled Subject/Message", with detail values recorded. `contact-success-390-viewport.png` shows the restored Subject/Message and the success line. `contact-error-390-viewport.png` shows retained answers and the recovery text. CONTRACT and LANGUAGE use the same wording. |
| **GEM-02 / C-05** | Low | **RESOLVED within the stated scope** | See "GEM-02 / C-05 detail" below. |
| GEM-03, M-04, C-06, SOL-O1/O2, M-05 | optional | Addressed or retained with limits, as in the ledger | M-04 is verified: `.primary:hover` keeps orange with `brightness(1.08)`, and the artboard footer svg is blue like its label. SOL-O2 is closed by the explicit co-ownership paragraph in LANGUAGE.md. C-06 is retained (see R2-04). |

### C-01 detail

- **Source.** The focus colour is now an inherited `--mecg-focus` resolved from `[data-mecg-surface]`. Its values are generated from the canonical JSON: brand→white, deep/navy→orange, reading/working→blue. The public rule `public-language.css:9` uses `outline: 2px solid var(--mecg-focus)`, so specificity no longer decides the colour.
- **Surfaces declared.** PageIntro (blue→brand, paper→working), MarketingSection (navy→deep, softBlue→working), the Work closing panel, the Contact question panel, the footer (brand) and the conveyor (navy). The Home `.home-question.public-lit` is declared `working`, which is correct because that panel is paper.
- **Coverage sweep.** I grepped for every coloured class (`bg-mecg-blue`, `bg-public-deep`, `bg-mecg-navy`, `public-lit`, tone blue/navy) in public source. The only undeclared instances contain no focusables or have been made transparent:
  - Work `dl.public-lit`.
  - Join `.join-evaluation-support > .public-lit`, which has `background:none`.
  - The Work[slug] aside panel.
  - The Work[slug] navy `<ul>`, which inherits `deep` through MarketingSection.
- **Higher-specificity leftovers** sit on light grounds and agree with the role: `.home-process :focus-visible` blue on paper, `#selected-client-profile` blue on white, and the studio-craft input rule, whose offset and colour are superseded by the later rule.
- **Runtime.** `focus-checks.json` passes 120/120 with named results:
  - Join hero links: all three (CTA, "View status and recovery", "How we evaluate") are white on #254f9f at **7.78:1**, at both widths.
  - Conveyor pause: orange on #070d1f at 8.57:1.
  - Footer: every link white at 7.78:1.
  - Join interest form: all six controls orange on #142c57 at 6.09:1.
  - Light regressions: the Home paper panel is blue at 7.31:1 and the Contact input is blue at 7.78:1.
- **Pixels.** I inspected `work-closing-{1440,390}`, `join-hero-390`, `join-interest-390`, `home-conveyor-390`, `home-paper-390` and `footer-390`. Every ring is plainly visible, offset clear of the control, with no clipping.

### C-02 detail

- **Repaired.** `checks.json` holds 234 named result objects (114 behaviour/static plus 120 focus), all passing. `lint.log` records the command array, exitCode, stdout and stderr for the token check, the design-token scan, eslint and the ResourcesPage test, and every exit code is 0. New static pairs were added: orange-ink/white, white/blue and white/deep.
- **Withdrawn sub-claim.** My round-1 statement that the r1 `checks.json` "holds counts only" is disputed by the ledger. The r1 file (sha `13ee0070…`) is not in this packet, so I cannot re-inspect it here. I withdraw that sub-claim. The verdict-relevant part of C-02, that the suite could not detect C-01, was true in r1 and is now fixed.

### M-01 detail

- `src/lib/seo.ts:3` sets `SITE_URL = "https://mecgmichigan.com"`, and the same file feeds metadataBase and the canonical URLs.
- `marketing.mjs:4-6` reads that literal by regex and throws if it is missing.
- `compositions.json` records `destinationSource: "src/lib/seo.ts:SITE_URL"` for all three cards, and READ-ME cites it. Each card adds only its existing route.

### M-03 detail

`specimen-1440` (native crops) and `specimen-390` show:

- a white ground, with the bordered paper swatch now visible;
- all 12 palette roles;
- five surface panels, each with its focus pairing, plus an input on navy;
- a danger error field with associated text;
- a disabled field with an explanatory label;
- a "Sending…" state;
- a `+` disclosure, rotated when open.

Specimen arrows are 20px and match `PublicArrow`. No phone overflow, by check and by eye.

### GEM-02 / C-05 detail

- The Explorer CTA, all six Work capability rows, the footer (CTA and nav), PageHandoff and the Work hero CTA use `PublicArrow`. The Work native crop shows six identical arrows.
- Shared hover travel and the reduced-motion removal are in `public-language.css`.
- LANGUAGE.md narrows the claim to "migrated actions" and lists untouched route glyphs as outside the migration. See R2-03.

## Remaining objections (all Low, non-blocking, stable IDs)

- **R2-01 (Low, website evidence).** The conditional Join interest-form proof ran on a Next **dev** server, not the production build.
  - Trigger: `interest-fixture.log` shows "○ Compiling /join …", and the Next dev "N" badge is visible in `focus/join-interest-390.png`.
  - The brief says the source is identical, and the measured values match the declared role. Even so, dev and production CSS chunk ordering can differ.
  - Missing proof: one production-mode (`next start`) run of the same fixture. I am confident the result holds because the rule is order-independent: an inherited variable on a single rule.
- **R2-02 (Low, evidence disclosure).** A third harness failure is preserved in a log but not described in PRODUCER-FINDINGS.
  - Trigger: `verification-repaired-route-announcer.log`, where `getByRole('alert')` also matched Next's `#__next-route-announcer__`.
  - PRODUCER-FINDINGS describes only the menu-locator and fieldset harness failures. The fix scopes the locator to `form` (`verify.mjs:28`), and the run passed afterwards (`verification-repaired.log`, 234/234).
  - This is not an implementation regression. It is only a one-line disclosure gap.
- **R2-03 (Low, optional, website).** Text-glyph arrows remain on untouched routes. They are documented as outside the migration, so this is a craft-consistency preference, not a spec breach.
  - Join hero: "→" and "↓".
  - Work hero: "See example questions ↓".
  - Work[slug]: "→" and "←".
  - Team.
- **R2-04 (Low, optional, website; was C-06).** The Contact desktop artwork still leaves about 300px of empty space under "Send message" in the right column (`screens/contact-1440.png`). It is retained deliberately. It is a tradeoff, not a defect.
- **R2-05 (Low, optional, both).** The legacy surface focus rules (`globals.css:134-141`, `:671`, `studio.css:2`) now duplicate the canonical roles inside `[data-marketing]`. They are harmless, because the later rule wins and the resolved colours agree. However, they are a second source that a future edit could mistake for authority. Possible cleanup: scope them to non-public use or add a comment. This is outside the minimal repair.
- **R2-06 (Low, optional, marketing).** The membership card's action "Explore MECG" points to `/join`. A label naming the destination, such as "See how to join", would match its URL as precisely as the other two cards do. This was unchanged in r1, and I did not flag it then. It is a wording preference, not a factual error.
- **SOL-O1 (Low, optional, marketing).** It is retained: the CTA and URL group at 32px reads as quiet at feed width, especially on the landscape card. It is legible in the 390 overview.

## Missing proof / limits (not charged as defects)

- **Browsers and devices.** Chromium on Linux only. No Safari or Firefox, physical devices, screen readers or real platform crops.
- **Focus contrast method.** Focus contrast is measured against the nearest painted ancestor, not the pixel under the offset ring. That is correct for the current geometry, where rings sit in their surface, and my visual inspection agrees.
- **Work[slug].** `/work/[slug]` is not in the focus probe. By source it has no focusables on a coloured surface.
- **Domain.** `SITE_URL` is the codebase's canonical host. Live DNS and hosting were not verified, so a publication-time check of the printed URLs is still required.
- **Baselines.** The baseline renders came from dev and the current renders from production. Dev overlays and delayed photos are capture asymmetry, not improvements, as disclosed.
- **Re-runs.** I did not re-run the build or the browser suites. I relied on the recorded logs, my own source and cascade analysis, WCAG contrast arithmetic, and native-size inspection of every listed image.

## Pre-existing / unrelated (not charged)

- The Message field has no "Required" marker (still visible in `contact-1440.png`).
- On Home phone, the 70+ and 30+ stat values are misaligned.
- The Home question `h3` renders in light Source Sans.
- The footer meta line uses a monospace face.
- The footer title's −0.035em tracking reads tight at 32px. This is unchanged from the baseline `identity.css` and `studio-craft.css`.

## Summary

The shared repair fixed the root cause rather than patching symptoms. Focus is now a canonical, inherited surface role that the website, the generated CSS and the marketing specimen all share. The proof is runtime evidence on every coloured surface plus visible captures. The marketing kit's claims are sourced, its specimen demonstrates the surfaces and states where the language failed, and the landscape card now says only what the site supports. I approve both surfaces. Six Low items remain, listed above for the owner's discretion, and none of them blocks approval.

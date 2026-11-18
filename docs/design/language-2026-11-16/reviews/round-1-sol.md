# MECG language — independent Sol initial review

Reviewer: gpt-6.1-sol, high reasoning. Initial round only; no other council findings read. Read-only review except this report. No repairs performed.

## Decision

| Surface | Verdict | Score |
| --- | --- | --- |
| Local implemented public website language | **REVISE** | **7.5/10** |
| Local marketing kit and three image compositions | **APPROVE** | **8/10** |

The website has a required keyboard-focus correction. The marketing verdict covers these local specimens, not publication, institutional acceptance, photo rights, platform crops or future compositions. Shared-language approval overall remains pending the website repair and scoped confirmation.

## Packet integrity and inspection

Verified manifest.json SHA256 **d131412b3e86c9b559f9099e6e6f48ccf351aaf3e8ea17846da894882a36e75f**. Independently hashed all **197** listed files: **zero mismatches**. Independently compared website JSON/CSS against marketing tokens.json/language-tokens.css: byte-identical pairs.

Read CONTRACT, CURRENT-IDENTITY, LANGUAGE, canonical JSON, packet authority references, the 513-line task-baseline.diff, changed components, public composition CSS, token/marketing generators, verification script, ResourcesPage change and its test. Compared against the saved local baseline, not git HEAD. Original absolute provenance paths were not accessed.

Actually viewed the PNGs: Home/Work/Contact desktop and phone; Team/Join desktop and phone; all six baseline renders; Contact error/success phone; both component/specimen widths; all three individual marketing exports at native dimensions and the 390px-per-export marketing overview. All visual judgments concern the pinned files, not an imagined live deployment.

The packet records a passing production Webpack build, 46 public regressions, 111 new checks and built-source parity. I inspected the recorded checks and test implementation; I did **not** independently rerun the application, build or interaction suite. The known focus probe is actual recorded Chromium evidence; additional affected surfaces below are established by source/cascade analysis and their rendered backgrounds, with fresh runtime confirmation still required.

## Required finding

### SOL-01 — Medium — The new default focus rule defeats existing on-colour roles

**Standards:** a keyboard focus indicator must remain distinguishable on its actual adjacent surface. **Spec:** the shared language must preserve keyboard usability and meaningful surface-dependent states.

**Source:** src/app/public-language.css:9–10, loaded last by the marketing layout; globals.css:134–143; conveyor.css:7 and :16. Related rendered evidence: work-1440/390, join-1440/390, home-1440/390; evidence/focus-probe.json.

**Confirmed known manifestation (producer P-01):** Tab to the orange Discuss a project link in Work’s blue closing panel. The recorded outline and surface are both rgb(37,79,159), **1:1**. The offset places the outline in the blue panel, not against the orange button. An attractive default screenshot and 111 passing checks do not cure this.

**Independently identified additional manifestations of the same root defect:**

- Join’s blue PageIntro contains Check application availability, View status and recovery, and How we evaluate. The pre-existing `[class~="bg-mecg-blue"] :focus-visible` white role loses to the new rule: the new selector has specificity (0,2,1), versus (0,2,0). These links therefore receive blue outlines on the blue hero, also **1:1**. This is especially consequential for the text links, which cannot rely on a coloured button rectangle to locate the active control.
- Home and Join’s dark placement conveyor has an explicit orange pause-button focus role in `.conveyor-toolbar button:focus-visible`. The new rule has the same specificity (0,2,1) and loads later, replacing it with blue. Blue #254f9f against navy #070d1f is only **2.48:1**, independently calculated from the packet colours. This invalidates an existing surface-specific treatment outside the closing CTA.

These are one root finding and one shared repair, not three unrelated requests. The footer’s more-specific orange override survives; the Home paper service panel correctly needs a light-surface focus treatment. Do not restore white on every `.public-lit` instance: that class is also used on paper/transparent surfaces.

**Required fix:** implement focus roles tied to actual light, blue and dark surfaces, retaining blue on light and a clearly contrasting white/orange role on blue/navy. Cover the Work closing CTA, all Join hero links, conveyor pause/resume and footer, without changing private layouts or turning the Home service panel dark. Update LANGUAGE’s focus guidance to describe the on-colour role.

**Missing proof / acceptance:** fresh computed-style and contrast checks plus visible keyboard-state captures on these surfaces at desktop and phone, with at least 3:1 indicator contrast against the actual adjacent background. Check light Home service-panel focus and light Contact inputs as regressions. The present suite tests menu/service behavior and static palette pairs but never checks this focus/surface matrix. Source analysis identifies the Join/conveyor regressions; fresh browser evidence must confirm their correction.

## What works

The refinement preserves MECG’s gear mark, blue/orange identity, Archivo/Source Sans pairing and real documentary photography. The principal tasks are easy to find. Desktop content edges now align at a consistent 1200px; phone gutters and stacked forms remain comfortable. The service artwork supports an already-readable question rather than replacing evidence or introducing another focus stop. The page structures retain meaningful lists and section rhythm rather than becoming collections of floating cards.

The baseline comparison shows a restrained refinement, not a rebrand. Most hierarchy and content existed before this task. The new artwork adds a recognisable connection to marketing; form spacing and button geometry are more consistent. Baseline phone photos were blank in the supplied captures while current photos resolve; this establishes a capture difference, not proof that this task fixed image loading. The larger desktop Contact illustration also pushes the follow-up explanation lower; that is a tradeoff, not a blocker because the form starts immediately alongside it.

The error capture visibly retains entered answers and supplies recovery text. The success capture supplies explicit confirmation. I accept the documented sticky-header full-page capture limitation and do not misreport it as duplicate navigation. Retry identity, sending locks and error focus are supported by the recorded intercepted-response checks, not by screenshots alone. No claim of real delivery follows.

The marketing compositions have a clear headline/body/action hierarchy, adequate separation from illustration and no observed clipping. The 390px overview retains the essential eligibility copy and the explicit example-not-result disclosure. Recruitment does not invent a live application window; Strategy makes no fabricated result claim; Engagement’s shortened line is documented as a paraphrase. The original figures remain conceptual objects rather than substitutes for clients, members or deliverables.

Canonical roles cover more than spacing: colour, measure, control geometry, type, motion and reading-distance adaptation. The generated copies agree. The CSS split preserves the broad route structure and import order. The ResourcesPage correction removes only the default argument and updates direct calls to pass `{}`; membership checks/filtering are unchanged in the diff and still exercised by its existing test. I found no new required TypeScript/authorization correction in that scoped change. Historical casts/test harness choices are not findings against this task.

## Optional improvements, not approval blockers

- **SOL-O1 — Low, marketing reading distance:** CTA and URL text is 32px in the exports, equivalent to about 11.6px at 390px for the square/portrait and 10.4px for landscape. It is readable in the inspected overview but the action is markedly quieter than the body. Consider enlarging the destination/action group, especially on the landscape export. Keep short copy and safe margins; do not reduce the example disclosure. This follows the supplied size rules today, so it is an improvement rather than a specification violation.
- **SOL-O2 — Low, token ownership:** responsive title/heading/section formulas and easing live as literals in tokens.mjs, while typography family/weight and landscape adjustments live in CSS. The current output is coherent, but “one canonical JSON” overstates how much of the language that file owns. Either move shared semantic formulas into the canonical data or document the generator/composition CSS as explicit co-owners. No additional abstraction is necessary for approval.

No independent required marketing defect found. Do not manufacture a redesign requirement to obtain a lower score or symmetrical verdicts. One shared repair and one fresh scoped confirmation maximum remain the governing budget.

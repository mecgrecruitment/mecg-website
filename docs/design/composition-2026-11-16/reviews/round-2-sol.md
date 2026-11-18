# Sol — final scoped confirmation, round 2

Seat: sol. Independent inspection performed by this reviewer; no delegates. One shared repair **1/1 used**. This is the authorized confirmation, not a new design exploration or another repair round.

| Scope | Verdict | Score |
|---|---|---|
| Website composition | **REVISE** | **7.2/10** |
| Marketing applications | **APPROVE** | **8.0/10** |

The website is substantially better than round 1: the offer and people are explicit, evidence arrives early, and only the meaningful service composition retains the interactive sheet treatment. However, the repaired selector layout visibly fails at 320px. Marketing now has substantive geometry changes and earns approval independently of the website. Approval covers these local composition artifacts only, not publication or institutional acceptance.

## Integrity, method and evidence

Independently calculated `manifest.json` SHA256: `8ff2b4c8b459caa4166d1a9624af62440d038b937754da66b83672c339802934`. **298/298** listed files exist and match their hashes; zero mismatches.

Read the original brief, CONTRACT, PRODUCER, current identity/LANGUAGE/COMPOSITION, all three original reports, the repair ledger, task diff, changed-source list, relevant explorer/artwork/CSS and interaction-check source, and build/source/behavior receipts. Used the design-system-workflow and art-direction guidance under MECG's established identity; its explicit type ceiling, fonts and palette take precedence over generic skill prescriptions.

Actually inspected current Home/Work/Join/Contact full-page PNGs at **1440, 390 and 320**, with native crops for changed details; original-before and round-1 opening/composition comparisons at desktop and phone; **all ten** 320/390 selected-service crops; the mid-play frame; twelve supplied focus proofs; supplied article pages **32–35**; all three current native marketing PNGs, all three individual 390px feed exports and the overview, plus native prior-marketing comparison. Native 320 selector and Work handoff crops were decoded independently through ImageMagick in memory. No image files were created. An attempted PIL crop was unavailable; it produced no evidence or file. No live browser/server, source edits, test reruns, commits or external actions.

Producer receipts, not fresh tests by this reviewer: `build-repaired.log` records successful Webpack production compilation and TypeScript; `build-source-parity.json` reports no mismatches; `source-checks-repaired.json` records ESLint exit 0. `verify-confirmation.log` is the final **220/220** receipt; `verify-repaired-final.log` still records **219/220**, superseded as PRODUCER explains. `interaction-checks.json` records **29** passing assertions; `public-regression-repaired-complete.log` records **46** passing public tests. These do not override the visible narrow-layout failure.

## Required residual — SOL-W01 remains partially unresolved

**SOL-W01 — Medium: repaired selector rows crowd and overlap at 320px.**

Location: `src/app/public-composition.css`, `.service-selectors > button` and its phone override, interacting with `.home-topic-list` padding/grid and the title/question text. Trigger: Home at 320px, with any service selected. Exact proof: `evidence/screens/home-320.png` and `service-{Strategy,Operations,Data,Product,Marketing}-320.png`.

The fixed **80px height** decouples the list from the illustration, but does not accommodate wrapped content. With Strategy selected, the Operations title wraps to two lines and its question to two more. Its number/title intrude above the row boundary, its question crosses the next rule, and “Data Analytics” begins against that overflow. The Data question and Product question also run across their row rules. Selecting Operations removes its own question through the existing selected-state rule, but other wrapped rows remain crowded. This is visible within the page even though document horizontal overflow is false.

At 390px, the same list fits cleanly; at 1440px, independent 96px rows restore scanning and no longer stretch with the art. The initial SOL-W01 exhibition/proof-delay issue is therefore mostly repaired, but its narrow-layout acceptance condition is not met. This is a demonstrated consequence of the changed row treatment, not a demand for a different identity or more illustration.

Correction required for a future authorized change: allow rows to grow with their actual wrapped contents at narrow widths while preserving independence from the example, or make a coherent narrow presentation that fits the existing readable type. Do not reduce type just to meet a row-height ceiling.

Missing proof: checks currently assert row height <=110px and document horizontal overflow only. They do not assert that each visible title/question stays inside its button or remains separated from adjacent text. The passing receipt includes 80px row heights at 320, which explains why it misses this failure. Closure needs exact 320px renders for all five selections and a content-containment/non-overlap check. No repair is performed or additional review loop authorized here.

## Disposition of every original required finding

| Original ID | Confirmation |
|---|---|
| SOL-W01 | **Partially resolved; remains open** for the narrow selector defect above. Hero sheet removed, all five selectors precede the example on phone, proof moves before explorer/process. |
| SOL-W02 | **Resolved.** Plain pro bono headline and explicit “student-led consulting group” restored, with real PwC photo and readable phone copy. |
| SOL-W03 | **Resolved.** Join's blue invitation again shows actual members immediately; chair now accompanies the eligibility explanation, not a replacement hero. Distinct status band remains. |
| CL-01 | **Resolved.** Opening headline states the offer. |
| CL-02 | **Resolved.** Duplicate hero sheet and its jump link removed; no competing third hero action. |
| CL-03 | **Partially resolved.** Desktop art-driven stretching removed; 320 rows now need content-driven accommodation as described in SOL-W01. |
| CL-04 | **Resolved.** Added numbered story labels removed; meaningful local service/process sequences remain. |
| CL-05 | **Resolved.** Current CSS caps relevant h1 at64px; receipt confirms Home64px desktop/38px phone. |
| CL-06 | **Resolved.** Real Join photography and blue/status contrast restored; chair is beside eligibility. |
| CL-07 | **Resolved.** Visible “MECG at a glance,” early30+ line, stats and clients precede explorer. Desktop proof begins around721px; phone around865–872px per receipts, corroborated visually. |
| CL-08 | **Resolved in placement/source and1440/390 renders;320 artwork proof incomplete.** Work intro pseudo-card removed; Handoff belongs to actual step04. See capture limit below. |
| CL-M1 | **Resolved in the new artifacts.** Material geometry/scale changes, eligibility adjacency, enlarged centered map, separate feed files and overview gutters are observable. |
| GEMINI-R1-01 | **Resolved.** Repeated intro pseudo-cards removed. Only real linked service composition receives material-scene interaction; static Work/Join images do not mimic linked footers. |
| GEMINI-R1-02 | **Resolved.** Link uses visible action+selected heading via aria-labelledby and approach via aria-describedby; filled action restored. Five exact-name/destination receipts support this source change. |
| GEMINI-R1-03 | **Resolved.** Conflicting story numbering removed. |
| GEMINI-R1-04 | **Resolved.** Home professional and candid community photos restored to their roles; early client evidence and Join people restored. |
| GEMINI-R1-05 | **Resolved.** New marketing separates copy/art, preserves destination space/right safe margin, sets36px footer roles and gives overview24px white gutters. |

## Composition judgment and retained disagreement

The current website uses images more selectively. Home's professional photograph identifies who does the work; the Strategy field connects a readable question, approach, map and Contact destination. Work's handoff belongs to a real process step, and Join's chair has a nearby eligibility meaning. Contact's restraint remains an improvement on desktop; its phone opening was already similar before this task. This resolves the repeated decorative-box problem without pretending the original baseline lacked useful content.

The supplied article's important relation is content/object/destination and meaningful interaction. It itself shows bounded image fields; “no boxes anywhere” would be an invented requirement. MECG's linked explorer is a defensible2D adaptation. I do not infer an independently verified Granola implementation or equivalent motion quality from the article screenshots.

I retain the historical disagreement: Sol approved round-1 marketing at7.5/10 while Claude and Gemini required revision. Their criticism that v2 scarcely changed the prior kit was well-supported; my earlier approval judged usability of those actual drafts, not transformation. The present chair is visibly larger and beside eligibility, the map occupies a deliberate centered field below the explanation/disclosure, and the landscape handoff clears the destination footer. Individual feed files are readable. This is stronger and materially changed, so marketing earns8.0/10 without requiring website approval.

## Optional preferences, proof limits and stopping condition

- **SOL-P01, optional:** Work step04's added object displaces its heading below the other desktop step headings. The meaning is clear, but aligning the text hierarchy would improve comparison. This does not reopen the resolved intro-card defect.
- **SOL-P02, optional:** The finite material swaps remain subtle. The paused187.5ms frame demonstrates a visible non-rest pose, not the perceptual quality of a live half-second sequence. No new motion redesign is required.
- **SOL-V01, evidence limitation:** `work-320.png` contains blank space where step04's art should be. Independent native decoding confirms this is in the supplied PNG, while1440/390 show the object and source places it correctly. I cannot distinguish incomplete image loading/capture from runtime behavior without a loaded320 recapture. Do not claim all-width artwork confirmation from this evidence. This is a proof gap, not a proven permanent320 rendering bug.

Focus proofs visibly show the intended blue/white/orange surface outlines. Source and supplied assertions support finite hover/focus, static touch/reduced motion, meaningful service names and destinations; I did not exercise these live. Conditional recruitment form was unchanged and not rerun. Degraded recruitment availability and the conveyor's inherited aesthetic remain pre-existing context. No cross-engine, physical-device, assistive-technology conformance, live delivery, audience-response or publication approval is claimed.

Stop with this dissent recorded. The shared repair is exhausted; neither that fact nor passed checks grants website approval. Marketing is **APPROVE**; website is **REVISE** for the demonstrated320 selector failure, with the separate Work320 capture limit retained.

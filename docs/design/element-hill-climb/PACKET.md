# Element and ensemble hill climb — frozen review packet

Original request: “Create an climb the hill for each individual element and see
how well they work together, how well ifnromation is stored, how well everything
congels and combines to create a work of art”. This is a new explicitly requested
rigorous review of the completed Awwwards pass, not a restart of its prior fixes.
Its resolved findings remain in the prior review and must not be reopened without
fresh evidence. Repair allowance: one coherent batch, then one confirmation.

Owner: MECG's current DESIGN.md and the selected original-gear blue/orange identity.
Implementation direction: docs/design/awwwards-2026-11-13/DIRECTION.md.
Requested skill: tponscr-debug/claude-skill-awwwards revision
d18aa0c42b71fc60bc978b19de8e3181ab193ec5; local skill-source.json records provenance.
Frozen baseline: baseline/artifact.json SHA256
c90e44e30b572cc56be1ae497dd395f5c628dbe660e94ec5cd99c95e52e4aa6a.
Exact copied source is in source-baseline; assets/fonts have hashes in artifact.json.
Screenshots: baseline/screenshots.json; capture dependency validation in binding.json.
The actual incumbent website, reviewed in the previous pass, is the visual benchmark
for this refinement. No external award score is used as a baseline or implied.

## Readers and tasks

Clients: understand offering, scope, evidence and fit; pick a question; reach a
prefilled contact form; know what happens after sending. Students: understand
eligibility, membership, people, recruitment availability, preparation and
assessment; reach the correct application or interest action. Both should always
know where they are and what the next useful step is.

## Frozen element inventory

Score every group1–10, with a concrete reason for any score below10. Repeated DOM
instances are reviewed as one role across pages, including their variants.

1. Brand mark/header lockup.
2. Desktop navigation/current marker.
3. Mobile menu, focus and navigation.
4. Cover headlines/type ladder.
5. Body copy, line length and label hierarchy.
6. Page grid/gutters/vertical rhythm.
7. Primary/secondary buttons and arrow feedback.
8. Text links, anchors and page index.
9. Photographs, crops and captions.
10. Home service index/selected state/question panel.
11. Client logo tiles/profile disclosure and evidence hierarchy.
12. Engagement process/selectors and scope figures.
13. Team portraits, names/roles and outbound links.
14. Recruitment status/timeline and fallback states.
15. Preparation/evaluation/FAQ structure and disclosures.
16. Contact fields, validation, pending/recovery and next-step explanation.
17. Employer conveyor, pause and static alternative.
18. Footer, page handoffs and cross-page cohesion.

Also score each whole page and the information architecture as an ensemble:
Home, Work, Team, Join, Contact, cross-page system, information architecture.
Assess tension, emphasis, optical alignment, rhythm, material/photographic detail
and usefulness, not just absence of bugs. Exceptional must also feel specifically
MECG; reject decorative changes that erase facts, break tasks or hide content.

## Information storage / provenance map

- site-content.ts: shared membership facts, board, clients, services, semester
  facts, process, FAQ. Avoid page-local contradictory copies of these facts.
- join-content.ts: recruitment explanation, evaluation traits, preparation FAQ.
- placement-content.ts: separate public member/alumni employer list and source
  URLs; supporting evidence/logo provenance is under docs/research/member-placements.
- Public recruitment RPC: live cycle/events, cached at60seconds, with explicit
  unavailable/empty/closed states. A local placeholder cannot verify live dates.
- Public project release boundary: only approved/public records render. No record
  is available locally; inspect source/shared components and missing-route recovery.
- Contact: URL query carries a chosen example; form holds editing and unknown-send
  intent/retry state; tests cover recovery. Never claim a successful real email.
- Auth and private records remain outside design scope; no migrations or storage
  redesign. Assess information modeling/ownership and findability, not manufacture
  backend requirements to justify a visual change.

## Hard gates and environment

identity_content: preserve chosen identity, facts, source separation, reader paths.
assets_type: fonts and assets loaded; source hashes and dependency manifest retained.
contrast: body4.5:1, large text/UI3:1 on actual backgrounds, including state variants.
responsive_geometry: desktop1440, phone390 and320; no unintended overflow/collision.
interaction_access: menu, selectors, clients, anchors, FAQ, inquiry form and belt;
keyboard/focus and labels remain coherent. Automated synthetic API responses only.
motion: no viewport entrances/countups/parallax/custom cursor. Input feedback and
existing pauseable belt only. Reduced-motion retains every state.
artifact_capture_binding: screenshots and behavior refer to the frozen hash and
output-affecting dependency hashes, not a mixture of source revisions.

Prior evidence:1011 unit tests, production build/TypeScript,56 desktop/mobile
Chromium journey tests passed in the previous pass. It is prior evidence, not a
new test against future repairs. Browser tools resize viewport only; physical
touch, real Safari and screen readers remain outside this declared environment.
Reduced-motion layout was checked by applying the actual CSS branch, not an OS
preference toggle. Real recruitment data and authenticated states are unverified.

## Reviewer output

Independent AI critics (same Codex provider/model; not human experts or jurors).
Lenses: typographic identity/composition; useful restraint/information architecture;
digital craft/interactions. Every critic also reviews whole-page coherence. Do not
read peers' reviews or infer keyboard/motion from stills. Save raw JSON with
reviewer, model/provider, sha256, overall, scores (the eight protocol dimensions),
elements (all18), ensembles (all7), strengths, ranked defects (at most5), unresolved,
unknowns. Score anchors:7 competent;8 strong with identifiable refinement;9 excellent
with worthwhile residual change/unknown;10 exceptional for observed scoped brief,
no worthwhile unresolved defect. Unknown is null, never10. Preserve dissent.

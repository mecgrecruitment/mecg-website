# MECG / a working studio

Owner request: review every club page, keep its best features, refine in a
browser-based loop, and apply https://github.com/tponscr-debug/claude-skill-awwwards.
Skill read from repository master on November 13, 2026. Its inspiration is not a
claim of an Awwwards score or award. Existing owner decisions override its
scroll-reveal, custom-cursor and animation-library suggestions.

## Direction before implementation

Emotion: capable, curious, approachable. Context: real student consulting, with
both clients and prospective members. Archetype: cool editorial studio with blue
and orange anchors. Keep the current original gear logo, Archivo + Source Sans 3,
existing palette, real photographs and source-backed claims. Give each page one
clear focal composition. Use fluid type, unequal columns, varied section rhythm,
small orange line details and deliberate imagery. Public-only selectors protect
ongoing private workspace work. No font replacement, generated people or invented
client stories. No new animation dependency.

Motion: input feedback only—button arrow nudge and lift, link underline sweep,
service-row inset movement, portrait crop/outline response, disclosure icon turn,
field focus and selected-step indication. Nothing waits for scroll, counts up,
fades in, follows the cursor or takes over scrolling. The placements belt remains
the explicit continuous-motion exception. Reduced motion retains every state.

## Page feature contract and baseline

| Page | Keep / emphasize | Improve |
|---|---|---|
| Home | Plain pro bono Michigan offer; client evidence; question-to-contact prefill; engagement selector; real chapter photos; employer belt | Stronger type/photo relationship, differentiated question index, intentional chapter section, visible selected states |
| Work | Real clients and clickable profiles; scope/fee/team figures; example questions; process and FAQ | Oversized cover whitespace, weak question-row feedback, long-page orientation, figure/card hierarchy |
| Team | Full chapter image; all 10 portraits/roles/LinkedIn links; honest membership context | Generic cover, directory scan rhythm, portrait link response, own page-end next step |
| Join | Live dates/unavailable/empty states; eligibility; evaluation traits; preparation; FAQ; placement belt | Generic headline, ambiguous focus between photo/status, passive recruitment/preparation rows |
| Contact | Query prefill; field labels; validation; pending/success/retry handling; reply expectations | Generic cover, passive field styling, oversized dead area, repetitive footer invitation |
| Case study | Release/approval gate; real context/methods/deliverables; related-inquiry link | Shared cover, section-label and handoff refinement; do not invent a published example |
| Recovery/login | Clear heading and working way back / login unavailable state | Same public typography, focus and button grammar; preserve auth |

Baseline desktop first screens inspected at1280px; screenshots saved through the
shared T3 browser. Current layouts are readable but the headline/photo relation
on Home is a conventional two-column split, Work leaves a large empty right-hand
cover, Team/Join/Contact use generic titles, and controls lack a common motion
language. More specific findings and actual checks go in REVIEW.md.

## Completion check

Two concrete source/browser refinement passes across all public pages, desktop
and phone. Exercise selectors, clients, FAQ, contact errors, menu and belt;
inspect available case-study/recovery states. No horizontal document overflow,
all content visible immediately, focus retained, no broken images. Run targeted
ESLint and design-token checks; full build/tests respect shared workload capacity.
Report real limits; no fabricated visual scores or production readiness claim.

# Modern identity website rollout — November 12, 2026

The owner clarified that the whole website must adopt the supplied modern design.
This replaces the earlier logo-only interpretation. The reference is
`output/mecg-identity-modern/previews/identity-board.png`, not a new identity exploration.

## Direction

MECG is a chapter of different minds working around a common question. Use the
board's open-frame signature, Archivo at editorial weight 560 and natural width,
Source Sans 3 body, cool paper, solid brand blue and one orange annotation.
The reference's clean editorial layouts replace the former compressed poster,
blurred hero, luminous cards and floating logo tiles. Keep authentic photography.

Home is a client-first editorial cover: the chapter's positioning, an actionable
introduction, then a wide photograph with the symbol crossing its edge. Client
services retains questions, approved evidence and engagement details. Team leads
with the chapter and gives portraits a clear section of their own. Join retains
live status, dates, preparation and application links under a new editorial cover.
Contact retains its real form and query-prefill behavior. Case studies inherit
the same typography, intro, surfaces, links and section rhythm. The footer is a
solid blue closing spread. Login and private workspaces use the same fonts and
compact squared geometry without changing task order, permissions or data.

## Keep contract

Preserve every route, real client/member record, approved project boundary,
recruitment status and dates, FAQ, contact submission, interest form, query
prefill, application autosave/consent, auth routing and private evaluation logic.
No new claims, invented people, migration, deployment or external account update.
Existing local changes from other work are outside this revision.

## Implementation

`src/app/identity.css` owns the new shared visual roles and responsive adaptations.
`src/app/fonts/display.ts` owns local fonts; the root layout loads them for all
routes. Source Sans 3 and its license come from the provided identity bundle.
Public cover composition lives in Home, Team and the shared PageIntro. Existing
semantic DOM, focus, native disclosure, selector states and form semantics remain.
Brand blue/orange/ink/paper values stay in globals.css. Four-pixel corners replace
soft panels; spacing follows the existing 4px rhythm. Existing interaction motion
remains subtle; no hero pointer/tilt or photo blur. Reduced motion is explicit.

## Validation

Record actual checks and limitations in REVIEW.md after inspecting renders.

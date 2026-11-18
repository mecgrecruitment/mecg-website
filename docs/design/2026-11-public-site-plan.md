# Public site uplift plan — November 9, 2026

Owner request: take what a rival club's site (MEG Consulting, meg-consulting.org) does well, make it MECG's own, and make the design, motion and feel of the public site far better. Planned by Fable; built by Opus (design and motion) and Sol (student side and data) in separate worktrees; merged and verified by Fable.

Reference capture of the rival site (rendered text as JSON, full-page screenshots): `~/scratch/mecg-website/meg-analysis/`. It is reference only. Copy no wording, layout, colour or typeface from it.

## What we take from MEG, and how it becomes ours

| MEG does | MECG version |
|---|---|
| Anonymised project cards with a "Delivered" line | Case cards show the question and what was handed over. Nothing is invented: cards render only from approved records |
| A mock case and interview tips hidden in sliders | A plain-text prep guide built on what MECG really evaluates (Speed Dating and Group Case), readable by search engines |
| "What is consulting?" primer | A short primer for non-business majors, in MECG's voice |
| A sentence describing each recruitment event | Optional description per event, entered by the board |
| "Next: Our Team" link ending every page | Each page ends by handing the reader to the next step of their own path (client: home → work → contact; student: team → join → apply) |
| Big type, strong section rhythm | Already ours (Archivo poster words, lit question card). Make it move |

## The one idea

DESIGN.md names the client's question as the public signature: a lit blue card that crosses an edge. Motion should serve that. **The question travels with the reader**: picked on home or `/work`, it carries across the page change into `/contact` as the same object. Everything else is quieter support.

## Rules that stay

- `docs/DESIGN.md` §0 tokens, the Open studio identity, Archivo display and system body. `npm run lint` must pass (it enforces tokens).
- `docs/PRODUCT.md`: no invented clients, outcomes, quotes, dates, roles, dues, time commitments or statistics. A slot with no approved data renders nothing.
- Motion is CSS first with no animation library. Nothing loops. Every animation has a `prefers-reduced-motion` state that still shows the content. Content is visible without JavaScript and without scroll-timeline support.
- Orange is for actions and the poster word. At most two calls to action per view. Each photo is used on one page. No carousels of people, no generated people, no numbered mono eyebrows.
- Private workspace routes (`/admin`, `/member`, `/apply`, `/applicant`) are out of scope, except the board's event editor in stream B.
- `AGENTS.md`: this Next.js version differs from training data. Read the relevant guide under `node_modules/next/dist/docs/` first (`01-app/02-guides/view-transitions.md` for page transitions).

## Shared contract between the two streams

Stream A owns the CSS; stream B only writes the attributes. Without the CSS they do nothing, so the streams can work apart.

- `data-reveal` on an element: it rises and fades in once as it enters the viewport.
- `data-reveal="stagger"` on a parent: its direct children do the same, one after another.

## Stream A — design and motion (Opus)

Owns: `src/app/globals.css` (public motion section), `src/app/(marketing)/{home,work,team,contact}/**`, `src/app/(marketing)/layout.tsx`, shared public components (`page-intro`, `marketing-section`, `section-heading`, `site-header`, `site-footer`, `project-card`, `client-project-grid`, `home-*`), `src/lib/site-content.ts`, `docs/DESIGN.md`.

1. **Motion system.** Add public motion tokens (durations and easings beyond the 150/200ms control tokens) and the `data-reveal` contract using CSS scroll-driven animation behind `@supports`, with a static fallback.
2. **Page transitions.** Cross-page view transitions per the Next guide: the header stays put, the page title hands over, and the question card morphs from the home explorer and the `/work` question list into the `/contact` card.
3. **Scroll moments, one per page.**
   - Home: keep the existing hero interactions; add reveals to the sections below it.
   - `/work`: the photo settles as it scrolls and the figure band slides across its edge; a line draws through the four engagement steps as they pass.
   - `/team`: portraits arrive in a stagger; the poster word responds to scroll.
   - `/contact`: the form card and the travelling question land together.
4. **Small things everywhere.** FAQ disclosures open with animated height; the header condenses on scroll; the current nav item is marked; hairlines draw in; link arrows keep their nudge.
5. **Structure and copy, facts unchanged.**
   - `ProjectCard` gains a "Delivered" line from the first deliverable.
   - The 15 client tiles stop dead-ending: a plain logo wall with name and industry, no click-through to a "pending approval" panel.
   - Real headlines on `/team` and `/contact` in the voice of `/work`.
   - Remove the sentence repeated word for word on home and team.
   - Render `PILLARS` (written, never shown) where it answers "what is MECG".
   - Page-end handoff to the next step of the path.
6. **Record** the new motion rules in `docs/DESIGN.md` as a dated current rule.

## Stream B — student side and data (Sol)

Owns: `src/app/(marketing)/join/**`, `src/lib/join-content.ts`, `src/lib/public-recruitment.ts`, `supabase/**`, the board event editor under `src/app/admin/**`, related tests, `docs/CREDIBILITY_CONTENT_INTAKE.md`.

1. **Prep guide on `/join`**, plain text in the page, built only from what the site, the application form and `docs/policies/recruitment-policy.md` already make public: what the written application asks, what a Speed Dating conversation is, how a Group Case runs and what is scored. One practice prompt, labelled as practice and not a past case.
2. **"What is consulting?" primer** for students from any major.
3. **Member expectations.** Render `MEMBER_EXPECTATIONS` (written, never shown).
4. **Event descriptions.** Optional description on recruitment events: migration, public RPC, parser, board editor field, `/join` timeline. The site must work before the migration is applied. Do not apply it to the linked project.
5. **Real headline** for `/join`; mark new sections with the `data-reveal` contract.
6. **Board content list.** Update `docs/CREDIBILITY_CONTENT_INTAKE.md` with what only the board can supply: anonymised project scopes, week ranges for the engagement, team roles and client contact, weekly time commitment and dues, a client quote and a member quote, roster consent and majors, mentorship specifics.

## Finish

Each stream commits to its own worktree branch and does not push. Checks per stream: `npm run lint`, `npm test`, a production build, and screenshots at 390px and 1440px with and without reduced motion. Fable merges both, re-runs the checks on the merged commit and reports. No deploy, no migration applied, no pull request unless the owner asks.

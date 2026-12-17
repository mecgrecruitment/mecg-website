# MECG shared design language / 1.0

design-owner: MECG. Authority: Rahil's November 16, 2026 request to implement the proposed website spacing/UI language and extend it to marketing, with council review. The gear mark, wordmark, colours, Archivo and Source Sans 3 remain the active identity. This refines the existing “working chapter” website; historical monograms and brand experiments remain superseded.

## One source, two reading distances

`src/design/mecg-language.json` is the canonical machine-readable source. `node scripts/design-language/tokens.mjs` validates the brand values against the existing CSS and generates `src/app/language-tokens.css`. `--check` fails when generated CSS drifts. Website composition consumes these roles in `studio-craft.css` and the ordered `public-home.css`, `public-pages.css`, `public-responsive.css`, `public-language.css` modules, scoped to `[data-marketing]`. Private workspace typography, density, permissions and flow are unchanged. Marketing specimens copy the generated CSS and JSON without changing their bytes.

The JSON owns palette, scales, surfaces and focus mappings; the generator owns responsive formulas and the authored composition CSS owns medium-specific geometry. “One source” refers to shared roles, not a claim that every layout coordinate lives in JSON.

The public website helps a prospective client discuss a project and a student understand membership. Marketing helps the same audiences understand one specific offer or question and find the relevant page. The image does not need to contain the entire website. Keep the content truthful, readable and connected to its source.

## Spatial relationships

| Relationship | Role | Default |
|---|---|---|
| Label to content | space-2 | 8px |
| Related text | space-4 | 16px |
| Text to action; adjacent fields | space-6 | 24px |
| Module grouping | space-8 / space-12 | 32 / 48px |
| Major section | section | 64–96px fluid desktop; 48px phone |
| Compact section | section-compact | 48px desktop; 32px phone |
| Phone content edge | gutter | 24px |
| Desktop minimum content edge | gutter | 48px; centered content creates larger margins |
| Maximum shared content | content | 1200px |
| Long prose measure | reading | 68ch maximum; narrower alongside media |
| Form measure | form | 42rem maximum in the standalone specimen |

Primitive spacing steps are 4, 8, 12, 16, 24, 32, 48, 64 and 96px. Use the relationship, then choose a step. A repeated section is not automatically a card. Keep related explanation close and add space above the next idea. Hairlines divide lists or indicate controls. Do not outline every paragraph or photograph. Existing complex engagement/conveyor geometry retains its measured component-specific coordinates.

## Type and content hierarchy

- Archivo: public titles 40–64px, section headings 30–40px, weight 560, tight tracking. Existing route-specific phone titles may start at 38px where the source already does so. No full-page billboard headings are added.
- Source Sans 3: public body 18px / 1.5–1.6; lead 20px; control text 16px; labels, captions, help and errors 14px. Private workspace density remains as implemented. Footer metadata can remain 12px where already established.
- Match title measure to its actual sentence, usually 12–20ch; prose is capped at 68ch, not forced to fill it.
- Use actual task names, questions and outcomes. A project example is labeled as an example. No fabricated client evidence, testimonial, recruitment deadline or open/closed status.
- Existing section labels remain meaningful route context; don't add numbered labels or more introductory slogans. Each section has one clear heading and a concrete next step when needed.

## Colour, surfaces and controls

Ink #070d1f; blue #254f9f; orange #fe904d; orange text on light #a83e0b; paper #f5f8fd; muted #52627c; rule #d8e1ed. White is the main reading surface; paper groups related working material. Orange is for the primary action or a bounded meaningful illustration accent. Use the unchanged white lockup on dark; the colour lockup on light.

Buttons: 48px minimum height, 12px/24px padding, 4px corners, 16px semibold copy, a shared 20px PublicArrow for migrated actions. Remaining untouched route glyphs are outside this migration; marketing arrows scale with their export canvas. Navigation, disclosures and other main hit areas retain at least 44px. Form controls: 48px minimum, 16px text, labels above, 8px label gap, 24px group gap, 4px corners. Floating menus may use 12px corners and elevation; reading sections do not gain floating shadows. Selected navigation and states have non-colour cues.

Focus uses an inherited 2px surface role with a 4px offset: blue on white/paper, white on brand blue (including the blue footer), and orange on deep-blue/navy. Surface and focus mappings are canonical JSON; components declare `data-mecg-surface`, so descendants inherit the correct role without selector-specific colour overrides. Caret is blue; text selection is orange with ink. Placeholders use muted ink rather than low-opacity text. Error states use the existing danger roles and associated text; never colour alone. Disabled and sending controls remain visibly distinct, with a specific state label.

## Forms and interaction

The real Contact form preserves client/server validation, field associations, first-error focus, message preservation on recoverable errors, the sending lock, and request identity for safe retries. After a confirmed successful response it clears entered Name/Email and restores the original prefilled Subject/Message via native form reset. Recoverable errors keep all entered answers. The confirmation check exercises every field; it does not claim every field becomes blank. This task does not modify delivery code or authorize real messages. Verification uses intercepted local responses; a rendered success sample is not evidence of email delivery.

The responsive menu preserves labelled opening, Escape dismissal and focus return. The service explorer preserves selected-state semantics, keyboard activation, corresponding live text and the question-bearing contact URL. Supporting artwork has empty alt text and no focus stop; it never replaces the readable question. Motion is 150ms feedback and 200ms disclosure; existing purposeful engineering interaction remains. Reduced motion removes decorative transitions and preserves complete content.

## Marketing applications

Three editable HTML originals and exported PNGs live in `output/mecg-design-language-v1/`:

- Membership: 1080 × 1080, “Bring your perspective.” with existing eligibility facts. This is evergreen, not an announcement that recruitment is open.
- Example project question: 1080 × 1350, “Where should we grow next?” with the existing Strategy explanation and an explicit “not a past client result” disclosure.
- Engagement offer: 1200 × 630, “Student-led consulting. One academic semester.” uses the existing consulting offer and semester fact. It does not promise a process diagram or claim that an engagement occurred.

Marketing uses the same ink, blue/orange, gear, font families and grouping logic. At 1080px use a 72px safe margin, 76px headline, 40px body and 32px secondary supporting text. Essential qualifications such as the example disclosure stay at body size. The 1200px landscape composition uses 64px title and 44px body for feed readability. It has a shorter message rather than shrinking website copy. CTA/site references remain live editable text in the HTML original; exported PNG text is raster.

Use original rest artwork from the council-reviewed asset kit, not its restricted annotations repeating tile. Do not turn member photographs into textured illustration faces, generate members, replace real deliverables with conceptual art, or imply University endorsement. Existing public availability is not a new photo/mark license grant. No marketing content is published by generating these files.

## Authority, verification and review

This file and the canonical JSON supersede earlier public spacing, typography, container and control prescriptions where they conflict. They do not supersede the original-logo decision, factual source boundaries, private workflows or legal/organizational review. The website's current uncommitted baseline was preserved before editing, so the task diff excludes prior work.

Exact screenshots, behavior checks, relevant source snapshots and the frozen council packet live in `docs/design/language-2026-11-16/`. Current approval and remaining exceptions belong to its reviews/COUNCIL.md. Old asset-kit scores do not approve the interface or these marketing compositions. Local browser/build checks do not establish production deployment, conversion, organizational acceptance, assistive-technology conformance or live email delivery.

### Surface matrix

Reading: white background, ink text, blue links/focus. Working: paper background, ink text, blue links/focus. Brand: blue background, white text/links/focus. Deep: #142c57 background, white text/links and orange focus. Navy: ink background, white text/links and orange focus. The actual footer is brand blue, not navy. Transparent/paper panels such as Home's service example inherit their light role; a `.public-lit` class alone is not proof of a blue surface. The specimen displays all palette roles and each surface's focus pairing, error and disabled fields.

Marketing URL provenance: `src/lib/seo.ts` exports `SITE_URL = "https://mecgmichigan.com"` and uses it for metadataBase, canonical and organization URLs. The generator reads that authoritative literal, records `destinationSource` in compositions.json and adds only the existing route. No unverified domain is inferred from the social handle.

Existing Work engagement-step geometry retains its established grid/subgrid spacing; it is not a new general spacing example. Baseline renders came from dev while current renders came from production; dev overlays and delayed baseline photo loading are capture differences, not demonstrated fixes from this task.

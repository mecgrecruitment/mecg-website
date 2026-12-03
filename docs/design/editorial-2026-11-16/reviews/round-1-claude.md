# MECG editorial integration — round 1, seat `claude`

Reviewer: Claude Opus 5.5 (claude-opus-5-5), independent, no delegates. Read-only except this file.
Manifest: `manifest.json` sha256 `abd01b6e9f0666ed815a8c8101773d25796e23b9e3ee0e7f89cd8ccbccd8d4e0` matches; 323 entries re-hashed, 0 missing / 0 mismatched; only BRIEF.md and manifest.json are outside it.

Read: BRIEF, DIRECTION, PRODUCER, CURRENT-IDENTITY, LANGUAGE, EDITORIAL, COMPOSITION, `task.diff` (6 files; 141-line `public-editorial.css`, new `research-canvas.tsx`), Granola reference captures + SOURCES, all `before/` and `screens/` (1440/1024/768/390/320, viewed in native-resolution crops), five service states at 320/390, focus frames, motion frame, v3 native + feed PNGs, overview, before-marketing, v3 HTML/CSS/compositions.json, final logs (build, parity, 250/40/23/116/29/46).

## Verdicts

| Surface | Verdict | Score |
|---|---|---|
| Website composition | **REVISE** | **6/10** |
| Marketing v3 | **REVISE** | **6/10** (recruitment 7, project question 5, engagement 6) |

This does not establish that Rahil will accept it.

## Reference / baseline comparison

**What actually got better than the rejected baseline**
- The header now sits on the same paper ground as the page (no white bar and rule). The first screen reads as one surface.
- Home now has a deliberate blue "investigation" chapter, with a small left index and the content on the right. This is the clearest real transfer of Granola's method: the lifecycle section plus a full-bleed colour change. Its white "What you leave with" slip inside the blue works.
- Stats and client proof are quieter, as 14px labels under a rule. The placements strip lost its unrelated navy "belt" machinery and now sits on the same paper.
- The Join benefits have room, and the Join blue hero still pairs a real photo with an invitation.
- Engagement marketing (a blue offer plus a white document) visibly matches the website's blue chapter.

**Where it still does not gel, compared with Granola.** Granola's hero window shows *the product itself*: its real output layered over collage material, one idea with one window. MECG's equivalent is a labelled-fictional brief. The revision gives that fiction hero dominance and shrinks the real evidence into a strip. It then repeats the same brief, word for word, one screen later. The same white sheet with a 3px blue edge, a dog-ear and a corner sticker also appears on three surfaces in the first scroll of Home and Work. So the method was transferred as a reusable widget, not as content relationships. On Work, everything below the hero is pixel-identical to the rejected page.

## Required defects: website

**C-W1. High. Hero brief duplicates the explorer's default state.**
- Files: `src/components/research-canvas.tsx`, `src/app/(marketing)/home/page.tsx`.
- Trigger: Home at 1440. "Where should we grow next?" with Customers/Competitors/Positioning appears in the hero sheet (y≈320–760). The same Strategy question and approach appear again in the explorer (y≈1640–2180). At 390 the two are about 1.5 screens apart (y≈580–890 and y≈1240–1690). Both say "Example question · Strategy".
- Effect: the page reads as the same component twice, not as a story taking shape.
- Fix: give the hero sheet different, true content that the explorer does not own. For example, use the existing semester facts (pro bono · one semester · 6–8 students · NDAs supported), or the question→recommendation handoff with the actual deliverables. Let the explorer remain the only place that shows example questions.

**C-W2. High. The real PwC photograph is demoted to a strip and covered.**
- File: `public-editorial.css`. `.research-people` is 240px tall (200px under 767px), and `.research-sheet` has `margin-top:-64px`.
- Trigger: at 1440 the group occupies a 504×240 band, and the sheet covers its lower 64px. At 768 the photo is about 290×240, with the brief over its left/bottom. At 390 and 320 the members' faces are about 6–8px.
- Effect: this contradicts LANGUAGE ("evidence carries credibility"), COMPOSITION ("real PwC photograph") and EDITORIAL ("real documentary photograph"). The illustrative sheet now outranks the proof.
- Fix: make the photo the material layer, at least about 380px tall on desktop and at least about 240px on phone, full column width, with `object-position` on faces. Let a narrower sheet (≤420px desktop) cross only its lower edge (≤48–64px), without covering faces. On phone, consider photo first, then the sheet crossing its bottom edge with overlap ≤32px.

**C-W3. Medium. The Contact form's "blue document edge" never renders, leaving a zero-padding white mask.**
- Files: `public-pages.css:94` and `public-editorial.css:73`.
- Trigger: on Contact at any width, pixel x=656 is paper (#f5f8fd) and x=658 is white. There is no blue at 1440 (y=240) or at 390 (x=22→24). The fields sit flush to the white panel's edges, and their paper fill makes the panel look like a white rectangle with paper holes.
- Cause: `[data-marketing] .identity-contact #message .contact-form-panel{padding:0;border:0}` contains an ID, so it beats the editorial rule.
- Fix: match the specificity (`.identity-contact #message .contact-form-panel`). Add padding of 32px (24px on phone), white inputs with the rule border, and the 3px blue left edge. Add a computed-style check for the edge. No receipt covers it now, which is why this shipped.

**C-W4. Medium. Join "Why join" has a spacing collision, an orphaned chair and copy repeated three times.**
- File: `public-editorial.css` (`.join-benefits > div > div:nth-child(2)`).
- Trigger: at 1440 the "Your part in the work" top rule sits about 6px below the last benefit line (y≈882→888). At 390 the gap is about 10px.
- Chair: it floats at the far right (x≈1175), about 650px from the heading and eligibility copy it is meant to sit beside.
- Repetition: "Open to every major / no experience required" appears in the hero lead, the section intro and the third benefit.
- Fix: put 48px (desktop) / 32px (phone) above the next module. Seat the chair against the eligibility line, or at the top of the benefits grid's third column. Replace the intro line, or the third benefit, with non-repeated content (it can simply be removed).

**C-W5. Medium. Work page: whole-page integration was not done below the hero.**
- File: `src/app/(marketing)/work/page.tsx` plus the CSS.
- Trigger: Work at 1440 from y≈1300 to the end is identical to `before/work-1440.png`.
- The "blue marks investigation" rule is applied to Home but not to Work's "How an engagement works".
- "Organizations we've worked with" and "How an engagement works" are full-bleed white sections, against EDITORIAL ("white reserved for briefs/forms").
- A boxed blue CTA sits about 56px above the blue footer, stacking two blue slabs.
- The handoff drawing appears twice: as the hero sticker and at step 04. The hero list repeats step 04's "You get".
- Fix: make "How an engagement works" the blue chapter, reusing Home's process treatment. Keep the other sections on paper. Replace the boxed CTA with an unboxed paper closing, or fold it into the footer's "Let's talk" band as Home does. Keep the drawing in only one place.

**C-W6. Medium. The document treatment is stamped, not integrated.**
- Trigger: a white sheet with a 3px blue left edge, plus a dog-ear or corner isometric sticker, appears on the Home hero, the Home explorer and the Work hero (and is intended for Contact).
- Effect: this "asset gallery" signal is the one Rahil rejected. The repetition is of a widget, not of a relationship.
- Fix: reserve the bordered document for (a) the explorer's live linked brief and (b) the Contact form. The hero should use a different relation: photo as material plus a smaller fact slip or caption-level annotation. Use at most one isometric object per viewport.

**C-W7. Low–medium. The explorer panel at desktop is mostly empty.**
- File: `public-editorial.css` (`.question-composition`).
- Trigger: at 1440 the white panel is about 1200×590. There is about 200px of dead vertical space between the approach copy (ends y≈1890) and the action rule (y≈2075). The art floats mid-right.
- Fix: size the panel to its content. Put the action 32px under the copy, and align the art's top to the heading.

**C-W8. Low. Selectors lost their question line.**
- File: `public-editorial.css` (`.service-selectors .home-topic-question{display:none}`).
- Trigger: at ≥1024 each tab is about 240px wide but shows only the category. Before, each row showed "Where should we grow next?" and so on.
- Effect: weaker scent for a client scanning for their own question.
- Fix: show the question in 14–16px muted text under the title at ≥1024. On phone, hiding it is acceptable.

## Required defects: marketing

**C-M1. Medium. Engagement export.**
- Feed: the document card has native type of 24, 32 and 26px. At the 390 feed (×0.325) that is about 8, 10 and 8px, so the card reads as a blank white box. It is the composition's only visual.
- Footer arrow: the destination arrow renders blue on blue and is invisible (pixels #244E9F on #254F9F at x 1000–1200, y 470–590), because the SVG uses currentColor.
- Spacing: the card's bottom edge (y≈445) is 15px above the rule (y≈460).
- Fix: make the card title ≥44px with at most 3 items at ≥34px, or keep just the title and drop the list. Set the footer/arrow colour to white. Keep ≥32px clearance above the rule.

**C-M2. Medium. Project question.**
- The white sheet is mostly empty: about 560px of blank space across its left 60%. There is also a dead paper band of about 150px between the sheet and the footer.
- The explanation was cut to "Customers. Competitors. Positioning.", which drops the actual outcome ("compare possible directions for the business"). The before version was more useful and better proportioned.
- Fix: put the full Strategy sentence back in the sheet at 44px with the disclosure at 44px. Size the sheet to its content plus the map, and remove the empty band (or grow the map to fill it).

**C-M3. Low–medium. Recruitment.**
- The chair overlaps the photo's lower right and covers a member's torso. An isometric vector on a documentary photo reads as a sticker.
- The left column has about 200px of dead space under the eligibility copy.
- Fix: move the chair off the people. Either place it under the eligibility copy in the left column, or let it cross only the photo's frame line without covering a person.

## Optional preferences
- Hero sheet: its lenses column is 260px wide inside a 516px sheet, which leaves a half-empty document. Tighten its width or use the space.
- Work 390: the handoff sticker floats about 100px below the sheet before the section rule.
- `home/page.tsx`: a whitespace-only JSX line was left where `hero-proof` was removed.
- The `.home-process ... :focus-visible{outline-color:white}` override duplicates what `data-mecg-surface="brand"` already provides. LANGUAGE prefers inheritance over selector-specific overrides.
- The structural selector `.join-benefits > div > div:nth-child(2)` is fragile. Prefer a class.

## Unrelated existing issues (not attributable to this diff)
- Join/Work in-page subnav at 1024: the links start at x=24 while the content starts at x=40. There is no 1024 baseline, so origin is unverified.
- Team intro: a paper/white split runs behind the hero photo at mid-height. It was present before.
- The "Your part in the work." heading uses a light non-Archivo style, unlike the other section headings.

## Disagreements and missing proof
- The suites are all green (build, parity, 250/40/23/116/29/46), yet three visible defects passed: C-W3 (the Contact edge), C-W4 (the rule collision) and C-M1 (the invisible arrow). The checks test text bounds, focus and behaviour, not whether a designed relation actually renders. Add computed-style or pixel assertions for each declared material relation.
- No check detects duplicated content between the hero and the explorer (C-W1).
- `screens/service-Strategy-320.png` shows the "A possible starting point…" note cut off by a paper band. The full-page `home-320.png` renders it correctly, so this is a capture-timing artifact (an element screenshot taken immediately after the click). Treat the per-state export as unreliable evidence, not as a product defect.
- I agree with the producer that tests and screenshots do not establish aesthetic acceptance. I disagree with any reading that the brief's "integration" is achieved simply because paper, rules and blue edges are now consistent: shared tokens are not the gap; content redundancy and evidence hierarchy are.
- Not verified, as declared: real device, cross-engine, screen reader, 200% zoom, live email, conditional recruitment form, photo rights, and Granola primary-video motion fidelity.

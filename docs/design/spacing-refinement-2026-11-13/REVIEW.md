# Spacing and organization refinement — November 13, 2026

The owner rejected the preceding composition as generic and requested a concrete audit of lines, spacing and UI elements. This is an implementation/design revision, not another scored panel. Earlier review scores belong to the previous artifact and do not approve this revision.

## Findings and changes

- Hierarchy: large section headings competed with page titles and much smaller body text. Public section headings now use a 30–40px range; primary titles use 40–64px, with normal word spacing. Labels have a quieter scale and less tracking.
- Opening composition: Home's full-width headline followed by a separate copy/photo row consumed too much space. Proposition, actions and photograph now share a two-column opening on desktop, with a deliberate single-column phone order.
- Rules: recurring orange eyebrow strokes, photo edges, card borders, button shadows and footer cell divisions did not represent meaningful structure. Removed them; list separators, selected controls, form edges and the requested mechanical conveyor retain meaningful boundaries.
- Surfaces: the dark Home process and saturated question card created several competing visual systems. Both now use the shared reading surface. Blue remains for identity, actions and selected state; the conveyor retains its distinctive construction.
- Work: the photo's overlapping blue statistics panel and oversized client-directory heading disrupted the reading order. Terms now form a plain strip below the photograph. Client logos form a directory with row separators. Example questions use a smaller question scale with a more readable category column.
- Team: aligned portrait/name/role/link tracks with CSS subgrid; removed per-profile card rules. Reduced duplicate action prominence beneath the board. Captions sit outside photographs.
- Join: replaced the floating status card with an in-flow status strip. Benefits and member contributions use one aligned editorial reading column. The evaluation photograph and criteria share a desktop row, then stack on phones. The preparation/outcomes order and canonical expectations remain intact.
- Contact: placed the introduction beside the form. Removed the enclosing form card and double control shadows; retained measured field borders, focus and error roles. Follow-up information is grouped below the form. Duplicate email presentation is suppressed; the primary email link remains available.
- Endings: contextual handoffs stay intact. Footer link rules and boxed metadata cells are removed; phone footer navigation/contact details share two columns.

## Geometry and behavior checks

Checked all five public routes at 320, 390, 768 and 1440 CSS pixels. No horizontal document overflow. At 320/768, headings and interactive main controls fit their viewport. The deliberately offscreen anti-spam website field is excluded from the clipping check. Exact observations are in geometry.json and narrow-geometry.json. Loaded display/body fonts are recorded there.

The maximum shared content width remains 1152px. Phone content gutters are consistently 24px, including employer placements. Related copy uses 1.5–1.6 line height; section spacing uses a 56–80px desktop range with route-specific compact controls. Full page captures were directly inspected at desktop and phone sizes, not just hero screenshots. Sticky header is hidden after the first tile only during screenshot assembly so it is not repeated across every slice. No source behavior is changed by capture.

Production build including TypeScript passes; all 66 public desktop/mobile Chromium checks pass against an isolated production server at port3101 (validation-final.log). Scoped ESLint passes. The first run's interrupted local server and failed missing-environment capture are retained, not claimed as successful evidence. The isolated run and final captures use explicitly unavailable recruitment/project data; no real contact delivery is claimed.

Remaining limits: this is author visual review and automated/browser geometry proof, not human preference validation. Physical phones, Safari, screen readers and live recruitment/project states were not exercised. No deployment, external messages or private workflow changes.

## Artifacts

- Desktop: home-1440.png, work-1440.png, team-1440.png, join-1440.png, contact-1440.png.
- Phone: the corresponding *-390.png files.
- Full-site contact sheets: overview-1440.png and overview-390.png.
- captures.json records original screenshot paths and scroll offsets. assemble.cjs creates the complete PNGs without changing page content.

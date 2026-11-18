# Round 1 — Sol independent review

Seat: sol. Reviewed 2026-11-16. Website: **REVISE — 7.0/10**. Marketing: **APPROVE — 8.0/10** for the supplied compositions, not publication or organizational acceptance.

The direction is substantially more coherent than the user-rejected baseline. It is not yet a finished whole-page website composition. Two visible implementation defects and a phone pacing problem remain. The marketing applications work better as a set than before and do not inherit those website defects.

## Evidence and scope

Independently verified manifest SHA256 `abd01b6e9f0666ed815a8c8101773d25796e23b9e3ee0e7f89cd8ccbccd8d4e0`: **323 entries, zero missing files or hash mismatches**. Read BRIEF, DIRECTION, PRODUCER, CURRENT-IDENTITY, LANGUAGE, EDITORIAL, changed-source, exact task.diff, relevant implemented CSS/components and the current behavior receipts/check definitions. The six-file website diff is against the supplied pre-task baseline, not repository HEAD. Marketing is assessed from its supplied editable originals, composition metadata, native PNGs and feed PNGs, separately from that website diff.

Visually inspected both actual Granola reference captures; baseline Home/Work/Join/Team/Contact desktop and baseline Home phone; current five routes at 1440/1024/768/390/320; Work step crops at all five widths; all five service selections at 320 and 390; motion frame, representative paper/brand focus captures, Contact failure/success viewport captures; all three marketing native PNGs and individual 390px feed PNGs, current overview and previous marketing overview. Some tall whole-page images are scaled by the image viewer; native service/step crops supply closer reading evidence. I did not drive a live browser, rerun the application, or independently reproduce delivery/keyboard interactions. Those behavior conclusions below are limited to inspected source and supplied receipts.

MECG owns the logo, Archivo/Source Sans, blue/orange, factual boundaries and 64px public title ceiling. I do not apply generic skill prescriptions for 90px titles, another font, accent-area limits or a blanket ban on panels. No outside reference research was needed: the frozen primary captures are the comparison artifact. No source changes, delegates, external messages, watchers or publication.

## Whole-page judgment and reference transfer

Granola's hero gives a dominant readable note surface a reason to sit over tactile material. The material is subordinate to a recognizable product moment. Its second supplied capture establishes a deliberate full-bleed chapter change rather than arbitrary colored cards. MECG now transfers those relationships more successfully: a calm continuous ground, real chapter photography, white research surfaces, and a blue investigation chapter. It preserves its own identity rather than copying Granola's serif, palette or artwork. The packet's lifecycle observation is useful context, but no lifecycle screenshot is supplied; I cannot independently visually confirm that particular reference comparison. A still image also does not establish the primary site's motion timing.

On Home, the blue process chapter is the strongest improvement. Offer → facts/client proof → example question → investigation → people now has a perceptible sequence. The white result block inside blue has a clear reading purpose. Removing the conveyor's navy machinery is especially effective: the old rollers, orange rails and panel chrome introduced another visual metaphor immediately before the footer. The new strip belongs to the rest of the page while retaining a pause control. Documentary community photography provides warmth without requiring every section to contain illustration.

The service index is more economical and the selected brief has a useful action at its content edge. All ten narrow selection captures preserve readable questions, approach copy and a visible CTA. The large white field is defensible; its weakness is not that it is a box. It is that the opening composition already spends substantial space telling the same Strategy story, then tells it again without a meaningful progression. That becomes a real pacing cost on phone (SOL-W03).

Work's opening handoff makes the promised output more tangible than the previous text-only introduction. The rest of Work remains largely the earlier restrained directory/list/process design, which is compatible with the new language; it does not need decorative documents everywhere. Join's blue invitation and real people remain strong. Its eligibility opening is less cramped on desktop, though the new benefit columns need better separation from the following responsibility section. Team's roster remains legible and honestly photographic; continuing the paper ground improves family resemblance without changing the roster. Contact's task placement remains useful, but its new material treatment is visibly incomplete (SOL-W02).

This is improvement, not proof that the user will now find everything gels. The most important remaining art-direction decision is how much visual and reading weight to give a conceptual example before real evidence. Merely keeping the colors consistent does not settle that decision.

## Required website corrections

### SOL-W01 — P1 / high: Work tablet artwork obscures the illustrative disclosure

**Files:** `src/app/public-editorial.css` research-canvas/research-object rules; `src/components/research-canvas.tsx`. **Observable trigger:** `evidence/screens/work-768.png`, opening handoff document. The handoff artwork sits across the right side of “Illustrative brief, not a client deliverable.” The first line is partially obscured. At this width the side-by-side document is narrow, while the absolutely positioned object still occupies its lower-right text area. The phone stacking fix does not protect the tablet layout.

**Impact:** decorative material interferes with the factual qualification that distinguishes a conceptual document from client evidence. This directly violates the owning requirement that imagery not obscure the disclaimer.

**Concrete correction:** reserve a separate illustration area below the entire disclosure at the tablet breakpoint, or put the illustration in normal flow. Keep the qualification readable at full width; do not solve by reducing its type or deleting it. Inspect 768 and widths on both sides of that breakpoint, plus enlarged text. The `scene-checks.mjs` containment assertions only check paragraphs against the sheet rectangle and sheet against frame: they do not test artwork/text intersection. Add a targeted no-overlap assertion for this actual failure and inspect the corrected exact image.

### SOL-W02 — P2 / medium: Contact's white document is an unpadded patch; its blue edge never wins the cascade

**Files:** `src/app/public-editorial.css:73` and `src/app/public-pages.css:94`. **Observable trigger:** current Contact screenshots at every supplied width, particularly 1440 and 390. White begins exactly at the Name label and ends flush with Send message; labels, help copy and controls run directly to its edges. There is no visible blue document edge.

**Cause evidenced in source:** the older selector `[data-marketing] .identity-contact #message .contact-form-panel` has an ID and sets `padding: 0; border: 0`. The later editorial selector lacks that specificity, so its intended `border-left` does not take effect. Painting white over a formerly continuous white page exposes the pre-existing zero padding as a new material problem.

**Impact:** the form works as a task layout but looks like a background fill behind raw controls, not the same considered reading document as the briefs. The visible result contradicts the producer's “white paper form + blue line” claim.

**Concrete correction:** consolidate the competing panel rule or override it at the actual winning selector; apply the intended edge and deliberate inner space (e.g. 24px phone / 32px desktop). Rebalance available width or stack the panel earlier if necessary so adding padding does not squeeze form fields. Recheck actual focus rings, error/success copy and the prefilled-question state after the geometry changes. No delivery changes are needed.

### SOL-W03 — P2 / medium: the phone opening repeats a full Strategy example before establishing real client proof

**Files:** `src/app/(marketing)/home/page.tsx`, `src/components/research-canvas.tsx`, `src/app/public-editorial.css`. **Observable trigger:** `home-390.png` and `home-320.png`, compared with `before/home-390.png`. The former compact “30+ organizations since 2023” hero proof is removed. The photo-plus-conceptual-sheet stack now consumes roughly another screen before the facts. The supplied interaction geometry places the facts around y=1173 at 390 and y=1224 at 320; the service section begins around y=1902/1977. Later, the same “Where should we grow next?” question, customers/competitors/positioning and possible-directions message appears again in the much larger actionable service brief.

**Impact:** the conceptual prop gets more early reading weight than actual evidence. The page is continuous in color but stalls in content: the visitor reads the same example twice before the process explains how it develops. Granola's note layer demonstrates a product moment; this sheet currently mainly reformats a short list of research nouns.

**Concrete correction:** retain the layered photo/document direction, but make its phone version a concise example fragment, preserving the disclosure, and restore compact real proof beside the opening offer/CTA. Reserve the full question/approach/action treatment for the service explorer, or make the two surfaces show a real input-to-output progression using already supported facts. Do not revert the entire page or shrink body copy. Review the opening and first service together at 320/390 to confirm the new sequence earns its scroll length.

## Marketing assessment

**APPROVE — 8.0/10.** Membership 8.3; project question 8.0; engagement 7.6. These are editorial judgments, not measured conversion scores.

Membership is the clearest improvement: actual chapter photography turns “Bring your perspective” into an invitation to join people, while the chair bridges the photo's edge and eligibility copy supplies its meaning. It is no longer simply a heading paired with a detached chair. Faces and eligibility remain readable in the actual feed export; the copy makes no recruitment-open claim.

The project question's white research field connects the illustration and research lenses. The essential “not a past client result” disclosure stays prominent at feed size. The shortened noun sequence is less explanatory than the old full sentence, but together with the question and contact destination it is sufficient for this campaign image. Its generous empty space is quieter than the website's repeated hero example because this image carries one message once.

The blue engagement piece creates a useful third beat in the set and matches the investigation/handoff language. The primary offer, semester duration, action and destination remain readable at 390px. Its small handoff document communicates the form of an output rather than acting as factual client proof. It is correctly labelled illustrative. I do not require an SVG object here: the typographic document already performs that job.

## Optional refinements, not approval blockers

- **SOL-O01 — low, Join rhythm:** `public-editorial.css`, `.join-benefits` three-column area. In 1440/1024/768 captures, the rule starting “Your part in the work” sits almost against the last benefit lines, while the benefit introduction has generous space. Add a deliberate 24–32px interval before that rule. The desktop reflow is an improvement, but the tight lower transition weakens the grouping.
- **SOL-O02 — low, landscape secondary type:** `output/mecg-editorial-v3/campaign.css`, `.document-label` and `.campaign-document ul`. At 390px the 24px label and 26px list render around 7.8/8.5px. The main offer remains usable, so this does not overturn marketing approval, but the document becomes more of a texture than a comfortably readable handoff. A larger, shorter one- or two-item document would better realize the producer's readable-document ambition. Re-export and inspect the exact native/feed artifact if changed.
- **SOL-O03 — low, illustration integration:** the folded corner plus separate isometric clipboard is a stronger combination than an isolated asset, but the clipboard sometimes reads as an appended badge. Any further refinement should improve its scale/contact relationship with the sheet, not add more collage pieces. This is preference, not a universal prohibition on edge-crossing art.

## Behavior confidence, disagreements and limits

The supplied current receipts report 250/250 verification checks, 116/116 focus probes, 40/40 residuals, 23/23 scene checks, 29 interaction checks and 46 public regression tests. Counts overlap. Build-source parity records zero mismatches and the final Webpack build passes. I inspected the interaction evidence for whole-link names/destinations, all five keyboard selections, finite hover/focus motion, touch/reduced-motion rest, and logo pause/resume. Representative focus images visibly distinguish blue on paper and white on blue. Contact captures show retained answers on failure and a local success confirmation; these do not establish live email delivery.

I disagree with treating contained text bounds as evidence that the briefs are visually safe: SOL-W01 passes those checks. I also disagree with the claim that Contact currently has its intended blue edge: the screenshots and selector specificity show otherwise. Conversely, I reject a generic “remove every box” response: these documents and the white process result have legitimate reading roles. Typeface replacement or billboard sizing would violate the owning brief and would not fix the actual defects.

The unavailable recruitment data shown in Join is an intentional invalid-provider fixture, not a newly discovered production outage. The long Work client directory, Team's repeated joining destinations and documentary photo quality largely predate this task; they are not new blocking findings. I have not established physical-device, cross-engine, screen-reader, live-provider/email, conditional recruitment form, institutional approval or photo-rights clearance. Supplied reference captures are private study evidence. Neither verdict authorizes deployment or publication.

Website approval remains pending the three required corrections and exact-artifact reinspection. The current marketing verdict stands independently; a changed export requires review of that changed export.

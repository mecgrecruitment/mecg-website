# Sol — round 3 scoped residual confirmation

Seat: sol. Reviewed independently by this agent; no delegates, source edits, server, test reruns, commits, publication or external messages. User authorization in this round's BRIEF supersedes the older candidate's exhausted-repair stopping condition. Approval is earned by the current artifacts, not by that authorization or another seat's vote.

| Surface | Verdict | Score |
|---|---|---|
| Website composition | **APPROVE** | **8.1/10** |
| Marketing applications | **APPROVE** | **8.2/10** |

All five requested residuals are resolved on the frozen candidate. No material new regression found in this scope. These are local artifact/design verdicts, not deployment, institutional acceptance or publication approval.

## Integrity and method

Independently computed manifest SHA256: `0a6b1998a726135abd4355a2f045782a6c6c603967c3b5f8db4b9694ceda98d8`. **987/987 files match; zero missing files or hash mismatches.** Read BRIEF, FOLLOW-UP, original-intent brief, prior round-2 reports, followup.diff, changed-source list, source receipts, LANGUAGE/COMPOSITION, residual verifier and interaction/capture code. Applied the design-system-workflow companion under MECG's owning identity. I did not rerun a new broad design exploration.

Actually viewed current Home at 1440/390/320 (including native headline crops), all ten selected-service crops at 320/390, Work step crops at 1440/1024/768/390/320 and full Work320, all three native marketing PNGs, all three individual feed PNGs, relevant Home/Work/footer focus proofs, and supplied article pages32–35. Images were decoded directly; resized views and crops were generated in memory only. An unavailable `sharp` import produced no artifact; ImageMagick supplied the in-memory decoding instead. Only this report was written.

I independently recomputed the containment predicate from every recorded text rectangle in the **25 width × selection measurements**: all pass. This is a numerical audit of the frozen browser measurements, not a fresh browser execution. I read the actual assertion implementation and visually checked the corresponding narrow images rather than treating the producer's pass count as approval.

## Residual dispositions

### CL2-01 / GEMINI-R2-02 — headline whitespace and exact regression test: RESOLVED

`src/app/(marketing)/home/page.tsx` now has an actual space in `Pro bono consulting, <br />from`. With the break hidden, the text no longer concatenates to `consulting,from`. Current 1440/390/320 images show correct word separation/wrapping. `tests/e2e/public-journeys.spec.ts` restores the exact expectation `Pro bono consulting, from Michigan.` in place of the zero-space-permitting regex. The residual script also compares normalized rendered `innerText` against that exact sentence at all five widths. Both source correctness and rendered-text evidence are present; this is not merely a test relaxation.

### CL2-02 / SOL-W01 / GEMINI-R2-01 — content-driven selector rows: RESOLVED

`src/app/public-composition.css` uses `height:auto` with desktop96px/phone80px minimums. The list remains independent of its sibling artwork while growing with actual content. In all five320 selections, Operations can wrap its title and question without crossing either divider; Data/Product/Marketing questions also remain inside their rows. All five390 selections fit cleanly. The selected row can be shorter because its question is intentionally hidden; the surrounding list does not become a fixed-height cage.

The new verifier collects Range rectangles for every visible title/question in every button at1440/1024/768/390/320 and every selected state, checking horizontal and vertical containment within a1px tolerance. Recorded unselected Operations320 height is about139.4px, rather than the old80px ceiling; its text has roughly19px clearance at each edge. The images corroborate that breathing room. The old upper-height assertion was removed from interaction.mjs; the replacement checks content containment rather than weakening the requirement to tolerate overflow.

The extra320 letter/word/line-spacing probe also passes, but is narrower evidence: it checks scrollHeight/clientHeight after the final selection, not Range rectangles for every spacing-adjusted state or a full200% zoom exercise. I do not describe that single probe as comprehensive accessibility conformance. It does not leave the demonstrated original containment defect open.

### CL2-03 / prior SOL-P01 — Work shared grid alignment: RESOLVED

Work places the drawing inside the existing result paragraph, preserving the four direct grid children. The art-specific flex override is removed. Current1440 and1024 crops show aligned numbers, heading starts, body starts and result starts across all four columns. At768 the paired rows align correctly. Recorded heading tops are identical across the four desktop columns, and equal within each tablet pair. Step04 no longer acquires a separate artwork row that pushes its heading down. The extra space below other desktop results is the shared result row accommodating the drawing, not the old broken heading hierarchy.

### SOL-V01 / Work320 loaded-art proof: RESOLVED

BrandArtwork now requests eager loading; the full-page capture path awaits decode for non-lazy images. The residual script checks complete/naturalWidth after decoding at all five widths. More importantly, the drawing is actually present beneath step04's result in both the320 step crop and full Work320 image. This closes the previous blank-image proof gap.

**Capture caveat:** the390/320 element crops include a sticky header across part of step01's prose. These crops alone do not prove unobstructed step01 text. The full Work320 image shows that text intact and the loaded artwork, so the capture obstruction does not establish a new page defect or reopen the requested artwork confirmation.

### M2-01 — body-sized marketing disclosure: RESOLVED

Actual `project-question.html` explanation: “Explore customers, competitors and positioning to compare possible directions for the business.” Actual disclosure: “Example question, not a past client result.” `campaign.css` now sets both to44px; the recorded computed-style comparison confirms44px/44px. The disclosure reads at the same size in the native1080×1350 PNG and at approximately15.9px in its390px feed export. Its muted colour distinguishes its role without demoting its size.

I directly compared current campaign.css with the supplied followup baseline: disclosure36→44px and map650→620px. The current image has a clear separation between map and footer rule; enlarging the qualification has not pushed the object across the destination. COMPOSITION now explicitly records native square/portrait100/44/36 and landscape72/40/36 roles, resolving the scale-documentation ambiguity. No prior report's invented marketing wording or viewBoxes is used here.

## Separate composition judgments

**Website:** the offer is immediately understandable, real people carry identity/credibility, and early client evidence precedes the linked project composition. The selector is readable at the required narrow width. The map belongs to a question and a specific next action; the Work drawing belongs to the actual handoff result. This is a coherent, restrained use of the existing identity. Article32–35 supports relating object/content/destination, not banning every bounded image surface. The current question composition satisfies that relationship without claiming a verified3D implementation.

**Marketing:** the chair sits beside truthful eligibility copy; the question/map/disclosure form a readable single story; the landscape handoff supports the short pro bono/semester offer. Current native and feed exports preserve clear destinations and useful spacing. Disclosure parity is a real improvement over the previous marketing approval in my seat; I agree with Claude's rule-based objection to its former smaller size. Website approval is independent of marketing approval and vice versa.

Remaining optional polish is unchanged: desktop explorer action alignment could be more consistent with the text column; the engagement footer is small at390px (about11.7px from a36px native role); the finite material changes are subtle. These are preferences/readability tradeoffs, not unresolved required findings in this authorized residual scope. The supplied static images do not prove live motion's perceptual quality.

## Receipts and limits

Producer receipts inspected, **not fresh executions by this reviewer**: build-followup records production Webpack/TypeScript success; source parity reports no mismatches; source-checks-followup records token and ESLint exit0; residual-checks is40/40; verify-followup-final is220/220; interaction-followup-final records29 passing checks; public-regression-followup-final is46 passed. The final receipts supersede the preserved earlier failures. Source plus current images, not those totals alone, support the verdicts above.

Local Chromium/Linux and intercepted Contact POSTs only. Conditional recruitment form unchanged/not rerun. No assistive-technology, physical-device, cross-engine, live-email, institutional or audience-response validation; no production/publication approval. No further required repair or missing proof remains for the five named residuals. Stop with these separate approvals and the stated limits.

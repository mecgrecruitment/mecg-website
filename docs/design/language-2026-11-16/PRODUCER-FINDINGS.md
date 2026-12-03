# Producer observations / initial candidate

## P-01 — Medium — Focus ring disappears on blue Client Services closing panel

Additional actual Chromium keyboard probe after the initial 111-check suite: the primary CTA in `section[aria-labelledby=closing-title] .public-lit` has a 2px blue outline offset 4px against the same blue background, both rgb(37,79,159). Contrast is 1:1. See focus-probe.json. Source is the broad light-surface focus rule in public-language.css; footer already has a separate orange role. Required correction: establish a visible on-colour focus role for this surface without turning Home's paper `.public-lit` panel into a dark variant. Add a direct behavior/contrast check and inspect its actual focus state.

Keep this raw observed defect in the shared repair ledger. The 111 passing checks do not establish complete accessibility; they miss this case. Do not approve this candidate unchanged just because the build/regressions are green.

## Evidence/capture limits

Interaction-state full-page Contact captures retain the page's scroll position. Sticky navigation can appear inside the assembled full-page image at that offset; this does not establish duplicate navigation in the actual viewport. Default desktop/phone route captures start at the top. Reviewer may request a viewport-state proof if the current interaction capture is ambiguous.

The first verifier attempt used a name-dependent Menu locator after the button changed to Close; a later attempt used isDisabled on fieldset rather than its native property and enclosed input. Those harness failures are preserved in logs; the corrected checks passed. They are not hidden implementation regressions.

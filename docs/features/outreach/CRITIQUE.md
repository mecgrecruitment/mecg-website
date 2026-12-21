# Outreach workspace review

The same design reviewer evaluated two rounds of synthetic screens on December 21, 2026. Scores are design judgments out of five. The reviewer called the first round incomplete and the second complete. No reviewer score is implied for the changes after round two.

| Criterion | First | Second | What informed the next change |
| --- | ---: | ---: | --- |
| Concept | 3 | 5 | Open the fit explanation at the point of decision. |
| Difference from a generic pipeline | 3 | 4 | Keep the proposal and the actual test visible alongside the sources. |
| Restraint | 4 | 5 | Keep the navigation, type and data hierarchy native to the member site. |
| First screen | 3 | 4 | Make room for the first useful row on short phones. |
| Typography | 4 | 5 | Preserve readable controls, long names and comfortable reading width. |
| Color | 4 | 5 | Retain orange for exceptions and blue for available actions. |
| Visual evidence | 3 | 4 | Give the score explanation its supporting source and project. |
| Finish | 3 | 4 | Keep the current score visible while its row is expanded. |
| Below the fold | 3 | 4 | Put sequence content before administrative controls. |
| Craft | 3 | 4 | Keep the next decision immediately after the proposal. |
| Responsive layout | 3 | 3 | Move sorting behind Options on short phones. Keep board lanes readable. |
| Compatibility | 4 | 4 | Retain keyboard, high contrast and engine coverage. |
| Distinctive interaction | 2 | 4 | Expand the fit score in place, with a next action. |
| Clarity | 3 | 4 | Name fit points clearly. Distinguish an unavailable thread from a reply needing attention. |
| Overall visual impression | 3 | 4 | Keep the full dataset, headers and exceptions readable at a glance. |

Round two included a section picker for phones, record actions in a menu, a wider assignment column, deduplication of identical sources, tier counts and reply wait times. The final pass moved compact sorting under Options, reordered review content, kept the score visible and improved the fit and test-data labels.

## Verification limits

The synthetic workspace ran in Chromium, Firefox and WebKit on Linux. The matrix covered narrow and short viewports, desktop scaling, font fallbacks, contrast and reduced motion. There was no physical phone test. A synthetic local page under 4× CPU slowdown and a 1.6 Mbps connection recorded a 1.8 s largest contentful paint in one lab run. This is a local harness measurement. Real authentication, provider latency and deployment performance remain unmeasured.

The viewport scanner flagged an inherited rule in `.workspace-preview-toolbar nav`. The preview toolbar is absent from this workspace. Direct document width assertions passed on the rendered pages. No shared toolbar style was changed.

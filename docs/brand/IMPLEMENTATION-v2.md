# MECG brand kit version 2 implementation

Implemented October 22, 2026 after authorization to apply the research recommendations. Version 1 and its ZIP are preserved. The updated kit is `output/brand-kit-v2/` and its packaged handoff is `output/MECG-Brand-Kit-v2.zip`.

## Changes

Three composition families retain the existing logo and palette. Primary social copy is 42-44px on a 1080px canvas, supporting labels are 32px, and actions/takeaways are 42px. One orange annotation marks a meaningful takeaway across posts, the capabilities sheet and evidence slides.

The worked example checks the Census Bureau's actual 2024 standard ACS one-year geography workbook. Its extraction finds 31 Michigan county entries, including Washtenaw and excluding Emmet. The raw workbook, hash, records, reproduction script and limits are packaged. The recommendation concerns coverage consistency, not market attractiveness or a client outcome.

The local editor exposes 18 presets and shares one scene model across canvas, PNG and SVG. Text alternatives include the copy and material disclosures. Draft JSON export/import provides a durable handoff. Ordinary media rebuilds preserve canonical content.json; a separate recovery copy contains initial examples. Browser preview rendering stages a frame before applying it so rapid edits do not display a partially rendered old frame.

Deliverables include an eight-page guide, client capabilities sheet, three one-page discussion briefs, a two-page worked analysis, a six-slide editable deck, updated social assets/captions and validation exercises.

## Verification

Chromium tested all 18 presets, PNG/SVG downloads, scene-node parity, complete text alternatives, local save/restore, JSON round-trip, offline boot and 360px horizontal fit. The protected rebuild check edits a headline, confirms the edit survives a rebuild and reaches SVG, then restores the content in finally. Run builds sequentially; a concurrent edit triggers the media builder's content-change assertion rather than silently accepting it.

PDFs were rendered with Poppler and inspected. The PowerPoint passed structure, geometry, font-policy and import validation, and the final file was rendered with LibreOffice using the included fonts. PowerPoint itself and additional browser engines were not tested. SVG and PNG share scene data; rasterization can still differ in antialiasing between engines.

The collaborative browser twice returned “Preview automation navigate timed out after 15000ms.” A headless Chromium session verified the editor. No account changes or external messages were attempted.

## External validation

The avatar-size comparison and unbranded cue exercise are prepared. Member production and intended-client comprehension protocols are prepared with empty observation records. These are not completed human tests. No market recognition, conversion improvement, new photography, approved client story, testimonial or confirmed engagement capacity is claimed. Those require real people or account access.

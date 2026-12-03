# Interaction and composition refinement — November 13, 2026

Requested: another practical loop improving the public UI. Starting point: the preceding spacing-refinement desktop/phone captures. This review preserves the original gear mark, blue/orange identity, Archivo/Source Sans3, real member photos, sourced placements and the prohibition on scroll reveals. No new aesthetic score or outside endorsement is claimed.

## Changes

- Home service selection is now one coherent disclosure. On desktop the answer sits beside the service index. On phones it follows the chosen button in both DOM and visual order. The next keyboard stop is that answer's inquiry action. Initial page load does not move focus. Expanded state is explicit. Selected phone rows no longer repeat the question or category inside the answer.
- The engagement control is a numbered step row, with a small selected underline instead of four boxed dashboard controls. It still exposes the exact step description and handoff. Phone layout uses two columns. Motion preferences remove the new arrow transition.
- Work's photograph and terms form one brief on desktop. The original4:3 photo is shown without clipping members to a short horizontal strip. Phone presentation stacks picture, caption and terms.
- Team's headline and chapter introduction share a compact desktop opening. A direct board anchor serves visitors looking for leadership; Join remains available as a quieter action. The existing people directory remains intact.
- Join has a compact four-link section index for membership, selection, preparation and questions. Existing canonical content, status recovery and application behavior remain unchanged.
- Contact's explanation and next-step information occupy the left column, with the form on the right. Social and university details share the closing row. Phone order remains form, next-step explanation, then secondary details. Explicit component class names replace positional contact selectors. Duplicate email markup was removed; the intro and footer email links remain.
- Footer logo has an explicit automatic width for proportional rendering.

## Loop findings and repairs

The first real renders exposed redundant question text in the phone service disclosure and an old, more-specific form-card rule. Removed the redundant presentation and corrected the scoped form selector. Full-page mobile capture then exposed the inherited desktop grid-row assignment putting social links before the next-step explanation. Corrected the phone row rule and added a behavior/geometry regression check. The failed archive typecheck is retained in validation.log: source backups were renamed to .tsx.txt so they are evidence, not compilation inputs.

The bounded pass ends with named defects repaired and a fresh behavior/visual confirmation, not another round of changes to chase a taste score. The useful selected direction is retained.

## Verification

Final production build includes TypeScript. Browser checks cover both desktop and mobile Chromium, including the new selected-answer adjacency, immediate keyboard route to inquiry, Contact follow-up reading order and reduced-motion transition checks. See validation-delivery.log for exact results. Scoped ESLint passes.

Geometry checks cover all five public pages at320,390,768 and1440 CSS pixels. All have one public title, no document overflow, no clipped main heading/control, and all expected images loaded. Contact's form panel has0px border, and the next-step group precedes social details at every checked width. The intentionally offscreen anti-spam website field is excluded from visible clipping checks.

Full-page desktop1440 and phone390 captures are assembled from native browser viewport screenshots. The sticky header is hidden after the first tile only while capturing, so it does not repeat across the assembled image. captures.json records source screenshot paths and actual scroll offsets. The changed selected state is separately recorded. These are visual/behavior observations, not a real-reader preference study.

Remaining limits: native Safari, screen readers, physical phones, real recruitment/project records, authenticated variants and real email delivery were not exercised. Local data configuration deliberately resolves to the explicit unavailable state. No deployment or external communication.

## Delivery result

Production build and scoped lint pass. The final browser-delivery.log records68 passing desktop/mobile Chromium checks against the unchanged production build. The first reduced-motion assertion incorrectly expected a literal0s duration; the existing global0.01ms important rule changes the computed duration even when transition-property is none. The corrected check asserts that no property transitions. Original failure is preserved in validation-delivery.log; no rubric or product behavior was weakened. Each changed route was recaptured after its final edit. Selected-state capture uses native DOM click; real pointer and keyboard behavior are independently covered by Playwright. SHA256.json records delivery source/test and exported-image bytes.

Final close-up repair: removed Contact’s inherited section padding, which doubled phone form gutters. The regression check now asserts that the Name field and page heading share the same phone content edge. contact-geometry.json confirms24px at320 and390. Contact desktop/phone captures are refreshed. validation-complete.log records the final production build and68 passing browser checks, including this alignment assertion.

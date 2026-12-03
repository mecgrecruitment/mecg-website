# Conveyor browser verification

Inspected the real local Next app with T3's shared Chromium preview on Home and
Join. Desktop widths 1280 and 1440px; phone widths 390 and 320px. Viewport resizing
changes CSS size, not user agent, hardware touch behavior or browser engine.

## Findings and repair

The original long toolbar label put Pause on its own row at narrow widths.
Shortened the visible region label to Placements and reduced phone toolbar insets
and gap. Rechecked at 320px: label and button share one row and the button remains
44px tall. Phone logo panels remain 200px wide, with the next panel peeking into
the viewport. Track edges intentionally clip moving panels; the page itself has
no horizontal overflow.

## Observed checks

- All five logos loaded, including responsive raster requests at 384px rather
  than the fallback src's 3840px URL on the retina phone-width preview.
- Animation runs; manual Pause freezes the computed track transform over a
  350ms sample; keyboard Enter resumes and the transform changes again.
- Desktop pointer hover pauses the track.
- At 1440px, sampling the real animation's start and end shows matching original
  and duplicate panel positions within 0.001px (no geometric loop jump).
- Five employers in the accessible original list; duplicate list is aria-hidden.
- Both pages have no horizontal document overflow at inspected sizes.
- Reduced-motion CSS branch was exercised by temporarily applying the actual
  stylesheet media-rule contents in the same browser. Track animation is none,
  duplicate run is display:none, original run is grid, and all five card bounds
  fit the viewport. Test style was removed afterwards. This is CSS branch proof,
  not native OS media-preference emulation (preview tools expose no such setting).
- Actual desktop and mobile screenshots visually inspected for logo shape,
  spacing, heading wrapping, control layout and track treatment.

## Screenshot evidence

- Final 390px Join: `/home/rahil/.t3/userdata/browser-artifacts/browser-screenshot-localhost-mwedbx0q-c82abca5.png`
- Final 1440px Join: `/home/rahil/.t3/userdata/browser-artifacts/browser-screenshot-localhost-mwedchmi-357f7927.png`
- Final 320px Home: `/home/rahil/.t3/userdata/browser-artifacts/browser-screenshot-localhost-mwedcjlk-3bf71c08.png`

Not tested on physical phones, real iOS Safari, Android Chrome or screen readers.
No deployment. This browser receipt supersedes earlier browser-unverified notes
for the placements conveyor only; it does not establish a whole-site test pass.

// Small maths shared by the scroll-driven scenes (rush dates, what we look for).

/** Motion is welcome and the window is tall enough to pin a scene. The same query arms each scene in rush.css. */
export const SCENE_QUERY = "screen and (scripting: enabled) and (prefers-reduced-motion: no-preference) and (min-height: 600px) and (forced-colors: none)";
/** The gear scene also shows four traits at once, so a narrow window needs more height. */
export const TALL_SCENE_QUERY = SCENE_QUERY.replace("(min-height: 600px)", "(min-height: 600px) and (min-width: 901px)") + ", " + SCENE_QUERY.replace("600px", "700px");
/** A scene trails the scroll by about this long, so a flick of the wheel glides. */
export const LAG_MS = 85;

export const clamp = (n: number, low = 0, high = 1) => Math.min(high, Math.max(low, n));
export const mix = (from: number, to: number, t: number) => from + (to - from) * t;

/** Scroll position in stops, with a rest at each stop (its share of the step) and a smooth glide between them. */
export function glide(position: number, rest: number) {
  const base = Math.floor(position);
  const t = clamp((position - base - rest / 2) / (1 - rest));
  return base + t * t * t * (t * (t * 6 - 15) + 10);
}

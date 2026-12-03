// Rush link tags: every flyer, post or class announcement links to the site with its own ?from= tag.
// The tag is the only thing stored about a visit (rush.link_visits counts tag × day), so it must stay
// short, lowercase and free of anything personal. Interest sign-ups carry it in how_heard.

export const LINK_SOURCE_COOKIE = "mecg_from";
export const LINK_SOURCE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
const PATTERN = /^[a-z0-9][a-z0-9-]{0,47}$/;

/** Returns the normalized tag, or null when the value can't be a tag. */
export function normalizeLinkSource(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const tag = value.trim().toLowerCase();
  return PATTERN.test(tag) ? tag : null;
}

/** Turns a label such as "Diag flyer, week 1" into a tag such as "diag-flyer-week-1". */
export function slugifyLinkSource(label: string): string | null {
  const slug = label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "");
  return normalizeLinkSource(slug);
}

/** Adds the tag to what the student typed in "How did you hear about us?", within the 200-character limit. */
export function howHeardWithSource(typed: string | undefined, source: string | null): string | undefined {
  if (!source) return typed;
  const tag = `link:${source}`;
  if (!typed) return tag;
  const joined = `${typed} · ${tag}`;
  return joined.length <= 200 ? joined : typed;
}

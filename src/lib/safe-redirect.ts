const REDIRECT_BASE = "https://mecgmichigan.com";
// Backslashes and control characters: URL parsing rewrites or drops them.
const UNSAFE = /[\\\u0000-\u001f\u007f]/;
// Encoded separators, controls and percent signs in the path, which a later decode would turn back into the above.
const ENCODED_IN_PATH = /%(?:2f|5c|25|7f|[01][0-9a-f])/i;

/** A same-origin path safe to send someone to after sign-in or sign-up, or null. */
export function validatedRedirect(value: string | string[] | null | undefined) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || UNSAFE.test(value)) return null;
  if (ENCODED_IN_PATH.test(value.split(/[?#]/, 1)[0])) return null;
  const url = new URL(value, REDIRECT_BASE);
  // "/..//host" stays on this origin while parsing but comes back out as "//host".
  if (url.origin !== REDIRECT_BASE || url.pathname.startsWith("//")) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

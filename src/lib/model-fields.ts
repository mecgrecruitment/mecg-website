// Field checks shared by the workspace models, for form input and database rows.

export function hasExactly(value: Record<string, unknown>, keys: readonly string[]) {
  const own = Object.keys(value);
  return own.length === keys.length && own.every((key) => keys.includes(key));
}

export function includes<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "0001-01-01") return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Readers for a database response; `message` is thrown on a wrong shape. */
export function textParsers(message: string) {
  function text(value: unknown): string {
    if (typeof value !== "string") throw new Error(message);
    return value;
  }
  function nullableText(value: unknown): string | null {
    return value === null ? null : text(value);
  }
  return { text, nullableText };
}

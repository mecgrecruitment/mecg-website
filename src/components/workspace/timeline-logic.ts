/** Newest first by default, the order an operator scans an object's history. */
export function sortTimeline<T extends { at: string }>(entries: readonly T[], order: "newest" | "oldest" = "newest"): T[] {
  const sign = order === "newest" ? -1 : 1;
  return [...entries].sort((a, b) => sign * (Date.parse(a.at) - Date.parse(b.at)));
}


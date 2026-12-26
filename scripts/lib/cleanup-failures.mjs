// Supabase resolves a failed request with `error` set instead of rejecting.
export function cleanupFailures(results) {
  return results.flatMap((result) => (result.status === "rejected" ? [result.reason] : result.value?.error ? [result.value.error] : []));
}

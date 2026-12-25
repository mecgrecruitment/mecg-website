const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A draft or review revision, and a write's mutation id. */
export function isRevision(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

// Reads `supabase migration list --output-format json`. A missing or empty list is an
// error, so a changed CLI shape cannot pass for parity.
export function ledgerDrift(output) {
  const migrations = output?.migrations;
  if (!Array.isArray(migrations) || !migrations.length) throw new Error("The migration list is missing or empty");
  return migrations.some((migration) => migration.local !== migration.remote);
}

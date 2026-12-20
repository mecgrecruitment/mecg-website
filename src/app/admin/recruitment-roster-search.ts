import { canonicalMajor } from "@/lib/major";

// The roster, board and file navigation search the same permitted fields.
// Callers trim and lowercase the query before filtering.
export function matchesApplicant(application: { name: string; contact: string; major?: string | null }, term: string) {
  if (application.name.toLowerCase().includes(term) || application.contact.toLowerCase().includes(term)) return true;
  const major = application.major?.trim();
  if (!major) return false;
  const label = canonicalMajor(major).toLowerCase();
  if (major.toLowerCase().includes(term) || label.includes(term)) return true;
  // A whole alias (e.g. IOE) finds the full label too. Never discard a
  // concentration specified by the reviewer when matching the query.
  return !/ - | — | \(/.test(term) && label === canonicalMajor(term).toLowerCase();
}

import { applicantCode } from "@/lib/applicant-code";
import { applicationStatusLabel } from "@/lib/labels";
import type { CommandApplicant } from "./command-logic";
import type { CommandApplicantsPayload } from "./command-applicants-payload";

export const COMMAND_APPLICANT_LIMIT = 1000;

// Server side only: applicant codes use node:crypto, so the browser reads the result through
// command-applicants-payload instead. Shapes roster rows into what the menu may hold. For a
// blind viewer the name and contact never leave the server: the label is the applicant code and there is no
// contact field to search.
export function commandApplicantsFor(
  rows: readonly { id: string; status: string; name: string; contact: string }[],
  blind: boolean,
  limit: number,
): CommandApplicantsPayload {
  // The rows arrive sorted by real name. A blind viewer must not learn that order from the
  // sequence of codes (or from which rows survive the cut), so a blind list is re-sorted by
  // code, with the id as the tie-break, before it is sliced. Nothing about the name order
  // reaches the response.
  const ordered = blind
    ? rows.map((row) => ({ row, code: applicantCode(row.id) }))
        .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : a.row.id < b.row.id ? -1 : a.row.id > b.row.id ? 1 : 0))
        .map(({ row }) => row)
    : rows;
  const applicants = ordered.slice(0, limit).map((row): CommandApplicant => blind
    ? { id: row.id, label: applicantCode(row.id), hint: applicationStatusLabel(row.status) }
    : { id: row.id, label: row.name, contact: row.contact, hint: applicationStatusLabel(row.status) });
  return { blind, applicants, truncated: rows.length > limit };
}

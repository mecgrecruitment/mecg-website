import { applicantCode } from "@/lib/applicant-code";

type RosterRow = {
  id: string;
  name: string;
  contact: string;
  hasResume: boolean;
  hasHeadshot: boolean;
  hasAccessibilityRequest: boolean;
};

// The roster query returns rows sorted by real name. A Hash-panel-only viewer reviews blind: the
// rows carry applicant codes and nothing identifying, and they are ordered by code (id as the
// tie-break), never by name, so the order itself cannot be read back into names. hasResume stays
// true on purpose: it must not raise "missing resume" queues for a viewer who cannot see resumes.
export function blindRoster<T extends RosterRow>(rows: readonly T[]): T[] {
  return rows
    .map((row) => ({ ...row, name: applicantCode(row.id), contact: "", hasResume: true, hasHeadshot: false, hasAccessibilityRequest: false }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

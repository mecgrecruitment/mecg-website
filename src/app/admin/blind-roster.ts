import { applicantCode } from "@/lib/applicant-code";

// Only workflow fields enter the blind roster. Treat résumés as present so the
// operational "missing résumé" queue does not reveal file presence to panelists.
export function blindRoster<S extends string>(rows: readonly { id: string; status: S; submittedAt: string }[]) {
  return rows
    .map(({ id, status, submittedAt }) => ({
      id, status, submittedAt, name: applicantCode(id), contact: "", major: "",
      hasResume: true, hasHeadshot: false, hasAccessibilityRequest: false,
    }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

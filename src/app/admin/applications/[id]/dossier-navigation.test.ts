import assert from "node:assert/strict";
import test from "node:test";
import { applicantDossierHref, filterDossierNavigationRows, validateRecruitmentReturnTo, type DossierNavigationRow } from "./dossier-navigation";

test("keeps Recruitment filters, search, view, and hash in a same-origin return path", () => {
  const value = "/admin?view=ALL&filter=ELIGIBLE&search=ada#applicants";
  assert.equal(validateRecruitmentReturnTo(value), value);
  assert.equal(
    applicantDossierHref("application/1", value),
    "/admin/applications/application%2F1?returnTo=%2Fadmin%3Fview%3DALL%26filter%3DELIGIBLE%26search%3Dada%23applicants",
  );
});

test("rejects external, protocol-relative, malformed, and non-Recruitment destinations", () => {
  for (const value of [
    "https://evil.example/admin",
    "//evil.example/admin",
    "/\\evil.example/admin",
    "/admin/messages",
    "/member",
    "javascript:alert(1)",
    ["/admin", "/admin?filter=ELIGIBLE"],
  ]) {
    assert.equal(validateRecruitmentReturnTo(value), "/admin");
  }
});

test("previous and next navigation stays inside the originating roster filters", () => {
  const rows: DossierNavigationRow[] = [
    { id: "one", submitted_at: "2026-01-01", status: "ELIGIBLE", resume_storage_path: "one.pdf", pnms: { name: "Ada Lovelace", contact: "ada@example.com" } },
    { id: "two", submitted_at: "2026-01-02", status: "INVITED", resume_storage_path: "two.pdf", pnms: { name: "Grace Hopper", contact: "grace@example.com" } },
    { id: "three", submitted_at: "2026-01-03", status: "ELIGIBLE", resume_storage_path: null, pnms: { name: "Ada Byron", contact: "byron@example.com" } },
  ];

  assert.deepEqual(
    filterDossierNavigationRows(rows, "/admin?filter=ELIGIBLE&resume=ON_FILE&query=ada"),
    [rows[0]],
  );

  assert.deepEqual(
    filterDossierNavigationRows(rows, "/admin?view=PIPELINE&filter=INVITED&resume=MISSING"),
    rows,
  );

  const withDecided: DossierNavigationRow[] = [
    ...rows,
    { id: "four", submitted_at: "2026-01-04", status: "REJECTED", resume_storage_path: null, pnms: { name: "Ada King", contact: "king@example.com" } },
  ];
  assert.deepEqual(
    filterDossierNavigationRows(withDecided, "/admin?view=PIPELINE&query=ada"),
    [rows[0], rows[2]],
  );
  assert.deepEqual(
    filterDossierNavigationRows(withDecided, "/admin?view=PIPELINE&query=ada&decided=1"),
    [rows[0], rows[2], withDecided[3]],
  );
});

test("a blind viewer's search in the return link cannot probe names, contact or resumes", async () => {
  const { applicantCode } = await import("@/lib/applicant-code");
  const rows: DossierNavigationRow[] = [
    { id: "one", submitted_at: "2026-01-01", status: "ELIGIBLE", resume_storage_path: "one.pdf", pnms: { name: "Ada Lovelace", contact: "ada@example.com" } },
    { id: "two", submitted_at: "2026-01-02", status: "ELIGIBLE", resume_storage_path: null, pnms: { name: "Grace Hopper", contact: "grace@example.com" } },
  ];
  const ids = (returnTo: string, blind: boolean) => filterDossierNavigationRows(rows, returnTo, { blind }).map((row) => row.id);
  assert.deepEqual(ids("/admin?query=ada", false), ["one"]);
  assert.deepEqual(ids("/admin?query=ada", true), [], "a name search matches nothing for a blind viewer");
  assert.deepEqual(ids("/admin?query=example.com", true), [], "nor does a contact search");
  assert.deepEqual(ids("/admin?resume=MISSING", true), ["one", "two"], "the resume filter is ignored, so presence is not revealed");
  assert.deepEqual(ids(`/admin?query=${encodeURIComponent(applicantCode("two").toLowerCase())}`, true), ["two"], "the applicant code still matches");
});

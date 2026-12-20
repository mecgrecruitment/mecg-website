import assert from "node:assert/strict";
import test from "node:test";
import { applicantDossierHref, dossierQueueLabel, filterDossierNavigationRows, sortDossierNavigationRows, validateRecruitmentReturnTo, type DossierNavigationRow } from "./dossier-navigation";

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
    { id: "one", submitted_at: "2026-01-01", status: "ELIGIBLE", hasResume: true, pnms: { name: "Ada Lovelace", contact: "ada@example.com" } },
    { id: "two", submitted_at: "2026-01-02", status: "INVITED", hasResume: true, pnms: { name: "Grace Hopper", contact: "grace@example.com" } },
    { id: "three", submitted_at: "2026-01-03", status: "ELIGIBLE", hasResume: false, pnms: { name: "Ada Byron", contact: "byron@example.com" } },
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
    { id: "four", submitted_at: "2026-01-04", status: "REJECTED", hasResume: false, pnms: { name: "Ada King", contact: "king@example.com" } },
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

test("previous and next follow the roster's sort and the focused stage", () => {
  const rows: DossierNavigationRow[] = [
    { id: "b", submitted_at: "2026-01-01", status: "ELIGIBLE", hasResume: false, pnms: { name: "Bea", contact: "b@example.com", major: "Physics" } },
    { id: "a", submitted_at: "2026-01-03", status: "INVITED", hasResume: false, pnms: { name: "Ada", contact: "a@example.com", major: "Economics" } },
    { id: "c", submitted_at: "2026-01-02", status: "ELIGIBLE", hasResume: false, pnms: { name: "Cal", contact: "c@example.com", major: null } },
  ];
  const ids = (returnTo: string) => sortDossierNavigationRows(filterDossierNavigationRows(rows, returnTo), returnTo).map((row) => row.id);
  assert.deepEqual(ids("/admin"), ["a", "b", "c"]);
  assert.deepEqual(ids("/admin?sort=NEWEST"), ["a", "c", "b"]);
  assert.deepEqual(ids("/admin?sort=OLDEST"), ["b", "c", "a"]);
  assert.deepEqual(ids("/admin?sort=MAJOR"), ["a", "b", "c"]);
  assert.deepEqual(ids("/admin?view=PIPELINE&stage=ELIGIBLE&sort=NEWEST"), ["b", "c"]);
  assert.deepEqual(ids("/admin?view=PIPELINE&stage=ALL"), ["a", "b", "c"]);
});

test("the dossier names the queue it is walking", () => {
  assert.equal(dossierQueueLabel("/admin"), "All applicants");
  assert.equal(dossierQueueLabel("/admin?filter=SUBMITTED"), "Needs eligibility review");
  assert.equal(dossierQueueLabel("/admin?filter=MISSING_RESUME"), "Missing resume");
  assert.equal(dossierQueueLabel("/admin?filter=FINAL_REVIEW&query=ada"), "Up for a vote · search results");
  assert.equal(dossierQueueLabel("/admin?view=PIPELINE&stage=ALL"), "All stages");
});

test("file navigation matches both a written major and its abbreviation without adding data to coded records", () => {
  const base = { submitted_at: "2026-09-01", status: "SUBMITTED", hasResume: false };
  const rows: DossierNavigationRow[] = [
    { ...base, id: "short", pnms: { name: "Ari", contact: "ari@example.invalid", major: "IOE (Design)" } },
    { ...base, id: "long", pnms: { name: "Jo", contact: "jo@example.invalid", major: "Industrial and Operations Engineering" } },
    { ...base, id: "code", pnms: { name: "Applicant 0391", contact: "", major: "" } },
  ];
  const find = (query: string) => filterDossierNavigationRows(rows, "/admin?query=" + encodeURIComponent(query)).map(row => row.id);
  assert.deepEqual(find(" IOE "), ["short", "long"]);
  assert.deepEqual(find("Operations Engineering"), ["short", "long"]);
  assert.deepEqual(find("design"), ["short"]);
  assert.deepEqual(find("IOE (Design)"), ["short"]);
  assert.deepEqual(find("0391"), ["code"]);
  assert.deepEqual(find("example.invalid"), ["short", "long"]);
  assert.deepEqual(find("constructor"), []);
});

// Agents fill in two sentences. The spec's template, case library and wording
// rules do the rest, with the same code the approval screen uses.
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isStandardPair } from "../../../../src/lib/outreach/cases.ts";
import { preview, screenText, type Preview } from "../../../../src/lib/outreach/mail.ts";
import { initialPolicy } from "../../../../src/lib/outreach/policy.ts";
import { nextWeekday, returnDay, waveDay } from "../../../../src/lib/outreach/schedule.ts";
import { must, type Draft, type Store } from "./store.ts";

export const plain = (s: string) =>
  s
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>|\\]/g, " ")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
// casesPicked marks examples a person asked for, so they are never re-matched.
export type SavedDraft = Draft & { casesPicked?: boolean };
// Drafts saved before matching stored the standard pair by default.
export const pickedCases = (d: SavedDraft | null | undefined) =>
  !!d?.caseIds.length && (!!d.casesPicked || !isStandardPair(d.caseIds));
// Problems an agent can fix. Everything else waits for a person.
const copy =
  /^(Remove|Replace (?:praise)|Do not speak|A number|Choose (?:one or two|the technical)|Include an example|Save the source|Write a (?:personal|project)|Shorten the project|Resolve all)/;

export function sources(store: Store, id: string) {
  const r = store.company(id).research;
  const p = store.rows.get(id)!.provenance;
  const saved = [r.evidence, r.activity, r.funding, r.staffSource].map((s) => ({
    url: s.url,
    text: s.quote,
    date: s.date,
  }));
  saved.push({
    url: String(p.comparisonSource ?? ""),
    text: String(p.comparisonQuote ?? ""),
    date: String(p.comparisonChecked ?? ""),
  });
  const pages = store.pages(id).map((s) => ({ url: s.url, text: s.text, date: s.fetched.slice(0, 10) }));
  const unique = new Map(saved.filter((s) => s.url && s.text).map((s) => [s.url + s.text, s]));
  return [...unique.values(), ...pages];
}
function cite(store: Store, id: string, url: string, quote: string) {
  const text = plain(quote);
  must(text.length >= 15, "Quote at least 15 characters from the source.");
  const hit = sources(store, id).find((s) => s.url === url && plain(s.text).includes(text));
  must(hit, "That quote is not on the saved page at that URL. Copy it exactly from the company tool.");
  return { url, quote: quote.trim(), date: hit.date };
}
export function render(store: Store, id: string, withContact = false): Preview {
  const lead = store.company(id);
  if (!withContact) lead.contact = null;
  const saved = store.fact<SavedDraft>(id, "draft");
  if (saved?.casesPicked && lead.research.service)
    lead.choices.packet ??= initialPolicy.services[lead.research.service].packet;
  const today = store.today();
  // Only Tier A goes out before Christmas.
  const start =
    lead.result.tier === "A" && today <= waveDay
      ? waveDay
      : today <= returnDay
        ? returnDay
        : nextWeekday(today);
  const mail = preview(lead, lead.result, {
    policy: initialPolicy,
    sender: null,
    approverId: "",
    asOf: today,
    start,
    packet: null,
    test: false,
    duplicate: false,
  });
  // The sender is not chosen yet, so its blank always trips the placeholder
  // rule. Judge only the text the agent wrote.
  const hidden = "Remove placeholders, line breaks or hidden formatting";
  const written = [lead.choices.personalLine, lead.research.projectIdea].flatMap(screenText);
  mail.problems = mail.problems.filter((p) => p !== hidden || written.includes(hidden));
  return mail;
}
export function view(store: Store, id: string) {
  const mail = render(store, id);
  const lead = store.company(id);
  return {
    id,
    company: lead.name,
    contactFound: !!lead.contact,
    packet: mail.packet,
    cases: mail.cases,
    emails: mail.messages.map((m, i) => ({ step: i + 1, date: m.day, subject: m.subject, body: m.body })),
    fixNow: mail.problems.filter((p) => copy.test(p) && p !== "Resolve all missing fields before approval"),
    waitingOnPeople: mail.problems.filter((p) => !copy.test(p)),
  };
}
export type Input = {
  id: string;
  personal_line: string;
  personal_line_url: string;
  personal_line_quote: string;
  project_idea?: string;
  project_idea_url?: string;
  project_idea_quote?: string;
  case_ids?: string[];
};
export function saveDraft(store: Store, d: Input) {
  const lead = store.company(d.id);
  must(
    !["X", "Community"].includes(lead.result.tier),
    "This company is off the list: " + lead.result.reason + ".",
  );
  must(lead.research.service, "Save the fit first. It chooses the service line and packet.");
  const line = d.personal_line.trim();
  // Emails no longer carry a project idea. One is kept only as a private note when given.
  const idea = (d.project_idea ?? "").trim().replace(/[.!?]+$/, "");
  must(line.length >= 25 && line.length <= 320, "Keep the personal line between 25 and 320 characters.");
  must(!idea || idea.length <= 240, "Keep the project idea under 240 characters.");
  for (const row of store.db
    .prepare("select company,body from facts where kind='draft' and company<>?")
    .all(d.id)) {
    const other = JSON.parse(String(row.body)) as Draft;
    must(plain(other.personalLine) !== plain(line), "Another company already has this exact opening.");
  }
  const previous = store.fact<SavedDraft>(d.id, "draft");
  // Left empty, the examples are matched to the company whenever it is read.
  const picked = d.case_ids?.length ? d.case_ids : pickedCases(previous) ? previous!.caseIds : null;
  const caseIds = picked ?? [];
  const draft: SavedDraft = {
    personalLine: line,
    lineProof: cite(store, d.id, d.personal_line_url, d.personal_line_quote),
    projectIdea: idea,
    ideaProof:
      idea && d.project_idea_url && d.project_idea_quote
        ? cite(store, d.id, d.project_idea_url, d.project_idea_quote)
        : (previous?.ideaProof ?? cite(store, d.id, d.personal_line_url, d.personal_line_quote)),
    caseIds,
    casesPicked: !!picked,
    earlierCaseIds: [
      ...(previous?.earlierCaseIds ?? []),
      ...(previous && previous.caseIds.join() !== caseIds.join() ? [previous.caseIds] : []),
    ],
    savedAt: store.now(),
  };
  store.saveFact(d.id, "draft", draft);
  const result = view(store, d.id);
  if (result.fixNow.length) {
    // A draft that breaks a rule is never kept.
    if (previous) store.saveFact(d.id, "draft", previous);
    else store.db.prepare("delete from facts where company=? and kind='draft'").run(d.id);
    must(false, "Not saved. " + result.fixNow.join(". ") + ".");
  }
  return result;
}
const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export function reviewPage(store: Store) {
  const ids = store.db
    .prepare("select company from facts where kind='draft' order by at desc")
    .all()
    .map((r) => String(r.company));
  const cards = ids.map((id) => {
    const lead = store.company(id);
    const mail = render(store, id, true);
    const link = (s: { url: string; quote: string }) =>
      `<p>“${escape(s.quote)}”<br><a href="${escape(s.url)}" rel="noreferrer noopener" target="_blank">${escape(s.url)}</a></p>`;
    const waiting = mail.problems.filter((p) => !copy.test(p));
    return `<article id="${escape(id)}"><h2>${escape(lead.name)}</h2>
<p class="m">${escape(mail.variables.service_line)} · ${escape(mail.packet)} packet · To ${escape(mail.to || "no contact yet")}</p>
${mail.messages.map((m, i) => `<section><h3>Email ${i + 1} · ${escape(m.day)}</h3>${m.subject ? `<p><b>Subject:</b> ${escape(m.subject)}</p>` : "<p>Same thread</p>"}<pre>${escape(m.body)}</pre></section>`).join("")}
<details open><summary>Sources</summary><h4>Opening</h4>${link(lead.choices.lineProof)}<h4>Project idea</h4>${link(lead.choices.ideaProof)}</details>
<details><summary>Before this can go to Ayaan's approval (${waiting.length})</summary><ul>${waiting.map((w) => `<li>${escape(w)}</li>`).join("")}</ul></details></article>`;
  });
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>MECG email drafts</title>
<style>body{font:17px/1.55 system-ui,sans-serif;color:#0b1428;background:#eff3fb;margin:0}main{max-width:46rem;margin:auto;padding:32px 16px}h1{font-size:2rem;margin:0}article{background:#fff;border:1px solid #d2dff9;border-radius:10px;padding:24px;margin:24px 0}h2{margin:0}h3{font-size:1rem;margin:24px 0 4px;padding-top:16px;border-top:1px solid #d2dff9}.m{color:#3f4d69;margin:4px 0}pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere;margin:12px 0}summary{cursor:pointer;font-weight:600;padding:12px 0}a{color:#3f63af;overflow-wrap:anywhere}h4{margin:8px 0 0}</style>
<main><h1>Email drafts</h1><p class="m">${ids.length} AI-written drafts, ${store.today()}. Private. Nothing here has been approved or sent.</p>${cards.join("") || "<p>No drafts yet.</p>"}</main></html>`;
  const path = join(store.folder, "drafts.html");
  writeFileSync(path, html, { mode: 0o600 });
  chmodSync(path, 0o600);
  return { path, drafts: ids.length };
}

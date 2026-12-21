// Static companion files for a private export. No writes to the live app.
import { mkdirSync, readFileSync, writeFileSync, realpathSync } from "node:fs";
import { resolve, dirname, sep, join } from "node:path";
import {
  addDays,
  checkLabels,
  day,
  formatCount,
  newsPlan,
  manualCheck,
  repeatResults,
  repairs,
  researchQueues,
  restricted,
  sourceCheck,
  staffScope,
  todayUTC,
  updateAction,
  updateDates,
  updateKinds,
} from "../../src/app/admin/consulting/research/quality.ts";
import {
  batchSize,
  reviewSets,
} from "../../src/app/admin/consulting/research/review.ts";
import { csvHeader } from "../../src/app/admin/consulting/research/outcomes.ts";

const [input, destination] = process.argv.slice(2);
if (!input || !destination)
  throw Error("Specify the audited JSON and a new private directory.");
const site = realpathSync(".");
const parent = realpathSync(dirname(resolve(destination)));
if (parent === site || parent.startsWith(site + sep))
  throw Error("Save private review material outside the website checkout.");
const { rows, auditDate, retainThrough } = JSON.parse(
  readFileSync(input, "utf8"),
);
const today = todayUTC();
if (
  !(day(auditDate) <= day(today) && day(today) <= day(retainThrough)) ||
  !rows?.length ||
  !rows.every(
    (r) =>
      Number.isSafeInteger(r.id) &&
      r.validation?.version &&
      Object.hasOwn(checkLabels, r.validation.next),
  ) ||
  new Set(rows.map((r) => r.id)).size !== rows.length
)
  throw Error(
    "A current, audited file with unique company records is required.",
  );

rows.sort((a, b) => a.id - b.id);
const queues = researchQueues(rows, auditDate);
const plan = newsPlan(queues, auditDate);
const steps = reviewSets(rows, auditDate);
const activeIdeas = new Set(queues.priority.map((r) => r.id));
const batchOf = new Map(
  rows.map((r, i) => [r.id, Math.floor(i / batchSize) + 1]),
);
const batches = [];
for (let i = 0; i < rows.length; i += batchSize) {
  const group = rows.slice(i, i + batchSize);
  batches.push({
    batch: batchOf.get(group[0].id),
    first_id: group[0].id,
    last_id: group.at(-1).id,
    records: group.length,
    open: group.filter((r) => !restricted(r)).length,
    shortlist: group.filter((r) => r.short).length,
    first_review: group.filter((r) => activeIdeas.has(r.id)).length,
    ...Object.fromEntries(
      Object.keys(checkLabels).map((k) => [
        k,
        group.filter((r) => r.validation.next === k).length,
      ]),
    ),
  });
}
// A five-reviewer scenario, with no assignments to actual people. Balance
// batch counts first, then open records, without guessing review times.
const slots = Array.from({ length: 5 }, (_, i) => ({
  id: i + 1,
  batches: 0,
  open: 0,
}));
for (const b of [...batches].sort((a, b) => b.open - a.open)) {
  slots.sort((a, b) => a.batches - b.batches || a.open - b.open || a.id - b.id);
  const slot = slots[0];
  b.proposed_group = slot.id;
  slot.batches++;
  slot.open += b.open;
}
const info = (r) => ({
  id: r.id,
  full_directory_batch: batchOf.get(r.id),
  company: r.name,
  domain: r.domain,
});
const summary = {
  asOf: auditDate,
  retainThrough,
  counts: Object.fromEntries(
    Object.entries(queues).map(([k, r]) => [k, r.length]),
  ),
  steps: Object.fromEntries(steps.map(({ key, rows }) => [key, rows.length])),
  priorityByService: Object.fromEntries(
    [...new Set(queues.priority.map((r) => r.service))].map((k) => [
      k,
      queues.priority.filter((r) => r.service === k).length,
    ]),
  ),
  proposedGroups: slots.sort((a, b) => a.id - b.id),
  plan,
};
function roleChecks(row) {
  const e = row.validation.board?.evidence;
  return {
    suggested_seniority: e?.role,
    estimated_band: e?.band,
    role_reference: e
      ? e.roleSource
        ? e.roleDate || "Undated"
        : "Missing"
      : "",
    company_channel: e
      ? e.channelSource
        ? "Listed separately"
        : "Missing"
      : "",
  };
}
const comparisons = queues.crossChecked.map((r) => {
  const e = r.validation.board.evidence;
  return {
    ...info(r),
    first_check: checkLabels[r.validation.next],
    ...roleChecks(r),
    staff_estimate: e.staff.label,
    staff_source_type: e.staff.scope,
    staff_publisher: e.staff.publisher,
    staff_date: e.staff.date,
    staff_url: e.staff.url,
    activity_date: e.activity.date,
    activity_type: e.activity.kind,
    activity_date_basis: e.activity.basis,
    activity_access: e.activity.access,
    activity_source: e.activity.url,
    board_listings: e.jobs?.count,
    posting_example_date: e.jobs?.date,
    board_data: e.jobs?.url,
    financing_date: e.funding?.date,
    financing_reference: e.funding?.url,
    team_to_check: e.test.team,
    question_for_review:
      r.validation.next === "scope"
        ? "Check existing work before considering an alternative"
        : e.test.question,
    proposed_test: r.validation.next === "scope" ? "" : e.test.idea,
    measure: r.validation.next === "scope" ? "" : e.test.measure,
    drop_if: r.validation.next === "scope" ? "" : e.test.stop,
  };
});
const repeatRows = rows.flatMap((r) => {
  const v = r.validation;
  const pages = {
    primary: r.url,
    comparison: v.comparison?.url,
    suggestion: v.refreshLead?.url,
  };
  return Object.entries(v.repeatCheck ?? {}).map(([kind, check]) => ({
    ...info(r),
    first_review: activeIdeas.has(r.id) ? "yes" : "no",
    source_type: kind,
    url: pages[kind],
    repeat_check: repeatResults[check.result],
    manual_check_required: manualCheck(check) ? "yes" : "no",
    article: check.article,
    checked: auditDate,
  }));
});
const first = queues.priority.map((r, i) => {
  const v = r.validation,
    s = v.staffing,
    c = v.comparison;
  return {
    review_order: i + 1,
    ...info(r),
    ...roleChecks(r),
    service: r.service,
    source_date: r.date,
    source: r.url,
    role_to_verify: v.discussion.role,
    scope: c.result,
    question_to_verify: c.ask,
    comparison: c.url,
    second_page_check: v.repeatCheck?.comparison
      ? repeatResults[v.repeatCheck.comparison.result]
      : "No repeat check",
    staffing_scope: staffScope[s.scope],
    staffing_date: s.published,
    staffing_note: s.note,
    staffing_source: s.url,
    newer_source_to_check: v.refreshLead?.url,
  };
});
const calendar = queues.dated
  .map((r) => {
    const source = sourceCheck(r, auditDate);
    const next = [source.recheck, source.outsideNewsWindow]
      .filter(Boolean)
      .sort()[0];
    const year = addDays(r.date, 366);
    return {
      next_date: next,
      ...info(r),
      action:
        next === source.outsideNewsWindow
          ? "Find a newer announcement"
          : next === year
            ? "Refresh the dated fact"
            : "Recheck the cited pages",
      original_date: r.date,
      first_outside_90_days: source.outsideNewsWindow,
      first_outside_year: year,
      first_review_due: source.recheck,
      current_source: r.validation.repeatCheck?.primary?.article ?? r.url,
      comparison: r.validation.comparison?.url,
      suggested_update: r.validation.refreshLead?.url,
      first_check: checkLabels[r.validation.next],
    };
  })
  .sort((a, b) => a.next_date.localeCompare(b.next_date) || a.id - b.id);

const pending = queues.updates.map((r) => {
  const v = r.validation,
    x = v.refreshLead;
  return {
    ...info(r),
    first_check: updateAction(r, auditDate),
    original_date: r.date,
    original_source: r.url,
    proposed_source: x.url,
    repeat_check: v.repeatCheck?.suggestion
      ? repeatResults[v.repeatCheck.suggestion.result]
      : "No repeat check",
    model_checked: x.checked,
    date_shown: x.date,
    date_basis: updateDates[x.basis],
    type: updateKinds[x.kind],
    phrase_to_find: x.locate,
    observation_to_check: x.fact,
    new_question: x.ask,
    current_decision_needed: checkLabels[v.next],
  };
});
const repairsList = queues.pendingRepairs.map((r) => {
  const v = r.validation;
  return {
    ...info(r),
    first_check: checkLabels[v.next],
    reason: repairs[v.repair][0],
    next_step: repairs[v.repair][1],
    other_source: v.secondary?.url || v.listing?.url,
    caution: v.secondary?.note || v.gap?.note || r.reason,
  };
});
const full = rows.map((r) => {
  const v = r.validation;
  return {
    ...info(r),
    status: r.state,
    first_check: checkLabels[v.next],
    other_screen: v.board?.queue,
    original_step: v.board ? checkLabels[v.board.previous] : "",
    changed: v.board && v.board.previous !== v.board.next ? "yes" : "no",
    shortlist: r.short ? "yes" : "no",
    first_review: activeIdeas.has(r.id) ? "yes" : "no",
    scope: v.archive
      ? "archive only"
      : v.readable
        ? "saved text available"
        : "no usable page",
    proposed_group: batches[batchOf.get(r.id) - 1].proposed_group,
  };
});

function cell(value) {
  const text = String(value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .trim();
  return (
    '"' +
    (/^[=+\-@＝＋－＠]/u.test(text) ? "'" : "") +
    text.replaceAll('"', '""') +
    '"'
  );
}
function csv(records) {
  if (!records.length) return "";
  const fields = Object.keys(records[0]);
  return (
    "\ufeff" +
    fields.join(",") +
    "\r\n" +
    records.map((r) => fields.map((k) => cell(r[k])).join(",")).join("\r\n") +
    "\r\n"
  );
}
function plain(value) {
  return String(value)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/([\\\x60*_{}[\]<>])/g, "\\$1");
}
function link(label, url) {
  if (!url || !url.startsWith("https://") || /[<>\s]/.test(url))
    throw Error("Expected a public web source");
  return "[" + plain(label) + "](<" + url + ">)";
}
function brief(r, i) {
  const v = r.validation,
    s = v.staffing,
    c = v.comparison,
    p = v.project,
    x = v.refreshLead,
    u = v.campus,
    b = v.board?.evidence;
  const lines = [
    "## " + (i + 1) + ". " + plain(r.name),
    "[Open company #" +
      r.id +
      "](MECG-outreach.html#company-" +
      r.id +
      ") · Full directory batch " +
      batchOf.get(r.id) +
      " · " +
      plain(r.service) +
      " · " +
      plain(r.domain),
    "**What changed**  " +
      plain(r.fact) +
      " " +
      link("Company source · " + r.date, r.url),
    p.note && plain(p.note) + " " + link("Project context", p.url),
    "**Before using it**  " + plain([r.reason, ...r.issues].join(" ")),
    manualCheck(v.repeatCheck?.comparison) &&
      "**Open the second page manually**  " +
        repeatResults[v.repeatCheck.comparison.result] +
        ". Leave the question unresolved if you cannot check the source.",
    "**What the company already offers**  " +
      plain(c.note) +
      " " +
      link("Second page", c.url) +
      " · Find “" +
      plain(c.locate) +
      "”.",
    (c.result === "narrow"
      ? "**Narrow the question**  "
      : "**Question to test**  ") + plain(c.ask),
    "**Possible owner**  " +
      plain(v.discussion.role) +
      ". " +
      plain(v.discussion.angle),
    b &&
      "**Authority to verify**  " +
        plain(b.role) +
        " for the reported " +
        b.band +
        " staff band. " +
        (b.roleDate
          ? "Role source dated " + b.roleDate + "."
          : b.roleSource
            ? "The role source is undated."
            : "A role reference is missing.") +
        " " +
        (b.channelSource
          ? "The W27 file lists a company channel separately. Confirm that it reaches this team."
          : "A company channel still needs checking."),
    "**Proposed 12-week test**  " + plain(r.idea),
    "**Measure**  " + plain(p.measure),
    "**When to pass**  " + plain(p.stop),
    "**Staffing**  " +
      staffScope[s.scope] +
      (s.url
        ? " · " +
          plain(s.range) +
          " · " +
          link(s.published || "Undated source", s.url)
        : "") +
      ". " +
      plain(s.note),
    b &&
      "**Other staffing evidence**  " +
        plain(b.staff.label) +
        " · " +
        plain(b.staff.scope) +
        " · " +
        plain(b.staff.publisher) +
        " · " +
        (b.staff.date || "reporting date unclear") +
        ". " +
        (b.staff.url
          ? link("Review source", b.staff.url)
          : "See the W27 evidence file by ID.") +
        " Confirm the organization and scope.",
    b?.jobs &&
      "**Hiring context**  " +
        b.jobs.count +
        " " +
        (b.jobs.count === 1 ? "listing" : "listings") +
        " at the time of the board check. Example dated " +
        b.jobs.date +
        ". " +
        (b.jobs.url ? link("Board data", b.jobs.url) : "See the W27 file.") +
        " Recheck whether the role is still open.",
    b?.funding &&
      "**Financing context**  " +
        b.funding.date +
        ". " +
        (b.funding.url
          ? link("Read announcement", b.funding.url)
          : "See the W27 file.") +
        " No project budget is known.",
    u &&
      u.kind !== "mention" &&
      "**University context**  " +
        plain(u.note) +
        " " +
        link("Check the connection", u.url) +
        " " +
        plain(u.ask),
    r.example &&
      "**Past work to verify in the private packet**  " +
        plain(r.example.title) +
        ". " +
        plain(r.example.reason),
    x &&
      "**Possible update**  " +
        link(updateDates[x.basis] + " " + x.date, x.url) +
        ". " +
        plain(x.fact) +
        " " +
        plain(x.ask),
  ];
  return lines.filter(Boolean).join("\n\n");
}
const briefs =
  [
    "# First review · " + formatCount(first.length) + " companies",
    "Private MECG board copy · " +
      auditDate +
      " · Retain through " +
      retainThrough +
      " UTC at the latest.",
    "These are model research notes. Verify the linked text and dates. The second page comes from the same company and can reveal overlapping work. The suggested roles, needs, tests and results remain unconfirmed. Check any newer lead separately before changing the scope. A program reference does not establish an introduction.",
    "Open the company in the private board to record a decision, check prior outreach and confirm at least 10 staff in the relevant organization. A figure for a team, location or parent alone cannot establish this. Never use this file as a send list.",
    ...queues.priority.map(brief),
  ].join("\n\n") + "\n";

const files = new Map([
  ["Batches.csv", csv(batches)],
  ["Record-index.csv", csv(full)],
  ["First-review.csv", csv(first)],
  ...(repeatRows.length ? [["Page-checks.csv", csv(repeatRows)]] : []),
  ["Priority-briefs.md", briefs],
  ["Refresh-calendar.csv", csv(calendar)],
  ["Possible-updates.csv", csv(pending)],
  ...(comparisons.length
    ? [["Additional-evidence.csv", csv(comparisons)]]
    : []),
  ["Source-repairs.csv", csv(repairsList)],
  ["outcomes-template.csv", csvHeader + "\r\n"],
  ["metrics.json", JSON.stringify(summary, null, 2) + "\n"],
]);
mkdirSync(destination, { mode: 0o700 });
for (const [name, body] of files)
  writeFileSync(join(destination, name), body, { mode: 0o600, flag: "wx" });
console.log(
  "Saved " +
    files.size +
    " private review files covering " +
    rows.length +
    " records in " +
    batches.length +
    " batches.",
);

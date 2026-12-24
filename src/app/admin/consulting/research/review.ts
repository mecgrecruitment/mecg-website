import {
  checkLabels,
  day,
  datedStaffing,
  restricted,
  repairs,
  type Repair,
  sourceCheck,
  type Check,
  type Row,
  type Validation,
} from "./quality";

export type Audited = Row & { validation: Validation };
export const batchSize = 50;
export const decisions = {
  supported: "Source supports the research",
  fitChecked: "Project fit checked",
  candidate: "New source to verify",
  weak: "Find stronger evidence",
  identity: "Resolve the company or parent",
  size: "Confirm current team size",
  fit: "No clear 12-week project",
  hold: "Keep on hold",
  restricted: "Keep the existing restriction",
  escalate: "Ask the board to review the restriction",
};
export type Decision = keyof typeof decisions;
export const purposes = {
  event: "Company news",
  owner: "Ownership or brand",
  staff: "Team size",
  product: "Product or service",
};
export type Candidate = {
  url: string;
  published: string;
  purpose: keyof typeof purposes;
};

export function validCandidate(
  row: Audited,
  proposal: Candidate,
  asOf: string,
) {
  if (
    !proposal ||
    restricted(row) ||
    Object.keys(proposal).length !== 3 ||
    typeof proposal.url !== "string" ||
    typeof proposal.published !== "string" ||
    typeof proposal.purpose !== "string" ||
    !Object.hasOwn(purposes, proposal.purpose) ||
    proposal.url.length > 360 ||
    !/^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9._~/-]+$/.test(proposal.url) ||
    !(day(proposal.published) <= day(asOf))
  )
    return false;
  try {
    const url = new URL(proposal.url);
    const lead = row.validation.refreshLead;
    // Only the exact, reviewed publication can use a newsroom subdomain.
    // A suggestion never changes the company's evidence or staffing check.
    const knownNews =
      proposal.purpose === "event" &&
      lead?.basis === "published" &&
      lead.url === proposal.url &&
      lead.date === proposal.published &&
      url.hostname.endsWith("." + row.domain);
    return (
      url.href === proposal.url &&
      !url.pathname.includes("//") &&
      /[a-z0-9]/i.test(url.pathname) &&
      (url.hostname.replace(/^www\./, "") === row.domain || knownNews) &&
      !/\/(?:contacts?|people|profiles?|team|login|admin|account|users?|employees?|staff|directory|mailto|sign-in|sign-up|careers?)(?:[/_.-]|$)/i.test(
        url.pathname,
      ) &&
      !/\d{3}[-.]?\d{3}[-.]?\d{4}/.test(url.pathname)
    );
  } catch {
    return false;
  }
}
// A single board decision covers these checks only after the reviewer confirms
// them together. There is no clearance to contact anyone in this workflow.
export const fitChecks = [
  "I checked the current company name, parent and operating website.",
  "I verified the dated source, checked any comparison page for overlap and confirmed a distinct 12-week MECG project.",
  "The staffing source below supports at least 10 employees in the relevant organization.",
  "I checked category exclusions, client history, prior outreach, opt-outs and active conversations with the board.",
] as const;

export function canCheckFit(row: Audited, asOf: string) {
  const v = row.validation;
  return (
    v.next === "idea" &&
    v.comparison?.result !== "overlap" &&
    !!row.question &&
    !!row.service &&
    !!v.project &&
    !v.staffEvidence?.check &&
    !v.category &&
    !v.family &&
    !v.similar?.length &&
    !v.repeat &&
    !v.parked &&
    !v.sharedPage &&
    sourceCheck(row, asOf).dated
  );
}
export function validStaffProof(
  row: Audited,
  proof: Candidate | undefined,
  asOf: string,
) {
  if (!proof || !validCandidate(row, proof, asOf)) return false;
  const staffing = row.validation.staffing;
  if (staffing?.url) {
    // Do not let a copied search date turn a local or historical count into
    // current company evidence. The reviewer can supply a different source.
    const canonical = (url: string) =>
      url.replace("https://www.", "https://").replace(/\/+$/, "");
    if (
      canonical(staffing.url) === canonical(proof.url) &&
      (!datedStaffing(staffing, asOf) ||
        staffing.published !== proof.published ||
        staffing.scope !== "company")
    )
      return false;
  }
  return (
    canCheckFit(row, asOf) &&
    proof.purpose === "staff" &&
    day(asOf) - day(proof.published) <= 365
  );
}

export type Entry = {
  id: number;
  version: string;
  decision: Decision;
  candidate?: Candidate;
  staffProof?: Candidate;
  date: string;
};
export type ReviewLog = Map<number, Entry>;

export function available(row: Audited, asOf: string): Decision[] {
  const info = row.validation;
  if (restricted(row)) return ["restricted", "escalate"];
  const list: Decision[] = ["weak", "identity", "size", "fit", "hold"];
  const source = sourceCheck(row, asOf);
  if (
    source.current &&
    info.comparison?.result !== "overlap" &&
    (row.state !== "Opportunity" || source.dated) &&
    ["idea", "topic", "passage"].includes(info.next)
  )
    list.unshift("supported");
  return list;
}

// Display a previously supported item as due as soon as its source ages out.
// Preserve the original finding so teams can still merge and audit past work.
export function needsRecheck(row: Audited, entry: Entry, asOf: string) {
  if (entry.decision === "fitChecked")
    return !validStaffProof(row, entry.staffProof, asOf);
  return (
    entry.decision === "supported" &&
    !available(row, asOf).includes("supported")
  );
}

export function nextUnchecked(rows: Audited[], after: number, log: ReviewLog) {
  for (let i = 1; i <= rows.length; i++) {
    const index = (after + i) % rows.length;
    if (!log.has(rows[index].id)) return index;
  }
  return -1;
}

export function auditSample(rows: Audited[]) {
  // The digest provides a reproducible, order-independent selection. This is
  // an evidence audit. A human still has to make the actual fit decisions.
  const byDigest = (a: Audited, b: Audited) =>
    a.validation.version.localeCompare(b.validation.version);
  return ["idea", "hold"].flatMap((key) =>
    rows
      .filter((r) => r.reviewed && r.validation.next === key)
      .sort(byDigest)
      .slice(0, 20),
  );
}

export type ReviewTarget =
  Check | "sample" | "all" | "priority" | "shortlist" | "missing" | Repair;
type ReviewSet = { key: ReviewTarget; label: string; rows: Audited[] };
export function reviewSets(rows: Audited[], asOf: string): ReviewSet[] {
  const priority = rows
    .filter(
      (r) =>
        r.validation.next === "idea" &&
        r.validation.comparison?.result !== "overlap" &&
        sourceCheck(r, asOf).recent,
    )
    .sort(
      (a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name),
    );
  return [
    { key: "all", label: "All companies", rows },
    { key: "priority", label: "Recent ideas to check", rows: priority },
    {
      key: "sample",
      label: "Spot check · ideas and holds",
      rows: auditSample(rows),
    },
    {
      key: "shortlist",
      label: "November shortlist",
      rows: rows.filter((r) => r.short),
    },
    {
      key: "missing",
      label: "Shortlist source repairs",
      rows: rows.filter(
        (r) => r.short && r.validation.repair && !restricted(r),
      ),
    },
    ...(Object.keys(repairs) as Repair[]).map((key) => ({
      key,
      label: repairs[key][0],
      rows: rows.filter(
        (r) => r.short && !restricted(r) && r.validation.repair === key,
      ),
    })),
    ...(Object.keys(checkLabels) as Check[]).map((key) => ({
      key,
      label: checkLabels[key],
      rows: rows.filter((r) => r.validation.next === key),
    })),
  ];
}

export function saveReviews(log: ReviewLog) {
  return JSON.stringify(
    {
      format: "mecg-research-v1",
      entries: [...log.values()].sort((a, b) => a.id - b.id),
    },
    null,
    2,
  );
}

export function importReviews(
  raw: string,
  rows: Audited[],
  current: ReviewLog,
  asOf: string,
  snapshot: string,
) {
  const invalid = "Choose a research review file saved by this directory.";
  let obj;
  try {
    obj = JSON.parse(raw);
  } catch {
    throw Error(invalid);
  }
  if (
    obj?.format !== "mecg-research-v1" ||
    !Array.isArray(obj.entries) ||
    !obj.entries.length ||
    obj.entries.length > rows.length ||
    Object.keys(obj).length !== 2
  )
    throw Error(invalid);
  const lookup = new Map(rows.map((r) => [r.id, r]));
  const merged = new Map(current);
  const imported = new Set<number>();
  for (const entry of obj.entries) {
    const row = lookup.get(entry?.id);
    if (
      !row ||
      Object.keys(entry).length !==
        (["candidate", "fitChecked"].includes(entry.decision) ? 5 : 4) ||
      typeof entry.date !== "string" ||
      !(day(snapshot) <= day(entry.date) && day(entry.date) <= day(asOf)) ||
      imported.has(entry.id)
    )
      throw Error(invalid);
    if (row.validation.version !== entry.version)
      throw Error("The evidence has changed. Review this snapshot again.");
    if (
      entry.decision === "candidate"
        ? !validCandidate(row, entry.candidate, entry.date)
        : entry.decision === "fitChecked"
          ? !validStaffProof(row, entry.staffProof, entry.date)
          : !available(row, entry.date).includes(entry.decision)
    )
      throw Error(
        "The file includes a decision that this record does not allow.",
      );
    const other = merged.get(row.id);
    if (other && !sameJudgment(other, entry))
      throw Error(
        "Reviewers disagree on record " +
          row.id +
          ". Resolve the difference before merging. Nothing was imported.",
      );
    imported.add(row.id);
    if (!other || entry.date > other.date) merged.set(row.id, entry);
  }
  return merged;
}

function sameJudgment(left: Entry, right: Entry) {
  return (
    left.decision === right.decision &&
    left.candidate?.url === right.candidate?.url &&
    left.candidate?.published === right.candidate?.published &&
    left.candidate?.purpose === right.candidate?.purpose &&
    left.staffProof?.url === right.staffProof?.url &&
    left.staffProof?.published === right.staffProof?.published
  );
}

// Compare without modifying either set. Expired observations need new support
// even when both reviewers previously selected the same result.
export function compareReviews(
  rows: Audited[],
  current: ReviewLog,
  other: ReviewLog,
  asOf: string,
) {
  const same: Audited[] = [],
    decisions: Audited[] = [],
    evidence: Audited[] = [],
    old: Audited[] = [],
    newRows: Audited[] = [];
  for (const row of rows) {
    const a = current.get(row.id),
      b = other.get(row.id);
    if (!b) continue;
    if (!a) newRows.push(row);
    else if (needsRecheck(row, a, asOf) || needsRecheck(row, b, asOf))
      old.push(row);
    else if (a.decision !== b.decision) decisions.push(row);
    else if (!sameJudgment(a, b)) evidence.push(row);
    else same.push(row);
  }
  return { same, decisions, evidence, old, newRows };
}

export function fitGroups(rows: Audited[], log: ReviewLog, asOf: string) {
  const fits: Audited[] = [],
    cuts: Audited[] = [];
  for (const row of rows) {
    const entry = log.get(row.id);
    if (!entry || needsRecheck(row, entry, asOf)) continue;
    if (entry.decision === "fitChecked") fits.push(row);
    if (entry.decision === "fit" || entry.decision === "restricted")
      cuts.push(row);
  }
  return { fits, cuts };
}

function shuffled<T>(items: T[]) {
  const pool = [...items];
  for (let n = pool.length; n > 1; n--) {
    const i = Math.floor(Math.random() * n);
    [pool[i], pool[n - 1]] = [pool[n - 1], pool[i]];
  }
  return pool;
}

export const perGroup = 20;
export function drawSample(rows: Audited[], log: ReviewLog, asOf: string) {
  const { fits, cuts } = fitGroups(rows, log, asOf);
  if (fits.length < perGroup || cuts.length < perGroup)
    throw Error("Complete 20 fit checks and 20 cuts first.");
  const picked = shuffled([
    ...shuffled(fits).slice(0, perGroup),
    ...shuffled(cuts).slice(0, perGroup),
  ]);
  return JSON.stringify(
    {
      format: "mecg-sample-v1",
      entries: picked.map((r) => ({ id: r.id, version: r.validation.version })),
    },
    null,
    2,
  );
}

export function readSample(raw: string, rows: Audited[], log: ReviewLog) {
  const invalid = "Choose a 40-company sample made from the same evidence.";
  let file;
  try {
    file = JSON.parse(raw);
  } catch {
    throw Error(invalid);
  }
  if (
    file?.format !== "mecg-sample-v1" ||
    Object.keys(file).length !== 2 ||
    !Array.isArray(file.entries) ||
    file.entries.length !== 2 * perGroup
  )
    throw Error(invalid);
  const index = new Map(rows.map((r) => [r.id, r]));
  const selected: Audited[] = [];
  for (const item of file.entries) {
    const row = index.get(item?.id);
    if (
      !row ||
      Object.keys(item).length !== 2 ||
      row.validation.version !== item.version
    )
      throw Error(invalid);
    if (log.has(row.id))
      throw Error(
        "Open a fresh copy to assess this sample without your earlier decisions.",
      );
    index.delete(row.id);
    selected.push(row);
  }
  return selected;
}

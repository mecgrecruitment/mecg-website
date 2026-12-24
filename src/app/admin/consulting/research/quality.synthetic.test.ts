// Synthetic records for evidence boundaries and reviewer decisions. Real company
// names, source text and decisions must never enter the public test suite.
import assert from "node:assert/strict";
import test from "node:test";
import {
  day,
  newsPlan,
  updateAction,
  researchQueues,
  sourceCheck,
  type Row,
} from "./quality";
import {
  auditSample,
  compareReviews,
  fitGroups,
  drawSample,
  readSample,
  reviewSets,
  validCandidate,
  available,
  canCheckFit,
  needsRecheck,
  nextUnchecked,
  validStaffProof,
  batchSize,
  importReviews,
  saveReviews,
  type Audited,
  type Entry,
} from "./review";

const asOf = "2026-12-21",
  snapshot = "2026-12-01",
  url = "https://synthetic.invalid/news";
function record(id: number, patch: Partial<Row> = {}): Audited {
  return {
    id,
    name: "Synthetic " + id,
    domain: "synthetic.invalid",
    tier: "A",
    segment: "Synthetic",
    short: true,
    state: "Opportunity",
    reason: "Synthetic source only",
    matched: 0,
    total: 0,
    live: 0,
    audit: [{ url, checked: snapshot, issue: "" }],
    url,
    links: [],
    quote: "Synthetic quotation used for a parser test.",
    fact: "Synthetic fixture",
    date: "2026-09-22",
    idea: "Synthetic exercise",
    team: "Synthetic",
    issues: [],
    reviewed: true,
    sourceKind: "Announcement",
    trigger: "",
    oldIdea: "",
    track: "paid",
    ...patch,
    validation: {
      version: id.toString(16).padStart(64, "0"),
      next: patch.state === "Hold" ? "hold" : "idea",
      origin: "Synthetic",
      michigan: false,
      readable: 1,
      nameMatch: true,
      asOf: snapshot,
    },
  };
}
function entry(row: Audited): Entry {
  return {
    id: row.id,
    date: asOf,
    version: row.validation.version,
    decision: "supported",
  };
}
function file(...entries: Entry[]) {
  return JSON.stringify({ format: "mecg-research-v1", entries });
}

test("synthetic · follow up failed pages without treating a proposed update as the primary source", () => {
  const first = record(1),
    second = record(2),
    third = record(3),
    held = record(4, { state: "Hold" });
  first.validation.repeatCheck = { primary: { result: "different" } };
  second.validation.repeatCheck = {
    primary: { result: "article", article: url + "/post" },
    comparison: { result: "restricted" },
    suggestion: { result: "unavailable" },
  };
  third.validation.repeatCheck = { primary: { result: "matched" } };
  held.validation.repeatCheck = { primary: { result: "unavailable" } };
  const queues = researchQueues([first, second, third, held], asOf);
  assert.deepEqual(
    queues.manualPages.map((r) => r.id),
    [1, 2],
  );
  assert.deepEqual(
    queues.recent.map((r) => r.id),
    [2, 3],
  );
  assert.equal(sourceCheck(second, "2027-01-01").dated, false);
  assert.equal(sourceCheck(first, asOf).current, false);
});
test("synthetic · uses real UTC dates and excludes future publication and impossible dates", () => {
  assert.equal(day("2024-03-01") - day("2024-02-29"), 1);
  assert.ok(Number.isNaN(day("2026-02-29")));
  assert.ok(Number.isNaN(day("2026-4-01")));
  for (const date of [
    "",
    "2026-02-30",
    "2026-12-22",
    "2026-12-02",
    "2025-12-20",
  ])
    assert.equal(sourceCheck(record(1, { date }), asOf).dated, false);
  assert.equal(
    sourceCheck(record(1, { date: "2025-12-21" }), asOf).dated,
    true,
  );
  assert.equal(sourceCheck(record(1), asOf).recent, true);
  assert.equal(
    sourceCheck(record(1, { date: "2026-09-21" }), asOf).recent,
    false,
  );
});
test("synthetic · the 30-day plan keeps day 90 and separates publication age from rechecks", () => {
  const rows = ["2026-10-22", "2026-10-21", "2026-09-22", "2026-09-21"].map(
    (date, i) => record(i + 1, { date }),
  );
  const queues = researchQueues(
    [
      ...rows,
      record(5, { sourceKind: "Publication" }),
      record(6, { state: "Hold" }),
    ],
    asOf,
  );
  assert.deepEqual(
    queues.rolling.map((r) => r.id),
    [3, 2],
  );
  assert.equal(sourceCheck(rows[0], asOf).outsideNewsWindow, "2027-01-21");
  assert.equal(sourceCheck(rows[2], asOf).outsideNewsWindow, "2026-12-22");
  assert.equal(sourceCheck(rows[3], asOf).outsideNewsWindow, undefined);
  assert.equal(sourceCheck(rows[2], asOf).recheck, "2027-01-01");
  assert.deepEqual(newsPlan(queues, asOf), {
    through: "2027-01-20",
    leaving: 2,
    retained: 1,
    target: 120,
    needed: 119,
  });
});

test("synthetic · an update cannot refresh an old source, resolve an identity check or lift a hold", () => {
  const row = record(1, { date: "2026-08-01" });
  row.validation.refreshLead = {
    date: asOf,
    basis: "updated",
    kind: "release",
    fact: "Synthetic list",
    ask: "Synthetic question?",
    url: url + "-new",
    locate: "Synthetic lead",
    checked: asOf,
    anchor: "test",
  };
  const q = researchQueues([row], asOf);
  assert.equal(q.recent.length, 0);
  assert.equal(q.updates.length, 1);
  assert.equal(updateAction(row, asOf), "Verify the original publication date");
  row.validation.refreshLead.basis = "published";
  assert.equal(
    updateAction(row, asOf),
    "Compare this source with the original",
  );
  assert.equal(updateAction(row, "2027-01-21"), "Look for a current source");
  row.validation.next = "identity";
  assert.equal(updateAction(row, asOf), "Resolve company identity");
  row.validation.restricted = true;
  assert.equal(updateAction(row, asOf), undefined);
  assert.equal(researchQueues([row], asOf).updates.length, 0);
});

test("synthetic · a listed newsroom subdomain is limited to the exact dated article", () => {
  const row = record(1);
  const candidate = {
    purpose: "event" as const,
    url: "https://news.synthetic.invalid/release",
    published: asOf,
  };
  assert.equal(validCandidate(row, candidate, asOf), false);
  row.validation.refreshLead = {
    date: asOf,
    basis: "published",
    kind: "plan",
    fact: "Synthetic plan",
    ask: "Synthetic question?",
    url: candidate.url,
    locate: "Synthetic lead",
    checked: asOf,
    anchor: "test",
  };
  assert.equal(validCandidate(row, candidate, asOf), true);
  assert.equal(
    validCandidate(row, { ...candidate, purpose: "staff" }, asOf),
    false,
  );
  assert.equal(
    validCandidate(row, { ...candidate, url: candidate.url + "/other" }, asOf),
    false,
  );
  assert.equal(
    validCandidate(row, { ...candidate, published: snapshot }, asOf),
    false,
  );
  row.validation.refreshLead.basis = "scheduled";
  assert.equal(validCandidate(row, candidate, asOf), false);
});

test("synthetic · only the cited page counts, including the exact 30-day limit", () => {
  for (const [checked, expected] of [
    ["2026-11-21", true],
    ["2026-11-20", false],
    ["2026-12-22", false],
  ] as const)
    assert.equal(
      sourceCheck(record(1, { audit: [{ url, checked, issue: "" }] }), asOf)
        .current,
      expected,
    );
  for (const row of [
    record(1, { url: url + "/different" }),
    record(2, { audit: [{ url, checked: snapshot, issue: "unavailable" }] }),
    record(3, { idea: "" }),
    record(4, { quote: " " }),
    record(5, { team: "" }),
    record(6, { reviewed: false }),
  ])
    assert.equal(sourceCheck(row, asOf).dated, false);
});
test("synthetic · excludes holds and cuts while keeping the older directory usable", () => {
  const blocked = record(1, { state: "Hold" }),
    excluded = record(2, { state: "Excluded" }),
    press = record(3, { sourceKind: "Publication" });
  const auto = record(4, { state: "Source found", reviewed: false }),
    flag = record(5);
  flag.validation.next = "identity";
  const rows = [
    blocked,
    excluded,
    press,
    auto,
    flag,
    record(6, { short: false }),
    record(7),
    record(8, { state: "Unavailable", audit: [], reviewed: false }),
  ];
  const q = researchQueues(rows, asOf);
  assert.deepEqual(
    q.recent.map((r) => r.id),
    [5, 7],
  );
  assert.deepEqual(
    q.priority.map((r) => r.id),
    [7],
  );
  assert.deepEqual(
    q.verifyFirst.map((r) => r.id),
    [5],
  );
  assert.equal(q.dated.length, 3);
  assert.equal(q.held.length, 2);
  assert.deepEqual(
    q.next.map((r) => r.id),
    [4],
  );
  assert.deepEqual(
    q.missing.map((r) => r.id),
    [8],
  );
  assert.equal(researchQueues(rows, "2027-01-01").refresh.length, 3);
  const legacy: Row = {
    ...record(11),
    validation: undefined,
    sourceKind: undefined,
  };
  assert.equal(researchQueues([legacy], asOf).dated.length, 1);
  assert.equal(researchQueues([legacy], asOf).priority.length, 0);
});
test("synthetic · excerpt screens never inflate shortlist goals or surface blocked questions", () => {
  const screen = {
    short: false,
    state: "Source found",
    screened: true,
    reviewed: false,
    question: "Which field?",
  };
  const idea = record(1, screen);
  const held = record(2, { ...screen, state: "Hold" });
  const weak = record(3, { ...screen, question: "", quote: "" });
  const q = researchQueues(
    [idea, held, weak, record(4, { short: false })],
    asOf,
  );
  assert.deepEqual(q.outside, [idea, held, weak]);
  assert.deepEqual(q.outsideIdeas, [idea]);
  assert.deepEqual(q.outsideHeld, [held]);
  assert.deepEqual(q.outsideEvidence, [weak]);
  for (const queue of [q.shortlist, q.recent, q.reviewed, q.dated, q.priority])
    assert.equal(queue.length, 0);
});

test("synthetic · splits every row and draws stable, disjoint idea and hold samples", () => {
  const rows = Array.from({ length: 5220 }, (_, id) =>
    record(id, { state: id % 2 ? "Opportunity" : "Hold" }),
  );
  const batches = Array.from(
    { length: Math.ceil(rows.length / batchSize) },
    (_, i) => rows.slice(i * batchSize, (i + 1) * batchSize),
  );
  assert.equal(batches.length, 105);
  assert.equal(batches.at(-1)?.length, 20);
  assert.equal(new Set(batches.flat().map((r) => r.id)).size, 5220);
  const sample = auditSample(rows);
  assert.equal(sample.length, 40);
  assert.equal(sample.filter((r) => r.state === "Hold").length, 20);
  assert.deepEqual(auditSample(rows.reverse()), sample);
});
test("synthetic · a missing, flagged, stale or restricted company cannot have a supported decision", () => {
  for (const r of [
    record(1, { state: "Hold" }),
    record(2, { state: "Excluded" }),
    record(3, { quote: "" }),
    record(4, { date: "2024-01-01" }),
  ])
    assert.ok(!available(r, asOf).includes("supported"));
  const r = record(5);
  r.validation.next = "size";
  assert.ok(!available(r, asOf).includes("supported"));
  r.validation.restricted = true;
  assert.deepEqual(available(r, asOf), ["restricted", "escalate"]);
  r.validation.next = "idea";
  r.validation.programs = [{ label: "Synthetic", url }];
  r.example = { title: "Synthetic", reason: "Synthetic" };
  const groups = researchQueues([r], asOf);
  assert.equal(groups.held.length, 1);
  for (const queue of [
    groups.dated,
    groups.priority,
    groups.connections,
    groups.examples,
    groups.next,
  ])
    assert.equal(queue.length, 0);
  assert.equal(
    reviewSets([r], asOf).find((s) => s.key === "priority")?.rows.length,
    0,
  );
  assert.ok(available(record(6), asOf).includes("supported"));
});
test("synthetic · repair reasons partition the shortlist and skip the rest", () => {
  const x = record(1, { state: "Unavailable" });
  const y = record(2, { state: "Unavailable", short: false });
  const z = record(3, { state: "Excluded" });
  for (const r of [x, y, z]) r.validation.repair = "redirect";
  const sets = reviewSets([x, y, z], asOf);
  assert.equal(sets[0].rows.length, 3);
  assert.equal(sets.find((s) => s.key === "shortlist")?.rows.length, 2);
  assert.deepEqual(sets.find((s) => s.key === "redirect")?.rows, [x]);
  assert.deepEqual(sets.find((s) => s.key === "missing")?.rows, [x]);
});

test("synthetic · merges only current, compatible, de-identified review files", () => {
  const rows = [record(1), record(2), record(3, { state: "Hold" })];
  const [a, b, c] = rows.map(entry);
  const log = importReviews(file(a), rows, new Map(), asOf, snapshot);
  const merged = importReviews(file(b), rows, log, asOf, snapshot);
  assert.equal(merged.size, 2);
  assert.deepEqual(
    importReviews(saveReviews(merged), rows, log, asOf, snapshot),
    merged,
  );
  assert.ok(!saveReviews(merged).includes("Synthetic"));
  for (const f of [
    file(c),
    file(a, a),
    file({ ...a, version: "old" }),
    file({ ...b, id: 400 }),
    file({ ...a, date: "2026-11-15" }),
    file({ ...a, date: "2026-12-22" }),
    file(b, { ...a, decision: "hold" }),
    file({ ...a, decision: "send" } as unknown as Entry),
    file({ ...a, body: "Synthetic" } as Entry),
    "{}",
    "bad json",
  ]) {
    assert.throws(() => importReviews(f, rows, log, asOf, snapshot));
    assert.equal(log.size, 1);
  }
});
test("synthetic · save a source for verification without clearing a restriction or leaking contacts", () => {
  const row = record(1, { state: "Unavailable" });
  const candidate = { url, published: "2026-10-01", purpose: "owner" } as const;
  const e = { ...entry(row), decision: "candidate" as const, candidate };
  const saved = importReviews(file(e), [row], new Map(), asOf, snapshot);
  assert.equal(saved.get(row.id)?.candidate?.purpose, "owner");
  assert.equal(saved.get(row.id)?.decision, "candidate");
  assert.equal(row.state, "Unavailable");
  assert.equal(
    validCandidate(record(2, { state: "Hold" }), candidate, asOf),
    false,
  );
  for (const invalid of [
    "http://synthetic.invalid/a",
    "https://other.invalid/legal",
    url + "?email",
    url + "#person",
    url + "/a@b",
    url + "/%40",
    url + "/1234567899",
    "https://synthetic.invalid/team/person",
    "https://synthetic.invalid/../private",
  ]) {
    assert.throws(() =>
      importReviews(
        file({ ...e, candidate: { ...candidate, url: invalid } }),
        [row],
        new Map(),
        asOf,
        snapshot,
      ),
    );
  }
  assert.throws(() =>
    importReviews(
      file({ ...e, candidate: { ...candidate, published: "2027-01-01" } }),
      [row],
      new Map(),
      asOf,
      snapshot,
    ),
  );
  assert.throws(
    () =>
      importReviews(
        file({ ...e, candidate: { ...candidate, url: url + "/other" } }),
        [row],
        saved,
        asOf,
        snapshot,
      ),
    /disagree/,
  );
});

test("synthetic · a new hold never repairs a missing page or enables a decision", () => {
  const x = record(1, { audit: [], state: "Unavailable" });
  x.validation.repair = "host";
  x.validation.secondary = {
    kind: "company",
    url,
    checked: asOf,
    note: "Check the synthetic change",
    step: "hold",
    peer: "second.invalid",
  };
  const y = record(2);
  y.validation.listing = {
    name: "YC",
    url,
    observed: {
      checked: asOf,
      status: "Acquired",
      staff: 12,
      sizeDiffers: true,
    },
  };
  y.validation.staff = 8;
  y.validation.listingHold = true;
  const z = record(3);
  z.validation.listing = {
    name: "YC",
    url,
    observed: { checked: asOf, status: "Active", staff: 10, sizeDiffers: true },
  };
  z.validation.staff = 9;
  z.validation.next = "size";
  const q = researchQueues([x, y, z], asOf);
  assert.deepEqual(q.threshold, [z]);
  assert.deepEqual(q.staffChanges, [z]);
  assert.deepEqual(q.listingHolds, [y]);
  assert.deepEqual(q.missing, [x]);
  assert.deepEqual(q.linkedRepairs, [x]);
  assert.deepEqual(q.pendingRepairs, []);
  assert.deepEqual(q.pairs, [x]);
  assert.deepEqual(q.priority, []);
  for (const r of [x, y]) {
    assert.deepEqual(available(r, asOf), ["restricted", "escalate"]);
    assert.equal(
      validCandidate(r, { url, published: snapshot, purpose: "event" }, asOf),
      false,
    );
  }
});

test("synthetic · projects use the earlier expiry of page and event", () => {
  const recent = record(1);
  const old = record(2, { date: "2025-12-22" });
  assert.equal(sourceCheck(recent, asOf).recheck, "2027-01-01");
  assert.equal(sourceCheck(old, asOf).recheck, "2026-12-23");
  assert.deepEqual(
    researchQueues([recent, old], asOf).expiring.map((x) => x.id),
    [2],
  );
  const fresh = record(3, { audit: [] });
  fresh.validation.publication = {
    url,
    checked: "2026-12-20",
    digest: "0".repeat(64),
    receipt: "1".repeat(64),
    previous: {
      state: "Unavailable",
      quote: "",
      url: "",
      reason: "Synthetic",
      fact: "",
      date: "",
      issues: [],
      repair: "text",
    },
  };
  fresh.validation.project = {
    kind: "company",
    url,
    checked: "2026-12-20",
    measure: "Synthetic measure",
    stop: "Synthetic stop",
    warning: "date",
  };
  assert.equal(sourceCheck(fresh, asOf).dated, false);
  assert.ok(!available(fresh, asOf).includes("supported"));
  delete fresh.validation.project.warning;
  assert.equal(sourceCheck(fresh, asOf).recheck, "2027-01-20");
  fresh.validation.publication.url = url + "/new";
  assert.equal(sourceCheck(fresh, asOf).current, false);
});

test("synthetic · board fit requires evidence and cannot clear holds, size warnings or expired proof", () => {
  const row = record(1, { service: "Data", question: "Synthetic question?" });
  row.validation.project = {
    kind: "company",
    url,
    checked: snapshot,
    measure: "Synthetic measure",
    stop: "Synthetic stop",
  };
  const proof = { url, published: asOf, purpose: "staff" as const };
  const checked: Entry = {
    ...entry(row),
    decision: "fitChecked",
    staffProof: proof,
  };
  assert.ok(canCheckFit(row, asOf));
  assert.ok(validStaffProof(row, proof, asOf));
  const submitted = importReviews(
    file(checked),
    [row],
    new Map(),
    asOf,
    snapshot,
  );
  assert.deepEqual(submitted.get(row.id), checked);
  assert.equal(needsRecheck(row, checked, "2027-01-02"), true);
  assert.equal(needsRecheck(row, checked, asOf), false);
  assert.equal(needsRecheck(row, entry(row), "2027-01-02"), true);
  assert.equal(
    needsRecheck(row, { ...entry(row), decision: "hold" }, "2027-01-02"),
    false,
  );
  for (const update of [
    { published: "2025-12-20" },
    { published: "2027-01-01" },
    { purpose: "event" },
    { url: "https://other.invalid/post" },
    { url: url + "/en/admin/page" },
    { url: url + "/staff/profile" },
    { url: url + "/team/" },
    { url: url + "//news" },
    { url: url + "/page?address=x" },
    { url: url + "/contact.html" },
    { url: url + "/admin-news" },
    { url: url + "/careers/job" },
    { url: url + "/123-456-7890" },
    { extra: "Synthetic" },
  ])
    assert.throws(() =>
      importReviews(
        file({
          ...checked,
          staffProof: { ...proof, ...update } as typeof proof,
        }),
        [row],
        new Map(),
        asOf,
        snapshot,
      ),
    );
  assert.throws(() =>
    importReviews(
      file({ ...checked, staffProof: undefined }),
      [row],
      new Map(),
      asOf,
      snapshot,
    ),
  );
  assert.throws(
    () =>
      importReviews(
        file({ ...checked, staffProof: { ...proof, url: url + "/next" } }),
        [row],
        submitted,
        asOf,
        snapshot,
      ),
    /disagree/,
  );
  for (const flag of [
    { next: "identity" as const },
    { next: "size" as const },
    { restricted: true },
    { listingHold: true },
    { category: true },
    { similar: ["other.invalid"] },
    { repeat: { words: "Synthetic", peers: ["other.invalid"] } },
    { project: undefined },
    {
      staffEvidence: {
        kind: "company" as const,
        url,
        checked: asOf,
        check: true,
        range: "Unknown",
        scope: "Synthetic",
      },
    },
  ]) {
    const blocked = { ...row, validation: { ...row.validation, ...flag } };
    assert.equal(canCheckFit(blocked, asOf), false);
    assert.throws(() =>
      importReviews(file(checked), [blocked], new Map(), asOf, snapshot),
    );
  }
});

test("synthetic · a staffing search is separate from current organization proof", () => {
  const row = record(1, { service: "Data", question: "Synthetic question?" });
  row.validation.project = {
    kind: "company",
    url,
    checked: snapshot,
    measure: "Synthetic measure",
    stop: "Synthetic stop",
  };
  const info = {
    checked: snapshot,
    range: "300+",
    published: "2026-03-03",
    url,
    scope: "company" as const,
    note: "Synthetic example",
    anchor: "a".repeat(64),
  };
  row.validation.staffing = info;
  const proof = { url, published: info.published, purpose: "staff" as const };
  assert.ok(validStaffProof(row, proof, asOf));
  assert.equal(
    validStaffProof(row, { ...proof, published: snapshot }, asOf),
    false,
  );
  for (const scope of ["unit", "group", "site", "uncertain"] as const) {
    row.validation.staffing = { ...info, scope };
    assert.equal(
      validStaffProof(
        row,
        { ...proof, url: "https://www.synthetic.invalid/news/" },
        asOf,
      ),
      false,
    );
    assert.ok(validStaffProof(row, { ...proof, url: url + "-another" }, asOf));
  }
  const other = record(2);
  other.validation.staffing = {
    scope: "gap",
    note: "Synthetic only",
    anchor: info.anchor,
    checked: asOf,
  };
  const q = researchQueues([row, other], asOf);
  assert.deepEqual(q.workforce, [row]);
  assert.deepEqual(q.workforceDated, [row]);
  assert.deepEqual(q.workforceMissing, [other]);
  assert.equal(researchQueues([row], "2027-01-01").workforceDated.length, 0);
  row.validation.staffing = { ...info, published: undefined };
  assert.equal(validStaffProof(row, proof, asOf), false);
});

test("synthetic · next unchecked wraps across reviewed batches and stops when done", () => {
  const rows = Array.from({ length: 103 }, (_, i) => record(i + 1));
  const log = new Map(rows.map((r) => [r.id, entry(r)]));
  assert.equal(nextUnchecked(rows, 51, log), -1);
  log.delete(5);
  log.delete(103);
  assert.equal(nextUnchecked(rows, 50, log), 102);
  assert.equal(nextUnchecked(rows, 102, log), 4);
  assert.equal(nextUnchecked([], 0, log), -1);
});

test("synthetic · archive-only and repeated passages never count as project reviews", () => {
  const held = record(1, { state: "Hold", reviewed: false });
  held.validation.archive = {
    focus: "identity",
    note: "Synthetic check only",
    anchor: "0".repeat(64),
  };
  held.validation.repeat = {
    words: "Synthetic text",
    peers: ["other.invalid"],
  };
  const q = researchQueues([held], asOf);
  assert.equal(q.archived.length, 1);
  assert.equal(q.oldIdentities.length, 1);
  assert.equal(q.repeated.length, 1);
  assert.equal(q.reviewed.length, 0);
  assert.deepEqual(available(held, asOf), ["restricted", "escalate"]);
});

test("synthetic · U-M context is distinct from unverified mentions and community holds", () => {
  const project = record(1),
    mention = record(2),
    archive = record(3, { state: "Hold", track: "pro bono" }),
    diverted = record(4),
    unrelated = record(5);
  const ref = {
    url,
    checked: asOf,
    note: "A synthetic school name.",
    ask: "What does it establish?",
  };
  project.validation.campus = { ...ref, kind: "project" };
  mention.validation.campus = { ...ref, kind: "mention" };
  diverted.validation.secondary = {
    ...ref,
    kind: "directory",
    lane: "community",
    step: "hold",
  };
  diverted.validation.campus = { ...ref, kind: "history" };
  const q = researchQueues(
    [project, mention, archive, diverted, unrelated],
    asOf,
  );
  assert.deepEqual(q.campus, [project]);
  assert.deepEqual(q.overlap, [project]);
  assert.deepEqual(q.incidental, [mention]);
  assert.deepEqual(q.campusIdeas, [project]);
  assert.deepEqual(q.community, [archive, diverted]);
  assert.deepEqual(q.diverted, [diverted]);
  assert.deepEqual(q.priority, [project, mention, unrelated]);
  assert.deepEqual(available(diverted, asOf), ["restricted", "escalate"]);
});

test("synthetic · existing work, future sources and old comparisons cannot count toward fit", () => {
  const prior = record(1, { question: "Where?", service: "Data" }),
    smaller = record(2),
    unresolved = record(3);
  const second = {
    url: url + "-two",
    checked: asOf,
    note: "An earlier guide covers this.",
    locate: "Synthetic text in the guide",
    ask: "Is anything missing?",
    anchor: "c".repeat(64),
  };
  prior.validation.next = "scope";
  prior.validation.comparison = { ...second, result: "overlap" };
  smaller.validation.comparison = { ...second, result: "narrow" };
  unresolved.validation.next = "identity";
  const companies = [prior, smaller, unresolved];
  const q = researchQueues(companies, asOf);
  assert.deepEqual(q.compared, [prior, smaller]);
  assert.deepEqual(q.tighten, [smaller]);
  assert.deepEqual(q.rework, [prior]);
  assert.deepEqual(q.priority, [smaller]);
  assert.deepEqual(q.verifyFirst, [unresolved]);
  assert.deepEqual(
    reviewSets(companies, asOf).find((s) => s.key === "priority")?.rows,
    [smaller],
  );
  assert.ok(!canCheckFit(prior, asOf));
  assert.ok(!available(prior, asOf).includes("supported"));
  smaller.validation.comparison.checked = "2026-11-21";
  assert.equal(sourceCheck(smaller, asOf).recheck, "2026-12-22");
  assert.equal(sourceCheck(smaller, "2026-12-22").current, false);
  smaller.validation.comparison.checked = "2026-12-22";
  assert.equal(sourceCheck(smaller, asOf).dated, false);
});

test("synthetic · comparisons preserve both files and distinguish changed evidence from judgments", () => {
  const rows = Array.from({ length: 5 }, (_, i) => record(i + 1));
  const own = new Map(rows.slice(0, 4).map((r) => [r.id, entry(r)]));
  const other = new Map(rows.map((r) => [r.id, entry(r)]));
  other.get(1)!.date = "2026-12-19";
  other.get(2)!.decision = "fit";
  for (const item of [own, other]) {
    const e = item.get(3)!;
    e.decision = "candidate";
    e.candidate = {
      url: item === own ? url : url + "-other",
      published: asOf,
      purpose: "event",
    };
  }
  rows[3].audit[0].checked = "2026-11-01";
  const baseline = saveReviews(own);
  const comparison = compareReviews(rows, own, other, asOf);
  assert.deepEqual(comparison.same, [rows[0]]);
  assert.deepEqual(comparison.decisions, [rows[1]]);
  assert.deepEqual(comparison.evidence, [rows[2]]);
  assert.deepEqual(comparison.old, [rows[3]]);
  assert.deepEqual(comparison.newRows, [rows[4]]);
  assert.equal(saveReviews(own), baseline);
  assert.equal(other.get(2)?.decision, "fit");
  assert.throws(
    () => importReviews(saveReviews(other), rows, own, asOf, snapshot),
    /disagree/,
  );
});

test("synthetic · independent sample contains only evidence references and requires two full groups", () => {
  const rows = Array.from({ length: 65 }, (_, i) =>
    record(i + 1, { service: "Data", question: "How would we test this?" }),
  );
  const log = new Map<number, Entry>();
  for (const r of rows) {
    r.validation.project = {
      kind: "company",
      url,
      checked: asOf,
      measure: "Review a sample.",
      stop: "Drop if resolved.",
    };
    const e = entry(r);
    if (r.id < 30) {
      e.decision = "fitChecked";
      e.staffProof = { purpose: "staff", url, published: snapshot };
    } else if (r.id <= 59) e.decision = "fit";
    log.set(r.id, e);
  }
  const raw = drawSample(rows, log, asOf);
  assert.doesNotMatch(
    raw,
    /decision|name|staffProof|domain|candidate|https:|fitChecked|checked|date/,
  );
  const picked = readSample(raw, rows, new Map());
  assert.equal(picked.length, 40);
  assert.equal(new Set(picked.map((r) => r.id)).size, 40);
  assert.equal(picked.filter((r) => r.id < 30).length, 20);
  assert.equal(picked.filter((r) => r.id >= 30 && r.id <= 59).length, 20);
  assert.throws(() => readSample(raw, rows, log), /fresh/);
  assert.throws(() => drawSample(rows.slice(11), log, asOf), /20 fit/);
  assert.throws(() => drawSample(rows, log, "2027-01-04"), /20 fit/);
  assert.equal(fitGroups(rows, log, asOf).cuts.length, 30);
  for (const patch of [
    { version: "x" },
    { id: 0 },
    { decision: "fitChecked" },
  ]) {
    const obj = JSON.parse(raw);
    Object.assign(obj.entries[0], patch);
    assert.throws(
      () => readSample(JSON.stringify(obj), rows, new Map()),
      /same evidence/,
    );
  }
  const sample = JSON.parse(raw);
  sample.entries[0] = sample.entries[1];
  assert.throws(
    () => readSample(JSON.stringify(sample), rows, new Map()),
    /same evidence/,
  );
  assert.throws(() => importReviews(raw, rows, new Map(), asOf, snapshot));
});

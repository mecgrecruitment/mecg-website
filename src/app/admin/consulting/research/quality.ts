export const checkLabels = {
  idea: "Check the project idea",
  scope: "Check whether the work is already covered",
  identity: "Resolve company identity",
  size: "Recheck team size",
  source: "Repair the source",
  topic: "Verify the research topic",
  passage: "Find specific evidence",
  hold: "Keep on hold",
  excluded: "Preserve exclusion",
};
export type Check = keyof typeof checkLabels;
export const repairs = {
  redirect: [
    "Follow up on a domain change",
    "Check an official announcement or trusted company directory for a new owner or name before using the redirected site.",
  ],
  host: [
    "Confirm the canonical website",
    "Find the company’s official website. A saved link points to another host or could not be safely displayed.",
  ],
  restricted: [
    "Find an accessible publication",
    "Use an accessible company press release, public filing or official product page. Respect access restrictions.",
  ],
  text: [
    "Find readable text",
    "Look for a direct company article or accessible report. The saved page returned no usable text.",
  ],
  failed: [
    "Check the failed address",
    "Check the published address and company status. A failed request alone cannot show the business closed.",
  ],
  archive: [
    "Replace the archived source",
    "Find an original publication and record when it was checked. The previous profile cannot establish current activity.",
  ],
};
export type Repair = keyof typeof repairs;
export const flagLabels = {
  team: "Team to verify",
  staff: "Headcounts to reconcile",
  hiring: "Check the hiring notice",
  timing: "Check the date",
  change: "Check for a change of name or ownership",
  brand: "Verify the brand and legal name",
  duplicate: "Check for overlapping records",
  mismatch: "Investigate a possible mismatch",
  scope: "Check the project boundaries",
  weak: "Get better evidence",
  stop: "Confirm operating status",
  preserve: "Keep the restriction",
};
export const gapLabels = {
  identity: "Confirm the organization",
  activity: "Find a current company publication",
  staff: "Check who works here",
  scope: "Review the project boundaries",
  hold: "Pause for board review",
};
export const archiveLabels = {
  identity: "Conflicting or unclear identity",
  owner: "Operator or parent to confirm",
  status: "Current activity unclear",
  scope: "Campaign fit to check",
  sensitive: "Sensitive work or data",
  evidence: "Evidence too weak for a project",
  record: "No usable archived passage",
  program: "Separate program or nonprofit",
  access: "Access or route unclear",
  duplicate: "Possible overlap with another record",
  conflict: "Prior activity or exclusion",
};
export const priorReasons = {
  project: "The previous review found no suitable project.",
  evidence: "The business could not be independently established.",
  route: "No contact route was established.",
  identity: "The company identity was unclear.",
  scope: "The organization was outside the campaign scope.",
  storefront: "This may be a second storefront for an existing business.",
  parent: "A parent or acquisition needed checking.",
  decision: "Excluded in the previous campaign. Retain the decision.",
  hold: "The earlier campaign recorded a hold.",
};
type Profile = {
  name: "YC" | "Wikidata";
  url: string;
  observed?: {
    name?: string;
    blurb?: string;
    parents?: string[];
    hq?: string[];
    industry?: string[];
    alternatives?: string[];
    checked: string;
    status: "Active" | "Acquired" | "Inactive" | "Public" | "listed";
    batch?: string;
    staff?: number;
    staffYear?: number;
    location?: string;
    cache?: string;
    revision?: number;
    redirect?: string;
    parentCount?: number;
    ended?: number;
    domainCount?: number;
    domainMatch?: boolean;
    nameChange?: boolean;
    sizeDiffers?: boolean;
    shared?: boolean;
  };
};
export const staffScope = {
  company: "Company",
  group: "Larger organization",
  site: "One location",
  unit: "One team",
  uncertain: "Scope unclear",
  gap: "No company figure found",
} as const;

export type Staffing = {
  scope: keyof typeof staffScope;
  checked: string;
  anchor: string;
  note: string;
  range?: string;
  url?: string;
  published?: string;
};

export const campusLabels = {
  project: "Check for overlapping student work",
  supplier: "University supplier or service",
  careers: "Careers listing",
  funding: "Past funding",
  program: "University program",
  portfolio: "Innovation Partnerships portfolio",
  team: "Team background",
  history: "Research or campus history",
  mention: "Mention only · connection unverified",
} as const;
export const secondaryLabels = {
  company: "Company page",
  announcement: "Company announcement",
  public: "Public agency",
  directory: "Directory entry",
  partner: "Program or partner",
  coverage: "Media report",
  filing: "Public filing",
};
type CheckedSource = {
  kind: keyof typeof secondaryLabels;
  url: string;
  checked: string;
};
export const updateKinds = {
  release: "Product change",
  plan: "Announced plan",
  integration: "Integration or partnership",
  milestone: "Business milestone",
  case: "Customer story",
  preview: "Limited access or preview",
} as const;
export const updateDates = {
  published: "Published",
  release: "Release entry",
  updated: "Page edited",
  scheduled: "Planned date",
  partial: "Date from heading and title",
} as const;
export type RefreshLead = {
  kind: keyof typeof updateKinds;
  basis: keyof typeof updateDates;
  date: string;
  checked: string;
  locate: string;
  url: string;
  fact: string;
  ask: string;
  anchor: string;
};
type BoardSignal = {
  date: string;
  basis: string;
  url: string | null;
};
export type BoardEvidence = {
  role: string;
  band: string;
  roleSource: boolean;
  roleDate: string | null;
  channelSource: boolean;
  activity: BoardSignal & { kind: string; access: string };
  jobs?: BoardSignal & { count: number };
  funding?: BoardSignal;
  staff: {
    label: string;
    date: string | null;
    url: string | null;
    scope: string;
    publisher: string;
  };
  test: {
    team: string;
    question: string;
    idea: string;
    measure: string;
    stop: string;
  };
};
export type BoardScreen = {
  previous: Check;
  next: Check;
  queue: string;
  evidence?: BoardEvidence;
};
export const repeatResults = {
  matched: "Phrase found",
  article: "Original article found after the listing changed",
  restricted: "Automated access restricted",
  unavailable: "Page unavailable on repeat check",
  different: "Passage missing on repeat check",
  date: "Date missing near passage on repeat check",
} as const;
export type PageCheck = {
  result: keyof typeof repeatResults;
  article?: string;
  digest?: string;
  articleDigest?: string;
};
export function manualCheck(check?: PageCheck) {
  return !!check && check.result !== "matched" && check.result !== "article";
}
export type Validation = {
  repeatCheck?: Partial<
    Record<"primary" | "comparison" | "suggestion", PageCheck>
  >;
  board?: BoardScreen;
  refreshLead?: RefreshLead;
  publication?: {
    url: string;
    checked: string;
    digest: string;
    receipt: string;
    previous: Pick<
      Row,
      "state" | "quote" | "url" | "fact" | "date" | "reason" | "issues"
    > & {
      repair?: Repair;
    };
  };
  project?: CheckedSource & {
    basis?: "passage";
    note?: string;
    measure: string;
    stop: string;
    warning?: "date";
  };
  staffing?: Staffing;
  comparison?: {
    result: "context" | "narrow" | "overlap";
    locate: string;
    url: string;
    checked: string;
    note: string;
    ask: string;
    anchor: string;
  };
  campus?: {
    kind: keyof typeof campusLabels;
    note: string;
    ask: string;
    url: string;
    checked: string;
    launch?: number;
    digest?: string;
    related?: { url: string; title: string }[];
  };
  discussion?: { role: string; angle: string; anchor: string };
  staffEvidence?: CheckedSource & {
    range: string;
    scope: string;
    check: boolean;
  };
  listing?: Profile;
  gap?: { focus: keyof typeof gapLabels; note: string; anchor: string };
  archive?: { focus: keyof typeof archiveLabels; note: string; anchor: string };
  repeat?: { words: string; peers: string[] };
  priorReasons?: (keyof typeof priorReasons)[];
  family?: {
    label: string;
    note: string;
    sources: { url: string; title: string; checked: string }[];
    members: { id: number; domain: string; restricted: boolean }[];
  };
  listingHold?: boolean;
  secondary?: CheckedSource & {
    note: string;
    step: "identity" | "hold" | "source";
    peer?: string;
    lane?: "community";
  };
  flag?: {
    kind: keyof typeof flagLabels;
    note: string;
    url: string;
    checked: string;
    original: Check;
  };
  repair?: Repair;
  programs?: { label: string; url: string }[];
  version: string;
  next: Check;
  origin: string;
  asOf: string;
  readable: number;
  nameMatch: boolean;
  industry?: string;
  michigan: boolean;
  staff?: number;
  jobCount?: number;
  jobDate?: string;
  similar?: string[];
  parent?: string;
  category?: boolean;
  sharedPage?: boolean;
  parked?: boolean;
  restricted?: boolean;
};
export type Row = {
  id: number;
  validation?: Validation;
  topic?: string;
  packet?: "software" | "strategy";
  example?: { title: string; reason: string; key?: string };
  name: string;
  domain: string;
  tier: string;
  segment: string;
  state: string;
  short: boolean;
  reason: string;
  matched: number;
  total: number;
  live: number;
  audit: { url: string; issue: string; checked: string }[];
  links: string[];
  quote: string;
  url: string;
  fact: string;
  date: string;
  idea: string;
  team: string;
  question?: string;
  service?: string;
  sourceKind?: "Announcement" | "Publication" | "Background";
  issues: string[];
  reviewed: boolean;
  screened?: boolean;
  trigger: string;
  oldIdea: string;
  track: string;
  related?: {
    domain: string;
    fact: string;
    caution: string;
    url: string;
    project: string;
  };
};
export type Data = {
  date: string;
  auditDate?: string;
  retainThrough?: string;
  rows: Row[];
  stats: {
    usable: number;
    pages: number;
    historical_matches: number;
    legacy: number;
    web_matches: number;
  };
};

export const services: Record<string, string> = {
  Product: "Technical & product strategy",
  Data: "Data & analytics",
  Automation: "AI & automation",
  Operations: "Operations & process",
  Strategy: "Market & technical diligence",
};

export function day(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === value
    ? time / 86400000
    : NaN;
}

export function addDays(date: string, days: number) {
  return new Date((day(date) + days) * 86400000).toISOString().slice(0, 10);
}

export const todayUTC = () => new Date().toISOString().slice(0, 10);
export const formatCount = (n: number) => n.toLocaleString("en-US");

export function restricted(row: Row) {
  return (
    row.state === "Hold" ||
    row.state === "Excluded" ||
    !!row.validation?.listingHold ||
    row.validation?.secondary?.step === "hold" ||
    !!row.validation?.restricted
  );
}

export function sourceCheck(row: Row, asOf: string) {
  const now = day(asOf);
  const update = row.validation?.publication;
  const checked = update
    ? update.url === row.url && row.url
      ? update.checked
      : undefined
    : row.audit
        .filter((p) => !p.issue && p.url && p.url === row.url)
        .map((p) => p.checked)
        .sort()
        .at(-1);
  const age = now - day(checked || "");
  const publicationAge = now - day(row.date);
  const comparison = row.validation?.comparison;
  const oldest = comparison
    ? Math.max(age, now - day(comparison.checked))
    : age;
  const current =
    !!row.quote.trim() &&
    !manualCheck(row.validation?.repeatCheck?.primary) &&
    age >= 0 &&
    oldest <= 30 &&
    (!comparison || now >= day(comparison.checked));
  const dated =
    row.state === "Opportunity" &&
    !restricted(row) &&
    row.reviewed &&
    current &&
    !row.validation?.project?.warning &&
    !!row.fact.trim() &&
    !!row.idea.trim() &&
    !!row.team.trim() &&
    publicationAge >= 0 &&
    publicationAge <= 365 &&
    publicationAge >= age;
  const recent =
    dated && publicationAge <= 90 && row.sourceKind === "Announcement";
  return {
    checked,
    current,
    dated,
    // Both limits include the last day. Report the first day a new check is due.
    recheck: dated
      ? addDays(asOf, Math.min(31 - oldest, 366 - publicationAge))
      : undefined,
    recent,
    outsideNewsWindow: recent ? addDays(row.date, 91) : undefined,
  };
}

export function datedStaffing(s: Staffing, asOf: string) {
  const age = day(asOf) - day(s.published || "");
  const reviewAge = day(asOf) - day(s.checked);
  return (
    !!s.url &&
    !!s.range &&
    age >= reviewAge &&
    age <= 365 &&
    reviewAge >= 0 &&
    reviewAge <= 30
  );
}

// A new page is a lead for a person to check. It cannot update the original
// publication date or qualify a company for the current research goals.
export function updateAction(row: Row, asOf: string) {
  const info = row.validation,
    lead = info?.refreshLead;
  if (!lead || !info || restricted(row)) return;
  if (!["idea", "topic"].includes(info.next)) return checkLabels[info.next];
  const age = day(asOf) - day(lead.date);
  const checked = day(asOf) - day(lead.checked);
  if (!(age >= checked && age <= 90 && checked >= 0 && checked <= 30))
    return "Look for a current source";
  if (lead.kind === "case") return "Check what the company itself announced";
  if (lead.basis !== "published" && lead.basis !== "release")
    return "Verify the original publication date";
  return "Compare this source with the original";
}
export function researchQueues(rows: Row[], asOf: string) {
  const shortlist = rows.filter((r) => r.short);
  const outside = rows.filter((r) => !r.short && r.screened);
  const archived = rows.filter((r) => !!r.validation?.archive);
  const warnings = rows.filter((r) => !!r.validation?.flag);
  const listings = rows.filter((r) => !!r.validation?.listing?.observed);
  const active = shortlist.filter((r) => !restricted(r));
  // A new ownership warning must not make a missing source look repaired.
  const updated = active.filter((r) => !!r.validation?.publication);
  const missing = shortlist.filter(
    (r) =>
      r.validation?.repair ||
      (!restricted(r) &&
        !r.validation?.publication &&
        !r.audit.some((p) => p.url && !p.issue)),
  );
  const dated = active
    .filter((r) => sourceCheck(r, asOf).dated)
    .sort(
      (a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name),
    );
  const next = active
    .filter((r) => !r.reviewed && r.state === "Source found")
    .sort(
      (a, b) =>
        Number(!!b.url) - Number(!!a.url) ||
        b.live - a.live ||
        a.name.localeCompare(b.name),
    );
  const campus = rows.filter((r) => !restricted(r) && r.validation?.campus);
  const updates = active
    .filter((r) => r.validation?.refreshLead)
    .sort(
      (a, b) =>
        b.validation!.refreshLead!.date.localeCompare(
          a.validation!.refreshLead!.date,
        ) || a.name.localeCompare(b.name),
    );
  const recent = dated.filter((r) => sourceCheck(r, asOf).recent);
  const staffing = active.filter((r) => r.validation?.staffing);
  const priority = recent.filter(
    (r) =>
      r.validation?.next === "idea" &&
      r.validation.comparison?.result !== "overlap",
  );
  const crossChecked = rows.filter(
    (r) => !restricted(r) && r.validation?.board?.evidence,
  );
  const changed = rows.filter(
    (r) =>
      r.validation?.board &&
      r.validation.board.next !== r.validation.board.previous,
  );
  const sourced = priority.filter((r) => {
    const evidence = r.validation?.board?.evidence;
    return evidence?.roleSource && evidence.channelSource;
  });
  return {
    shortlist,
    outside,
    archived,
    oldIdentities: archived.filter((r) =>
      ["identity", "owner", "duplicate"].includes(r.validation!.archive!.focus),
    ),
    sensitive: archived.filter(
      (r) => r.validation?.archive?.focus === "sensitive",
    ),
    repeated: rows
      .filter((r) => r.validation?.repeat)
      .sort((a, b) =>
        a.validation!.repeat!.words.localeCompare(b.validation!.repeat!.words),
      ),
    namesakes: rows
      .filter((r) => r.validation?.similar?.length)
      .sort((a, b) => a.name.localeCompare(b.name)),
    warnings,
    stopped: warnings.filter((r) => r.validation?.flag?.kind === "stop"),
    identityWarnings: warnings.filter((r) => r.validation?.next === "identity"),
    workforce: staffing.filter((r) => !!r.validation?.staffing?.url),
    workforceDated: staffing.filter((r) =>
      datedStaffing(r.validation!.staffing!, asOf),
    ),
    workforceMissing: staffing.filter(
      (r) => r.validation?.staffing?.scope === "gap",
    ),
    staffHints: warnings.filter(
      (r) =>
        !restricted(r) &&
        ["hiring", "staff"].includes(r.validation?.flag?.kind || ""),
    ),
    listings,
    mismatches: listings.filter(
      (r) => r.validation?.listing?.observed?.domainMatch === false,
    ),
    gaps: rows.filter((r) => r.validation?.gap),
    families: rows
      .filter((r) => r.validation?.family)
      .sort(
        (a, b) =>
          a.validation!.family!.label.localeCompare(
            b.validation!.family!.label,
          ) || a.id - b.id,
      ),
    community: rows.filter(
      (r) =>
        restricted(r) &&
        (r.track === "pro bono" ||
          r.validation?.board?.queue === "Community only" ||
          r.validation?.secondary?.lane === "community"),
    ),
    diverted: rows.filter(
      (r) => restricted(r) && r.validation?.secondary?.lane === "community",
    ),
    campus: campus.filter((r) => r.validation?.campus?.kind !== "mention"),
    overlap: campus.filter((r) => r.validation?.campus?.kind === "project"),
    incidental: campus.filter((r) => r.validation?.campus?.kind === "mention"),
    campusIdeas: dated.filter(
      (r) =>
        r.validation?.next === "idea" &&
        r.validation.campus &&
        r.validation.campus.kind !== "mention",
    ),
    historical: rows.filter((r) => r.validation?.priorReasons?.length),
    gapHolds: rows.filter((r) => r.validation?.gap?.focus === "hold"),
    listingHolds: listings.filter((r) => r.validation?.listingHold),
    staffChanges: listings.filter(
      (r) => !restricted(r) && r.validation?.listing?.observed?.sizeDiffers,
    ),
    threshold: listings.filter((r) => {
      const v = r.validation;
      const current = v?.listing?.observed?.staff;
      return !!(
        v?.staff &&
        current &&
        !restricted(r) &&
        v.staff < 10 !== current < 10
      );
    }),
    updated,
    recovered: updated.filter(
      (r) => r.validation?.publication?.previous.repair,
    ),
    manualPages: active.filter((r) =>
      Object.values(r.validation?.repeatCheck ?? {}).some(manualCheck),
    ),
    linkedRepairs: missing.filter(
      (r) => r.validation?.listing?.observed || r.validation?.secondary,
    ),
    secondary: rows.filter((r) => r.validation?.secondary),
    pairs: rows.filter((r) => r.validation?.secondary?.peer),
    pendingRepairs: missing.filter((r) => !restricted(r)),
    outsideIdeas: outside.filter((r) => !!r.question && !restricted(r)),
    outsideEvidence: outside.filter((r) => !r.question && !restricted(r)),
    outsideHeld: outside.filter(restricted),
    reviewed: shortlist.filter((r) => r.reviewed),
    recent,
    updates,
    rolling: recent
      .filter((r) => day(asOf) + 30 - day(r.date) > 90)
      .sort(
        (a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name),
      ),
    discussions: dated.filter(
      (r) => r.validation?.next === "idea" && r.validation.discussion,
    ),
    expiring: dated.filter(
      (r) => day(sourceCheck(r, asOf).recheck || "") - day(asOf) <= 7,
    ),
    priority,
    crossChecked,
    sourced,
    datedRoles: sourced.filter((r) => r.validation?.board?.evidence?.roleDate),
    roleGaps: priority.filter(
      (r) =>
        r.validation?.board?.evidence &&
        !r.validation.board.evidence.roleSource,
    ),
    routeGaps: priority.filter(
      (r) =>
        r.validation?.board?.evidence &&
        !r.validation.board.evidence.channelSource,
    ),
    hiring: crossChecked.filter((r) => r.validation?.board?.evidence?.jobs),
    financing: crossChecked.filter(
      (r) => r.validation?.board?.evidence?.funding,
    ),
    additionalHolds: changed.filter(restricted),
    headcountHolds: changed.filter(
      (r) => r.validation?.board?.queue === "Below minimum",
    ),
    extraChecks: changed.filter((r) => !restricted(r)),
    compared: dated.filter((r) => r.validation?.comparison),
    tighten: dated.filter((r) => r.validation?.comparison?.result === "narrow"),
    rework: dated.filter((r) => r.validation?.comparison?.result === "overlap"),
    verifyFirst: recent.filter(
      (r) =>
        r.validation &&
        r.validation.next !== "idea" &&
        r.validation.next !== "scope",
    ),
    dated,
    connections: dated.filter(
      (r) => r.validation?.next === "idea" && r.validation.programs?.length,
    ),
    background: active.filter(
      (r) => r.reviewed && r.state === "Background" && !!r.question,
    ),
    projects: active.filter((r) => r.validation?.project),
    recheckProjects: active.filter(
      (r) =>
        r.validation?.project &&
        (r.validation.next !== "idea" || !sourceCheck(r, asOf).dated),
    ),
    staffSources: active.filter((r) => r.validation?.staffEvidence),
    staffChecks: active.filter((r) => r.validation?.staffEvidence?.check),
    staff: dated.filter(
      (r) =>
        r.validation &&
        !r.validation.staff &&
        !r.validation.listing?.observed?.staff &&
        (!r.validation.staffEvidence ||
          r.validation.staffEvidence.range === "Unknown"),
    ),
    examples: dated.filter((r) => r.example && r.validation?.next === "idea"),
    publications: dated.filter((r) => r.sourceKind === "Publication"),
    next,
    refresh: active.filter(
      (r) =>
        r.reviewed && r.state === "Opportunity" && !sourceCheck(r, asOf).dated,
    ),
    missing,
    held: shortlist.filter(restricted),
  };
}

export type Queues = ReturnType<typeof researchQueues>;
export type Queue = keyof Queues;
export const queueNames: Record<Queue, string> = {
  shortlist: "November shortlist",
  outside: "All additional screens",
  archived: "Archive-only restriction reviews",
  oldIdentities: "Names and owners on restricted records",
  sensitive: "Sensitive project boundaries",
  repeated: "Matching text across records",
  namesakes: "Same or similar company names",
  warnings: "Individual checks on flagged records",
  stopped: "Site warnings on hold",
  identityWarnings: "Flagged names to verify",
  staffHints: "Hiring and staff clues",
  listings: "Public directory checks",
  mismatches: "Different website on file",
  families: "Related organizations to compare",
  gaps: "Profile checks on missing pages",
  gapHolds: "Holds from profile checks",
  community: "Community holds & exclusions",
  diverted: "Moved out of paid review",
  campus: "U-M references to check",
  campusIdeas: "Project ideas with U-M context",
  overlap: "Past student projects to compare",
  incidental: "Unverified U-M mentions",
  historical: "Prior screening reasons",
  listingHolds: "Acquired or inactive listings",
  staffChanges: "Different staff counts",
  threshold: "Counts straddling 10 staff",
  workforce: "Company pages with staff figures",
  workforceDated: "Figures from the past year",
  workforceMissing: "No company figure found",
  updated: "New company sources",
  recovered: "Recovered pages to verify",
  manualPages: "Companies with pages to open manually",
  linkedRepairs: "Missing pages with another source",
  secondary: "Additional source checks",
  pairs: "Paired company records",
  pendingRepairs: "Open source repairs",
  outsideIdeas: "Questions beyond the shortlist",
  outsideEvidence: "Excerpts needing better evidence",
  outsideHeld: "Additional holds to confirm",
  reviewed: "Individual model reviews",
  recent: "Recent company announcements",
  updates: "Newer sources to verify",
  rolling: "Leaving the 90-day window in the next 30 days",
  priority: "Recent ideas to check",
  crossChecked: "Second file has project evidence",
  sourced: "Role reference and company channel",
  datedRoles: "Dated role reference and channel",
  roleGaps: "Missing a role reference",
  routeGaps: "Missing a company channel",
  hiring: "Job board activity to check",
  financing: "Financing announcements to check",
  additionalHolds: "Further restrictions to confirm",
  headcountHolds: "Reported below 10 staff",
  extraChecks: "Ideas paused for more evidence",
  compared: "Checked against a second company page",
  tighten: "Narrower questions to test",
  rework: "Possible duplication to resolve",
  discussions: "Roles and questions to verify",
  expiring: "Recheck in the next 7 days",
  verifyFirst: "Recent news with a warning",
  dated: "Dated project ideas",
  publications: "Published articles & coverage",
  examples: "Ideas with a case to check",
  connections: "Program connections to verify",
  background: "Questions needing a dated source",
  projects: "Detailed project briefs",
  recheckProjects: "Briefs needing a check first",
  staffSources: "Additional staff references",
  staffChecks: "Unclear or low staff estimates",
  staff: "Dated ideas missing a staff reference",
  next: "Ready for a source review",
  refresh: "Resolve dates or refresh sources",
  missing: "Missing a readable source",
  held: "Shortlist holds & exclusions",
};

const recentTarget = 120;
export function newsPlan(
  queues: Pick<Queues, "recent" | "rolling">,
  asOf: string,
) {
  const leaving = queues.rolling.length;
  const retained = queues.recent.length - leaving;
  return {
    through: addDays(asOf, 30),
    leaving,
    retained,
    target: recentTarget,
    needed: Math.max(0, recentTarget - retained),
  };
}
export const researchGoals = [
  {
    queue: "recent",
    target: recentTarget,
    detail:
      "Company news within 90 days, with a source checked in the last 30.",
  },
  {
    queue: "dated",
    target: 300,
    detail: "A cited fact within a year, a project idea and a team to ask.",
  },
  {
    queue: "reviewed",
    target: 1025,
    detail: "An individual assessment of the evidence, including holds.",
  },
  {
    queue: "missing",
    target: 75,
    detail: "Find a readable company page. A new hold still counts as a gap.",
  },
] as const;

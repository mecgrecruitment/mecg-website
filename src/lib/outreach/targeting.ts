import {
  canonical,
  checkDays,
  exclusions,
  family,
  proof,
  recent,
  sourcedRaise,
  withinMonths,
  type Contact,
  type Lead,
  type Policy,
  type Tier,
} from "./policy.ts";

function clean(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
function includes(haystack: string, needle: string) {
  return (" " + clean(haystack) + " ").includes(" " + clean(needle) + " ");
}
export function titleRule(size: number, policy: Policy) {
  return policy.titleRules.find((rule) => rule.max === null || size <= rule.max)!;
}
// Matched as the whole position. Every other role also needs an owned function.
const executives = new Set(
  [
    "founder",
    "co-founder",
    "owner",
    "president",
    "CEO",
    "COO",
    "CTO",
    "CPO",
    "chief executive officer",
    "chief operating officer",
    "chief technology officer",
    "chief product officer",
  ].map(clean),
);
export const isExecutive = (role: string) => executives.has(clean(role));
function normalTitle(value: string) {
  return clean(value.replace(/\bR\s*&\s*D\b/gi, "research"))
    .replace(/\bsr\b/g, "senior")
    .replace(/\b[se]vp\b/g, "vp");
}
// Nobody holding these owns a project, whatever else the title says.
const neverOwner =
  /\b(former|formerly|retired|emeritus|assistant|associate director|deputy|board member|board director|board observer|board chair|board of|of the board|office of|chief of staff|advisor|adviser|advisory|intern|internship|student|recruiter|coordinator|executive support|fractional)\b|^ex\b/;
const otherWork =
  /\b(marketing|sales|account|accounts|accounting|finance|financial|human resources|hr|people|talent|recruiting|recruitment|legal|counsel|communications|brand|content|social media|public relations|investor relations|business development|customer success)\b/;
// "Senior Engineering Manager" is a senior manager too.
const holds = (part: string, role: string) =>
  clean(role) === "senior manager" ? /\bsenior\b.*\bmanager\b/.test(part) : includes(part, role);
export function titleMatch(title: string, size: number, policy: Policy) {
  const rule = titleRule(size, policy);
  if (neverOwner.test(normalTitle(title))) return false;
  // A comma may join a title and its function ("Director, Strategy").
  // Other separators identify distinct roles, so "VP of Sales / Engineering"
  // cannot borrow a qualifying function from a separate role.
  const parts = title
    .replace(/\bR\s*&\s*D\b/gi, "research")
    .split(/[;/|&]|\s+and\s+/i)
    .flatMap((segment) => {
      const chunks = segment.split(",").map(normalTitle);
      return chunks.flatMap((part, i) =>
        i + 1 < chunks.length && rule.roles.some((r) => (" " + part).endsWith(" " + clean(r)))
          ? [part, part + " " + chunks[i + 1]]
          : [part],
      );
    });
  return parts.some((part) => {
    const position = part.replace(/^(?:(?:executive|senior|global|group) )+/, "");
    return rule.roles.some((role) =>
      !rule.functions.length || isExecutive(role)
        ? position === clean(role)
        : !otherWork.test(part) && holds(part, role) && rule.functions.some((f) => includes(part, f)),
    );
  });
}
export function verified(
  contact: Contact | null,
  domains: string[],
  asOf: string,
  policy: Policy,
): contact is Contact {
  if (
    !contact?.apolloPersonId ||
    contact.status !== "verified" ||
    !recent(contact.verifiedOn, asOf, 30) ||
    !contact.apolloStaff ||
    contact.apolloStaff < 10
  )
    return false;
  const domain = contact.address.split("@").at(-1)?.toLowerCase() ?? "";
  const matches = (d: string) => domains.some((org) => d === org || d.endsWith("." + org));
  return (
    !!contact.first.trim() &&
    !!contact.last.trim() &&
    matches(domain) &&
    matches(contact.employer) &&
    !/^(info|team|sales|press|support|admin|office|help|hello|contact|marketing|jobs|careers|hr|founders|inquiries|partners|partnerships|engineering|ceo|no[._-]?reply)([+@])/i.test(
      contact.address,
    ) &&
    titleMatch(contact.title, contact.apolloStaff, policy)
  );
}
export function domainsOf(c: Pick<Lead, "parent" | "domain" | "aliases">) {
  return [...new Set([c.parent, c.domain, ...c.aliases].map(canonical).filter(Boolean))];
}
function seniority(title: string) {
  const t = normalTitle(title).replace(/\bvice president\b/g, "vp");
  if (/\b(founder|chief|ceo|coo|cto|cpo|president)\b|^owner\b/.test(t)) return 0;
  return [/\bvp\b/, /\bhead\b/, /\bdirector\b/, /\bsenior\b.*\bmanager\b/].reduce(
    (rank, level, i) => (rank === 5 && level.test(t) ? i + 1 : rank),
    5,
  );
}
// Preferences only order titles that already passed the employer size rule:
// the service line's functions first, then the more senior owner. Neither a
// desired function nor an alumni link expands that rule.
export function sponsorOrder(title: string, lead: Lead, policy: Policy) {
  const line = lead.research.service;
  const terms = line ? (policy.services[line].roleOrder ?? []) : [];
  const order = terms.findIndex((term) => includes(title, term));
  return (order < 0 ? terms.length : order) * 10 + seniority(title);
}
export function chooseContact(contacts: Contact[], lead: Lead, asOf: string, policy: Policy) {
  return (
    contacts
      .filter((c) => verified(c, domainsOf(lead), asOf, policy))
      .sort(
        (a, b) =>
          Number(!!b.alumReference) - Number(!!a.alumReference) ||
          sponsorOrder(a.title, lead, policy) - sponsorOrder(b.title, lead, policy) ||
          a.apolloPersonId.localeCompare(b.apolloPersonId),
      )[0] ?? null
  );
}
export function staffEstimate(c: Lead, asOf: string) {
  const org = c.organization;
  if (org && domainsOf(c).includes(org.domain) && recent(org.checked, asOf, 30))
    return { value: org.staff, basis: "Apollo" };
  if (c.contact?.apolloStaff && recent(c.contact.verifiedOn, asOf, 30))
    return { value: c.contact.apolloStaff, basis: "Apollo" };
  const r = c.research;
  if (r.staff && proof(r.staffSource, asOf)) return { value: r.staff, basis: "Public source" };
  const band = r.sizeSignal;
  if (!r.staff && band?.floor && band.domain === c.domain && recent(band.checked, asOf, 30))
    return { value: band.floor, basis: band.publisher, label: band.label };
  const entry = r.directoryStaff;
  if (!r.staff && entry && entry.domain === c.domain && recent(entry.checked, asOf, 30))
    return { value: entry.count, basis: "YC directory" };
  return null;
}
// This is a conditional search plan, never a verification or a person.
// Do not use a minimum or broad range as an exact employee count.
export function sponsorPlan(c: Lead, asOf: string, p: Policy): string {
  if (!c.research.service) return "";
  const estimate = staffEstimate(c, asOf);
  if (!estimate) return "Headcount unconfirmed. The Apollo lookup reports it before a role is chosen.";
  if (estimate.value < 10) return "Confirm at least 10 employees at the right business first.";
  const observation = c.research.sizeSignal;
  let upper = estimate.value;
  if (observation && estimate.basis === observation.publisher) {
    if (observation.kind === "minimum") upper = Infinity;
    if (observation.kind === "range") {
      const end = observation.excerpt.match(/[\d,]+\s*(?:-|–|—|to)\s*([\d,]+)/i)?.[1];
      upper = end ? Number(end.replaceAll(",", "")) : Infinity;
      if (upper < estimate.value) upper = Infinity;
    }
  }
  const lower = titleRule(estimate.value, p);
  const candidate = (rule: typeof lower) => {
    const preferred = (terms: string[]) =>
      [...terms].sort((a, b) => sponsorOrder(a, c, p) - sponsorOrder(b, c, p))[0];
    // Small companies lead with a top role. Larger ones lead with a function.
    const top = !rule.functions.length || isExecutive(rule.roles[0]);
    const role = top
      ? preferred(rule.functions.length ? rule.roles.filter(isExecutive) : rule.roles)
      : rule.roles[0];
    const name = role.charAt(0).toUpperCase() + role.slice(1);
    if (top) return name;
    const area = preferred(rule.functions);
    return name + " of " + area.charAt(0).toUpperCase() + area.slice(1);
  };
  const higher = titleRule(upper, p);
  if (lower !== higher) {
    const choices = p.titleRules
      .slice(p.titleRules.indexOf(lower), p.titleRules.indexOf(higher) + 1)
      .map(candidate);
    return "Size crosses title bands. Check Apollo before choosing between " + choices.join(" and ") + ".";
  }
  const chosen = candidate(lower);
  const index = p.titleRules.indexOf(lower);
  const start = index ? (p.titleRules[index - 1].max ?? 9) + 1 : 10;
  const band =
    lower.max === null
      ? start.toLocaleString("en-US") + "+"
      : start.toLocaleString("en-US") + "–" + lower.max.toLocaleString("en-US");
  return estimate.basis === "Apollo"
    ? chosen + " · Apollo reports " + estimate.value.toLocaleString("en-US") + " employees."
    : chosen + " if Apollo confirms " + band + " employees.";
}
// Warnings are shown beside a company and never block it.
export const headcountWarning = "Headcount unconfirmed. Apollo reports it during the contact lookup.";
export const activityWarning = "No dated company activity from the last 12 months.";
export type Gate = {
  status: "pass" | "cut" | "hold" | "community";
  reason: string;
  issues: string[];
  warnings: string[];
};
// Public names authorized in the W27 case library. Never put a confidential
// client name here. Its domain belongs in the private register.
const publicClients = new Set([
  "general motors",
  "koops automation systems",
  "accelerated filtration",
  "amstron power solutions",
  "accuproducts",
  "the storehouse",
  "mount meru",
]);
function namedClient(name: string) {
  return publicClients.has(
    clean(name).replace(/(?: (?:incorporated|inc|llc|ltd|company|corp|corporation))+$/, ""),
  );
}
const excludedNames: [RegExp, string][] = [
  [/^atomic object\b/i, "Consulting firm"],
  [/^(clark hill|fraser treb(ilcock|ilock))\b/i, "Law firm"],
  [/^huron capital\b/i, "Investor"],
  [/\b(consultancy|consultants?|consulting)\b/i, "Consulting firm"],
  [/\b(law firm|attorneys? at law|legal services)\b/i, "Law firm"],
  [/\b(advertising|design|marketing|creative|digital|recruitment|staffing) agency\b/i, "Agency"],
  [/\b(venture capital|private equity|investment firm)\b/i, "Investor"],
];
export function gate(c: Lead, asOf: string): Gate {
  const r = c.research,
    domains = domainsOf(c);
  const cut = (reason: string): Gate => ({
    status: "cut",
    reason,
    issues: [reason],
    warnings: [],
  });
  if (c.suppressed) return cut("Permanent suppression");
  if (!c.retainUntil || c.retainUntil <= asOf) return cut("Retention deadline reached");
  if (
    c.screen?.hit === "client" ||
    r.client ||
    namedClient(c.name) ||
    domains.some((d) => ["gm.com", "acelfil.com"].some((host) => d === host || d.endsWith("." + host)))
  )
    return cut("Current or former MECG client");
  if (c.screen?.hit === "conversation" || r.openConversation) return cut("Conversation already open");
  const excluded =
    domains.map((d) => exclusions[d] || exclusions[family(d)]).find(Boolean) ??
    excludedNames.find(([pattern]) => pattern.test(c.name))?.[1];
  if (excluded) return cut(excluded);
  if (["consultancy", "agency", "law", "investor"].includes(r.kind))
    return cut(
      (
        { consultancy: "Consulting firm", agency: "Agency", law: "Law firm", investor: "Investor" } as Record<
          string,
          string
        >
      )[r.kind],
    );
  if (r.kind === "nonprofit")
    return {
      status: "community",
      reason: "Separate nonprofit list",
      issues: [...(r.excluded ? [r.excluded] : []), ...(r.conflict ? [r.conflict] : [])],
      warnings: [],
    };
  if (r.excluded) return cut(r.excluded);
  const staff = staffEstimate(c, asOf);
  if ((staff?.value ?? c.organization?.staff ?? r.staff ?? Infinity) < 10)
    return cut("Fewer than 10 employees");
  if (r.weeks && r.weeks > 12) return cut("Deliverable exceeds 12 weeks");
  if (r.judgment !== "unreviewed" && r.reason && !r.service) return cut("No matching service. " + r.reason);
  const issues: string[] = [];
  const warnings: string[] = [];
  if (c.screen?.hit === "campaign") issues.push("Active campaign in the private register");
  if (r.conflict || r.otherCampaign) issues.push(r.conflict || "Another campaign is active");
  if (r.priorHold) issues.push(r.priorHold);
  if (r.pausedPool) issues.push("Outside-Michigan startup pool is parked");
  if (!canonical(c.domain) || !canonical(c.parent)) issues.push("Confirm the company and parent domain");
  if (r.kind !== "company") issues.push("Confirm organization type");
  if (!r.service || !proof(r.evidence, asOf)) issues.push("Source a service match");
  if (!r.weeks || r.projectIdea.length < 15 || !r.measure || !r.stop)
    issues.push("Define a deliverable, measure and stopping point");
  if (!staff) warnings.push(headcountWarning);
  if (
    !r.website ||
    !recent(r.liveOn, asOf, 30) ||
    !domains.some((d) => {
      try {
        const host = canonical(new URL(r.website).hostname);
        return host === d || host.endsWith("." + d);
      } catch {
        return false;
      }
    })
  )
    issues.push("Verify the company website");
  if (!proof(r.activity, asOf) || !withinMonths(r.activity.date, asOf, 12)) warnings.push(activityWarning);
  if (
    !recent(r.ledgerCheckedOn, asOf, checkDays) &&
    !(c.screen?.confirmed && recent(c.screen.date, asOf, checkDays))
  )
    issues.push("Check clients, opt-outs and open conversations");
  if (r.judgment === "unreviewed" || !r.reason) issues.push("Record the fit decision and reason");
  return {
    status: issues.length ? "hold" : "pass",
    reason: issues[0] ?? r.reason,
    issues,
    warnings,
  };
}
// Apollo reports headcount in the first step of a lookup and stops there under
// 10 employees, so a passing company may still have an unconfirmed headcount.
export function lookupReady(g: Gate | undefined) {
  return g?.status === "pass";
}
export type Factor = { label: string; points: number; max: number; reason: string };
export type Result = {
  id: string;
  gate: Gate;
  factors: Factor[];
  score: number;
  alum: boolean;
  verified: boolean;
  tier: Tier;
  rank: number | null;
  reason: string;
};
export function assess(c: Lead, asOf: string, p: Policy): Result {
  const g = gate(c, asOf);
  const result: Result = {
    id: c.id,
    gate: g,
    factors: [],
    score: 0,
    alum: false,
    verified: false,
    tier: g.status === "cut" ? "X" : g.status === "community" ? "Community" : "H",
    rank: null,
    reason: g.reason,
  };
  if (g.status !== "pass") return result;
  const r = c.research,
    w = p.weights;
  const learning = r.depth === "technical" ? w.technical : r.depth === "some" ? w.some : 0;
  const funded = sourcedRaise(r.funding, asOf);
  const size = staffEstimate(c, asOf);
  const n = size?.value ?? 0;
  const reachable = verified(c.contact, domainsOf(c), asOf, p) && c.contact.apolloStaff === size?.value;
  const warm = !!r.warmReference;
  const core = p.core.some((s) => clean(s) === clean(r.sector)),
    adjacent = p.adjacent.some((s) => clean(s) === clean(r.sector));
  result.verified = reachable;
  result.alum = !!c.contact?.alumReference && reachable;
  result.factors = [
    {
      label: "Learning",
      points: learning,
      max: w.technical,
      reason: `${r.depth === "unknown" ? "Depth unconfirmed" : r.depth} · ${p.services[r.service!].name}`,
    },
    {
      label: "Paid potential",
      points: (funded ? w.raised : 0) + (n > 50 ? w.staff : 0),
      max: w.raised + w.staff,
      reason: `${size ? `${size.label ?? n} employees (${size.basis})` : "Headcount unconfirmed"} · ${funded ? "raise on " + funded.date : "no sourced raise in 24 months"}`,
    },
    {
      label: "Reachability",
      points: (reachable ? w.verified : 0) + (warm ? w.warm : 0),
      max: w.verified + w.warm,
      reason: `${reachable ? "Apollo verified · title matches" : "Verified decision-maker needed"} · ${warm ? "introduction documented" : "no warm link recorded"}`,
    },
    {
      label: "Sector",
      points: core ? w.core : adjacent ? w.adjacent : 0,
      max: w.core,
      reason: r.sector || "Sector unconfirmed",
    },
  ];
  result.score = result.factors.reduce((sum, f) => sum + f.points, 0);
  return result;
}
export function rank(leads: Lead[], asOf: string, p: Policy, spotChecked = false): Result[] {
  const reviewRequired = !spotChecked && leads.some((c) => c.research.judgment === "model");
  const inputs = new Map(leads.map((c) => [c.id, c]));
  const scores = leads.map((c) => assess(c, asOf, p));
  const byMerit = (a: Result, b: Result) =>
    b.score - a.score ||
    Number(b.alum) - Number(a.alum) ||
    Number(inputs.get(b.id)!.research.michigan) - Number(inputs.get(a.id)!.research.michigan) ||
    a.id.localeCompare(b.id);
  const passes = scores.filter((r) => r.gate.status === "pass").sort(byMerit);
  if (reviewRequired) {
    for (const r of passes) r.reason = "Ayaan must review 20 random passes and 20 random cuts before tiering";
    return scores;
  }
  for (const r of passes) {
    const c = inputs.get(r.id)!;
    r.tier = !r.verified || r.score < p.threshold ? "C" : "B";
    r.reason = !r.verified
      ? "Needs a verified contact in the right role"
      : r.score < p.threshold
        ? "Below the scoring threshold"
        : "Passed the score and contact checks";
    if (r.tier === "B" && c.choices.override && c.choices.override !== "A" && c.choices.overrideReason) {
      r.tier = c.choices.override;
      r.reason = c.choices.overrideReason;
    }
  }
  const eligible = passes.filter((r) => r.tier === "B");
  const cutoff = eligible[Math.min(eligible.length, p.capacity) - 1]?.score ?? Infinity;
  const priority = (r: Result) => {
    const choice = inputs.get(r.id)!.choices;
    if (choice.override === "B" && choice.overrideReason) return -1;
    if (choice.override === "A" && choice.overrideReason) return 2;
    return r.alum && r.score >= cutoff - p.promotion ? 1 : 0;
  };
  const wave = eligible
    .filter((r) => priority(r) >= 0)
    .sort((a, b) => priority(b) - priority(a) || byMerit(a, b))
    .slice(0, p.capacity);
  for (const r of wave) {
    r.tier = "A";
    r.reason =
      priority(r) === 2
        ? inputs.get(r.id)!.choices.overrideReason
        : r.score < cutoff
          ? "Alum within the promotion window"
          : `Eligible for one of ${p.capacity} Tier A places`;
  }
  let i = 0;
  for (const tier of ["A", "B", "C"]) {
    for (const r of passes
      .filter((row) => row.tier === tier)
      .sort((a, b) => Number(b.alum) - Number(a.alum) || byMerit(a, b)))
      r.rank = ++i;
  }
  return scores;
}

// Reuse the same equivalence rules for bulk loads and manual entries. Keep an
// explicit trail for every absorbed row, including transitive email matches.
export function groupIdentities<
  T extends { id: string; domain: string; parent: string; aliases: string[]; address?: string },
>(items: T[]) {
  const roots = items.map((_, i) => i),
    seen = new Map<string, number>();
  function root(i: number): number {
    while (roots[i] !== i) {
      roots[i] = roots[roots[i]];
      i = roots[i];
    }
    return i;
  }
  const log: { left: string; right: string; by: "email" | "parent" }[] = [];
  items.forEach((row, i) => {
    const keys = domainsOf(row).map((d) => "d:" + family(d));
    if (row.address?.trim()) keys.unshift("e:" + row.address.trim().toLowerCase());
    for (const key of keys) {
      const other = seen.get(key);
      if (other === undefined) {
        seen.set(key, i);
        continue;
      }
      const a = root(i),
        b = root(other);
      if (a === b) continue;
      roots[Math.max(a, b)] = Math.min(a, b);
      log.push({ left: items[other].id, right: row.id, by: key.startsWith("e:") ? "email" : "parent" });
    }
  });
  const groups = new Map<number, T[]>();
  items.forEach((row, i) => {
    const k = root(i);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(row);
  });
  return { groups: [...groups.values()], log };
}

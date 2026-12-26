import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  canonical,
  choicesSchema,
  family,
  initialPolicy,
  researchSchema,
  proof,
  sourcedRaise,
  withinMonths,
  type Lead,
} from "../../../src/lib/outreach/policy.ts";
import { groupIdentities, rank, sponsorPlan } from "../../../src/lib/outreach/targeting.ts";
import { caseSuggestions } from "../../../src/lib/outreach/cases.ts";

process.umask(0o077);
const [input, folder, on] = process.argv.slice(2);
if (!input || !folder || !on)
  throw Error("Usage: node triage.ts private/projection.json private/results YYYY-MM-DD");
const asOf = z.iso.date().parse(on);
if ((resolve(folder) + "/").startsWith(resolve(process.cwd()) + "/")) throw Error("Keep exports outside the website");
const bank = JSON.parse(readFileSync(input, "utf8"));
type Previous = {
  priorCompanyName?: string;
  companyNameSource?: string;
  companyNameQuote?: string;
  decisionOwner?: string;
  comparisonSource?: string;
  comparisonQuote?: string;
  scopeQuestion?: string;
  sectorTerm?: string;
  projectReview?: string;
  next: string;
  queue: string;
  priorMatch: string;
  staffLabel: string;
  roleSource: boolean;
  previousTier: string;
  previousState: string;
  question: string;
  activityStatus: string;
};
type RecordRow = Lead & { provenance: Previous };
const rows: RecordRow[] = bank.rows.map((r: RecordRow) => {
  const result = researchSchema.safeParse(r.research);
  if (!result.success)
    throw Error(r.id + " · " + result.error.issues.map((e) => e.path.join(".") + " " + e.message).join(", "));
  if (!canonical(r.domain) || !canonical(r.parent) || !r.name || r.contact || r.origin !== "engine")
    throw Error("Check source row " + r.id);
  return { ...r, parent: family(r.parent), choices: choicesSchema.parse({}), research: result.data };
});
const { groups, log } = groupIdentities(rows);
function combine(members: RecordRow[]) {
  const parent = members.find((c) => c.domain === c.parent) ?? members[0];
  const aliases = [...new Set(members.flatMap((c) => [c.parent, c.domain]))].filter(
    (d) => d !== parent.domain,
  );
  const records = members.map((c) => c.research);
  const any = (field: "excluded" | "conflict" | "priorHold") =>
    records.map((r) => r[field]).find(Boolean) ?? "";
  return {
    ...parent,
    aliases,
    suppressed: members.some((c) => c.suppressed),
    sources: members.map((c) => c.id),
    research: {
      ...parent.research,
      excluded: any("excluded"),
      client: records.some((r) => r.client),
      openConversation: records.some((r) => r.openConversation),
      conflict: any("conflict"),
      otherCampaign: records.some((r) => r.otherCampaign),
      pausedPool: records.some((r) => r.pausedPool),
      priorHold: any("priorHold") || (members.length > 1 ? "Verify parent and subsidiary restrictions" : ""),
      kind: records.find((r) => r.kind === "nonprofit")?.kind ?? parent.research.kind,
    },
  };
}
const leads = groups.map(combine);
const grades = rank(leads, asOf, initialPolicy);
const results = leads.map((c, i) => {
  const g = grades[i],
    r = c.research,
    t = c.provenance;
  const packet = r.service ? initialPolicy.services[r.service].packet : null;
  const criteria = [
    t.next === "idea",
    t.priorMatch === "matched",
    !!r.service,
    !!r.projectIdea && !!r.measure && !!r.stop,
    !!r.directoryStaff || (!!r.staffSource.url && !!t.staffLabel),
    !!r.activity.url && withinMonths(r.activity.date, asOf, 12),
    t.activityStatus === "Opened",
  ];
  return {
    ...c,
    result: g,
    packet,
    workReady: criteria.filter(Boolean).length,
    suggestion: r.service && packet ? caseSuggestions(packet, r).map((item) => item.id) : [],
  };
});
const order = results
  .filter(
    (c) =>
      c.result.tier === "H" &&
      !c.research.priorHold &&
      !c.research.conflict &&
      !c.research.pausedPool &&
      c.provenance.queue === "Evidence review",
  )
  .sort(
    (a, b) =>
      Number(!!b.research.weeks) - Number(!!a.research.weeks) ||
      Number(!!b.research.directoryStaff) - Number(!!a.research.directoryStaff) ||
      b.workReady - a.workReady ||
      Number(b.provenance.next === "idea") - Number(a.provenance.next === "idea") ||
      Number(b.provenance.roleSource) - Number(a.provenance.roleSource) ||
      b.research.activity.date.localeCompare(a.research.activity.date) ||
      a.id.localeCompare(b.id),
  );
const first = order.slice(0, 150);
function counts(values: string[]) {
  const map = new Map<string, number>();
  for (const v of values) map.set(v, (map.get(v) ?? 0) + 1);
  return Object.fromEntries([...map.entries()].sort((a, b) => b[1] - a[1]));
}
const summary = {
  asOf,
  inputRows: rows.length,
  uniqueParents: leads.length,
  absorbed: log.length,
  groups: groups.filter((g) => g.length > 1).length,
  tiers: counts(grades.map((r) => r.tier)),
  decisions: counts(grades.map((r) => r.gate.status)),
  flaggedCampaigns: leads.filter((c) => !!c.research.conflict).length,
  parkedPool: leads.filter((c) => c.research.pausedPool).length,
  reviewable: order.length,
  selected: first.length,
  selectedByLine: counts(first.map((c) => c.research.service ?? "unknown")),
  missing: counts(first.flatMap((c) => c.result.gate.issues)),
  warnings: counts(first.flatMap((c) => c.result.gate.warnings)),
  verified: grades.filter((g) => g.verified).length,
  confirmedSecond: first.filter((c) => !!(c.provenance as Record<string, unknown>).comparisonVerification)
    .length,
  confirmedFunding: first.filter((c) => sourcedRaise(c.research.funding, asOf)).length,
  independentPages: first.filter((c) => !!(c.provenance as Record<string, unknown>).comparisonQuote).length,
  matched: first.filter((c) => c.provenance.priorMatch === "matched").length,
  dates: first.filter((c) => withinMonths(c.research.activity.date, asOf, 12)).length,
  sourceDigest: bank.auditDigest,
  sizeSources: first.filter((c) => !!c.research.sizeSignal).length,
  thresholdSources: first.filter((c) => !!c.research.sizeSignal?.floor).length,
  observedStaff: first.filter((c) => c.research.directoryStaff).length,
  sites: first.filter((c) => c.research.liveOn).length,
  paired: first.filter((c) => c.research.activity.quote && c.research.activity.date).length,
  proposals: first.filter((c) => c.research.weeks).length,
  digest: createHash("sha256").update(JSON.stringify(results)).digest("hex"),
};
if (
  log.length + leads.length !== rows.length ||
  new Set(leads.flatMap((c) => c.sources)).size !== rows.length ||
  grades.some((g) => g.verified)
)
  throw Error("Audit invariant failed");
mkdirSync(folder, { mode: 0o700, recursive: true });
const save = (file: string, contents: string) =>
  writeFileSync(join(folder, file), contents, { flag: "wx", mode: 0o600 });
save("audit.json", JSON.stringify({ summary, log, results, review: first.map((c) => c.id) }));
save("summary.json", JSON.stringify(summary, null, 2) + "\n");
function cell(text: string | number) {
  const v = String(text).replace(/[\r\n]+/g, " ");
  return '"' + (/^\s*[-+=@\t]/.test(v) ? "'" : "") + v.replaceAll('"', '""') + '"';
}
const headers = [
  "MECG ID",
  "Company",
  "Domain",
  "Parent",
  "Aliases",
  "Tier",
  "Decision",
  "Resolve",
  "Previous queue",
  "Service hypothesis",
  "Staff source",
  "Staff label",
  "Activity date",
  "Activity source",
  "Quote",
  "Quote source",
  "Draft project",
  "Proposed measure",
  "Stop condition",
  "Retention deadline",
  "Supporting page",
  "Supporting passage",
  "Ask about",
  "Possible project owner",
  "Conditional contact search",
  "Sector hypothesis",
  "Basis",
  "Packet hypothesis",
  "Case IDs",
  "Funding date",
  "Funding source",
  "Funding evidence",
  "Staff limitations",
  "Full scope note",
  "Headcount cross-check",
  "Cross-check source",
  "Prior company name",
  "Name change source",
  "Name change passage",
  "Unconfirmed or older funding source",
  "Unconfirmed or older activity source",
  "Activity passage",
  "Warnings",
];
function csv(data: typeof results) {
  return (
    [
      headers,
      ...data.map((c) => {
        const r = c.research;
        const raised = sourcedRaise(r.funding, asOf);
        const active = proof(r.activity, asOf) && withinMonths(r.activity.date, asOf, 12);
        return [
          c.id,
          c.name,
          c.domain,
          c.parent,
          c.aliases.join(" / "),
          c.result.tier,
          c.result.reason,
          c.result.gate.issues.join(" | "),
          c.provenance.queue,
          r.service ? initialPolicy.services[r.service].name : "",
          r.directoryStaff?.url || r.sizeSignal?.url || r.staffSource.url,
          r.directoryStaff?.count ?? r.sizeSignal?.label ?? c.provenance.staffLabel,
          active ? r.activity.date : "",
          active ? r.activity.url : "",
          r.evidence.quote,
          r.evidence.url,
          r.projectIdea,
          r.measure,
          r.stop,
          c.retainUntil,
          c.provenance.comparisonSource ?? "",
          c.provenance.comparisonQuote ?? "",
          c.provenance.scopeQuestion ?? "",
          c.provenance.decisionOwner ?? "",
          c.result.tier === "H" && !r.pausedPool && !r.conflict && r.weeks
            ? sponsorPlan(c, asOf, initialPolicy)
            : "",
          r.sector,
          c.provenance.sectorTerm ?? "",
          c.packet ?? "",
          c.suggestion.join(" / "),
          raised?.date ?? "",
          raised?.url ?? "",
          raised?.quote ?? "",
          r.sizeSignal?.note ?? "",
          c.provenance.projectReview ?? "",
          r.sizeSignal?.comparison?.excerpt ?? "",
          r.sizeSignal?.comparison?.url ?? "",
          c.provenance.priorCompanyName ?? "",
          c.provenance.companyNameSource ?? "",
          c.provenance.companyNameQuote ?? "",
          raised ? "" : r.funding.url,
          active ? "" : r.activity.url,
          active ? r.activity.quote : "",
          c.result.gate.warnings.join(" | "),
        ];
      }),
    ]
      .map((line) => line.map(cell).join(","))
      .join("\r\n") + "\r\n"
  );
}
save("review-150.csv", csv(first));
save("all-companies.csv", csv(results));
save("community.csv", csv(results.filter((c) => c.result.tier === "Community")));
console.log(JSON.stringify(summary, null, 2));

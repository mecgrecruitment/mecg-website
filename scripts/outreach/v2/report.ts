/** Produce a private, company-only, self-contained reading copy. No contact table,
 * local storage, cookies, analytics, remote assets, API client or write path. */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { caseSuggestions } from "../../../src/lib/outreach/cases.ts";
import { choicesSchema, initialPolicy, sourcedRaise } from "../../../src/lib/outreach/policy.ts";
import { rank, sponsorPlan } from "../../../src/lib/outreach/targeting.ts";
import { jsonFile, location } from "./provision.ts";
import { verifyAudit, type VerifiedBatch } from "./intake.ts";

function extract({ companies, review, summary }: VerifiedBatch) {
  const positions = new Map(review.map((id, i) => [id, i + 1]));
  const choices = choicesSchema.parse({});
  const results = rank(
    companies.map((c) => ({ ...c, choices })),
    summary.asOf,
    initialPolicy,
  );
  const rows = companies.map((c, i) => {
    const g = results[i],
      r = c.research,
      p = c.provenance,
      order = positions.get(c.id) ?? 0;
    const item = r.service ? initialPolicy.services[r.service] : null;
    const examples =
      r.service && item
        ? caseSuggestions(r.sector, r.service, item.packet, c.id).map((e) => ({
            client: e.client,
            text: e.text,
            reason: [
              e.sectorMatch ? "Industry" : "",
              e.serviceMatch ? "Service" : "",
              e.included ? "In packet" : "Outside packet · type only",
            ]
              .filter(Boolean)
              .join(" · "),
          }))
        : [];
    const second = p.comparisonSource
      ? {
          url: p.comparisonSource,
          quote: p.comparisonQuote,
          checked: p.comparisonChecked,
          status: p.comparisonVerification,
          context: p.comparisonNote,
          ask: p.scopeQuestion,
        }
      : undefined;
    return {
      id: c.id,
      name: c.name,
      rename: p.companyNameSource
        ? {
            url: p.companyNameSource,
            quote: p.companyNameQuote,
            old: p.priorCompanyName,
            checked: p.companyNameChecked,
          }
        : undefined,
      domain: c.domain,
      parent: c.parent,
      aliases: c.aliases,
      sources: c.sources,
      order,
      tier: g.tier,
      issues: g.gate.issues,
      reason: g.reason,
      parked: r.pausedPool,
      conflict: r.conflict,
      status: p.queue,
      origin: p.source,
      website: r.website,
      checked: r.liveOn,
      retain: c.retainUntil,
      evidence: r.evidence,
      activity: r.activity,
      verification: p.passageChecked,
      prior: p.priorMatch,
      second,
      size: r.sizeSignal ?? undefined,
      yc: r.directoryStaff ?? undefined,
      priorSize: p.staffLabel,
      priorSizeSource: r.staffSource.url,
      needsSize: g.gate.issues.includes("Source at least 10 employees"),
      funding: sourcedRaise(r.funding, summary.asOf),
      fundingBasis: p.fundingBasis,
      service: item?.name,
      sector: r.sector,
      proposal: p.projectReview || r.projectIdea,
      test: r.measure,
      stop: r.stop,
      weeks: r.weeks,
      rationale: p.sectorTerm,
      owner: p.decisionOwner || p.functionalRole,
      contactSearch: order ? sponsorPlan({ ...c, choices }, summary.asOf, initialPolicy) : undefined,
      ask: p.question,
      angle: p.conversationIdea,
      packet: item?.packet,
      examples: order ? examples : undefined,
      manual: p.issues,
      history: p.previousState,
    };
  });
  rows.sort((a, b) => (a.order || Infinity) - (b.order || Infinity) || a.name.localeCompare(b.name, "en"));
  return { date: summary.asOf, total: summary.inputRows, absorbed: summary.absorbed, rows };
}
const asset = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)));
export function privateReport(batch: VerifiedBatch) {
  const data = extract(batch);
  const font = (name: string) =>
    asset("../../../src/app/fonts/" + name + "-latin-variable.woff2").toString("base64");
  const style = asset("report.css")
    .toString("utf8")
    .replace("/*PUBLIC*/", font("public-sans"))
    .replace("/*GROTESK*/", font("schibsted-grotesk"));
  const code = asset("report-screen.js").toString("utf8");
  const scriptHash = createHash("sha256").update(code).digest("base64");
  const packed = JSON.stringify(data, (_key, v) => (v === "" || v === null ? undefined : v)).replaceAll(
    "<",
    "\\u003c",
  );
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; object-src 'none'; connect-src 'none'; form-action 'none'; font-src data:; style-src 'unsafe-inline'; script-src 'sha256-${scriptHash}'">
<title>Company research · MECG · Winter 2027</title>
<style>${style}</style></head>
<body><a class="skip" href="#detail">Skip to company</a>
<header><div><strong>MECG</strong> <span>Consulting · Winter 2027</span></div><span>Private research · Read only</span></header>
<main>
<section class="intro"><div><h1>Company research</h1><p id="summary"></p></div>
<details class="about"><summary>How to review</summary>
<p>Start with the public evidence. Check the employer, activity date, source scope and existing product. Ask whether the proposed test would answer a real question for the suggested team.</p>
<p>The shortlist reflects research coverage. It has no verified contacts or approvals. The project, sector, role and case suggestions are AI-assisted judgments. Review all of them before use.</p>
<p>Make changes in the protected board workspace. This offline file stores no edits. Source links open on request and leave the file.</p></details></section>
<section class="selectors" aria-label="Research filters">
<label>Queue<select id="queue"></select></label>
<label>Search companies<input type="search" id="search" placeholder="Name, domain, project or role" autocomplete="off"></label>
<button type="button" aria-expanded="false" aria-controls="extra-filters" id="toggle-filters">Service and sort</button>
<div id="extra-filters"><label>Proposed service<select id="line"></select></label>
<label>Sort by<select id="sort"><option value="priority">Review order</option><option value="name">Company</option><option value="activity">Latest activity</option></select></label></div>
<button id="reset" type="button">Reset</button></section>
<div class="work">
<section class="list" aria-label="Company results"><div class="count"><strong id="count" aria-live="polite"></strong><button id="prev" aria-label="Previous results">←</button><button id="next" aria-label="Next results">→</button></div><div id="list"></div></section>
<article tabindex="-1" id="detail" aria-label="Company details"></article>
</div><p class="foot">Private W27 working copy · Company sources only · Respect the delete-by date on each record.</p>
<noscript>Open this file in a browser with JavaScript enabled or use the adjacent CSV files.</noscript></main>
<script type="application/json" id="research">${packed}</script><script>${code}</script></body></html>`;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.umask(0o077);
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw Error("Use two private absolute paths for the audit input and HTML output.");
  const batch = verifyAudit(jsonFile(input));
  writeFileSync(location(output), privateReport(batch), { flag: "wx", mode: 0o600 });
  console.log(
    "Research copy · " +
      batch.companies.length +
      " company groups, " +
      batch.review.length +
      " first reviews.",
  );
}

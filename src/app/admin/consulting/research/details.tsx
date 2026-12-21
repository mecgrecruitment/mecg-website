import { ProjectHistory } from "./response-report";
import {
  checkLabels,
  manualCheck,
  repeatResults,
  type PageCheck,
  updateKinds,
  updateDates,
  updateAction,
  flagLabels,
  datedStaffing,
  staffScope,
  type Staffing,
  type BoardScreen,
  gapLabels,
  priorReasons,
  archiveLabels,
  campusLabels,
  formatCount,
  services,
  restricted,
  repairs,
  secondaryLabels,
  sourceCheck,
  type Row,
  type Validation,
} from "./quality";

function BoardCheck({
  item,
  id,
  omitTest,
  dayChecked,
}: {
  item: BoardScreen;
  id: number;
  omitTest: boolean;
  dayChecked: string;
}) {
  const e = item.evidence;
  const link = (url: string | null, label: string) =>
    url ? (
      <a href={url} target="_blank" rel="noreferrer">
        {label} ↗
      </a>
    ) : (
      <>See record {id} in the W27 research file</>
    );
  if (!e)
    return (
      <p className="second-status">
        <strong>Second screen · {item.queue}</strong>
        <small>
          W27 model check · {dayChecked} · Record {id}.{" "}
          {item.previous !== item.next && "The stricter decision applies."}
        </small>
      </p>
    );
  return (
    <section className="cross-check">
      <h3>Who to verify</h3>
      <p>
        {e.role}{" "}
        <small>
          Suggested seniority for an estimated {e.band} staff. Confirm who owns
          the work.
        </small>
      </p>
      <p>
        <strong>
          {e.roleDate
            ? "Role source dated " + e.roleDate
            : e.roleSource
              ? "Undated role reference"
              : "No role reference"}
        </strong>{" "}
        ·{" "}
        {e.channelSource
          ? "A company channel is listed"
          : "No company channel recorded"}
      </p>
      <small>
        Recheck the source and route in W27 record {id}. A channel may reach
        another team. No contact details are included here.
      </small>
      <details>
        <summary>Compare the other research</summary>
        <h3>Staffing estimate</h3>
        <p>
          {e.staff.label} · {e.staff.scope} · {e.staff.publisher}
        </p>
        <small>
          {e.staff.date || "No reporting date"} ·{" "}
          {link(e.staff.url, "Check staffing")}
        </small>
        <h3>Activity to verify</h3>
        <p>
          {e.activity.kind} · {e.activity.date}
        </p>
        <small>
          {e.activity.basis} · {e.activity.access} ·{" "}
          {link(e.activity.url, "Check activity")}
        </small>
        {e.jobs && (
          <>
            <p>
              {formatCount(e.jobs.count)}{" "}
              {e.jobs.count === 1 ? "listing" : "listings"} at the time of the
              check. Example dated {e.jobs.date}.
            </p>
            <small>
              {e.jobs.basis} · {link(e.jobs.url, "Board data")}. Check whether
              the job is still open.
            </small>
          </>
        )}
        {e.funding && (
          <>
            <p>Financing announcement · {e.funding.date}</p>
            <small>
              {link(e.funding.url, "Read the source")}. Funding alone cannot
              establish a project budget.
            </small>
          </>
        )}
        {!omitTest && (
          <>
            <h3>Another question for {e.test.team}</h3>
            <p>{e.test.question}</p>
            <p>{e.test.idea}</p>
            <p>
              <strong>Measure</strong> · {e.test.measure}
            </p>
            <p>
              <strong>When to pass</strong> · {e.test.stop}
            </p>
          </>
        )}
        <small>
          W27 model review · {dayChecked}. Sources may overlap. Check for
          existing work and resolve restrictions before considering this idea.
        </small>
      </details>
    </section>
  );
}

function StaffSearch({ item, asOf }: { item: Staffing; asOf: string }) {
  const dated = datedStaffing(item, asOf);
  return (
    <section className="staffing-review">
      <h3>Staffing check</h3>
      <p>
        <strong>
          {staffScope[item.scope]}
          {item.range && " · " + item.range}
        </strong>
      </p>
      <p>{item.note}</p>
      {item.url && (
        <small>
          <a href={item.url} target="_blank" rel="noreferrer">
            Company source ↗
          </a>{" "}
          {item.published
            ? " · Published " + item.published
            : " · Publication date unconfirmed"}
        </small>
      )}
      <small>
        Model search · {item.checked}.{" "}
        {item.scope === "gap"
          ? "No usable first-party figure surfaced in this search."
          : dated && item.scope === "company"
            ? "Reopen the source and check the organization before recording a decision."
            : "Find a current figure for the relevant organization before recording a fit check."}
      </small>
    </section>
  );
}

function CampusContext({ item }: { item: NonNullable<Validation["campus"]> }) {
  const overlap = item.kind === "project";
  const hint = item.kind === "mention";
  return (
    <details className="campus-context" open={overlap}>
      <summary>U-M · {campusLabels[item.kind]}</summary>
      <p>{item.note}</p>
      {item.launch && (
        <small>
          Listed launch year {item.launch}. Confirm founding date and current
          operations separately.
        </small>
      )}
      <p>
        <strong>Board check</strong> · {item.ask}
      </p>
      <small>
        <a href={item.url} target="_blank" rel="noreferrer">
          {item.digest ? "Company source" : "University source"} ↗
        </a>{" "}
        · Checked {item.checked}
      </small>
      {item.related?.map(({ title, url }) => (
        <small key={url}>
          <a href={url} target="_blank" rel="noreferrer">
            {title} ↗
          </a>
        </small>
      ))}
      <small>
        {hint
          ? "Leave this out of personalization."
          : "No introduction, current relationship or MECG work has been verified."}
      </small>
    </details>
  );
}
function PriorListing({
  listing,
}: {
  listing: NonNullable<Validation["listing"]>;
}) {
  const x = listing.observed;
  return (
    <div className="listing-note">
      <p>
        <a href={listing.url} target="_blank" rel="noreferrer">
          {listing.name} profile ↗
        </a>
        {x ? " · Checked " + x.checked : " · Earlier link, unverified"}
      </p>
      {x && (
        <>
          {listing.name === "YC" ? (
            <p>
              {[x.name, x.status, x.location, x.batch]
                .filter(Boolean)
                .join(" · ")}
            </p>
          ) : (
            <p>
              {x.domainCount
                ? x.domainMatch
                  ? "Domain appears on this record."
                  : "The listed website differs."
                : "No official website found on the record."}
            </p>
          )}
          {x.blurb && <p>Profile description · “{x.blurb}”</p>}
          {x.industry && (
            <small>Industry listed · {x.industry.join(", ")}</small>
          )}
          {x.hq && <small>Headquarters listed · {x.hq.join(", ")}</small>}
          {x.parents && (
            <small>Parent names to check · {x.parents.join(", ")}</small>
          )}
          {x.domainMatch === false && (
            <p className="caution">
              Compare the saved domain with{" "}
              {x.alternatives?.join(", ") || "the listed website"} before using
              either.
            </p>
          )}
          {x.staff && (
            <p
              className={x.sizeDiffers || x.staff < 10 ? "caution" : undefined}
            >
              {countStaff(x.staff)}
              {x.staffYear && " in " + x.staffYear}
              {x.sizeDiffers && ". The earlier count differs."}
            </p>
          )}
          {(x.nameChange || x.redirect) && (
            <p className="caution">
              The profile name or URL changed. Check for a rebrand.
            </p>
          )}
          {x.shared && (
            <p className="caution">
              Another record uses this profile. Look for a common parent.
            </p>
          )}
          {x.parentCount && (
            <p className="caution">
              A parent organization is listed. Reconcile the owner.
            </p>
          )}
          {x.ended && (
            <p className="caution">
              Closure listed in {x.ended}. Check the entity.
            </p>
          )}
          <small>
            {x.cache &&
              "Search copy crawled " + x.cache + " as of " + x.checked + ". "}
            {x.revision && "Wikidata revision " + x.revision + ". "}
            Directory information can lag. Verify current staffing and activity
            with the company.
          </small>
        </>
      )}
    </div>
  );
}
function countStaff(n: number) {
  return formatCount(n) + (n === 1 ? " employee listed" : " employees listed");
}

function AuditFacts({ v }: { v: Validation }) {
  return (
    <div className="audit-facts">
      <p>
        <strong>{checkLabels[v.next]}</strong>
      </p>
      {v.archive && (
        <div className="flag-review archive-review">
          <strong>{archiveLabels[v.archive.focus]}</strong>
          <p>{v.archive.note}</p>
          <small>
            Model judgment from the archived record only. Current activity and
            ownership remain unverified.
          </small>
        </div>
      )}
      {v.repeat && (
        <div className="listing-note repeated-passage">
          <strong>Shared opening words</strong>
          <p>“{v.repeat.words}”</p>
          <small>
            Also found for {v.repeat.peers.join(", ")} after removing
            punctuation and case. Shared wording can come from a template.
            Confirm the operator.
          </small>
        </div>
      )}
      {v.priorReasons && (
        <div className="listing-note earlier-reasons">
          <strong>Previous campaign · retain the restriction</strong>
          {v.priorReasons.map((key) => (
            <p key={key}>{priorReasons[key]}</p>
          ))}
        </div>
      )}
      {v.family && (
        <div className="listing-note related-group">
          <strong>Compare records · {v.family.label}</strong>
          <p>{v.family.note}</p>
          <small>
            Model comparison. Keep separate records until the relationship is
            verified.
          </small>
          <details>
            <summary>
              {v.family.members.length} records and supporting sources
            </summary>
            <ul>
              {v.family.members.map((m) => (
                <li key={m.id}>
                  #{m.id} · {m.domain}
                  {m.restricted && " · Restricted"}
                </li>
              ))}
            </ul>
            {v.family.sources.map((src) => (
              <small key={src.url}>
                <a href={src.url} target="_blank" rel="noreferrer">
                  {src.title} ↗
                </a>{" "}
                · Checked {src.checked}
              </small>
            ))}
          </details>
        </div>
      )}
      {v.gap && (
        <div className="flag-review gap-review">
          <strong>{gapLabels[v.gap.focus]}</strong>
          <p>{v.gap.note}</p>
          <small>
            Model judgment from a public profile. No usable company page was
            captured.
          </small>
        </div>
      )}
      {v.secondary && (
        <div className="flag-review secondary-check">
          <small>
            Model check · {secondaryLabels[v.secondary.kind]} viewed{" "}
            {v.secondary.checked}
          </small>
          {v.secondary.lane === "community" && (
            <p>
              <strong>Community review only · off the paid list</strong>
            </p>
          )}
          <p>{v.secondary.note}</p>
          {v.secondary.peer && (
            <p>
              <strong>Review together</strong> · {v.secondary.peer}
            </p>
          )}
          <Source url={v.secondary.url} />
        </div>
      )}
      {v.flag && (
        <div className="flag-review">
          <small>Model check · {flagLabels[v.flag.kind]}</small>
          <p>{v.flag.note}</p>
          <small>Company page checked {v.flag.checked}</small>
          {v.flag.kind === "stop" ? (
            <small>
              Verify the operator independently before following an old link.
            </small>
          ) : (
            <Source url={v.flag.url} />
          )}
        </div>
      )}
      {v.parent && <p>Recorded parent · {v.parent}. Reconcile ownership.</p>}
      {v.similar && (
        <p>
          Similar names · {v.similar.join(", ")}. Check the legal entities
          before merging anything.
        </p>
      )}
      {v.sharedPage && (
        <p>Another domain returned identical text. Resolve the relationship.</p>
      )}
      {v.category && (
        <p>
          Check the industry exclusion. The name alone cannot establish the
          company’s business.
        </p>
      )}
      {v.restricted && (
        <p>
          Prior activity or a restriction is recorded. Reconcile it with the
          board.
        </p>
      )}
      {v.parked && <p>The page may be parked. Verify domain ownership.</p>}
      {!v.nameMatch && !!v.readable && (
        <p>
          The automatic name check was inconclusive. Check aliases or a rebrand.
        </p>
      )}
      {v.repair && v.next !== "hold" && v.next !== "excluded" && (
        <p>{repairs[v.repair][1]}</p>
      )}
      {!v.readable && !v.repair && (
        <p>
          No readable page in this snapshot. See evidence history for skipped or
          failed checks.
        </p>
      )}
      {v.staff && v.staff < 10 && (
        <p className="caution">
          The previous headcount was below 10. Verify current staff before
          assessing fit.
        </p>
      )}
      <small>
        {v.origin} · {v.asOf || "Date unknown"} ·{" "}
        {v.staff
          ? formatCount(v.staff) + " staff reported"
          : "No earlier staff count"}
        {v.industry && " · " + v.industry}
        {v.michigan && " · Michigan lead, unverified"}
      </small>
      {v.staffEvidence && (
        <div className="listing-note staff-evidence">
          <p className={v.staffEvidence.check ? "caution" : undefined}>
            <strong>Reported staff · {v.staffEvidence.range}</strong>
          </p>
          <p>{v.staffEvidence.scope}</p>
          <small>
            <a href={v.staffEvidence.url} target="_blank" rel="noreferrer">
              {secondaryLabels[v.staffEvidence.kind]} ↗
            </a>{" "}
            · Viewed {v.staffEvidence.checked}. Headcount unconfirmed.
          </small>
        </div>
      )}
      {v.listing && <PriorListing listing={v.listing} />}
      {v.jobCount !== undefined && (
        <small>
          {formatCount(v.jobCount)} roles listed on {v.jobDate}. This is a
          historical count.
        </small>
      )}
    </div>
  );
}
function Source({ url }: { url: string }) {
  return url.startsWith("https://") ? (
    <a href={url} rel="noreferrer" target="_blank">
      {url}
    </a>
  ) : (
    <span>URL withheld</span>
  );
}
function markedPage(url: string, phrase: string) {
  return url + "#:~:text=" + encodeURIComponent(phrase).replaceAll("-", "%2D");
}

function PageWarning({ check, name }: { check?: PageCheck; name: string }) {
  if (!check || !manualCheck(check)) return null;
  return (
    <p className="caution">
      {name} · {repeatResults[check.result]}. Check the original manually before
      relying on it. Leave this unresolved if the page is inaccessible.
    </p>
  );
}

export function Details({
  r,
  asOf,
  startReview,
}: {
  r: Row;
  asOf: string;
  startReview?: (r: Row) => void;
}) {
  const evidence = sourceCheck(r, asOf);
  const blocked = restricted(r);
  const hideLinks =
    !!r.validation?.archive ||
    !!r.validation?.parked ||
    r.validation?.flag?.kind === "stop" ||
    r.validation?.gap?.focus === "hold";
  const update = !blocked && !hideLinks && r.validation?.refreshLead;
  const publication = r.validation?.publication;
  const prior = publication?.previous;
  const project = !blocked ? r.validation?.project : undefined;
  const lead = !blocked && r.validation?.next === "idea" && evidence.dated;
  const discussion = lead && r.validation?.discussion;
  const comparison = !blocked ? r.validation?.comparison : undefined;
  const rework = comparison?.result === "overlap";
  const repeated = !blocked ? r.validation?.repeatCheck : undefined;
  const article = repeated?.primary?.article;
  const excerpt = r.quote && (
    <blockquote>
      <small>
        {r.url
          ? r.reviewed
            ? "Reviewed excerpt"
            : "Page excerpt · check context"
          : "November profile · historical only"}
      </small>
      “{r.quote}”{r.url && !hideLinks && <Source url={r.url} />}
    </blockquote>
  );

  return (
    <section className="file">
      <small>
        {r.domain} · #{r.id} · {r.segment} · Legacy tier {r.tier}
      </small>
      <h2>{r.name}</h2>
      <p className={blocked ? "caution" : "flag"}>
        {blocked
          ? r.state === "Excluded"
            ? "Excluded"
            : "On hold"
          : r.sourceKind || r.state}{" "}
        ·{" "}
        {r.reviewed
          ? "Astra model review"
          : r.screened
            ? "Model screen · outside shortlist"
            : r.validation?.flag
              ? "Model check on a flagged record"
              : r.validation?.gap
                ? "Model check on a public profile"
                : r.validation?.secondary
                  ? "Model check on another source"
                  : r.validation?.archive
                    ? "Model review of the archive"
                    : "Automated check"}
      </p>
      {r.service && <p>{services[r.service]}</p>}
      <PageWarning check={repeated?.primary} name="Cited source" />
      {article && (
        <p>
          The headline left the original listing.{" "}
          <a
            href={markedPage(article, r.quote)}
            target="_blank"
            rel="noreferrer"
          >
            Read the dated article ↗
          </a>
        </p>
      )}
      {r.validation && startReview && (
        <button className="jump-record" onClick={() => startReview(r)}>
          Review this company
        </button>
      )}
      {r.validation?.board && (
        <BoardCheck
          item={r.validation.board}
          id={r.id}
          dayChecked={r.validation.asOf}
          omitTest={
            rework ||
            r.validation.board.evidence?.test.question ===
              (comparison?.ask ?? r.question)
          }
        />
      )}
      {!blocked && r.state === "Opportunity" && !evidence.dated && (
        <p className="caution">
          {project?.warning === "date"
            ? "The source dates disagree. Resolve the publication date before using this idea."
            : "Recheck this idea. The source or its date no longer meets the freshness rules."}
        </p>
      )}
      {!blocked && r.state === "Background" && (
        <p className="caution">
          Background only. Find a dated original source before treating this as
          a current priority.
        </p>
      )}
      {r.validation && !lead && <AuditFacts v={r.validation} />}
      {update && (
        <section className="scope-check refresh-note">
          <h3>Possible update · {updateKinds[update.kind]}</h3>
          <PageWarning check={repeated?.suggestion} name="Possible update" />
          <small>
            {updateDates[update.basis]} {update.date} · Model check on{" "}
            {update.checked}
          </small>
          <p>{update.fact}</p>
          <small>
            <a
              href={markedPage(update.url, update.locate)}
              target="_blank"
              rel="noreferrer"
            >
              Open new source ↗
            </a>{" "}
            · Find “<span className="find-passage">{update.locate}</span>” on
            the page.
          </small>
          <p>
            <strong>{updateAction(r, asOf)}</strong>
          </p>
          <p>{update.ask}</p>
          <small>
            This lead leaves the original dates and restrictions in place.
          </small>
        </section>
      )}
      {r.fact && (
        <>
          <h3>Company context</h3>
          <p>{r.fact}</p>
          <small>
            {r.date
              ? (project?.warning ? "Index date " : "Source date ") + r.date
              : "Publication date unconfirmed"}
            {evidence.checked && " · Checked " + evidence.checked}
            {evidence.recheck && " · Recheck by " + evidence.recheck}
            {evidence.outsideNewsWindow &&
              " · Outside 90 days on " + evidence.outsideNewsWindow}
            {publication && (
              <>
                {" "}
                ·{" "}
                <a href={publication.url} target="_blank" rel="noreferrer">
                  Company source ↗
                </a>
              </>
            )}
          </small>
        </>
      )}
      {project?.note && (
        <div className="project-context">
          <p>{project.note}</p>
          <small>
            <a href={project.url} target="_blank" rel="noreferrer">
              {secondaryLabels[project.kind]} ↗
            </a>{" "}
            · Model check on {project.checked}
          </small>
        </div>
      )}
      {comparison && (
        <section className="scope-check">
          <h3 className={rework ? "caution" : undefined}>
            {rework
              ? "Set aside · possible duplication"
              : "What the company describes"}
          </h3>
          <PageWarning check={repeated?.comparison} name="Second page" />
          <p>{comparison.note}</p>
          <small>
            <a
              href={markedPage(comparison.url, comparison.locate)}
              target="_blank"
              rel="noreferrer"
            >
              Second company page ↗
            </a>{" "}
            · Model check on {comparison.checked}. Find “
            <span className="find-passage">{comparison.locate}</span>” on the
            page.
          </small>
          {rework && (
            <p>
              Keep this idea out of the first group until the board finds a
              distinct need.
            </p>
          )}
        </section>
      )}
      {!lead && excerpt}
      {discussion && (
        <section className="discussion-note">
          <h3>Role to check · {discussion.role}</h3>
          <p>{discussion.angle}</p>
          <small>Suggested angle. The role and need are unconfirmed.</small>
        </section>
      )}
      {!blocked && r.validation?.campus && (
        <CampusContext item={r.validation.campus} key={r.id} />
      )}
      {!blocked && r.question && (
        <>
          <h3>
            {rework
              ? "What would justify revisiting it?"
              : comparison?.result === "narrow"
                ? "A narrower question"
                : r.reviewed
                  ? "Question to explore"
                  : "Suggested research question"}
          </h3>
          <p>{comparison?.ask ?? r.question}</p>
          {!discussion && (
            <small>
              {r.reviewed
                ? "Model suggestion based on the cited source. Confirm the premise."
                : r.screened
                  ? "Model suggestion from a saved excerpt. Confirm who said it and look for a dated source."
                  : "Suggested from a phrase on the page. Check who said it and whether it applies."}
            </small>
          )}
        </>
      )}
      {!blocked && r.idea && (
        <>
          <h3>
            {rework ? "Earlier proposal" : "Possible project"}
            {!discussion && " · " + r.team}
          </h3>
          <p>{r.idea}</p>
          {project && (
            <dl className="project-test">
              <dt>How to test it</dt>
              <dd>{project.measure}</dd>
              <dt>When to drop this idea</dt>
              <dd>{project.stop}</dd>
              <dd>
                <small>
                  Proposed test · No result measured.
                  {project.basis === "passage" &&
                    " Based on the saved source alone."}
                </small>
              </dd>
            </dl>
          )}
        </>
      )}
      {(!r.validation || r.reviewed || r.screened || blocked) && (
        <>
          <h3>{blocked ? "Why outreach is blocked" : "What to check"}</h3>
          <p>{r.reason}</p>
        </>
      )}
      {!blocked && r.validation?.staffing && (
        <StaffSearch item={r.validation.staffing} asOf={asOf} />
      )}
      {lead && excerpt}
      {r.validation && lead && <AuditFacts v={r.validation} />}
      {!blocked && r.validation?.programs?.length ? (
        <details className="programs">
          <summary>
            Possible introductions to check · {r.validation.programs.length}
          </summary>
          <p>
            November listings, unverified. Check the original listing and ask
            the board who knows the company. No introduction has been verified.
          </p>
          {r.validation.programs.map(({ label, url }) => (
            <a key={url + label} href={url} target="_blank" rel="noreferrer">
              {label}
            </a>
          ))}
        </details>
      ) : null}
      {lead && <ProjectHistory key={r.id} row={r} />}
      {!blocked && r.packet && evidence.dated && (
        <div className="packet-match">
          <h3>Suggested packet</h3>
          <p>
            {r.packet === "software"
              ? "Software & Engineering"
              : "Strategy & Supply Chain"}
          </p>
          {r.example ? (
            <>
              <p>
                <strong>{r.example.title}</strong>
              </p>
              <p>{r.example.reason}</p>
              <small>
                Model suggestion from the Winter 2027 brief. Verify the packet,
                wording and permission to cite this case.
              </small>
            </>
          ) : (
            <small>
              No close case selected. Review the fit before mentioning another
              client.
            </small>
          )}
        </div>
      )}
      {!blocked && (
        <p className="research-limit">
          Contact, headcount, client history and permission are unverified.
        </p>
      )}
      {r.issues.map((s) => (
        <small key={s}>{s}</small>
      ))}
      {!blocked && r.related && (
        <>
          <h3>Related lead · {r.related.domain}</h3>
          <p>
            {r.related.fact} {r.related.caution}
          </p>
          <p>Possible project · {r.related.project}</p>
          <Source url={r.related.url} />
        </>
      )}
      {!blocked && (r.trigger || r.oldIdea) && (
        <details>
          <summary>Historical research · unverified</summary>
          <p>{r.trigger}</p>
          <p>{r.oldIdea}</p>
        </details>
      )}
      <details>
        <summary>
          Evidence history · {r.audit.length + Number(!!publication)} URL checks
        </summary>
        {prior && publication && (
          <div className="source evidence-update">
            <strong>Additional company page · {publication.checked}</strong>
            <Source url={publication.url} />
            <h3>Previous finding · {prior.state}</h3>
            {prior.repair && <p>{repairs[prior.repair][0]}</p>}
            {prior.fact && <p>{prior.fact}</p>}
            {prior.quote && <blockquote>“{prior.quote}”</blockquote>}
            {prior.url && <Source url={prior.url} />}
            <p>{prior.reason}</p>
            {prior.issues.map((s) => (
              <small key={s}>{s}</small>
            ))}
            <small>The checks below refer to the original pages.</small>
          </div>
        )}
        <p>
          {r.total
            ? r.matched +
              " of " +
              r.total +
              " passages matched the saved profile. " +
              (r.audit.length
                ? r.live + " reproduced on refreshed pages."
                : "No fresh comparison.")
            : "No legacy passages to compare."}
        </p>
        {r.audit.map((a, i) => (
          <div className="source" key={i}>
            <small>
              {a.checked} · {a.issue || "Page retrieved"}
            </small>
            {hideLinks ? (
              <small>Link withheld pending ownership review.</small>
            ) : (
              <Source url={a.url} />
            )}
          </div>
        ))}
        {!r.audit.length &&
          r.links.map((u) => (
            <div key={u} className="source">
              <small>Saved link · not rechecked</small>
              {hideLinks ? (
                <small>Link withheld pending review.</small>
              ) : (
                <Source url={u} />
              )}
            </div>
          ))}
      </details>
    </section>
  );
}

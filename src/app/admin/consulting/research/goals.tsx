import {
  formatCount as count,
  newsPlan,
  queueNames,
  checkLabels,
  repairs,
  researchGoals,
  type Queue,
  type Queues,
} from "./quality";

import {
  batchSize,
  type ReviewLog,
  type ReviewTarget,
  type reviewSets,
} from "./review";

const groups = [
  {
    title: "Compare the two research files",
    note: "The second model review shares some of the original sources. A record must pass both screens to enter the first group. Reopen the evidence where they differ.",
    keys: [
      "crossChecked",
      "extraChecks",
      "additionalHolds",
      "headcountHolds",
      "hiring",
      "financing",
    ],
  },
  {
    title: "Check who could own the work",
    note: "Within the first group, look for evidence of a role and a separate company channel. A published route may lead to another team. Some companies lack both references.",
    keys: ["datedRoles", "sourced", "roleGaps", "routeGaps"],
  },
  {
    title: "Review possible updates",
    note: "Compare each page with the earlier project. Check the publication date and whether a planned rollout actually happened. These leads are outside the goal counts.",
    keys: ["updates", "rolling"],
  },
  {
    title: "Check identities and related companies",
    note: "Look for an old name, a parent company or a different website. Similar wording can come from a shared website template.",
    keys: [
      "families",
      "pairs",
      "namesakes",
      "repeated",
      "mismatches",
      "identityWarnings",
    ],
  },
  {
    title: "Compare proposed work with what exists",
    note: "A model compared each proposal with a second page from the company. Find the highlighted phrase and read the surrounding text. Set the idea aside if the company already offers it.",
    keys: ["rework", "tighten", "compared"],
  },
  {
    title: "Check U-M history",
    note: "Read the project brief before proposing similar work. A past program, team biography or supplier listing cannot establish a personal introduction.",
    keys: ["overlap", "campusIdeas", "campus", "incidental"],
  },
  {
    title: "Check team size and hiring",
    note: "Headcounts may cover a different year, region or parent company. Check records that fall on opposite sides of the 10-person threshold first.",
    keys: [
      "workforceDated",
      "workforce",
      "workforceMissing",
      "threshold",
      "staffChanges",
      "staffSources",
      "staffChecks",
      "staffHints",
    ],
  },
  {
    title: "Check sources and activity",
    note: "Directory profiles help recover a missing page. Confirm any current activity on an original publication.",
    keys: ["manualPages", "linkedRepairs", "secondary", "gaps", "warnings"],
  },
  {
    title: "Review restrictions",
    note: "Keep every hold and exclusion in place. Archive notes explain earlier evidence and gaps. They do not establish current activity.",
    keys: [
      "diverted",
      "community",
      "listingHolds",
      "stopped",
      "gapHolds",
      "historical",
      "archived",
      "oldIdentities",
      "sensitive",
    ],
  },
] as const;

export function Goals({
  startReview,
  log,
  checks,
  queues,
  date,
  asOf,
  open,
}: {
  log: ReviewLog;
  startReview: (target: ReviewTarget) => void;
  checks: ReturnType<typeof reviewSets>;
  queues: Queues;
  date: string;
  asOf: string;
  open: (queue: Queue) => void;
}) {
  const rows = checks[0].rows;
  const plan = newsPlan(queues, asOf);
  const readable = rows.filter((r) => r.validation.readable > 0).length;
  const checked = rows.filter(
    (r) =>
      r.validation.readable && (r.reviewed || r.screened || r.validation.flag),
  ).length;
  const openRecords = rows.filter(
    (r) => !["hold", "excluded"].includes(r.validation.next),
  );
  const reviewedTotal = rows.filter(
    (r) =>
      r.reviewed ||
      r.screened ||
      r.validation.flag ||
      r.validation.secondary ||
      r.validation.gap ||
      r.validation.archive,
  ).length;
  const unavailable = rows.filter((r) => r.state === "Unavailable").length;
  const logged = queues.shortlist.filter((r) => log.has(r.id)).length;
  const first = queues.priority.length
    ? "priority"
    : queues.recent.length
      ? "recent"
      : queues.refresh.length
        ? "refresh"
        : queues.next.length
          ? "next"
          : queues.background.length
            ? "background"
            : "missing";
  return (
    <div className="research-report">
      <section className="research-lead">
        <div>
          <h2>
            {first === "recent" || first === "priority"
              ? "Start with recent company news"
              : first === "refresh"
                ? "Recheck the original sources"
                : "Find the next company to review"}
          </h2>
          <p>
            {first === "recent" || first === "priority"
              ? "Check the announcement, who owns the work and what a student team could deliver in 12 weeks."
              : first === "refresh"
                ? "A saved project idea needs a current source before the board can use it."
                : "Look for a dated company source and one question worth asking."}
          </p>
          {queues.verifyFirst.length > 0 && (
            <button
              className="priority-warning"
              onClick={() => open("verifyFirst")}
            >
              Check identity, team size or sources for{" "}
              {count(queues.verifyFirst.length)} other companies
            </button>
          )}
        </div>
        <button
          className="research-primary"
          onClick={() => open(first)}
          disabled={!queues[first].length}
        >
          Review {count(queues[first].length)} companies
        </button>
      </section>
      {queues.datedRoles.length > 0 && (
        <section className="research-work">
          <h2>Who could own the work?</h2>
          <p>
            Of the {count(queues.priority.length)} recent ideas,{" "}
            {count(queues.sourced.length)} have a role reference and a separate
            company channel. The role source has a date for{" "}
            {count(queues.datedRoles.length)}. Confirm authority and whether the
            channel reaches the right team.
          </p>
          <div>
            <button onClick={() => open("datedRoles")}>
              Check dated references{" "}
              <strong>{count(queues.datedRoles.length)}</strong>
            </button>
            <button onClick={() => open("sourced")}>
              Review all with both{" "}
              <strong>{count(queues.sourced.length)}</strong>
            </button>
          </div>
        </section>
      )}
      <section>
        <h2>Proposed 30-day goals</h2>
        <p>
          Measured across the {count(queues.shortlist.length)} companies on the
          November shortlist. The groups overlap. Open a row to see the
          evidence.
        </p>
        <div className="research-goal-head" aria-hidden="true">
          <span>Research quality</span>
          <span>Current</span>
          <span>Goal</span>
        </div>
        {researchGoals.map(({ queue, target, detail }) => {
          const actual = queues[queue].length;
          const below = queue === "missing";
          return (
            <button
              key={queue}
              className="research-goal"
              onClick={() => open(queue)}
            >
              <span>
                <strong>{queueNames[queue]}</strong>
                <small>{detail}</small>
              </span>
              <span>
                <small>Current</small>
                {count(actual)}
              </span>
              <span>
                <small>Goal</small>
                {below ? "≤" : "≥"}
                {count(target)}
              </span>
            </button>
          );
        })}
        {rows.length > 0 && (
          <button
            className="research-goal"
            onClick={() => startReview("shortlist")}
          >
            <span>
              <strong>Board decisions in this session</strong>
              <small>
                Includes loaded reviews. Save your file to keep progress.
              </small>
            </span>
            <span>
              <small>Current</small>
              {count(logged)}
            </span>
            <span>
              <small>Goal</small>≥400
            </span>
          </button>
        )}
        <small>
          Snapshot from {date}. Source ages checked on {asOf} UTC. Counts
          reflect model reviews and text matches. The board still needs to
          confirm fit.
        </small>
        {plan.leaving > 0 && (
          <div className="research-calendar">
            <p>
              By {plan.through}, {count(plan.leaving)} of{" "}
              {count(queues.recent.length)} announcements will be older than 90
              days.{" "}
              {plan.needed > 0 && (
                <>
                  Even if the remaining sources stay current, we need newer
                  announcements from at least {count(plan.needed)}{" "}
                  {plan.needed === 1 ? "company" : "companies"} to reach{" "}
                  {count(plan.target)}.
                </>
              )}
            </p>
            <button
              className="priority-warning"
              onClick={() => open("rolling")}
            >
              See which announcements age out first
            </button>
          </div>
        )}
      </section>
      <section className="research-work">
        <h2>Where to look next</h2>
        <p>
          Check the project question against the source, compare earlier student
          work and confirm who owns the decision.
        </p>
        <div>
          {(
            [
              "discussions",
              "rework",
              "expiring",
              "updated",
              "recovered",
              "projects",
              "recheckProjects",
              "overlap",
              "connections",
              "examples",
              "background",
              "staff",
              "publications",
              "held",
              "next",
              "refresh",
            ] as const
          )
            .filter((key) => queues[key].length > 0)
            .map((key) => (
              <button
                key={key}
                disabled={!queues[key].length}
                onClick={() => open(key)}
              >
                {queueNames[key]} <strong>{count(queues[key].length)}</strong>
              </button>
            ))}
        </div>
      </section>
      {rows.length > 0 && (
        <section className="research-work">
          <h2>Review the full directory</h2>
          <p>
            {count(reviewedTotal)} of {count(rows.length)} records have an
            individual model note. {count(queues.archived.length)} cover
            archived restrictions only. The board has logged {count(log.size)}{" "}
            decisions in this session.
          </p>
          <p>
            Start with {count(openRecords.length)} open records. Keep the other{" "}
            {count(rows.length - openRecords.length)} on hold or excluded. For a
            full audit, split the directory into{" "}
            {count(Math.ceil(rows.length / batchSize))} batches of up to{" "}
            {batchSize}.
          </p>
          <div>
            {checks
              .filter((s) => s.key === "all" || s.key === "sample")
              .map(({ key, label, rows }) => (
                <button
                  key={key}
                  disabled={!rows.length}
                  onClick={() => startReview(key)}
                >
                  {label} <strong>{count(rows.length)}</strong>
                </button>
              ))}
          </div>
          <p>
            {count(readable)} records have readable company evidence. A model
            checked a passage or warning on {count(checked)} of them.{" "}
            {count(queues.listings.length)} have public profile checks. A
            profile alone cannot establish eligibility.
          </p>
          {groups.map(({ title, note, keys }) => {
            const present = keys.filter((key) => queues[key].length);
            return (
              present.length > 0 && (
                <details key={title} className="check-group">
                  <summary>{title}</summary>
                  <p>{note}</p>
                  <div>
                    {present.map((key) => (
                      <button key={key} onClick={() => open(key)}>
                        {queueNames[key]}{" "}
                        <strong>{count(queues[key].length)}</strong>
                      </button>
                    ))}
                  </div>
                </details>
              )
            );
          })}
          {queues.outside.length > 0 && (
            <details className="check-group">
              <summary>Beyond the November shortlist</summary>
              <p>
                A model screened saved text for {count(queues.outside.length)}{" "}
                more companies. Each promising question still needs a dated
                source and a fit check. These companies stay outside the
                shortlist goals.
              </p>
              <div>
                {(
                  [
                    "outsideIdeas",
                    "outsideEvidence",
                    "outsideHeld",
                    "outside",
                  ] as const
                ).map((key) => (
                  <button
                    key={key}
                    disabled={!queues[key].length}
                    onClick={() => open(key)}
                  >
                    {queueNames[key]}{" "}
                    <strong>{count(queues[key].length)}</strong>
                  </button>
                ))}
              </div>
            </details>
          )}
          <details>
            <summary>Choose a first step</summary>
            <p>
              {count(unavailable)} companies are marked unavailable. Some need
              an identity check first. Other concerns stay on the company
              record.
            </p>
            <div>
              {checks
                .filter((s) => Object.hasOwn(checkLabels, s.key))
                .map(({ key, label, rows }) => (
                  <button
                    key={key}
                    disabled={!rows.length}
                    onClick={() => startReview(key)}
                  >
                    {label} <strong>{count(rows.length)}</strong>
                  </button>
                ))}
            </div>
          </details>
          {checks.some((s) => s.key === "missing" && s.rows.length > 0) && (
            <details>
              <summary>
                Repair {count(queues.pendingRepairs.length)} shortlist sources
              </summary>
              <p>
                Of {count(queues.missing.length)} missing company pages,{" "}
                {count(queues.linkedRepairs.length)} have a second source to
                investigate. We’ve set aside{" "}
                {count(queues.missing.length - queues.pendingRepairs.length)}{" "}
                records with new holds. Confirm ownership and find an original
                publication before proceeding.
              </p>
              <div>
                {checks
                  .filter((s) => Object.hasOwn(repairs, s.key) && s.rows.length)
                  .map(({ key, label, rows }) => (
                    <button key={key} onClick={() => startReview(key)}>
                      {label} <strong>{count(rows.length)}</strong>
                    </button>
                  ))}
              </div>
            </details>
          )}
        </section>
      )}
      <section>
        <h2>Before any outreach</h2>
        <p>
          Proposed standard · 100% of selected companies need all four checks.
          Recording a source decision does not complete these checks.
        </p>
        <ol>
          <li>
            Confirm the original publication, the legal entity, at least 10
            staff and activity within a year.
          </li>
          <li>
            Identify one service, a 12-week deliverable and a question the
            evidence leaves open.
          </li>
          <li>
            Check the parent, past clients, open conversations, exclusions,
            previous contacts and opt-outs. Hold any unknowns.
          </li>
          <li>
            Verify the decision maker, work address, introduction route and one
            owner per parent. Obtain separate review and approval.
          </li>
        </ol>
        <p>
          Before tiering, use the independent spot check in Review to have a
          second person assess 20 proposed fits and 20 cuts. The source quality
          sample is separate.
        </p>
      </section>
    </div>
  );
}

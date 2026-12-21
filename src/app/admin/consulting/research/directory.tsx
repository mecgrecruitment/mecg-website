"use client";
import { useState, useEffect } from "react";
export type Row = {
  id: number;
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
  issues: string[];
  reviewed: boolean;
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
type Data = {
  date: string;
  rows: Row[];
  stats: {
    usable: number;
    pages: number;
    historical_matches: number;
    legacy: number;
    web_matches: number;
  };
};
const labels = [
  "All companies",
  "Old A/B shortlist",
  "Dated ideas",
  "Background",
  "Needs review",
  "Holds & exclusions",
];
const number = (v: number) => v.toLocaleString("en-US");
function scope(r: Row, i: number) {
  return [
    true,
    r.short,
    r.state === "Opportunity",
    r.state === "Background",
    ["Source found", "Archive only", "No evidence", "Unavailable"].includes(
      r.state,
    ),
    ["Hold", "Excluded"].includes(r.state),
  ][i];
}
function Source({ url }: { url: string }) {
  return url.startsWith("https://") ? (
    <a href={url} rel="noreferrer" target="_blank">
      {url} ↗
    </a>
  ) : (
    <span>URL withheld</span>
  );
}
function Details({ r }: { r: Row }) {
  return (
    <section className="file">
      <small>
        {r.domain} · {r.segment} · Legacy tier {r.tier}
      </small>
      <h2>{r.name}</h2>
      <p className="flag">
        {r.state} · {r.reviewed ? "Astra review" : "Automated check"}
      </p>
      {r.fact && (
        <>
          <h3>Company context {r.date && " · " + r.date}</h3>
          <p>{r.fact}</p>
        </>
      )}
      {r.quote && (
        <blockquote>
          <small>
            {r.url
              ? r.reviewed
                ? "Reviewed excerpt"
                : "Page excerpt · check context"
              : "November profile · historical only"}
          </small>
          “{r.quote}”{r.url && <Source url={r.url} />}
        </blockquote>
      )}
      {r.idea && (
        <>
          <h3>Project hypothesis · {r.team}</h3>
          <p>{r.idea}</p>
        </>
      )}
      {r.question && (
        <>
          <h3>Research question · {r.service}</h3>
          <p>{r.question}</p>
          <small>Selected by keyword. Confirm relevance before using it.</small>
        </>
      )}
      <h3>What to check</h3>
      <p>{r.reason}</p>
      {r.issues.map((s) => (
        <small key={s}>{s}</small>
      ))}
      {r.related && (
        <>
          <h3>Related lead · {r.related.domain}</h3>
          <p>
            {r.related.fact} {r.related.caution}
          </p>
          <p>Possible project · {r.related.project}</p>
          <Source url={r.related.url} />
        </>
      )}
      {(r.trigger || r.oldIdea) && (
        <details>
          <summary>Historical research · unverified</summary>
          <p>{r.trigger}</p>
          <p>{r.oldIdea}</p>
        </details>
      )}
      <h3>Evidence history</h3>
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
          <Source url={a.url} />
        </div>
      ))}
      {!r.audit.length &&
        r.links.map((u) => (
          <div key={u} className="source">
            <small>Saved link · not rechecked</small>
            <Source url={u} />
          </div>
        ))}
    </section>
  );
}
export default function Directory({ encoded }: { encoded: string }) {
  const [data, load] = useState<Data>(),
    [error, fail] = useState(false);
  useEffect(() => {
    let active = true;
    async function read() {
      const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
      const result = await new Response(
        new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).json();
      if (active) load(result);
    }
    read().catch(() => {
      if (active) fail(true);
    });
    return () => {
      active = false;
    };
  }, [encoded]);
  const [q, search] = useState(""),
    [group, setGroup] = useState(0),
    [state, filter] = useState(""),
    [id, pick] = useState<number>(),
    [page, go] = useState(0);
  if (!data)
    return (
      <p role="status">
        {error
          ? "Unable to open this snapshot. Try a current browser."
          : "Opening research…"}
      </p>
    );
  const { rows, stats } = data;
  const list = rows.filter(
    (r) =>
      scope(r, group) &&
      (!state || r.state === state) &&
      [
        r.name,
        r.domain,
        r.segment,
        r.idea,
        r.fact,
        r.question,
        r.service,
        r.quote,
        r.team,
        r.related?.domain,
        r.trigger,
        r.reason,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase().trim()),
  );
  const shown = list.slice(page * 30, page * 30 + 30),
    current = shown.find((r) => r.id === id) || shown[0];
  function reset() {
    go(0);
    pick(undefined);
  }
  return (
    <div className="directory">
      <p>
        Checked {data.date} · {number(stats.usable)} readable pages from{" "}
        {number(stats.pages)} URL checks. {number(stats.web_matches)} of{" "}
        {number(stats.legacy)} saved passages found on refreshed pages. No
        company is cleared for contact here.
      </p>
      <div className="scopes">
        {labels.map((label, i) => (
          <button
            key={label}
            aria-pressed={group === i}
            onClick={() => {
              reset();
              setGroup(i);
              filter("");
              search("");
            }}
          >
            {label}
            <strong>{number(rows.filter((r) => scope(r, i)).length)}</strong>
          </button>
        ))}
      </div>
      <div className="tools">
        <input
          type="search"
          aria-label="Search research"
          placeholder="Search companies, domains, projects or findings"
          value={q}
          onChange={(e) => {
            reset();
            search(e.target.value);
          }}
        />
        <select
          aria-label="Evidence status"
          value={state}
          onChange={(e) => {
            reset();
            filter(e.target.value);
          }}
        >
          <option value="">All statuses</option>
          {Array.from(
            new Set(rows.filter((r) => scope(r, group)).map((r) => r.state)),
          ).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <span aria-live="polite">
          {number(list.length)} {list.length === 1 ? "result" : "results"}
        </span>
      </div>
      {!current ? (
        <p>No matching companies. Try a different name or filter.</p>
      ) : (
        <div className="layout">
          <div className="roster" key={group + q + state + page}>
            {shown.map((r) => (
              <div key={r.id}>
                <button
                  aria-pressed={current.id === r.id}
                  onClick={() => pick(r.id)}
                >
                  <span>
                    <strong>{r.name}</strong>
                    <small>{r.domain}</small>
                  </span>
                  <em>{r.state}</em>
                </button>
                {current.id === r.id && (
                  <div className="narrow">
                    <Details r={r} />
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="wide" key={current.id}>
            <Details r={current} />
          </div>
        </div>
      )}
      {list.length > 30 && (
        <div className="pager">
          <button disabled={!page} onClick={() => go(page - 1)}>
            Previous
          </button>
          Page {page + 1} of {Math.ceil(list.length / 30)}
          <button
            disabled={page * 30 + 30 >= list.length}
            onClick={() => go(page + 1)}
          >
            Next
          </button>
        </div>
      )}
      <p>
        Shortlist membership comes from November. Groups overlap. Automated
        checks compare text only. Project ideas and contact functions are
        suggestions for human review.
      </p>
    </div>
  );
}

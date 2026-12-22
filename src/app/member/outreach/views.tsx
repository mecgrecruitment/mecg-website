"use client";
import { humanStages, stages } from "../../../lib/outreach/vocabulary.ts";
import { useState } from "react";
import type { Stage } from "../../../lib/outreach/policy.ts";
import type { SummaryRow } from "../../../lib/outreach/contract.ts";
import { rate, responseDays } from "../../../lib/outreach/response.ts";
import { localClock } from "../../../lib/outreach/schedule.ts";
import {
  Action,
  Badge,
  Block,
  Choice,
  Empty,
  RowName,
  SegmentToggle,
  SourceLink,
  namedUser,
  useDesk,
} from "./interface";
import { elapsed, formatDate, personName, pipelineGroups, service } from "./grid-data";
import { StagePicker } from "./pipeline";

const east = "America/New_York";
function day(at: string) {
  return localClock(new Date(at), east).day;
}
function count(n: number) {
  return n.toLocaleString("en-US");
}
function Title({ title, n, detail }: { title: string; n?: number; detail: string }) {
  return (
    <div className="ow-heading ow-title">
      <div>
        <h2>
          {title} {n !== undefined && <span className="ow-total">{count(n)}</span>}
        </h2>
        <p className="ow-meta">{detail}</p>
      </div>
    </div>
  );
}
function Waiting({ row }: { row: SummaryRow }) {
  const { w } = useDesk();
  const wait = elapsed(row.respondedAt, w.now);
  return (
    <span className="ow-time" title={formatDate(row.respondedAt, true)}>
      {wait === "Just now" ? wait : wait + " waiting"}
    </span>
  );
}
export function Replies() {
  const { w, open, save, busy, navigate } = useDesk();
  const [all, setAll] = useState(false);
  const queue = w.rows
    .filter((r) => r.respondedAt && (all || !r.handledAt) && !r.outOfOffice && r.stage !== "Opted out")
    .sort((a, b) => a.respondedAt!.localeCompare(b.respondedAt!));
  return (
    <section className="ow-section">
      <div className="ow-heading">
        <Title
          title="Replies"
          n={queue.length}
          detail="Oldest first. Follow the thread link when Apollo provides one."
        />
        <div className="ow-actions">
          <SegmentToggle
            label="Inbox view"
            value="Replies"
            options={[
              ["Replies", "Replies"],
              ["Today", "Today"],
            ]}
            onChange={(next) => navigate(next)}
          />
          <Choice
            label="Reply status"
            options={[
              ["open", "Needs a response"],
              ["all", "All replies"],
            ]}
            value={all ? "all" : "open"}
            change={(v) => setAll(v === "all")}
          />
        </div>
      </div>
      {!queue.length ? (
        <Empty title={all ? "No replies recorded" : "No replies waiting"}>
          Replies appear here after sync. Out-of-office messages are in Today.
        </Empty>
      ) : (
        <div className="ow-lines ow-replies">
          {queue.map((r) => (
            <article key={r.id} className="ow-line">
              <RowName row={r} tab="Notes" />
              <div>
                {r.handledAt ? <Badge stage="Handled" /> : <Waiting row={r} />}
                <small>{formatDate(r.respondedAt, true)}</small>
              </div>
              <div>
                <small>Owner</small>
                {personName(w, r.owner)}
              </div>
              <div className="ow-actions">
                {r.thread ? (
                  <SourceLink url={r.thread}>Open thread</SourceLink>
                ) : (
                  <div>
                    <Action onClick={() => open(r.id, "History")}>View activity</Action>
                    <small>Thread link unavailable</small>
                  </div>
                )}
                {!r.handledAt && (w.actor.role !== "pm" || r.pm === w.actor.id) && (
                  <Action
                    disabled={busy}
                    onClick={() =>
                      void save({ op: "handled", id: r.id, version: r.version }, "Reply marked handled")
                    }
                  >
                    Mark handled
                  </Action>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
export function Board() {
  const { w, save, setError, busy, navigate } = useDesk();
  const [stage, setStage] = useState<string>(""),
    [drag, setDrag] = useState(""),
    [highlight, setHighlight] = useState("");
  const [limit, more] = useState<Record<string, number>>({});
  const groups = stages.map((s) => ({ s, rows: w.rows.filter((r) => r.stage === s) }));
  const available = groups.filter((g) =>
    stage ? g.s === stage : g.rows.length || humanStages.some((s) => s === g.s),
  );
  const moves = (r: SummaryRow) =>
    ["Replied", ...humanStages].includes(r.stage) && (w.actor.role !== "pm" || r.pm === w.actor.id);
  function move(id: string, s: Stage) {
    setDrag("");
    setHighlight("");
    const r = w.rows.find((c) => c.id === id);
    if (!r || s === r.stage) return;
    if (!moves(r) || !humanStages.some((a) => a === s))
      return setError(
        "Use Review for approvals. Only replied companies and active projects can move to a project stage.",
      );
    void save(
      { op: "stage", id: r.id, version: r.version, stage: s as (typeof humanStages)[number] },
      "Moved " + r.name + " to " + s,
    );
  }
  return (
    <section className="ow-section">
      <div className="ow-heading">
        <Title
          title="Companies"
          detail="After a reply, move a company to a project stage by dragging or using its stage menu."
        />
        <div className="ow-actions">
          <SegmentToggle
            label="Company layout"
            value="Board"
            options={[
              ["Pipeline", "List"],
              ["Board", "Board"],
            ]}
            onChange={(next) => navigate(next)}
          />
          <Choice
            label="Show stage"
            value={stage}
            change={setStage}
            empty="All stages"
            options={groups.map((g) => [g.s, g.s + " (" + count(g.rows.length) + ")"])}
          />
        </div>
      </div>
      <div
        className={"ow-board" + (stage ? " ow-single" : "")}
        role="region"
        aria-label="Companies by stage"
        tabIndex={0}
      >
        {available.map(({ s, rows }) => (
          <section
            key={s}
            className="ow-lane"
            data-target={highlight === s || undefined}
            onDragOver={(e) => {
              if (drag && humanStages.some((v) => v === s)) {
                e.preventDefault();
                setHighlight(s);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHighlight("");
            }}
            onDrop={(e) => {
              e.preventDefault();
              move(drag, s);
            }}
          >
            <h3>
              {s === "Review" ? "All in review" : s} <span className="ow-total">{count(rows.length)}</span>
            </h3>
            {rows.slice(0, limit[s] ?? 18).map((r) => (
              <article
                key={r.id}
                className="ow-card"
                draggable={!busy && moves(r)}
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", r.id);
                  setDrag(r.id);
                }}
                onDragEnd={() => {
                  setDrag("");
                  setHighlight("");
                }}
              >
                <RowName row={r} />
                <p>{service(w, r.service)}</p>
                <p className="ow-meta">{r.pm ? personName(w, r.pm) : "PM unassigned"}</p>
                {moves(r) && <StagePicker row={r} />}
              </article>
            ))}
            {!rows.length && <p className="ow-meta">No companies</p>}
            {rows.length > (limit[s] ?? 18) && (
              <Action onClick={() => more({ ...limit, [s]: (limit[s] ?? 18) + 18 })}>Show more</Action>
            )}
          </section>
        ))}
      </div>
    </section>
  );
}
function dayPlus(value: string, n: number) {
  const at = new Date(value + "T12:00:00Z");
  at.setUTCDate(at.getUTCDate() + n);
  return at.toISOString().slice(0, 10);
}
export function Today() {
  const { w, navigate } = useDesk();
  const today = day(w.now),
    dow = new Date(today + "T12:00:00Z").getUTCDay();
  const end = dayPlus(today, (7 - dow) % 7);
  const scheduled = w.rows
    .filter((r) => r.nextAt && day(r.nextAt) === today && r.enrollment?.status === "active" && !r.outOfOffice)
    .sort((a, b) => a.nextAt!.localeCompare(b.nextAt!));
  const away = w.rows.filter((r) => r.outOfOffice && !r.respondedAt);
  const tasks = w.tasks
    .filter((t) => !t.data.due || day(t.data.due) <= today)
    .sort((a, b) => (a.data.due ?? "").localeCompare(b.data.due ?? ""));
  const calls = w.rows
    .filter((r) => r.project?.callAt && day(r.project.callAt) >= today && day(r.project.callAt) <= end)
    .sort((a, b) => a.project!.callAt.localeCompare(b.project!.callAt));
  return (
    <section className="ow-section">
      <div className="ow-heading">
        <Title title="Today" detail={formatDate(today, true) + " · Automatic activity comes from Apollo."} />
        <SegmentToggle
          label="Inbox view"
          value="Today"
          options={[
            ["Replies", "Replies"],
            ["Today", "Today"],
          ]}
          onChange={(next) => navigate(next)}
        />
      </div>
      <div className="ow-two">
        <Block title={"Tasks due · " + tasks.length}>
          {!tasks.length && <p className="ow-meta">No open tasks due today.</p>}
          {tasks.map((t) => {
            const row = w.rows.find((r) => r.id === t.company);
            return (
              row && (
                <div key={t.id} className="ow-line">
                  <RowName row={row} tab="History" />
                  <div>
                    {t.data.headline}
                    <small>{t.data.due ? formatDate(t.data.due) : "No due date"}</small>
                  </div>
                </div>
              )
            );
          })}
        </Block>
        <Block title={"Follow-ups · " + scheduled.length}>
          {!scheduled.length && <p className="ow-meta">No upcoming steps recorded for today.</p>}
          {scheduled.map((r) => (
            <div className="ow-line" key={r.id}>
              <RowName row={r} tab="Sequence" />
              <span>{formatDate(r.nextAt)}</span>
            </div>
          ))}
        </Block>
        <Block title={"Calls through " + formatDate(end)}>
          {!calls.length && <p className="ow-meta">No more calls on this week’s calendar.</p>}
          {calls.map((r) => (
            <div className="ow-line" key={r.id}>
              <RowName row={r} tab="Project" />
              <div>
                {formatDate(r.project!.callAt)}
                <small>{personName(w, r.pm)}</small>
              </div>
            </div>
          ))}
        </Block>
        <Block title={"Out of office · " + away.length} detail="Only Ayaan can decide when to resume.">
          {!away.length && <p className="ow-meta">No contacts on an out-of-office hold.</p>}
          {away.map((r) => (
            <div className="ow-line" key={r.id}>
              <RowName row={r} tab="History" />
              <Badge stage="Paused" />
            </div>
          ))}
        </Block>
      </div>
    </section>
  );
}
export function Projects() {
  const { w, open } = useDesk();
  const [mine, setMine] = useState(false);
  const list = w.rows.filter((r) => (!mine || r.pm === w.actor.id) && (r.called || !!r.project));
  return (
    <section className="ow-section">
      <div className="ow-heading">
        <Title title="Projects" n={list.length} detail="From the first call through kickoff." />
        <Choice
          label="Project assignment"
          options={[
            ["all", "All projects"],
            ["mine", "Assigned to me"],
          ]}
          value={mine ? "mine" : "all"}
          change={(v) => setMine(v === "mine")}
        />
      </div>
      {!list.length ? (
        <Empty title="No matching projects">Move a replied company to Call booked to start a project.</Empty>
      ) : (
        <div className="ow-lines">
          {list.map((r) => (
            <article key={r.id} className="ow-project">
              <div className="ow-heading">
                <RowName row={r} tab="Project" />
                <StagePicker row={r} />
              </div>
              <p className="ow-answer">{r.project?.scope || "Scope to confirm on the first call."}</p>
              <dl className="ow-facts">
                {[
                  ["Project manager", namedUser(w, r.pm)],
                  ["Size", r.project?.size || "Unknown"],
                  ["Paid fit", r.project?.paidFit ?? "Unknown"],
                  ["Call", formatDate(r.project?.callAt ?? null)],
                  ["Kickoff", formatDate(r.project?.kickoff ?? null)],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              <Action kind="quiet" onClick={() => open(r.id, "Project")}>
                Open project →
              </Action>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
function Rate({ n, base }: { n: number; base: number }) {
  if (!base) return <span className="ow-meta">No sends</span>;
  return (
    <span className="ow-numeric">
      <strong>{((100 * n) / base).toFixed(1)}%</strong>{" "}
      <small>
        {n} / {base}
      </small>
    </span>
  );
}
function ReplyRange({ n, base }: { n: number; base: number }) {
  const observed = rate(n, base);
  if (!observed) return <span className="ow-meta">No completed windows</span>;
  return (
    <span className="ow-numeric">
      {(observed.low * 100).toFixed(1)}–{(observed.high * 100).toFixed(1)}%
    </span>
  );
}
export function Metrics() {
  const { w, navigate, setView, view } = useDesk();
  const [key, setKey] = useState<"tier" | "packet" | "service">("tier");
  const [closed, setClosed] = useState(false);
  const stats = pipelineGroups(w.rows, key, w, closed);
  const active = stages
    .map((s) => [s, w.rows.filter((r) => r.stage === s).length] as const)
    .filter(([, n]) => n > 0);
  const attempts = w.rows.filter((r) => r.sent);
  const pending = attempts.filter((r) => r.response === "pending").length;
  const sent = closed ? attempts.filter((r) => r.response === "reply" || r.response === "none") : attempts;
  const replied = sent.filter((r) => (closed ? r.response === "reply" : r.replied)).length;
  const lastLabel = closed ? "95% range" : "Calls";
  const balance = w.runs.find((r) => !!r.credits);
  const peak = Math.max(1, ...active.map(([, n]) => n));
  return (
    <section className="ow-section">
      <div className="ow-heading">
        <Title
          title="Metrics"
          detail={
            w.test
              ? "Synthetic activity illustrates the calculations. It cannot predict response."
              : "Counts use distinct companies. A fit score is not a response probability."
          }
        />
        <SegmentToggle
          label="Admin view"
          value="Metrics"
          options={[
            ["Metrics", "Metrics"],
            ["Settings", "Settings"],
          ]}
          onChange={(next) => navigate(next)}
        />
      </div>
      <Block
        title={closed ? "28-day reply rate" : "Responses and calls"}
        detail={
          closed
            ? "Every company gets the same time to respond, including the holiday pause. Automatic replies and unsubscribe events do not count as human replies."
            : "Grouped by first send to each company. Automatic absences and unsubscribe events are excluded from replies. Calls count bookings or later project work."
        }
        action={
          <div className="ow-actions">
            <Choice
              label="Response window"
              options={[
                ["total", "All sends"],
                ["closed", "First " + responseDays + " days"],
              ]}
              value={closed ? "closed" : "total"}
              change={(v) => setClosed(v === "closed")}
            />
            <Choice
              label="Group rates by"
              options={[
                ["tier", "By tier"],
                ["packet", "By packet"],
                ["service", "By service"],
              ]}
              value={key}
              change={(v) => setKey(v as typeof key)}
            />
          </div>
        }
      >
        {closed && (
          <p className="ow-meta" role="status">
            {count(sent.length)} complete · {count(pending)} awaiting the full window or a successful sync ·{" "}
            {count(attempts.length - pending - sent.length)} missing reliable dates
          </p>
        )}
        {closed && !sent.length ? (
          <p>
            No complete {responseDays}-day windows yet. A later successful sync must cover each full window.
          </p>
        ) : (
          <table className="ow-report">
            <thead>
              <tr>
                <th scope="col">Group</th>
                <th scope="col">Sent</th>
                <th scope="col">Replies</th>
                <th scope="col">{lastLabel}</th>
              </tr>
            </thead>
            <tbody>
              {stats.map(([name, s]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td data-label="Sent">{count(s.sent)}</td>
                  <td data-label="Replies">
                    <Rate n={s.replied} base={s.sent} />
                  </td>
                  <td data-label={lastLabel}>
                    {closed ? <ReplyRange n={s.replied} base={s.sent} /> : <Rate n={s.calls} base={s.sent} />}
                  </td>
                </tr>
              ))}
              <tr className="ow-overall">
                <th scope="row">All companies</th>
                <td data-label="Sent">{count(sent.length)}</td>
                <td data-label="Replies">
                  <Rate base={sent.length} n={replied} />
                </td>
                <td data-label={lastLabel}>
                  {closed ? (
                    <ReplyRange base={sent.length} n={replied} />
                  ) : (
                    <Rate base={sent.length} n={sent.filter((r) => r.called).length} />
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        )}
        {closed && !!sent.length && (
          <p className="ow-meta">
            The 95% Wilson range reflects sample size. It cannot correct for who was selected or predict an
            individual reply. Bounces stay in the denominator.
          </p>
        )}
      </Block>
      <div className="ow-two">
        <Block title="Pipeline by stage" detail="Open a stage to see its companies.">
          {!active.length && <p className="ow-meta">Add a company to see stage counts.</p>}
          {active.map(([s, n]) => (
            <button
              className="ow-bar"
              key={s}
              onClick={() => {
                setView({ ...view, query: "", filters: { stage: s } });
                navigate("Pipeline");
              }}
            >
              <span>{s}</span>
              <span className="ow-meter" aria-hidden="true">
                <span style={{ width: (100 * n) / peak + "%" }} />
              </span>
              <strong>{count(n)}</strong>
            </button>
          ))}
        </Block>
        <Block title="Apollo credits" detail="Changes reflect the whole Apollo account during each run.">
          {balance ? (
            <>
              <p className="ow-answer">
                <strong>
                  {balance.credits?.remaining == null
                    ? "Balance unknown"
                    : count(balance.credits.remaining) + " remaining"}
                </strong>
              </p>
              <div className="ow-lines">
                {w.runs
                  .filter((r) => r.credits)
                  .slice(0, 6)
                  .map((r) => (
                    <div className="ow-line" key={r.id}>
                      <span>{formatDate(r.time)}</span>
                      <strong>{r.credits!.used === null ? "Unknown" : r.credits!.used + " used"}</strong>
                    </div>
                  ))}
              </div>
            </>
          ) : (
            <p className="ow-meta">No credit balance has been received.</p>
          )}
        </Block>
      </div>
    </section>
  );
}

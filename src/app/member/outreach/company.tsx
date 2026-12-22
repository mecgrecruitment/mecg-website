"use client";
import {
  canEdit,
  lookupStage,
  lines,
  lockableKeys,
  sectorKinds,
  blankProject,
} from "../../../lib/outreach/vocabulary.ts";
import { useState, type FormEvent } from "react";
import type { Row } from "../../../lib/outreach/contract.ts";
import type { Line, Research, Source } from "../../../lib/outreach/policy.ts";
import {
  Action,
  Badge,
  Block,
  Check,
  Choice,
  Dialog,
  Field,
  SourceLink,
  Submit,
  TeamPicker,
  namedUser,
  text,
  whole,
  useDesk,
} from "./interface";
import { formatDate, service, type RecordTab } from "./grid-data";
import { StagePicker, ContactForm, contactFrom } from "./pipeline";
import { Sequence, ApprovalDialog } from "./sequence";

const tabs: RecordTab[] = ["Evidence", "Sequence", "Notes", "Project", "History"];
const labels: Partial<Record<keyof Research, string>> = {
  projectIdea: "Project idea",
  activity: "Recent activity",
  liveOn: "Website check",
  staffSource: "Headcount source",
  staff: "Headcount",
  kind: "Company type",
};
export function readSource(data: FormData, k: string): Source {
  return { url: text(data, k + "Link"), quote: text(data, k + "Quote"), date: text(data, k + "Date") };
}
export function SourceEditor({ label, k, source }: { label: string; k: string; source: Source }) {
  return (
    <fieldset className="ow-form ow-wide ow-source">
      <legend>{label}</legend>
      <Field label="Public source">
        <input type="url" name={k + "Link"} defaultValue={source.url} />
      </Field>
      <Field label="Publication date">
        <input type="date" name={k + "Date"} defaultValue={source.date} />
      </Field>
      <Field label="Exact source passage" wide>
        <textarea name={k + "Quote"} defaultValue={source.quote} rows={3} maxLength={1600} />
      </Field>
    </fieldset>
  );
}
function Citation({ source, title }: { source: Source; title: string }) {
  if (!source.url && !source.quote) return null;
  return (
    <div className="ow-citation">
      <h4>{title}</h4>
      {source.quote && <blockquote>{source.quote}</blockquote>}
      <p>
        <SourceLink url={source.url} />
        {source.date && <span> · {formatDate(source.date, true)}</span>}
      </p>
    </div>
  );
}
function ResearchForm({ row }: { row: Row }) {
  const { save, w, show } = useDesk();
  const r = row.research;
  const [editing, edit] = useState(false);
  const [unlocked, setUnlocked] = useState<(typeof lockableKeys)[number][]>([]);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      v = (k: string) => text(f, k);
    const fields = {
      kind: v("kind") as Research["kind"],
      sector: v("sector"),
      service: (v("service") || null) as Line | null,
      depth: v("depth") as Research["depth"],
      website: v("website"),
      liveOn: v("liveOn"),
      staff: whole(f, "staff"),
      staffSource: readSource(f, "staff"),
      activity: readSource(f, "activity"),
      funding: readSource(f, "funding"),
      evidence: readSource(f, "evidence"),
      weeks: whole(f, "weeks"),
      projectIdea: v("projectIdea"),
      trigger: v("trigger"),
      measure: v("measure"),
      stop: v("stop"),
      warmReference: v("warmReference"),
      michigan: f.has("michigan"),
      client: f.has("client"),
      openConversation: f.has("openConversation"),
      reason: v("reason"),
      judgment: v("judgment") as Research["judgment"],
    };
    void save(
      {
        op: "edit",
        id: row.id,
        version: row.version,
        name: v("name"),
        research: fields,
        unlock: unlocked,
        choices: {
          override: (v("tier") || null) as "A" | "B" | "C" | null,
          overrideReason: v("overrideReason"),
          timeZone: v("zone"),
        },
      },
      "Research saved",
      () => edit(false),
    );
  }
  if (!editing)
    return (
      <div className="ow-actions">
        <Action kind="primary" onClick={() => edit(true)}>
          Edit research
        </Action>
        <Action onClick={() => show("clearance")}>Check exclusions</Action>
      </div>
    );
  return (
    <form className="ow-form" onSubmit={submit}>
      <Field label="Company">
        <input name="name" required defaultValue={row.name} />
      </Field>
      <Field label="Company type">
        <select name="kind" defaultValue={r.kind}>
          {sectorKinds.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </Field>
      <Field label="Sector">
        <input name="sector" list="ow-industries" defaultValue={r.sector} />
      </Field>
      <datalist id="ow-industries">
        {[...w.config.policy.core, ...w.config.policy.adjacent].map((k) => (
          <option key={k} value={k} />
        ))}
      </datalist>
      <Field label="Technical depth">
        <select name="depth" defaultValue={r.depth}>
          {["technical", "some", "basic", "unknown"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </Field>
      <Field label="Service line">
        <select name="service" defaultValue={r.service ?? ""}>
          <option value="">No match yet</option>
          {lines.map((k) => (
            <option key={k} value={k}>
              {service(w, k)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Time zone at target office">
        <input list="ow-time-zones" name="zone" defaultValue={row.choices.timeZone || row.contact?.zone} />
      </Field>
      <Field label="Website">
        <input name="website" type="url" defaultValue={r.website} />
      </Field>
      <Field label="Last live website check">
        <input type="date" name="liveOn" defaultValue={r.liveOn} />
      </Field>
      <Field label="Employees" hint="Record a count only when a source supports it.">
        <input name="staff" type="number" min={1} defaultValue={r.staff ?? ""} />
      </Field>
      <Field label="Scope in weeks">
        <input type="number" min={1} name="weeks" defaultValue={r.weeks ?? ""} />
      </Field>
      <Field label="Project idea for email 2" wide>
        <textarea name="projectIdea" defaultValue={r.projectIdea} maxLength={500} />
      </Field>
      <Field label="What changed?" wide>
        <textarea name="trigger" defaultValue={r.trigger} maxLength={500} />
      </Field>
      <Field label="How to measure the result">
        <textarea name="measure" defaultValue={r.measure} maxLength={500} />
      </Field>
      <Field label="When to stop">
        <textarea name="stop" defaultValue={r.stop} maxLength={500} />
      </Field>
      <details className="ow-wide ow-subdetails">
        <summary>Sources &amp; citations (service match, activity, headcount, funding)</summary>
        <div className="ow-form">
          <SourceEditor label="Service match" k="evidence" source={r.evidence} />
          <SourceEditor label="Dated news, hiring or post" k="activity" source={r.activity} />
          <SourceEditor label="Headcount" k="staff" source={r.staffSource} />
          <SourceEditor label="Funding" k="funding" source={r.funding} />
        </div>
      </details>
      <Field label="Warm introduction reference" wide>
        <input name="warmReference" defaultValue={r.warmReference} />
      </Field>
      <div className="ow-wide">
        <CheckBox name="michigan" on={r.michigan} label="Sourced Michigan tie" />
        <CheckBox name="client" on={r.client} label="Current or former client" />
        <CheckBox name="openConversation" on={r.openConversation} label="Existing conversation" />
      </div>
      <Field label="Fit decision">
        <select name="judgment" defaultValue={r.judgment}>
          <option value="unreviewed">Needs review</option>
          <option value="human">Reviewed by a person</option>
          {r.judgment === "model" && <option value="model">Model proposal</option>}
          {r.judgment === "rules" && <option value="rules">Rules</option>}
        </select>
      </Field>
      <Field label="Reason for the decision">
        <textarea name="reason" defaultValue={r.reason} maxLength={500} />
      </Field>
      <Field label="Tier override">
        <select name="tier" defaultValue={row.choices.override ?? ""}>
          <option value="">Use the engine</option>
          <option>A</option>
          <option>B</option>
          <option>C</option>
        </select>
      </Field>
      <Field label="Reason for override">
        <input name="overrideReason" defaultValue={row.choices.overrideReason} />
      </Field>
      {!!row.locks.length && (
        <fieldset className="ow-wide">
          <legend>Let the engine update these fields again</legend>
          {lockableKeys
            .filter((k) => row.locks.includes(k))
            .map((k) => (
              <Check
                key={k}
                checked={unlocked.includes(k)}
                onChange={(on) => setUnlocked(on ? [...unlocked, k] : unlocked.filter((key) => key !== k))}
              >
                {labels[k] ?? k}
              </Check>
            ))}
        </fieldset>
      )}
      <div className="ow-actions ow-wide">
        <Submit>Save research</Submit>
        <Action onClick={() => edit(false)}>Cancel</Action>
      </div>
    </form>
  );
}
function CheckBox({ name, on, label }: { name: string; on: boolean; label: string }) {
  return (
    <label className="ow-check">
      <input type="checkbox" name={name} defaultChecked={on} />
      {label}
    </label>
  );
}
function Evidence() {
  const { w, co, save, show, open } = useDesk();
  const { row, result } = co!,
    r = row.research,
    c = row.contact;
  const [adding, add] = useState(false);
  const allowed = w.actor.role !== "pm" && !row.suppressed && (!row.enrollment || lookupStage(row));
  const proof = row.provenance;
  const hint = (key: string) => (typeof proof?.[key] === "string" ? String(proof[key]) : "");
  const same =
    !!r.evidence.url &&
    r.evidence.url === r.activity.url &&
    r.evidence.quote === r.activity.quote &&
    r.evidence.date === r.activity.date;
  const repeated = r.trigger === r.evidence.quote || r.trigger === r.activity.quote;
  const directory = r.directoryStaff,
    staffSignal = r.sizeSignal;
  return (
    <div className="ow-reading">
      <div className="ow-stack">
        <Block
          title={service(w, r.service)}
          detail={[r.sector || "Sector unconfirmed", r.weeks ? r.weeks + " weeks" : "Scope unconfirmed"].join(
            " · ",
          )}
        >
          <div className="ow-stack">
            {hint("companyNameSource") && (
              <div className="ow-crosscheck">
                <Citation
                  title="Company name change"
                  source={{ url: hint("companyNameSource"), quote: hint("companyNameQuote"), date: "" }}
                />
                <p>Current name on the company site · {hint("currentCompanyName")}</p>
                {row.name !== hint("currentCompanyName") && (
                  <p className="ow-warning">Check the saved name before preparing the packet.</p>
                )}
              </div>
            )}
            <Citation
              title={same ? "Service match and recent activity" : "Service match"}
              source={r.evidence}
            />
            {!same && <Citation title="Recent activity" source={r.activity} />}
            {r.trigger && !repeated && <p className="ow-answer">{r.trigger}</p>}
            {hint("comparisonSource") && (
              <div className="ow-crosscheck">
                <Citation
                  title="What they already do"
                  source={{ url: hint("comparisonSource"), quote: hint("comparisonQuote"), date: "" }}
                />
                {hint("comparisonVerification") && (
                  <small>
                    {hint("comparisonVerification")} · {formatDate(hint("comparisonChecked"), true)}
                  </small>
                )}
                <p>{hint("comparisonNote")}</p>
                {hint("scopeQuestion") && (
                  <p>
                    <strong>Ask</strong> {hint("scopeQuestion")}
                  </p>
                )}
              </div>
            )}
            {hint("conversationIdea") && (
              <div>
                <h4>Possible opening for {hint("functionalRole") || "the team"}</h4>
                <p>{hint("conversationIdea")}</p>
                <small>Research prompt only. Write the actual opening in Sequence.</small>
              </div>
            )}
            {hint("scopeAssumption") && r.judgment === "unreviewed" && (
              <p className="ow-meta">{hint("scopeAssumption")}</p>
            )}
            {proof && (
              <details>
                <summary>Research history</summary>
                <dl className="ow-definition">
                  {Object.entries(proof)
                    .filter(
                      ([k, v]) =>
                        typeof v === "string" &&
                        v &&
                        ![
                          "siteDigest",
                          "passageDigest",
                          "comparisonQuote",
                          "comparisonSource",
                          "comparisonNote",
                          "scopeQuestion",
                          "conversationIdea",
                          "functionalRole",
                          "scopeAssumption",
                          "decisionOwner",
                          "projectReview",
                          "acceptanceCheck",
                          "sectorTerm",
                          "comparisonVerification",
                          "comparisonChecked",
                        ].includes(k),
                    )
                    .map(([k, value]) => (
                      <div key={k}>
                        <dt>{k.replace(/([A-Z])/g, " $1")}</dt>
                        <dd>
                          {String(value).startsWith("http") ? (
                            <SourceLink url={String(value)} />
                          ) : (
                            String(value)
                          )}
                        </dd>
                      </div>
                    ))}
                </dl>
              </details>
            )}
            <div>
              <h4>Proposed project</h4>
              <p>{r.projectIdea || "Add a deliverable a team can complete within 12 weeks."}</p>
              {hint("projectReview") && (
                <small>
                  AI-assisted draft · {hint("decisionOwner") || "Confirm the owner"} is a suggested role.
                </small>
              )}
              {hint("sectorTerm") && <p className="ow-meta">{hint("sectorTerm")}</p>}
              {r.projectIdea && hint("projectReview").startsWith(r.projectIdea) && (
                <p>{hint("projectReview").slice(r.projectIdea.length).trim()}</p>
              )}
            </div>
            {r.measure && (
              <div>
                <h4>Success measure</h4>
                <p>{r.measure}</p>
              </div>
            )}
            {r.stop && (
              <div>
                <h4>Stop condition</h4>
                <p>{r.stop}</p>
              </div>
            )}
            <div className="ow-actions">
              <Action onClick={() => open(row.id, "Sequence")}>See email preview →</Action>
            </div>
            {allowed && <ResearchForm row={row} />}
            {!allowed && w.actor.role === "pm" && (
              <p className="ow-meta">A VP can change the research. Use Notes for corrections.</p>
            )}
          </div>
        </Block>
        <Block title="Company and contact" detail={r.website ? <SourceLink url={r.website} /> : row.domain}>
          <dl className="ow-facts">
            <div>
              <dt>Parent</dt>
              <dd>{row.parent}</dd>
            </div>
            <div>
              <dt>Employees</dt>
              <dd>
                {row.organization?.staff ??
                  c?.apolloStaff ??
                  r.staff ??
                  directory?.count ??
                  staffSignal?.label ??
                  "Unknown"}
                {(row.organization || c?.apolloStaff) && <small>From Apollo</small>}
              </dd>
            </div>
            <div>
              <dt>Delete by</dt>
              <dd>{formatDate(row.retainUntil, true)}</dd>
            </div>
            <div>
              <dt>Source</dt>
              <dd>{row.origin}</dd>
            </div>
          </dl>
          {row.screen && (
            <p className="ow-meta">
              Private register · {formatDate(row.screen.date, true)} ·{" "}
              {row.screen.hit
                ? "Match recorded · " + row.screen.hit
                : row.screen.confirmed
                  ? "Screened against the reviewed register"
                  : "Awaiting confirmation"}
            </p>
          )}
          {co!.sponsorPlan && !["X", "Community"].includes(result.tier) && (
            <div>
              <h4>Suggested contact search</h4>
              <p>{co!.sponsorPlan}</p>
              <p className="ow-meta">
                A verified Michigan alum in an eligible role comes first. Confirm the project owner
                separately.
              </p>
            </div>
          )}
          {row.organization && (
            <p className="ow-meta">
              Apollo · {formatDate(row.organization.checked, true)} · {row.organization.outcome}
            </p>
          )}
          {row.aliases.length > 0 && <p className="ow-meta">Related domains · {row.aliases.join(", ")}</p>}
          {(directory ||
            staffSignal ||
            hint("staffLabel") ||
            r.staffSource.url ||
            r.staffSource.quote ||
            r.funding.url ||
            r.funding.quote) && (
            <details className="ow-subdetails">
              <summary>Headcount &amp; funding sources</summary>
              <div className="ow-stack">
                {directory && (
                  <p>
                    {directory.count} employees listed by <SourceLink url={directory.url}>YC</SourceLink> ·
                    checked {formatDate(directory.checked, true)}. Verify headcount in Apollo before picking a
                    role.
                  </p>
                )}
                {staffSignal && (
                  <div className="ow-stack">
                    <h4>Public staffing evidence</h4>
                    <p>
                      <SourceLink url={staffSignal.url}>{staffSignal.publisher}</SourceLink> ·{" "}
                      {staffSignal.reported} · checked {formatDate(staffSignal.checked, true)}
                    </p>
                    <blockquote>{staffSignal.excerpt}</blockquote>
                    <p>{staffSignal.note}</p>
                    {staffSignal.comparison && (
                      <details>
                        <summary>Compare staffing sources</summary>
                        <p>
                          <SourceLink url={staffSignal.comparison.url}>
                            {staffSignal.comparison.publisher}
                          </SourceLink>{" "}
                          · {staffSignal.comparison.reported} · checked{" "}
                          {formatDate(staffSignal.comparison.checked, true)}
                        </p>
                        <blockquote>{staffSignal.comparison.excerpt}</blockquote>
                      </details>
                    )}
                    <small>
                      {staffSignal.floor
                        ? "Supports an initial size check."
                        : "The Apollo lookup will report the size."}{" "}
                      Only Apollo headcount determines the contact role.
                    </small>
                  </div>
                )}
                {hint("staffLabel") && !directory && !staffSignal && (
                  <p>
                    Prior staffing estimate · {hint("staffLabel")} ({hint("staffScope")}). Confirm with a
                    current source.
                  </p>
                )}
                <Citation title="Staff evidence" source={r.staffSource} />
                <Citation
                  title={
                    r.funding.date && r.funding.url && r.funding.quote.trim().length >= 10
                      ? "Funding evidence"
                      : "Funding lead · source incomplete"
                  }
                  source={r.funding}
                />
                {r.funding.quote && hint("fundingBasis") && <small>{hint("fundingBasis")}</small>}
              </div>
            </details>
          )}
          {c ? (
            <div className="ow-contact">
              <h4>
                {c.first} {c.last}
              </h4>
              <p>
                {c.title} · {c.zone}
              </p>
              <p>{c.address}</p>
              <p className="ow-meta">
                {c.apolloPersonId ? "From Apollo · " : "Manual · "}
                {row.provider.emailStatus ?? c.status}
                {c.verifiedOn ? " · " + formatDate(c.verifiedOn, true) : ""}
              </p>
              {c.alumReference && <small>Alumni evidence · {c.alumReference}</small>}
              {allowed && <Action onClick={() => show("close")}>Close contact</Action>}
            </div>
          ) : adding ? (
            <form
              className="ow-form"
              onSubmit={(e) => {
                e.preventDefault();
                void save(
                  {
                    op: "contact",
                    id: row.id,
                    version: row.version,
                    contact: contactFrom(new FormData(e.currentTarget), row.domain),
                  },
                  "Unverified contact saved",
                  () => add(false),
                );
              }}
            >
              <ContactForm />
              <div className="ow-actions ow-wide">
                <Submit>Save contact</Submit>
                <Action onClick={() => add(false)}>Cancel</Action>
              </div>
            </form>
          ) : (
            <div className="ow-actions">
              <span>No open contact</span>
              {canEdit(w.actor, row) &&
                !row.suppressed &&
                lookupStage(row) &&
                (w.actor.role !== "pm" || row.stage === "Review") && (
                  <Action onClick={() => add(true)}>Add contact</Action>
                )}
            </div>
          )}
          {!!co!.pastContacts.length && (
            <details>
              <summary>Closed contacts ({co!.pastContacts.length})</summary>
              {co!.pastContacts.map((v) => (
                <p key={v.closed}>
                  {v.person.first} {v.person.last} · {v.person.status} · {formatDate(v.closed)}
                </p>
              ))}
            </details>
          )}
        </Block>
      </div>
      <aside className="ow-stack">
        <Block
          title={result.factors.length ? `${result.score} / 100 points` : explanationsFor(result.tier)}
          detail={result.reason}
        >
          {result.factors.map((f) => (
            <div className="ow-factor" key={f.label}>
              <div className="ow-heading">
                <h4>{f.label}</h4>
                <strong>
                  {f.points} / {f.max}
                </strong>
              </div>
              <span className="ow-meter" aria-hidden="true">
                <span style={{ width: (f.max ? (100 * f.points) / f.max : 0) + "%" }} />
              </span>
              <p className="ow-meta">{f.reason}</p>
            </div>
          ))}
          {result.gate.issues.some((issue) => issue !== result.reason) && (
            <ul className="ow-list">
              {result.gate.issues
                .filter((issue) => issue !== result.reason)
                .map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
            </ul>
          )}
          {!!result.gate.warnings.length && (
            <>
              <p className="ow-meta">Worth checking. These do not block the company.</p>
              <ul className="ow-list">
                {result.gate.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </>
          )}
          {r.reason && r.reason !== result.reason && <p>{r.reason}</p>}
          {r.warmReference && <p className="ow-meta">Warm link · {r.warmReference}</p>}
          {!!row.locks.length && (
            <p className="ow-meta">
              Kept on rerun · {row.locks.map((k) => labels[k as keyof Research] ?? k).join(", ")}
            </p>
          )}
        </Block>
        <Block title="Assignment">
          <div className="ow-stack">
            {(["owner", "pm"] as const).map((k) => (
              <Field key={k} label={k === "owner" ? "Owner" : "Project manager"}>
                {w.actor.role === "pm" ? (
                  <span>{namedUser(w, row.choices[k])}</span>
                ) : (
                  <TeamPicker
                    label={k === "owner" ? "Owner" : "Project manager"}
                    pm={k === "pm"}
                    value={row.choices[k]}
                    onChange={(v) =>
                      void save(
                        { op: "edit", id: row.id, version: row.version, choices: { [k]: v } },
                        "Assignment saved",
                      )
                    }
                  />
                )}
              </Field>
            ))}
          </div>
        </Block>
        {w.config.sample?.items.some((s) => s.id === row.id) && w.actor.approver && <SpotCheck />}
      </aside>
    </div>
  );
}
function explanationsFor(tier: string) {
  return tier === "X"
    ? "Excluded"
    : tier === "Community"
      ? "Community list"
      : tier === "H"
        ? "Research hold"
        : "Fit check";
}
function SpotCheck() {
  const { w, co, save } = useDesk();
  const item = w.config.sample!.items.find((x) => x.id === co!.row.id)!;
  return (
    <Block title="Random fit check" detail={"Engine decision · " + item.kind}>
      {item.decision ? (
        <p>
          {item.decision} · {item.note}
        </p>
      ) : (
        <form
          className="ow-stack"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            void save(
              {
                op: "spot",
                version: w.config.version,
                id: item.id,
                decision: text(data, "decision") as "agree" | "reject",
                note: text(data, "note"),
              },
              "Fit check recorded",
            );
          }}
        >
          <Field label="Decision">
            <select name="decision" required defaultValue="">
              <option value="">Choose</option>
              <option value="agree">Agree</option>
              <option value="reject">Reject</option>
            </select>
          </Field>
          <Field label="Reason">
            <textarea name="note" required minLength={3} />
          </Field>
          <Submit>Record check</Submit>
        </form>
      )}
    </Block>
  );
}
function Notes() {
  const { co, w, save, upload, service } = useDesk();
  const { notes, row, files } = co!;
  const [mentions, setMentions] = useState<string[]>([]);
  const editable = canEdit(w.actor, row);
  return (
    <div className="ow-reading">
      <Block
        title="Notes"
        detail={
          editable
            ? "Mention a teammate to put this in their alerts."
            : "Only the assigned PM and VPs can edit this company."
        }
      >
        {editable && (
          <form
            className="ow-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void save(
                {
                  op: "note",
                  id: row.id,
                  version: row.version,
                  text: text(new FormData(e.currentTarget), "note"),
                  mentions,
                },
                "Note added",
              );
            }}
          >
            <Field label="New note">
              <textarea name="note" required minLength={3} rows={4} maxLength={2000} />
            </Field>
            <Field label="Mention">
              <Choice
                label="Mention a teammate"
                empty="Choose a teammate"
                options={w.people
                  .filter((p) => p.active && !mentions.includes(p.id) && p.id !== w.actor.id)
                  .map((u) => [u.id, u.name])}
                value=""
                change={(id) => id && setMentions([...mentions, id])}
              />
            </Field>
            {mentions.length > 0 && (
              <div className="ow-actions">
                {mentions.map((id) => (
                  <Action key={id} onClick={() => setMentions(mentions.filter((x) => x !== id))}>
                    @{namedUser(w, id)} ×
                  </Action>
                ))}
              </div>
            )}
            <Submit>Add note</Submit>
          </form>
        )}
        {!notes.length && <p className="ow-meta">No notes yet.</p>}
        {notes.map((n) => (
          <article key={n.id} className="ow-note">
            <h4>{n.author}</h4>
            <small>
              {formatDate(n.time, true)} {n.mentions.map((k) => " @" + namedUser(w, k))}
            </small>
            <p className="ow-answer">{n.text}</p>
          </article>
        ))}
      </Block>
      <Block title="Files" detail="Private files stay on the company record.">
        {files.map((f) => (
          <div key={f.id} className="ow-note">
            <a href={service.file(f.id, "file")} className="ow-link" download={f.name}>
              {f.name}
            </a>
            <small>
              {f.author} · {formatDate(f.time)} · {Math.ceil(f.bytes / 1024)} KB
            </small>
          </div>
        ))}
        {editable && (
          <form
            className="ow-stack"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              data.set("id", row.id);
              data.set("version", String(row.version));
              data.set("kind", "file");
              void upload(data, "File attached");
            }}
          >
            <Field label="Supporting file" hint="PDF, CSV, Markdown or plain text up to 2 MiB.">
              <input name="file" type="file" accept=".pdf,.txt,.csv,.md" required />
            </Field>
            <Submit>Upload file</Submit>
          </form>
        )}
      </Block>
    </div>
  );
}
function inputTime(time: string) {
  if (!time) return "";
  const value = new Date(time);
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
function Project() {
  const { co, w, save } = useDesk();
  const { row } = co!;
  const p = row.project ?? blankProject,
    summary = w.rows.find((r) => r.id === row.id)!;
  const editable =
    canEdit(w.actor, row) && ["Replied", "Call booked", "Scoped", "Won", "Lost"].includes(row.stage);
  return (
    <Block
      title="Project details"
      detail={
        editable
          ? "Use the first call to confirm scope and fit."
          : "The assigned PM or a VP can edit this section once the company has replied."
      }
      action={<StagePicker row={summary} />}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const call = text(f, "callAt");
          void save(
            {
              op: "project",
              id: row.id,
              version: row.version,
              details: {
                scope: text(f, "scope"),
                size: text(f, "size"),
                paidFit: text(f, "paidFit") as typeof p.paidFit,
                kickoff: text(f, "kickoff"),
                callAt: call ? new Date(call).toISOString() : "",
                outcome: text(f, "outcome"),
              },
            },
            "Project saved",
          );
        }}
      >
        <fieldset disabled={!editable} className="ow-form">
          <Field label="Scope" wide>
            <textarea name="scope" rows={4} maxLength={3000} defaultValue={p.scope} />
          </Field>
          <Field label="Project size">
            <input name="size" defaultValue={p.size} />
          </Field>
          <Field label="Paid fit">
            <select name="paidFit" defaultValue={p.paidFit}>
              {["Unknown", "Yes", "No", "To discuss"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </Field>
          <Field label="Call time" hint="Your device’s local time.">
            <input name="callAt" type="datetime-local" defaultValue={inputTime(p.callAt)} />
          </Field>
          <Field label="Kickoff date">
            <input type="date" name="kickoff" defaultValue={p.kickoff} />
          </Field>
          <Field label="Call outcome" wide>
            <textarea name="outcome" maxLength={500} defaultValue={p.outcome} />
          </Field>
          {editable && <Submit>Save project</Submit>}
        </fieldset>
      </form>
    </Block>
  );
}
function History() {
  const { co, w, save, service } = useDesk();
  const { row, activities, history, packetHistory } = co!;
  return (
    <div className="ow-reading">
      <Block
        title="Edit history"
        detail="Undo preserves the original entry. A restored draft needs a new approval."
      >
        {!history.length && <p className="ow-meta">No edits recorded.</p>}
        {history.map((h) => (
          <section className="ow-note" key={h.id}>
            <div className="ow-heading">
              <h4>{h.action}</h4>
              {h.reversible && canEdit(w.actor, row) && (
                <Action
                  onClick={() =>
                    void save({ op: "undo", id: row.id, version: row.version, change: h.id }, "Change undone")
                  }
                >
                  Undo
                </Action>
              )}
            </div>
            <p className="ow-meta">
              {h.actor} · {formatDate(h.time, true)}
            </p>
            <details>
              <summary>See changes</summary>
              <pre>{JSON.stringify({ before: h.before, after: h.after }, null, 2)}</pre>
            </details>
          </section>
        ))}
      </Block>
      <aside className="ow-stack">
        <Block title="Apollo timeline" detail="Read-only · From Apollo">
          {!activities.length && <p className="ow-meta">No Apollo activity recorded.</p>}
          {activities.map((a) => (
            <div className="ow-note" key={a.id}>
              <h4>
                {a.kind.replaceAll("_", " ")}
                {a.data.step ? " · Step " + a.data.step : ""}
              </h4>
              <small>
                {formatDate(a.time, true)}
                {a.time === a.seen ? " · Detected" : ""}
              </small>
              {a.data.reason && <p>{a.data.reason}</p>}
              {a.data.headline && <p>{a.data.headline}</p>}
              {a.data.thread && <SourceLink url={a.data.thread}>Open thread</SourceLink>}
            </div>
          ))}
          {row.apolloId && (
            <details>
              <summary>Provider fields</summary>
              <pre>{JSON.stringify(row.provider, null, 2)}</pre>
            </details>
          )}
        </Block>
        <Block title="Packet history">
          {packetHistory.length ? (
            packetHistory.map((p) => (
              <p key={p.id}>
                <a target="_blank" rel="noreferrer" className="ow-link" href={service.file(p.id, "packet")}>
                  {p.name} ↗
                </a>
              </p>
            ))
          ) : (
            <p>No packet yet.</p>
          )}
        </Block>
      </aside>
    </div>
  );
}

export function Company() {
  const { co, w, page, tab, navigate, open, show } = useDesk();
  const { row, result } = co!;
  const leaders = w.actor.role !== "pm";
  const peers = page === "Review" ? w.rows.filter((r) => r.stage === "Review") : w.rows;
  const idx = peers.findIndex((r) => r.id === row.id);
  const prev = idx > 0 ? peers[idx - 1] : null;
  const next = idx >= 0 && idx < peers.length - 1 ? peers[idx + 1] : null;
  return (
    <section className="ow-section">
      <div className="ow-record-head">
        <div className="ow-heading">
          <Action kind="quiet" onClick={() => navigate(page)}>
            ← Back
            <span className="ow-long-label">
              {" "}
              to {page === "Pipeline" ? "companies" : page.toLowerCase()}
            </span>
          </Action>
          <div className="ow-actions">
            {(prev || next) && (
              <div className="ow-stepper" role="group" aria-label="Step through companies">
                <Action kind="quiet" disabled={!prev} onClick={() => prev && open(prev.id, tab)}>
                  ← Prev
                </Action>
                <span className="ow-meta">
                  {idx + 1} / {peers.length}
                </span>
                <Action kind="quiet" disabled={!next} onClick={() => next && open(next.id, tab)}>
                  Next →
                </Action>
              </div>
            )}
            {leaders && !row.suppressed && (
              <Action onClick={() => show("recordActions")}>More actions</Action>
            )}
          </div>
        </div>
        <div className="ow-heading">
          <div>
            <h2>{row.name}</h2>
            <p className="ow-meta">
              {row.domain}
              <span className="ow-desktop-only">
                {" "}
                · {row.origin} · Updated {formatDate(row.updated)}
              </span>
            </p>
          </div>
          <div className="ow-actions">
            <Badge stage={row.stage} />
            <strong>
              {["A", "B", "C"].includes(result.tier) ? "Tier " + result.tier : ""}
              {result.factors.length ? " · " + result.score + " points" : ""}
            </strong>
          </div>
        </div>
      </div>
      <label className="ow-record-picker">
        Section{" "}
        <Choice
          value={tab}
          label="Company section"
          options={tabs.map((t) => [
            t,
            t === "Notes" && co!.notes.length ? "Notes (" + co!.notes.length + ")" : t,
          ])}
          change={(t) => open(row.id, t as RecordTab)}
        />
      </label>
      <nav aria-label="Company record" className="ow-record-nav">
        {tabs.map((t) => (
          <button
            type="button"
            key={t}
            onClick={() => open(row.id, t)}
            aria-current={tab === t ? "page" : undefined}
          >
            {t}
            {t === "Notes" && co!.notes.length ? " (" + co!.notes.length + ")" : ""}
          </button>
        ))}
      </nav>
      {row.reason && <p className="ow-warning">{row.reason}</p>}
      {tab === "Evidence" ? (
        <Evidence />
      ) : tab === "Sequence" ? (
        <Sequence />
      ) : tab === "Notes" ? (
        <Notes />
      ) : tab === "Project" ? (
        <Project />
      ) : (
        <History />
      )}
    </section>
  );
}
export function RecordDialog() {
  const { co, w, panel, save, show } = useDesk();
  if (!co) return null;
  const { row } = co;
  if (panel === "recordActions")
    return (
      <Dialog title={row.name}>
        <p className="ow-meta">
          {row.origin} · Updated {formatDate(row.updated)}
        </p>
        {(lookupStage(row) || (!row.enrollment && row.stage === "Approved")) && (
          <Action onClick={() => show("cut")}>Remove from outreach</Action>
        )}
        <Action kind="quiet" className="ow-danger-text" onClick={() => show("suppress")}>
          Never contact this company
        </Action>
      </Dialog>
    );
  if (panel === "approve") return <ApprovalDialog />;
  if (!panel || !["cut", "close", "revoke", "suppress", "clearance"].includes(panel)) return null;
  const reason =
    panel === "clearance"
      ? "Record exclusion checks"
      : panel === "cut"
        ? "Remove from outreach"
        : panel === "close"
          ? "Close this contact"
          : panel === "revoke"
            ? "Revoke approval"
            : "Permanently suppress";
  const ref = { id: row.id, version: row.version };
  return (
    <Dialog title={reason + " · " + row.name}>
      {panel === "suppress" && (
        <p className="ow-alert">
          This permanently blocks the company, related domains and the current address. It cannot be undone.
        </p>
      )}
      {panel === "close" && (
        <p>
          Closing {row.contact?.first} {row.contact?.last} keeps their history. A new contact must pass
          verification and approval.
        </p>
      )}
      <form
        className="ow-stack"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget),
            why = text(data, "reason");
          if (panel === "clearance")
            void save(
              {
                op: "clearance",
                ...ref,
                reason: why,
                checkedClients: true,
                checkedConversations: true,
                checkedSuppression: true,
                releaseHold: data.has("release"),
              },
              "Checks recorded",
            );
          else if (panel === "cut" || panel === "suppress" || panel === "revoke" || panel === "close")
            void save(
              { op: panel === "close" ? "closeContact" : panel, ...ref, reason: why },
              reason + " saved",
            );
        }}
      >
        {panel === "clearance" && (
          <div>
            <Check required>I checked current and past MECG clients, including subsidiaries.</Check>
            <Check required>I checked opt-outs, previous claims and the never-contact register.</Check>
            <Check required>I checked open conversations and other campaigns.</Check>
            {w.actor.approver && (row.research.priorHold || row.research.conflict) && (
              <Check name="release">Release the documented hold based on the evidence below.</Check>
            )}
          </div>
        )}
        <Field label={panel === "clearance" ? "Register or evidence reference" : "Reason"}>
          <textarea name="reason" minLength={3} required maxLength={500} />
        </Field>
        <Submit kind={panel === "clearance" ? "primary" : "danger"}>{reason}</Submit>
      </form>
    </Dialog>
  );
}

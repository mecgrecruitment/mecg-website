"use client";
import { roles } from "../../../lib/outreach/vocabulary.ts";
import {
  earliestWaveDay,
  lastStartDay,
  restartDay,
  returnDay,
  type ReturnOffset,
} from "../../../lib/outreach/schedule.ts";
import { useState } from "react";
import type { Person } from "../../../lib/outreach/contract.ts";
import {
  Action,
  Block,
  Check,
  Dialog,
  Empty,
  Field,
  SegmentToggle,
  Submit,
  text,
  useDesk,
} from "./interface";
import { formatDate } from "./grid-data";

function SettingsForm() {
  const { w, save } = useDesk();
  const cfg = w.config,
    s = cfg.sender;
  const [problem, setProblem] = useState("");
  const [enabled, enable] = useState(!!s);
  const [followUpDay, setFollowUpDay] = useState(cfg.followUpDay || restartDay);
  const [returnOffset, setReturnOffset] = useState<ReturnOffset>(cfg.returnOffset || "next_business_day");
  return (
    <Block
      title="Sender and targeting rules"
      detail="Changes pause enrollment and invalidate prior approvals and release checks."
    >
      <details>
        <summary>Edit configuration</summary>
        <form
          className="ow-form"
          onSubmit={(e) => {
            e.preventDefault();
            setProblem("");
            const data = new FormData(e.currentTarget);
            try {
              const rule = JSON.parse(text(data, "policy"));
              const sender = enabled
                ? {
                    name: text(data, "name"),
                    title: text(data, "title"),
                    email: text(data, "email"),
                    replyTo: text(data, "reply"),
                    monitored: data.has("monitored"),
                  }
                : null;
              void save(
                {
                  op: "configure",
                  version: cfg.version,
                  policy: rule,
                  wave: text(data, "wave"),
                  followUpDay,
                  returnOffset,
                  sender,
                },
                "Policy saved and enrollment paused",
              );
            } catch {
              setProblem("Check braces, quotes and commas in the configuration.");
            }
          }}
        >
          <Field
            label="First send date"
            hint="Dec 21 to 23, or any weekday from Jan 4 to Jan 22, 2027. No sends on Jan 18 (MLK Day)."
          >
            <input
              type="date"
              name="wave"
              required
              min={earliestWaveDay}
              max={lastStartDay}
              defaultValue={cfg.wave}
            />
          </Field>
          <Field
            label="Return-to-work follow-up date"
            hint="Email 2 date for December sends only. January sends get email 2 five business days after email 1."
          >
            <input
              type="date"
              name="followUpDay"
              required
              min={returnDay}
              value={followUpDay}
              onChange={(e) => setFollowUpDay(e.target.value)}
            />
          </Field>
          <div className="ow-actions ow-wide">
            <Action
              kind={followUpDay === returnDay ? "primary" : "normal"}
              onClick={() => {
                setFollowUpDay(returnDay);
                setReturnOffset("same_day");
              }}
            >
              Mon Jan 4 (Return day)
            </Action>
            <Action
              kind={followUpDay === restartDay ? "primary" : "normal"}
              onClick={() => {
                setFollowUpDay(restartDay);
                setReturnOffset("next_business_day");
              }}
            >
              Tue Jan 5 (Day after · Recommended)
            </Action>
          </div>
          <Field
            label="Default OOO follow-up timing"
            hint="Used when rescheduling a contact who replies Out of Office with a return date."
            wide
          >
            <select
              name="returnOffset"
              value={returnOffset}
              onChange={(e) => setReturnOffset(e.target.value as ReturnOffset)}
            >
              <option value="next_business_day">Next business day after return (recommended)</option>
              <option value="same_day">Same day they return to work</option>
            </select>
          </Field>
          <Check checked={enabled} onChange={enable}>
            Set the approved sender
          </Check>
          {enabled && (
            <>
              <Field label="Sender name">
                <input name="name" required defaultValue={s?.name} />
              </Field>
              <Field label="MECG role">
                <input name="title" required defaultValue={s?.title} />
              </Field>
              <Field label="From">
                <input name="email" type="email" required defaultValue={s?.email} />
              </Field>
              <Field label="Reply to">
                <input name="reply" type="email" required defaultValue={s?.replyTo} />
              </Field>
              <div className="ow-wide">
                <Check required name="monitored">
                  I verified that a person monitors replies to this address.
                </Check>
              </div>
            </>
          )}
          <details className="ow-wide ow-subdetails">
            <summary>Advanced policy JSON (service lines, weights, title rules and wave limits)</summary>
            <Field wide label="Policy JSON" hint="The four factor maximums must add up to 100.">
              <textarea
                className="ow-config"
                spellCheck={false}
                name="policy"
                defaultValue={JSON.stringify(cfg.policy, null, 2)}
                rows={16}
                required
              />
            </Field>
          </details>
          {problem && (
            <p className="ow-alert ow-wide" role="alert">
              {problem}
            </p>
          )}
          <div className="ow-wide">
            <Check required>I understand this will require a fresh review.</Check>
          </div>
          <Submit>Update rules</Submit>
        </form>
      </details>
    </Block>
  );
}
function Allowlist() {
  const { w, save } = useDesk();
  const [editing, set] = useState<Person | null | undefined>(undefined);
  return (
    <Block
      title="Team access"
      detail="A verified Google identity must match the MECG profile and the allowlist."
      action={<Action onClick={() => set(null)}>Add member</Action>}
    >
      {editing !== undefined && (
        <form
          className="ow-form"
          key={editing?.id ?? "add"}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void save(
              {
                op: "member",
                id: text(f, "id"),
                name: text(f, "name"),
                email: text(f, "email"),
                role: text(f, "role") as Person["role"],
                active: text(f, "active") === "yes",
                version: editing?.version,
              },
              "Access updated",
              () => set(undefined),
            );
          }}
        >
          <Field label="MECG profile ID">
            <input required name="id" readOnly={!!editing} defaultValue={editing?.id} />
          </Field>
          <Field label="Display name">
            <input name="name" required defaultValue={editing?.name} />
          </Field>
          <Field label="University email" hint="Re-enter the verified address to make a change.">
            <input name="email" required type="email" autoComplete="off" />
          </Field>
          <Field label="Role">
            <select name="role" defaultValue={editing?.role ?? "pm"}>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r === "admin" ? "Admin" : r.toUpperCase()}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Access">
            <select name="active" defaultValue={editing && !editing.active ? "no" : "yes"}>
              <option value="yes">Active</option>
              <option value="no">Disabled</option>
            </select>
          </Field>
          <div className="ow-actions">
            <Submit>Save member</Submit>
            <Action onClick={() => set(undefined)}>Cancel</Action>
          </div>
        </form>
      )}
      <div className="ow-lines">
        {w.people.map((u) => (
          <div key={u.id} className="ow-line">
            <div>
              <strong>{u.name}</strong>
              <small>
                {u.role.toUpperCase()}
                {u.approver ? " · Sequence approver" : u.principal ? " · Account owner" : ""}
                {!u.active ? " · Disabled" : ""}
              </small>
            </div>
            {!u.principal && !u.approver && u.id !== w.actor.id && (
              <Action onClick={() => set(u)}>Edit access</Action>
            )}
          </div>
        ))}
      </div>
    </Block>
  );
}
export function Admin() {
  const { w, open, show, save, busy, navigate } = useDesk();
  const cfg = w.config;
  const sample = cfg.sample?.items ?? [],
    admin = w.actor.role === "admin",
    reviewer = w.actor.approver;
  return (
    <section className="ow-section">
      <div className="ow-heading">
        <div className="ow-title">
          <h2>Settings and sync</h2>
          <p className="ow-meta">Winter 2027 · Version {cfg.version}</p>
        </div>
        <SegmentToggle
          label="Admin view"
          value="Settings"
          options={[
            ["Metrics", "Metrics"],
            ["Settings", "Settings"],
          ]}
          onChange={(next) => navigate(next)}
        />
      </div>
      <div className="ow-two">
        <Block
          title="Release checks"
          detail={w.guard.tests.length + " of 25 results verified for this configuration"}
        >
          <ul className="ow-list">
            {w.guard.blockers.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          {w.guard.missing.length > 0 && (
            <details>
              <summary>Outstanding tests</summary>
              <p>{w.guard.missing.join(", ")}</p>
            </details>
          )}
          {cfg.release && <p>Signed {formatDate(cfg.release.at, true)}</p>}
          <div className="ow-actions">
            {reviewer && !cfg.release && (
              <Action
                disabled={w.test || !!w.guard.missing.length || !w.guard.connection}
                onClick={() => show("confirmRelease")}
              >
                Sign off on release
              </Action>
            )}
            {admin && !cfg.frozen && (
              <Action
                disabled={busy}
                onClick={() =>
                  void save(
                    { op: "freeze", version: cfg.version },
                    "New enrollment paused. Existing sequences continue in Apollo.",
                  )
                }
              >
                Pause new enrollment
              </Action>
            )}
            {admin && cfg.frozen && (
              <Action
                disabled={w.test || !cfg.release || w.guard.blockers.length !== 1}
                onClick={() => show("resume")}
              >
                Enable enrollment
              </Action>
            )}
          </div>
        </Block>
        <Block
          title="Mailbox capacity"
          detail={
            "Up to " +
            w.guard.plan.limit +
            " messages per day including follow-ups. Times use the recipient’s time zone."
          }
        >
          <p className="ow-answer">
            {Math.max(0, w.guard.plan.available)} more companies fit all three dates.
          </p>
          <dl className="ow-definition">
            {w.guard.plan.days.map((slot) => (
              <div key={slot.day}>
                <dt>{formatDate(slot.day, true)}</dt>
                <dd>
                  {slot.booked} scheduled or sent · {slot.other} reserved elsewhere ·{" "}
                  {Math.max(0, slot.remaining)} left
                </dd>
              </div>
            ))}
          </dl>
          {cfg.delivery && (
            <p className="ow-meta">
              {cfg.delivery.senderApproverId
                ? "Ayaan is the verified sender. Each approved sequence still needs release clearance."
                : "The account owner must confirm the reviewed draft and final delivery separately."}
            </p>
          )}
          {!cfg.delivery && (
            <p className="ow-meta">Planning only. Verify other mailbox traffic before enabling Apollo.</p>
          )}
        </Block>
        <Block
          title="Client and campaign checks"
          detail="Confirmed registers cover parent domains, subsidiaries and aliases for 30 days."
        >
          {!cfg.register ? (
            <p className="ow-meta">No private register loaded. Record checks on each company.</p>
          ) : (
            <>
              <p>
                {formatDate(cfg.register.date, true)} · {cfg.register.matched} companies matched at import
              </p>
              <p className="ow-meta">
                {cfg.register.clients} client domains · {cfg.register.conversations} open conversations ·{" "}
                {cfg.register.campaigns} campaign domains
              </p>
              {cfg.registerConfirmation ? (
                <p>
                  Reviewed by {w.people.find((p) => p.id === cfg.registerConfirmation?.by)?.name} ·{" "}
                  {formatDate(cfg.registerConfirmation.at, true)}
                </p>
              ) : reviewer ? (
                <form
                  className="ow-stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void save(
                      {
                        op: "confirmRegister",
                        digest: cfg.register!.digest,
                        version: cfg.version,
                        checkedClients: true,
                        checkedSuppression: true,
                        checkedConversations: true,
                      },
                      "Exclusion checks recorded",
                    );
                  }}
                >
                  <Check required>
                    I compared this register with current and former MECG clients, including confidential
                    engagements.
                  </Check>
                  <Check required>I confirmed all opt-outs are on the permanent suppression list.</Check>
                  <Check required>I checked current conversations and other campaigns.</Check>
                  <Submit disabled={busy || !cfg.frozen}>Confirm register</Submit>
                </form>
              ) : (
                <p>Waiting for Ayaan to confirm coverage. Matches are already blocked.</p>
              )}
              <details>
                <summary>Register fingerprint</summary>
                <small>{cfg.register.digest}</small>
              </details>
            </>
          )}
        </Block>
        <Block
          title="Fit review"
          detail={
            w.guard.sampleNeeded
              ? "Ayaan checks 20 random passes and 20 random cuts before tiering."
              : "No model decisions require sampling."
          }
        >
          {sample.length > 0 && (
            <>
              <p>
                {sample.filter((x) => x.decision === "agree").length} agreed ·{" "}
                {sample.filter((x) => x.decision === "reject").length} disputed
              </p>
              <ol className="ow-list ow-scroll">
                {sample.map((r) => (
                  <li key={r.id}>
                    <button className="ow-link" onClick={() => open(r.id, "Evidence")}>
                      {w.rows.find((row) => row.id === r.id)?.name ?? r.id}
                    </button>{" "}
                    · {r.decision ?? r.kind}
                  </li>
                ))}
              </ol>
            </>
          )}
          {reviewer && w.guard.sampleNeeded && !w.guard.sampleComplete && (
            <Action disabled={busy} onClick={() => void save({ op: "sample" }, "Random sample selected")}>
              Draw sample
            </Action>
          )}
        </Block>
      </div>
      {admin && (
        <>
          <SettingsForm key={cfg.version} />
          <Allowlist />
        </>
      )}
      <Block
        title="Sync history"
        detail="Full sync every 15 minutes from 7 am to 11 pm Eastern and hourly overnight. Reply checks are due every five minutes."
      >
        {!w.runs.length ? (
          <Empty title="No sync history">Connect the approved Apollo account to begin.</Empty>
        ) : (
          <div className="ow-lines">
            {w.runs.map((run) => (
              <div className="ow-line" key={run.id}>
                <div>
                  <strong>{formatDate(run.time, true)}</strong>
                  <small>
                    {run.mode} · {run.status}
                  </small>
                </div>
                <div>
                  {run.pulled} pulled · {run.pushed} pushed · {run.failed} failed
                  <small>
                    {run.credits?.used == null ? "Credits unknown" : run.credits.used + " credits used"}
                  </small>
                </div>
                {run.problem && <p className="ow-alert">{run.problem}</p>}
              </div>
            ))}
          </div>
        )}
      </Block>
    </section>
  );
}
export function AdminDialog() {
  const { panel, w, save, open, navigate, offline, busy, show } = useDesk();
  if (panel === "controls")
    return (
      <Dialog title="Workspace controls">
        <p>
          {w.runs.find((r) => r.status === "ok")?.finished
            ? "Last sync · " + formatDate(w.runs.find((r) => r.status === "ok")!.finished, true)
            : "No confirmed sync."}
        </p>
        {w.alerts.length > 0 && <Action onClick={() => show("alerts")}>Alerts ({w.alerts.length})</Action>}
        {w.actor.role === "admin" && (
          <>
            <Action
              disabled={!w.guard.connection || busy || offline}
              onClick={() => void save({ op: "sync" }, "Sync requested")}
            >
              {w.guard.connection ? "Sync now" : "Apollo disconnected"}
            </Action>
            <Action kind="danger" onClick={() => show("kill")}>
              Emergency stop
            </Action>
          </>
        )}
        <Action onClick={() => navigate("Settings")}>Settings and sync history</Action>
      </Dialog>
    );
  if (panel === "alerts")
    return (
      <Dialog title="Alerts">
        {w.alerts.map((a) => (
          <div className="ow-line" key={a.id}>
            <div>
              <strong>{a.kind}</strong>
              <small>{formatDate(a.time, true)}</small>
            </div>
            <Action onClick={() => (a.company ? open(a.company, "Notes") : navigate("Settings"))}>
              {a.company ? (w.rows.find((r) => r.id === a.company)?.name ?? "Open company") : "Sync history"}
            </Action>
          </div>
        ))}
      </Dialog>
    );
  if (panel === "kill")
    return (
      <Dialog title="Stop the W27 sequence">
        <p>
          This freezes new enrollment immediately and requests a stop for all active contacts. The banner will
          show when Apollo confirms.
        </p>
        {w.test && <p className="ow-warning">This test applies only to synthetic records.</p>}
        <Action
          disabled={offline || busy}
          kind="danger"
          onClick={() => void save({ op: "kill" }, "Stop requested. Verify the provider status.")}
        >
          Stop all outreach
        </Action>
      </Dialog>
    );
  if (panel === "confirmRelease" || panel === "resume") {
    const sign = panel === "confirmRelease";
    return (
      <Dialog title={sign ? "Sign the release" : "Enable enrollment"}>
        <p>
          Configuration {w.guard.manifest.slice(0, 12)} · {formatDate(w.config.wave, true)}
        </p>
        <form
          className="ow-stack"
          onSubmit={(e) => {
            e.preventDefault();
            void save(
              sign
                ? { op: "release", version: w.config.version, manifest: w.guard.manifest, signOff: true }
                : { op: "resume", version: w.config.version, acknowledge: true },
              sign ? "Release signed" : "Enrollment enabled",
            );
          }}
        >
          <Check required>
            {sign
              ? "I verified the evidence for all 25 acceptance tests."
              : "I verified the stop state, schedule and sender in Apollo."}
          </Check>
          <Submit>{sign ? "Sign this release" : "Enable approved enrollment"}</Submit>
        </form>
      </Dialog>
    );
  }
  return null;
}

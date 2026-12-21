"use client";
import { packets } from "../../../lib/outreach/vocabulary.ts";
import { useState, type FormEvent } from "react";
import { cases, exampleFor, caseSuggestions } from "../../../lib/outreach/cases.ts";
import type { Packet } from "../../../lib/outreach/policy.ts";
import type { Preview } from "../../../lib/outreach/mail.ts";
import { Action, Block, Check, Dialog, Field, Submit, text, useDesk } from "./interface";
import { formatDate } from "./grid-data";
import { SourceEditor, readSource } from "./company";

function Recipients({ mail }: { mail: Preview }) {
  return (
    <dl className="ow-definition">
      <div>
        <dt>From</dt>
        <dd>{mail.from || "Sender undecided"}</dd>
      </div>
      <div>
        <dt>To</dt>
        <dd>{mail.to || "No verified recipient"}</dd>
      </div>
      <div>
        <dt>Subject</dt>
        <dd>{mail.messages[0]?.subject || "Pending review"}</dd>
      </div>
      <div>
        <dt>Reply to</dt>
        <dd>{mail.replyTo || "Inbox undecided"}</dd>
      </div>
      <div>
        <dt>Cc</dt>
        <dd>{mail.cc.join(", ") || "None"}</dd>
      </div>
      <div>
        <dt>Bcc</dt>
        <dd>{mail.bcc.join(", ") || "None"}</dd>
      </div>
    </dl>
  );
}
function Messages({ mail }: { mail: Preview }) {
  const { service } = useDesk();
  return (
    <div className="ow-mails">
      <Recipients mail={mail} />
      <p className="ow-meta">
        Planned for 8–11 am local time{mail.zone ? " · " + mail.zone : " · Confirm time zone"}.
      </p>
      {mail.messages.map((m, i) => (
        <article className="ow-email" key={i} aria-label={"Email " + (i + 1)}>
          <div className="ow-heading">
            <h4>Email {i + 1}</h4>
            <span>{formatDate(m.day, true)}</span>
          </div>
          {i > 0 && <p className="ow-subject">{m.thread ? "Reply in the same thread" : m.subject}</p>}
          <p className="ow-answer">{m.body}</p>
          <footer>
            {i === 0 ? (
              mail.pdf ? (
                <>
                  <small>Attachment · {mail.pdf.pages} pages</small>
                  <a
                    target="_blank"
                    rel="noreferrer"
                    className="ow-link"
                    href={service.file(mail.pdf.id, "packet")}
                  >
                    {mail.pdf.name} ↗
                  </a>
                </>
              ) : (
                <p className="ow-warning">The personalized PDF is missing.</p>
              )
            ) : (
              <small>No attachments</small>
            )}
          </footer>
        </article>
      ))}
    </div>
  );
}
function CopyForm() {
  const { w, co, save } = useDesk();
  const { row, preview } = co!;
  const choice = row.choices;
  const [packet, setPacket] = useState(preview.packet);
  const [ids, setIds] = useState(preview.cases);
  const s = row.research.service;
  const line = s ? w.config.policy.services[s] : null;
  const recommended = s ? caseSuggestions(row.research.sector, s, packet, row.id) : [];
  const [error, message] = useState("");
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!ids.length || ids.length > 2) return message("Choose one or two case lines.");
    const data = new FormData(e.currentTarget);
    const choices = {
      personalLine: text(data, "opening"),
      lineProof: readSource(data, "line"),
      ideaProof: readSource(data, "idea"),
      packet,
      caseIds: ids,
      serviceArea: text(data, "area"),
    };
    void save(
      {
        op: "edit",
        id: row.id,
        version: row.version,
        research: { projectIdea: text(data, "project") },
        choices,
      },
      "Draft saved. Check all three messages again.",
    );
  }
  return (
    <details className="ow-edit-copy">
      <summary>Edit opening, project and cases</summary>
      <form className="ow-stack" onSubmit={submit}>
        <Field
          label="Personal opening"
          hint="Ayaan writes the Tier A opening. Include only a fact supported by the saved passage."
        >
          <textarea name="opening" rows={4} defaultValue={choice.personalLine} maxLength={500} />
        </Field>
        {row.research.trigger && (
          <p className="ow-citation">
            <strong>Research prompt</strong> {row.research.trigger}
          </p>
        )}
        <SourceEditor
          k="line"
          label="Opening source"
          source={choice.lineProof.url ? choice.lineProof : row.research.evidence}
        />
        <Field
          label="Technical project for email 2"
          hint="Finish the sentence that starts with “One idea for this company”."
        >
          <textarea name="project" rows={4} maxLength={500} defaultValue={row.research.projectIdea} />
        </Field>
        <SourceEditor
          k="idea"
          label="Project source"
          source={choice.ideaProof.url ? choice.ideaProof : row.research.evidence}
        />
        <Field label="Area for email 3">
          <input name="area" defaultValue={choice.serviceArea || line?.area || ""} maxLength={80} />
        </Field>
        <Field label="Packet">
          <select
            value={packet}
            onChange={(e) => {
              const next = e.target.value as Packet;
              setPacket(next);
              setIds(s ? caseSuggestions(row.research.sector, s, next, row.id).map((item) => item.id) : []);
            }}
          >
            {packets.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </Field>
        <fieldset className="ow-cases">
          <legend>Case examples · {ids.length} of 2</legend>
          {cases
            .map((item) => exampleFor(item.id, packet))
            .filter((item) => !!item)
            .sort(
              (a, b) =>
                Number(recommended.some((e) => e.id === b.id)) -
                Number(recommended.some((e) => e.id === a.id)),
            )
            .map((item) => (
              <Check
                key={item.id}
                checked={ids.includes(item.id)}
                disabled={ids.length === 2 && !ids.includes(item.id)}
                onChange={(on) => {
                  setIds(on ? [...ids, item.id] : ids.filter((v) => v !== item.id));
                  message("");
                }}
              >
                <strong>{item.client}</strong>
                {recommended.some((e) => e.id === item.id) && <small>Suggested match</small>}
                {item.inPacket === "neither" && <small>Type only · Outside the packet</small>}
                <span>{item.text}</span>
              </Check>
            ))}
        </fieldset>
        {error && (
          <p role="alert" className="ow-alert">
            {error}
          </p>
        )}
        <Submit>Save and refresh preview</Submit>
      </form>
    </details>
  );
}
function PacketPanel() {
  const { w, co, upload, service } = useDesk();
  const { row, preview } = co!,
    pdf = row.packet;
  return (
    <Block
      title={preview.packet}
      detail={
        pdf ? pdf.company + " · " + pdf.pages + " pages" : "Editable source and checked export required."
      }
    >
      <div className="ow-stack">
        {pdf && (
          <>
            <a href={service.file(pdf.id, "packet")} target="_blank" rel="noreferrer" className="ow-pdf">
              <span aria-hidden="true">PDF</span>
              <span>
                {pdf.name}
                <small>Open the exact packet ↗</small>
              </span>
            </a>
            <small>Checked export · {pdf.digest.slice(0, 12)}</small>
          </>
        )}
        {w.actor.role !== "pm" && !row.suppressed && !row.enrollment && (
          <details>
            <summary>{pdf ? "Replace packet" : "Upload checked packet"}</summary>
            <form
              className="ow-stack"
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                form.set("id", row.id);
                form.set("version", String(row.version));
                form.set("kind", "packet");
                void upload(form, "Packet verified");
              }}
            >
              <Field label="Personalized PDF">
                <input name="file" type="file" accept="application/pdf,.pdf" required />
              </Field>
              <Field
                label="Matching verification file"
                hint="Choose the .pdf.json file created with the packet."
              >
                <input type="file" name="manifest" accept=".json,application/json" required />
              </Field>
              <Submit>Check packet</Submit>
            </form>
          </details>
        )}
      </div>
    </Block>
  );
}
export function Sequence() {
  const { w, co, show, save, busy, stale } = useDesk();
  const { row, preview: current, digest, receipt, approvedPreview } = co!;
  const approval = row.approval;
  const [original, setOriginal] = useState(!!approval);
  const [checks, setChecks] = useState<Set<string>>(new Set());
  const mail = original && approvedPreview ? approvedPreview : current;
  const attestations = [
    [
      "facts",
      "I verified the prospect facts, student description, case names and timing against the sources.",
    ],
    ["copy", "I read all three messages, including the opening, proposed project and referral area."],
    ["attachment", "I opened the PDF and checked every page, the company and sender details."],
    ["schedule", "I checked the sender, monitored inbox, To, Cc, Bcc, dates and local time zone."],
  ];
  const reviewing = !approval && row.stage === "Review";
  return (
    <div className="ow-reading">
      <div className="ow-stack">
        <Block
          title={original && approvedPreview ? "Approved sequence" : "Sequence preview"}
          detail={
            original && approvedPreview
              ? "Locked copy at approval"
              : "Proposed messages · No email is sent from this preview."
          }
        >
          {approvedPreview && (
            <Action onClick={() => setOriginal(!original)}>
              {original ? "Compare with current record" : "See approved copy"}
            </Action>
          )}
          <Messages mail={mail} />
        </Block>
      </div>
      <aside className="ow-stack">
        {w.actor.role !== "pm" && reviewing && !row.enrollment && !row.suppressed && (
          <Block title="Personalize">
            <CopyForm />
          </Block>
        )}
        <PacketPanel />
        <Block title={approval ? "Approval" : "Review checks"}>
          {approval ? (
            <div className="ow-stack">
              <p>
                <strong>{approval.actor}</strong> · {formatDate(approval.at, true)}
              </p>
              <p className="ow-meta">
                Sequence {approval.digest.slice(0, 12)} ·{" "}
                {approval.senderApproverId
                  ? "Approved by the verified sender"
                  : approval.confirmations + " of 2 delivery permissions"}
              </p>
              {approval.digest !== digest && (
                <p className="ow-warning">
                  The current record differs from the signed copy. Revoke and review it again.
                </p>
              )}
              {w.actor.principal &&
                !approval.senderApproverId &&
                approval.confirmations < 2 &&
                row.stage === "Approved" &&
                approval.digest === digest && (
                  <Action kind="primary" onClick={() => show("consent")}>
                    {approval.confirmations === 0 ? "Review exact draft" : "Review final permission"}
                  </Action>
                )}
              {w.actor.role !== "pm" && !row.enrollment && (
                <Action onClick={() => show("revoke")}>Revoke approval</Action>
              )}
            </div>
          ) : current.problems.length ? (
            <>
              <p className="ow-issue">
                {current.problems.length} {current.problems.length === 1 ? "issue blocks" : "issues block"}{" "}
                approval
              </p>
              <ul className="ow-list">
                {current.problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            </>
          ) : reviewing && w.actor.approver ? (
            <div className="ow-stack">
              {receipt ? (
                <>
                  <p>Preview reviewed · {digest.slice(0, 12)}</p>
                  <Action kind="primary" onClick={() => show("approve")}>
                    Review approval
                  </Action>
                </>
              ) : (
                <>
                  {attestations.map(([key, line]) => (
                    <Check
                      key={key}
                      checked={checks.has(key)}
                      onChange={(on) => {
                        const next = new Set(checks);
                        if (on) next.add(key);
                        else next.delete(key);
                        setChecks(next);
                      }}
                    >
                      {line}
                    </Check>
                  ))}
                  <Action
                    disabled={checks.size !== 4 || busy || stale}
                    kind="primary"
                    onClick={() =>
                      void save(
                        {
                          op: "review",
                          id: row.id,
                          version: row.version,
                          digest,
                          confirm: { facts: true, copy: true, attachment: true, schedule: true },
                        },
                        "Review recorded",
                      )
                    }
                  >
                    Record review ({checks.size}/4)
                  </Action>
                </>
              )}
            </div>
          ) : (
            <p>Only Ayaan can review for approval. Use Notes for feedback.</p>
          )}
        </Block>
        {row.enrollment && (
          <Block title="From Apollo">
            <dl className="ow-definition">
              <div>
                <dt>Status</dt>
                <dd>{row.enrollment.status}</dd>
              </div>
              <div>
                <dt>Step</dt>
                <dd>{row.enrollment.step}</dd>
              </div>
              <div>
                <dt>Next</dt>
                <dd>{formatDate(row.enrollment.nextAt)}</dd>
              </div>
            </dl>
          </Block>
        )}
      </aside>
    </div>
  );
}
export function ApprovalDialog() {
  const { co, panel, save } = useDesk();
  const { row, receipt, preview, digest, approvedPreview } = co!;
  const a = row.approval,
    consent = panel === "consent";
  const step = a?.confirmations === 1 ? 2 : 1;
  const title = consent
    ? step === 1
      ? "Confirm the exact draft"
      : "Grant final permission"
    : "Approve three messages";
  return (
    <Dialog title={title}>
      <p>
        {row.name} · {digest.slice(0, 12)}
      </p>
      {consent && step === 2 && (
        <p className="ow-warning">
          This is a separate permission for the exact approved sequence. Apollo may enroll it only after all
          release checks pass.
        </p>
      )}
      <Messages mail={approvedPreview ?? preview} />
      <form
        className="ow-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (consent && a)
            void save(
              { op: "confirm", id: row.id, version: row.version, approval: a.id, digest, step },
              step === 1 ? "Draft confirmed. Final permission is separate." : "Final permission recorded",
            );
          else if (receipt)
            void save(
              { op: "approve", items: [{ id: row.id, version: row.version, receipt }] },
              "Sequence approved",
            );
        }}
      >
        <Check required>
          {consent && step === 2
            ? "I give final permission for these messages to go to the exact recipients shown."
            : "I approve this exact recipient list, copy and attachment."}
        </Check>
        <Submit>{title}</Submit>
      </form>
    </Dialog>
  );
}

// What the "Automatic emails" page reads and does. The page shows one company
// at a time, and one press records the review and the approval of exactly the
// text that was on screen. The database still decides who may approve.
import { z } from "zod";
import { mutate, readCompany, readWorkspace } from "./workspace.ts";
import type { Identity, Runtime } from "./database.ts";
import { localClock, planningZone, roomMessage } from "./schedule.ts";
import { sendGroups, sendState, type SendState } from "../../app/member/outreach/send-queue.ts";

export type AutomaticRow = {
  id: string;
  name: string;
  state: SendState | "review";
  score: number | null;
  plannedDay: string | null;
};
export type AutomaticList = {
  rows: AutomaticRow[];
  counts: Record<string, number>;
  canApprove: boolean;
  isAdmin: boolean;
  version: number;
  paused: boolean;
  stop: "none" | "requested" | "confirmed";
  blockers: string[];
  // Why not everyone waiting goes out, or "".
  room: string;
};
export type AutomaticCompany = {
  id: string;
  name: string;
  version: number;
  digest: string;
  approved: boolean;
  to: string;
  from: string;
  signer: string;
  replyTo: string;
  zone: string;
  packetId: string | null;
  messages: { subject: string; body: string }[];
  problems: string[];
};

export async function automaticList(env: Runtime, user: Identity): Promise<AutomaticList> {
  const w = await readWorkspace(env, user);
  const c = w.config;
  const rows: AutomaticRow[] = [];
  for (const row of w.rows) {
    // Companies Ayaan or Giada email themselves never show up here.
    if (row.byHand) continue;
    // Only companies with a checked PDF and a verified address can be approved.
    const state = row.stage === "Review" ? (row.hasPdf && row.verified ? "review" : null) : sendState(row);
    if (state)
      rows.push({
        id: row.id,
        name: row.name,
        state,
        score: row.score,
        plannedDay: row.enrollment?.plannedDay ?? null,
      });
  }
  rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name));
  const counts = Object.fromEntries(
    ["review", ...sendGroups.map((g) => g.key)].map((k) => [k, rows.filter((r) => r.state === k).length]),
  );
  return {
    rows,
    counts,
    canApprove: c.delivery?.senderApproverId ? c.delivery.senderApproverId === user.id : w.actor.role !== "pm",
    isAdmin: w.actor.role === "admin",
    version: c.version,
    paused: c.frozen,
    stop: !c.killRequested ? "none" : c.killConfirmed ? "confirmed" : "requested",
    blockers: w.guard.blockers,
    room: roomMessage(
      w.guard.plan,
      // Companies already given a day are in the plan's own count.
      rows.filter((r) => r.state === "queued").length - w.guard.plan.queued,
      localClock(new Date(w.now), planningZone).day,
    ),
  };
}

export async function automaticCompany(env: Runtime, user: Identity, id: string): Promise<AutomaticCompany> {
  const v = await readCompany(env, user, id);
  // After approval show what was signed, not a fresh rendering.
  const mail = v.approvedPreview ?? v.preview;
  return {
    id,
    name: v.row.name,
    version: v.row.version,
    digest: v.digest,
    approved: !!v.row.approval,
    to: mail.to,
    from: mail.from,
    signer: mail.variables.signer_name,
    replyTo: mail.replyTo,
    zone: mail.zone,
    packetId: v.row.packet?.id ?? null,
    messages: mail.messages.map(({ subject, body }) => ({ subject, body })),
    problems: v.approvedPreview ? [] : mail.problems,
  };
}

const target = { id: z.string().min(1).max(120), version: z.number().int().min(1) };
export const automaticCommand = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("approve"), ...target, digest: z.string().length(64) }),
  z.strictObject({ op: z.literal("revoke"), ...target }),
  z.strictObject({ op: z.literal("pause"), version: target.version }),
  z.strictObject({ op: z.literal("resume"), version: target.version }),
]);
export async function runAutomatic(env: Runtime, user: Identity, data: unknown) {
  const cmd = automaticCommand.parse(data);
  if (cmd.op === "approve") {
    const { id, version, digest } = cmd;
    // The digest pins the text on screen. If anything changed, review refuses.
    const { value } = await mutate(env, user, {
      op: "review",
      id,
      version,
      digest,
      confirm: { facts: true, copy: true, schedule: true },
    });
    const { receipt } = value as { receipt: string };
    await mutate(env, user, { op: "approve", items: [{ id, version, receipt }] });
  } else if (cmd.op === "revoke") {
    await mutate(env, user, { op: "revoke", id: cmd.id, version: cmd.version, reason: "Approval withdrawn" });
  } else if (cmd.op === "pause") {
    await mutate(env, user, { op: "freeze", version: cmd.version });
  } else {
    await mutate(env, user, { op: "resume", version: cmd.version, acknowledge: true });
  }
  return { ok: true };
}

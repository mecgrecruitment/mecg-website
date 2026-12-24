import { columns, canEdit } from "./vocabulary.ts";
export { columns, canEdit };
import { z } from "zod";
import {
  choicesSchema,
  canonical,
  identity,
  manualContactSchema,
  policySchema,
  projectSchema,
  researchSchema,
  roles,
  humanStages,
  lockableKeys,
  type Actor,
  type Lead,
  type Stage,
  type Project,
  type Policy,
  type Contact,
} from "./policy.ts";
import { senderSchema, type PacketSummary, type Preview, type Sender } from "./mail.ts";
import type { Result } from "./targeting.ts";

export type Column = (typeof columns)[number];
export const savedView = z.strictObject({
  name: z.string().trim().min(1).max(48),
  query: z.string().max(160),
  filters: z.partialRecord(
    z.enum(["stage", "tier", "service", "pm", "owner", "origin"]),
    z.string().max(120),
  ),
  columns: z.array(z.enum(columns)).min(1).max(columns.length),
  sort: z.enum(columns),
  ascending: z.boolean(),
});
export type SavedView = z.infer<typeof savedView>;
const member = z.string().uuid();
const id = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-zA-Z0-9_-]+$/);
const revision = z.number().int().min(1);
const ref = { id, version: revision };
const domain = z.string().max(255).transform(canonical).pipe(z.string().min(1));
const note = z.string().trim().min(3).max(2000);
// Zod fills nested defaults even on partial objects. Only send the keys a
// human touched through the merge/lock path; reject all other keys.
function patch<S extends z.ZodRawShape>(schema: z.ZodObject<S>) {
  return z.record(z.string(), z.unknown()).transform((raw, ctx) => {
    const result = schema.partial().strict().safeParse(raw);
    if (!result.success) {
      for (const issue of result.error.issues)
        ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
      return z.NEVER;
    }
    return Object.fromEntries(
      Object.entries(result.data).filter(([key]) => Object.hasOwn(raw, key)),
    ) as Partial<z.infer<typeof schema>>;
  });
}
const company = z.strictObject({
  name: identity,
  domain,
  parent: domain.optional(),
  contact: manualContactSchema.optional(),
  research: patch(
    researchSchema.pick({
      website: true,
      evidence: true,
      service: true,
      trigger: true,
      projectIdea: true,
      warmReference: true,
      sector: true,
    }),
  ).optional(),
  owner: member.optional(),
  pm: member.optional(),
});
export type Entry = z.infer<typeof company>;
const leaderFields = patch(choicesSchema.omit({ personalAuthor: true }));
const researchFields = patch(
  researchSchema.omit({
    directoryStaff: true,
    sizeSignal: true,
    excluded: true,
    pausedPool: true,
    priorHold: true,
    conflict: true,
    otherCampaign: true,
    ledgerCheckedOn: true,
  }),
);
const attestation = z.strictObject({
  facts: z.literal(true),
  copy: z.literal(true),
  attachment: z.literal(true),
  schedule: z.literal(true),
});
const versioned = z.strictObject(ref);
export const commands = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("add"), entries: z.array(company).min(1).max(200), csv: z.boolean() }),
  z.strictObject({
    op: z.literal("edit"),
    ...ref,
    name: identity.optional(),
    research: researchFields.optional(),
    choices: leaderFields.optional(),
    unlock: z.array(z.enum(lockableKeys)).optional(),
  }),
  z.strictObject({
    op: z.literal("clearance"),
    ...ref,
    reason: note,
    checkedClients: z.literal(true),
    checkedSuppression: z.literal(true),
    checkedConversations: z.literal(true),
    releaseHold: z.boolean(),
  }),
  z.strictObject({
    op: z.literal("bulk"),
    rows: z.array(versioned).min(1).max(200),
    patch: patch(choicesSchema.pick({ owner: true, pm: true, packet: true })),
  }),
  z.strictObject({ op: z.literal("contact"), ...ref, contact: manualContactSchema }),
  z.strictObject({ op: z.literal("closeContact"), ...ref, reason: note }),
  z.strictObject({ op: z.literal("note"), ...ref, text: note, mentions: z.array(member).max(25) }),
  z.strictObject({ op: z.literal("project"), ...ref, details: projectSchema }),
  z.strictObject({ op: z.literal("stage"), ...ref, stage: z.enum(humanStages) }),
  z.strictObject({ op: z.literal("handled"), ...ref }),
  z.strictObject({ op: z.literal("cut"), ...ref, reason: note }),
  z.strictObject({ op: z.literal("suppress"), ...ref, reason: note }),
  z.strictObject({ op: z.literal("undo"), ...ref, change: z.string().regex(/^\d+$/) }),
  z.strictObject({ op: z.literal("view"), views: z.array(savedView).max(30) }),
  z.strictObject({ op: z.literal("review"), ...ref, digest: z.string().length(64), confirm: attestation }),
  z.strictObject({
    op: z.literal("approve"),
    items: z
      .array(z.strictObject({ ...ref, receipt: member }))
      .min(1)
      .max(20),
  }),
  z.strictObject({
    op: z.literal("confirm"),
    ...ref,
    approval: member,
    digest: z.string().length(64),
    step: z.literal(1),
  }),
  // The Send button. It queues one exact, already prepared Apollo draft.
  z.strictObject({
    op: z.literal("send"),
    ...ref,
    approval: member,
    digest: z.string().length(64),
  }),
  z.strictObject({ op: z.literal("unsend"), ...ref }),
  // Return-to-work follow-up (Email 2): schedule/reschedule (e.g. OOO), queue, undo, or skip.
  z.strictObject({
    op: z.literal("scheduleFollowUp"),
    ...ref,
    returnDay: z.iso.date(),
    offset: z.enum(["same_day", "next_business_day"]),
    source: z.enum(["ooo", "manual"]).optional(),
  }),
  z.strictObject({
    op: z.literal("sendFollowUp"),
    ...ref,
    approval: member,
    digest: z.string().length(64),
  }),
  z.strictObject({ op: z.literal("unsendFollowUp"), ...ref }),
  z.strictObject({ op: z.literal("skipFollowUp"), ...ref, reason: note }),
  z.strictObject({ op: z.literal("revoke"), ...ref, reason: note }),
  z.strictObject({
    op: z.literal("configure"),
    version: revision,
    policy: policySchema,
    sender: senderSchema.nullable(),
    wave: z.iso.date(),
    followUpDay: z.iso.date().optional(),
    returnOffset: z.enum(["same_day", "next_business_day"]).optional(),
  }),
  z.strictObject({
    op: z.literal("member"),
    id: member,
    version: revision.optional(),
    name: identity,
    email: z.email().regex(/^[^@]+@umich\.edu$/i),
    role: z.enum(roles),
    active: z.boolean(),
  }),
  z.strictObject({ op: z.literal("sync") }),
  z.strictObject({ op: z.literal("kill") }),
  z.strictObject({ op: z.literal("sample") }),
  z.strictObject({
    op: z.literal("spot"),
    version: revision,
    id,
    decision: z.enum(["agree", "reject"]),
    note,
  }),
  z.strictObject({
    op: z.literal("enrich"),
    rows: z.array(versioned).min(1).max(150),
    maxCredits: z.number().int().min(1).max(3000),
  }),
  z.strictObject({
    op: z.literal("confirmRegister"),
    version: revision,
    digest: z.string().regex(/^[a-f0-9]{64}$/),
    checkedClients: z.literal(true),
    checkedSuppression: z.literal(true),
    checkedConversations: z.literal(true),
  }),
  z.strictObject({
    op: z.literal("release"),
    version: revision,
    manifest: z.string().length(64),
    signOff: z.literal(true),
  }),
  z.strictObject({ op: z.literal("freeze"), version: revision }),
  z.strictObject({ op: z.literal("resume"), version: revision, acknowledge: z.literal(true) }),
]);
export type Command = z.infer<typeof commands>;
export type Row = Lead & {
  stage: Stage;
  reason: string;
  version: number;
  updated: string;
  respondedAt: string | null;
  handledAt: string | null;
  locks: string[];
  contactId: string | null;
  apolloId: string | null;
  accountId: string | null;
  provider: ProviderFields;
  enrollment: Enrollment | null;
  approval: Approval | null;
  dispatch: Dispatch | null;
  followUp: FollowUp | null;
  packet: PacketSummary | null;
  project: Project | null;
  provenance: Record<string, unknown> | null;
};
export type Enrollment = {
  id: string;
  status: string;
  step: number;
  nextAt: string | null;
  outOfOffice: boolean;
  sequenceId: string;
};
export type Approval = {
  id: string;
  actor: string;
  at: string;
  digest: string;
  confirmations: number;
  senderApproverId?: string;
};
// The first email of one approved sequence, from Apollo draft to delivery.
export type Dispatch = {
  state: "drafting" | "attach" | "ready" | "requested" | "sending" | "sent" | "failed" | "blocked";
  requestedAt: string | null;
  requestedBy: string | null;
  sentAt: string | null;
  problem: string | null;
};
// The return-to-work follow-up (Email 2) managed by the dashboard and worker.
export type FollowUp = {
  state: "scheduled" | "ready" | "requested" | "sending" | "sent" | "failed" | "blocked" | "skipped";
  sendDay: string;
  returnDay: string | null;
  returnOffset: "same_day" | "next_business_day";
  source: "wave" | "ooo" | "manual";
  threadId: string | null;
  requestedAt: string | null;
  requestedBy: string | null;
  sentAt: string | null;
  problem: string | null;
};
// Enough to enroll the contact and build the draft. Apollo's first step is
// manual, so this permission alone cannot deliver anything.
export function preparationConfirmed(approval: Approval, senderApproverId?: string) {
  if (senderApproverId) return approval.senderApproverId === senderApproverId;
  return !approval.senderApproverId && approval.confirmations >= 1;
}
export function deliveryConfirmed(approval: Approval, senderApproverId?: string) {
  if (senderApproverId) return approval.senderApproverId === senderApproverId;
  return !approval.senderApproverId && approval.confirmations === 2;
}
export type ProviderFields = {
  stage?: string;
  owner?: string;
  lastSync?: string;
  emailStatus?: string;
  sentAt?: string;
  repliedAt?: string;
  bouncedAt?: string;
  thread?: string;
  custom?: Record<string, string>;
  labels?: string[];
};
export type Person = Actor & { active: boolean; version: number };
export type Sample = {
  digest: string;
  items: {
    id: string;
    kind: "pass" | "cut";
    decision?: "agree" | "reject";
    note?: string;
    actor?: string;
    at?: string;
  }[];
};
export type Config = {
  version: number;
  policy: Policy;
  sender: Sender | null;
  wave: string;
  followUpDay: string;
  returnOffset: "same_day" | "next_business_day";
  frozen: boolean;
  killRequested: string | null;
  killConfirmed: string | null;
  syncRequested: string | null;
  sample: Sample | null;
  release: { manifest: string; by: string; at: string } | null;
  providerManifest: string | null;
  register: {
    digest: string;
    date: string;
    clients: number;
    conversations: number;
    campaigns: number;
    matched: number;
  } | null;
  registerConfirmation: { digest: string; by: string; at: string } | null;
  delivery: {
    slots: 1 | 2;
    limit: number;
    other: number;
    zones: string[];
    exact: boolean;
    senderApproverId?: string;
    senderDigest?: string;
  } | null;
};
export type Timeline = {
  id: string;
  kind: string;
  time: string;
  seen: string;
  data: {
    due?: string;
    status?: string;
    step?: number;
    thread?: string;
    headline?: string;
    reason?: string;
    label?: string;
    [key: string]: unknown;
  };
};
export type History = {
  id: string;
  actor: string;
  action: string;
  time: string;
  before: unknown;
  after: unknown;
  reversible: boolean;
  revision: number;
};
export type Note = { id: string; author: string; text: string; mentions: string[]; time: string };
export type FileMeta = { id: string; name: string; time: string; author: string; bytes: number };
export type CompanyView = {
  sponsorPlan: string;
  row: Row;
  result: Result;
  preview: Preview;
  digest: string;
  receipt: string | null;
  approvedPreview: Preview | null;
  history: History[];
  activities: Timeline[];
  notes: Note[];
  files: FileMeta[];
  pastContacts: { closed: string; person: Contact }[];
  packetHistory: PacketSummary[];
};
export type SummaryRow = Pick<
  Row,
  | "id"
  | "name"
  | "domain"
  | "version"
  | "stage"
  | "origin"
  | "updated"
  | "respondedAt"
  | "handledAt"
  | "project"
  | "enrollment"
  | "approval"
  | "dispatch"
  | "followUp"
> & {
  tier: Result["tier"];
  score: number | null;
  service: Lead["research"]["service"];
  owner: string;
  pm: string;
  reason: string;
  rank: number | null;
  reviewOrder: number | null;
  packet: Preview["packet"] | null;
  status: string;
  nextAt: string | null;
  verified: boolean;
  sent: boolean;
  response?: import("./response.ts").WindowStatus;
  replied: boolean;
  bounced: boolean;
  called: boolean;
  approved: boolean;
  hasPdf: boolean;
  alum: boolean;
  thread: string | null;
  reviewed: string | null;
  outOfOffice: boolean;
  packetSent: string | null;
  sentGroup: { tier: string; service: string; packet: string } | null;
};
export type SyncRun = {
  id: string;
  time: string;
  finished: string | null;
  mode: string;
  status: string;
  pulled: number;
  pushed: number;
  failed: number;
  credits: { used: number | null; remaining: number | null; cycle?: string } | null;
  problem: string | null;
};
export type Workspace = {
  actor: Actor;
  now: string;
  test: boolean;
  config: Config;
  people: Person[];
  views: SavedView[];
  rows: SummaryRow[];
  runs: SyncRun[];
  alerts: { id: string; company: string | null; kind: string; time: string }[];
  tasks: (Timeline & { company: string })[];
  guard: {
    plan: import("./schedule.ts").DeliveryPlan;
    tests: string[];
    missing: string[];
    manifest: string;
    blockers: string[];
    sampleNeeded: boolean;
    sampleComplete: boolean;
    connection: boolean;
  };
};
export class Refused extends Error {
  status: number;
  constructor(message: string, status = 422) {
    super(message);
    this.status = status;
  }
}
export function check(condition: unknown, message: string, status = 422): asserts condition {
  if (!condition) throw new Refused(message, status);
}
export function uniqueRefs(values: { id: string }[]) {
  check(
    new Set(values.map((o) => o.id)).size === values.length,
    "Each company may appear only once in this action.",
  );
}

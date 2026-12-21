import { day, services } from "./quality";

// One campaign at a time. A random code identifies a parent across all of its
// subsidiaries and follow-ups. Only closed categories can enter this report.
export const segments = {
  route: { intro: "Introduction", direct: "Direct", unknown: "Unknown" },
  opening: {
    milestone: "Company news",
    workflow: "Workflow question",
    other: "Other opening",
    unknown: "Unknown",
  },
  case_used: { yes: "Case mentioned", no: "No case", unknown: "Unknown" },
  service: { ...services, unknown: "Unknown" },
  packet: {
    software: "Software & engineering",
    strategy: "Strategy & supply chain",
    none: "No packet",
    unknown: "Unknown",
  },
  tier: { A: "A", B: "B", C: "C", unknown: "Unknown" },
  evidence: {
    announcement: "Company announcement",
    publication: "Publication",
    other: "Other evidence",
    unknown: "Unknown",
  },
};
export const segmentLabels = {
  route: "Contact route",
  opening: "Opening line",
  case_used: "Case reference",
  service: "Service line",
  packet: "Packet",
  tier: "Campaign tier",
  evidence: "Evidence type",
};
export type Segment = keyof typeof segments;

export const deliveryOptions = [
  "delivered",
  "hard_bounce",
  "failed",
  "unknown",
];
export const replyOptions = [
  "positive",
  "referral",
  "declined",
  "other",
  "automatic",
  "none",
  "unknown",
];
export const flags = ["yes", "no", "unknown"];
export const csvHeader = [
  "parent_id",
  "attempted_on",
  "delivery",
  "delivered_on",
  "observed_through",
  "reply_21d",
  "meeting_21d",
  "opt_out_21d",
  ...Object.keys(segments),
].join(",");
export const windowDays = 21;
export const maxBytes = 2 * 1024 * 1024;
export type Outcome = Record<Segment, string> & {
  delivery: string;
  progress: "unconfirmed" | "undelivered" | "waiting" | "missing" | "complete";
  reply: string;
  booked: boolean;
  optOut: boolean;
};

// This intentionally accepts only the template, without free text. Quoting
// simple fields is allowed for spreadsheet exports. Never echo a rejected cell.
function fields(line: string) {
  return line
    .split(",")
    .map((value) => value.trim().replace(/^"([^"]*)"$/, "$1"));
}

export function readOutcomes(text: string, asOf: string): Outcome[] {
  const now = day(asOf);
  if (!Number.isFinite(now)) throw Error("Invalid reporting date.");
  if (text.length > maxBytes) throw Error("Choose a CSV smaller than 2 MB.");
  const [header, ...lines] = text.trim().split(/\r?\n/);
  if (fields(header).join(",") !== csvHeader || !lines.length)
    throw Error(
      "Use the empty template with its original columns and add at least one company.",
    );
  const seen = new Set<string>();
  return lines.map((line, index) => {
    function reject(reason: string): never {
      throw Error("Row " + (index + 2) + " · " + reason);
    }
    const values = fields(line);
    if (values.length !== csvHeader.split(",").length)
      reject("Check the number of columns.");
    const [
      id,
      attempt,
      delivery,
      delivered,
      observed,
      reply,
      meeting,
      optOut,
      route,
      opening,
      case_used,
      service,
      packet,
      tier,
      evidence,
    ] = values;
    if (!/^P[A-Z0-9]{7,15}$/.test(id))
      reject(
        "Use an anonymous parent code starting with P and 7 to 15 uppercase letters or digits.",
      );
    if (seen.has(id))
      reject("Duplicate parent. Combine subsidiaries and follow-ups first.");
    seen.add(id);
    const start = day(attempt),
      end = day(observed),
      arrival = day(delivered);
    if (!(start <= end && end <= now))
      reject(
        "Check the first attempt and last observed dates. Use YYYY-MM-DD through today.",
      );
    if (!deliveryOptions.includes(delivery))
      reject("Choose a listed delivery status.");
    const group = {
      route,
      opening,
      case_used,
      service,
      packet,
      tier,
      evidence,
    };
    for (const key of Object.keys(segments) as Segment[]) {
      if (!Object.hasOwn(segments[key], group[key]))
        reject("Choose a listed value for " + key + ".");
    }
    if (
      !replyOptions.includes(reply) ||
      !flags.includes(meeting) ||
      !flags.includes(optOut)
    )
      reject(
        "Use a listed reply category and yes, no or unknown for meetings and opt-outs.",
      );
    const result = {
      ...group,
      delivery,
      reply,
      booked: meeting === "yes",
      optOut: optOut === "yes",
    };
    if (delivery !== "delivered") {
      if (delivered || [reply, meeting, optOut].some((x) => x !== "unknown"))
        reject(
          "Without confirmed delivery leave delivered_on empty and set all three outcomes to unknown.",
        );
      return {
        ...result,
        progress: delivery === "unknown" ? "unconfirmed" : "undelivered",
      };
    }
    if (!(arrival >= start && arrival <= end))
      reject(
        "A confirmed delivery needs a date between the first attempt and last observation.",
      );
    if (now - arrival < windowDays) return { ...result, progress: "waiting" };
    if (
      end - arrival < windowDays - 1 ||
      [reply, meeting, optOut].includes("unknown")
    )
      return { ...result, progress: "missing" };
    return { ...result, progress: "complete" };
  });
}

export const targets = [
  { key: "human", name: "Human replies", goal: 20 },
  { key: "positive", name: "Positive replies", goal: 10 },
  { key: "booked", name: "Meetings booked", goal: 5 },
  { key: "bounce", name: "Hard bounces", goal: 2 },
] as const;

// Wilson score interval for an observed proportion. The range reflects sample
// size only. Selection effects and gaps in the source data remain possible.
export function rate(count: number, total: number) {
  if (total === 0) return null;
  const z = 1.959963984540054;
  const p = count / total;
  const center = p + (z * z) / (2 * total);
  const spread = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total);
  const scale = 1 + (z * z) / total;
  return {
    count,
    total,
    fraction: p,
    low: Math.max(0, (center - spread) / scale),
    high: Math.min(1, (center + spread) / scale),
  };
}

export function summarize(rows: Outcome[]) {
  const complete = rows.filter((row) => row.progress === "complete");
  const unconfirmed = rows.filter(
    (row) => row.progress === "unconfirmed",
  ).length;
  const missing = rows.filter((row) => row.progress === "missing").length;
  const positive = complete.filter((row) => row.reply === "positive").length;
  const replies = complete.filter((row) =>
    ["positive", "referral", "declined", "other"].includes(row.reply),
  );
  return {
    attempts: rows.length,
    delivered: rows.filter((row) => row.delivery === "delivered").length,
    unconfirmed,
    waiting: rows.filter((row) => row.progress === "waiting").length,
    missing,
    // Simple bounds across mature deliveries. They are neither a rate for all
    // attempted companies nor probabilities assigned to incomplete records.
    sensitivity:
      missing && complete.length
        ? {
            low: positive / (complete.length + missing),
            high: (positive + missing) / (complete.length + missing),
          }
        : null,
    complete: complete.length,
    human: rate(replies.length, complete.length),
    positive: rate(positive, complete.length),
    booked: rate(complete.filter((row) => row.booked).length, complete.length),
    bounce: rate(
      rows.filter((row) => row.delivery === "hard_bounce").length,
      rows.length - unconfirmed,
    ),
    referrals: complete.filter((row) => row.reply === "referral").length,
    optOuts: rows.filter((row) => row.optOut).length,
  };
}

// The comparison is deliberately descriptive. No names, contact details or
// stable parent IDs are retained by the report or joined to research records.
export type Comparison = Partial<
  Pick<Outcome, "service" | "evidence" | "route">
>;
export function comparable(rows: Outcome[], filters: Comparison) {
  return rows.filter(
    (row) =>
      (!filters.service || row.service === filters.service) &&
      (!filters.evidence || row.evidence === filters.evidence) &&
      (!filters.route || row.route === filters.route),
  );
}

export function projectHistory(
  rows: Outcome[],
  service: string | undefined,
  kind: string | undefined,
  route = "",
) {
  if (
    !service ||
    !Object.hasOwn(services, service) ||
    (kind !== "Announcement" && kind !== "Publication")
  )
    return null;
  const evidence = kind === "Announcement" ? "announcement" : "publication";
  return summarize(comparable(rows, { service, evidence, route }));
}

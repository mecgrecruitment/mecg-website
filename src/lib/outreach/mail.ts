import { z } from "zod";
import { caseSuggestions, exampleFor, followUpExample } from "./cases.ts";
import { identity, packets, proof, type Lead, type Policy, type Packet } from "./policy.ts";
import type { Result } from "./targeting.ts";
import {
  earliestWaveDay,
  inBreak,
  isPreChristmasWave,
  isWeekday,
  plannedDates,
  restartDay,
  returnDay,
  waveDay,
} from "./schedule.ts";

export const senderSchema = z.strictObject({
  name: identity,
  title: identity,
  email: z.email(),
  replyTo: z.email(),
  monitored: z.boolean(),
});
export type Sender = z.infer<typeof senderSchema>;
export type PacketSummary = {
  id: string;
  name: string;
  digest: string;
  packet: Packet;
  company: string;
  sender: Sender;
  pages: number;
  sourceHash: string;
  checked: boolean;
  synthetic: boolean;
};
export type Preview = {
  to: string;
  from: string;
  replyTo: string;
  cc: string[];
  bcc: string[];
  zone: string;
  packet: Packet;
  pdf: PacketSummary | null;
  cases: string[];
  messages: { subject: string; body: string; day: string; thread: boolean; attachments: string[] }[];
  problems: string[];
  variables: Record<string, string>;
};
const placeholder = /[\[\]{}<>]|(?:TBD|TODO|INSERT HERE|lorem ipsum)\b/i;
const normalize = (value: string) =>
  value
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[‐‑‒–—−_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const price =
  /(?:\b(?:pric(?:e[ds]?|ing)|fees?|budgets?|pay(?:ing|ments?)?|paid|unpaid|pro\s*bono|free|gratis|complimentary|no\s*cost|costless|rates?|discounts?|hourly|dollars?|USD|money|charges?|compensation|cost(?:s|ing)?|retainers?|inexpensive|cheaper|affordable)\b|[$€£¥₹]|\b\d+\s*(?:k|bucks)\b)/i;
const incorrectIdentity =
  /\b(?:on behalf of|represent(?:s|ing)?|part of|sponsored by|affiliated with|from|official(?:ly)?(?: of)?|writing for)\s+(?:the )?(?:university of michigan|u ?m\b|umich\b|michigan university|michigan engineering\b)|\b(?:faculty|professional (?:consultants?|firm)|university staff|university backed|official partner|university approved)\b/i;
const falseFamiliarity =
  /\b(?:as (?:we|you) (?:discussed|agreed|spoke|mentioned|requested|promised)|following (?:our|your)|per (?:our|your)|great (?:meeting|speaking|connecting)|connect(?:ed)? (?:with you )?(?:earlier|last)|we met|our (?:last |previous )?(?:conversation|meeting|call)|thanks for (?:speaking|chatting|meeting)|reconnect|referred (?:me|us|you)|mutual friend|long time fan|fellow alum)\b/i;
const urgency =
  /\b(?:urg(?:ent|ency)|act now|limited (?:time|slots?|spots?)|last chance|only \d+ (?:spots?|slots?)|deadline|immediately|slots? left|asap|expires?|today only|reply (?:by|today)|final notice)\b/i;
const praise =
  /\b(?:exciting|amazing|impressive|incredible|industry.leading|world.class|game.chang\w+|best.in.class|thrilled|admire|revolutionary|congratulations|inspired|innovative leader)\b/i;
export function screenText(value: string) {
  const text = normalize(value),
    issues: string[] = [];
  if (price.test(text)) issues.push("Remove pricing or compensation language");
  if (incorrectIdentity.test(text)) issues.push("Do not speak for the university or a firm");
  if (falseFamiliarity.test(text)) issues.push("Remove unverified familiarity or referrals");
  if (urgency.test(text)) issues.push("Remove unsupported urgency");
  if (praise.test(text)) issues.push("Replace praise with a documented fact");
  if (
    placeholder.test(text) ||
    /[\r\n\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(value)
  )
    issues.push("Remove placeholders, line breaks or hidden formatting");
  if (/https?:\/\/|\bwww\.|@[\w.]+/i.test(text))
    issues.push("Remove unapproved links or addresses from editable text");
  return issues;
}
function supportedNumbers(text: string, quotes: string) {
  const numbers = (s: string) => normalize(s).match(/\d[\d,]*(?:\.\d+)?(?:\s?%|[KMB]\b)?/gi) ?? [];
  const confirmed = new Set(numbers(quotes));
  return numbers(text).every((value) => confirmed.has(value));
}
export function packetName(company: string, packet: Packet) {
  return "MECG x " + company + " - " + packet + ".pdf";
}
export function sameSender(a: Sender, b: Sender) {
  return (
    a.name === b.name &&
    a.title === b.title &&
    a.email === b.email &&
    a.replyTo === b.replyTo &&
    a.monitored === b.monitored
  );
}
export const variableNames = [
  "mecg_id",
  "tier",
  "service_line",
  "packet_type",
  "packet_link",
  "personal_line",
  "service_line_phrase",
  "service_line_area",
  "case_line_1",
  "case_line_2",
  "case_line_3",
  "project_idea",
  "prospect_name",
] as const;

// Legal suffixes read badly in a greeting. The stored company name stays as it is.
export function plainName(name: string) {
  const short = name
    .replace(/\s*\((?:United States|USA?|U\.S\.)\)\s*$/i, "")
    .replace(/,?\s+(?:Inc|Incorporated|LLC|L\.L\.C|Ltd|Corp)\.?\s*$/i, "")
    .trim();
  return short || name;
}
// One source for both preview and the Apollo template contract. Render one or
// two bullet variants explicitly. Do not let missing values become empty bullets.
// Offer the range of work and let the reader pick. The researched project idea
// is preparation for the call, so it never appears in an email.
export function templates(v: Record<string, string>, sender: Sender, first: string) {
  const sign = sender.name,
    role = sender.title,
    company = v.prospect_name;
  return [
    {
      subject: `${company} and a Michigan student team`,
      body: `Hi ${first},

${v.personal_line}

I'm ${sign}, ${role} at the Michigan Engineering Consulting Group (MECG), a student-run group of 80+ University of Michigan engineering and data students. Small teams of us work with companies for anywhere from a few weeks to a semester. ${v.case_line_2 ? "Two recent projects" : "One recent project"}:
- ${v.case_line_1}${v.case_line_2 ? "\n- " + v.case_line_2 : ""}

You know ${company} far better than we do. Is there a software, data, product or operations project on your list that could use an extra team this winter? If you or someone you know there has one in mind, I'd be glad to set up a short call in January. I've attached a short overview with more examples.

If not, just tell me and I won't follow up.

Best,
${sign}
${role}, Michigan Engineering Consulting Group
mecgmichigan.com`,
    },
    {
      subject: "",
      body: `Hi ${first},

Following up on my earlier note in case it got buried.

One more example, since our projects don't all look alike: ${v.case_line_3}

We put teams together in January. If anything at ${company} comes to mind, a quick call is usually enough for us to tell you honestly whether it's a good fit for a student team.

Best,
${sign}`,
    },
    {
      subject: "",
      body: `Hi ${first},

Last note from me so I'm not crowding your inbox. If this winter doesn't work, or someone else at ${company} would be the right person to ask, a name would help a lot.

Either way, thanks for reading.

${sign}`,
    },
  ];
}

export type MailContext = {
  policy: Policy;
  sender: Sender | null;
  approverId: string;
  approverIds?: string[];
  asOf: string;
  start: string;
  followUpDay?: string;
  packet: PacketSummary | null;
  test: boolean;
  duplicate: boolean;
};
export function preview(c: Lead, r: Result, ctx: MailContext): Preview {
  const problems: string[] = [];
  const { choices, contact, research } = c;
  const service = research.service ? ctx.policy.services[research.service] : null;
  const packet = choices.packet ?? service?.packet ?? packets[0];
  const file = ctx.packet;
  if (r.gate.status !== "pass") problems.push(...r.gate.issues);
  if (!["A", "B"].includes(r.tier)) problems.push("A verified, ranked company is required");
  if (!r.verified || !contact) problems.push("Verify one eligible work address through Apollo");
  if (ctx.duplicate) problems.push("Another contact or enrollment is open for this company");
  if (!service) problems.push("Choose the technical service and packet");
  if (!ctx.sender?.monitored || !senderSchema.safeParse(ctx.sender).success)
    problems.push("Confirm the real sender and monitored reply inbox");
  if (!ctx.test && c.origin === "synthetic") problems.push("Synthetic leads cannot be released");
  if (
    inBreak(ctx.start, returnDay) ||
    ctx.start < earliestWaveDay ||
    ctx.start < ctx.asOf ||
    !isWeekday(ctx.start)
  )
    problems.push("Choose a future weekday outside the holiday break");
  if (!isPreChristmasWave(ctx.start) && ctx.start !== returnDay && ctx.start !== restartDay)
    problems.push("Replace the date-specific winter copy before a later wave");
  if (ctx.followUpDay && (ctx.followUpDay < returnDay || !isWeekday(ctx.followUpDay)))
    problems.push("Choose a weekday on or after January 4 for the return-to-work follow-up");
  if (r.tier !== "A" && isPreChristmasWave(ctx.start))
    problems.push(ctx.start === waveDay ? "December 23 is for Tier A only" : "Pre-Christmas sends are for Tier A only");
  if (!choices.personalLine.trim()) problems.push("Write a personal opening");
  const approvers = ctx.approverIds?.length ? ctx.approverIds : ctx.approverId ? [ctx.approverId] : [];
  if (r.tier === "A" && (!approvers.length || !approvers.includes(choices.personalAuthor)))
    problems.push("Ayaan must write or revise the Tier A opening");
  if (!proof(choices.lineProof, ctx.asOf)) problems.push("Save the source and passage behind the opening");
  if (!proof(choices.ideaProof, ctx.asOf)) problems.push("Save the source and passage behind the project");
  if (
    !supportedNumbers(choices.personalLine, choices.lineProof.quote) ||
    !supportedNumbers(research.projectIdea, choices.ideaProof.quote)
  )
    problems.push("A number in the draft is missing from its source");
  if (
    !file?.checked ||
    !ctx.sender ||
    file.company !== c.name ||
    !sameSender(ctx.sender, file.sender) ||
    file.packet !== packet ||
    file.name !== packetName(c.name, packet) ||
    (!ctx.test && file.synthetic)
  )
    problems.push("Attach a checked packet for this company and sender");
  const ids = choices.caseIds.length
    ? choices.caseIds
    : service && research.service
      ? caseSuggestions(packet).map((m) => m.id)
      : [];
  const selected = ids.map((id) => exampleFor(id, packet));
  if (!ids.length || ids.length > 2 || new Set(ids).size !== ids.length || selected.some((item) => !item))
    problems.push("Choose one or two distinct examples from the matching case library");
  if (!selected.some((item) => item && item.inPacket !== "neither"))
    problems.push("Include an example from the attached packet");
  if (!followUpExample(ids, packet)) problems.push("Choose a different example for email 2");
  const sender = ctx.sender ?? {
    name: "[sender]",
    email: "",
    title: "[role]",
    replyTo: "",
    monitored: false,
  };
  const variables: Record<(typeof variableNames)[number], string> = {
    mecg_id: c.id,
    tier: r.tier,
    service_line: service?.name ?? "",
    packet_type: packet,
    packet_link: "",
    personal_line: choices.personalLine,
    service_line_phrase: service?.phrase ?? "",
    service_line_area: choices.serviceArea || service?.area || "",
    case_line_1: selected[0]?.text ?? "",
    case_line_2: selected[1]?.text ?? "",
    case_line_3: followUpExample(ids, packet)?.text ?? "",
    project_idea: research.projectIdea.replace(/[.!?]+$/u, ""),
    prospect_name: plainName(c.name),
  };
  // Only immutable case-library outcomes may refer to financial figures.
  const phrase = variables.service_line_phrase;
  for (const field of [
    c.name,
    contact?.first ?? "",
    sender.name,
    sender.title,
    variables.personal_line,
    variables.project_idea,
    variables.service_line_area,
    phrase,
  ])
    problems.push(...screenText(field));
  const dates = plannedDates(ctx.start, ctx.followUpDay);
  const messages = templates(variables, sender, contact?.first ?? "[name]").map((mail, i) => ({
    ...mail,
    day: dates[i],
    thread: i > 0,
    attachments: i === 0 && file ? [file.name] : [],
  }));
  if (messages.some((m) => placeholder.test(m.subject + m.body)))
    problems.push("Resolve all missing fields before approval");
  return {
    to: contact?.address ?? "",
    from: sender.email,
    replyTo: sender.replyTo,
    cc: [],
    bcc: [],
    zone: contact?.zone ?? "",
    packet,
    pdf: file,
    cases: ids,
    messages,
    problems: [...new Set(problems)],
    variables,
  };
}

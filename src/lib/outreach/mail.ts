import { z } from "zod";
import { emailCases, exampleFor, followUpExample } from "./cases.ts";
import {
  identity,
  packets,
  type Lead,
  type Policy,
  type Packet,
} from "./policy.ts";
import type { Result } from "./targeting.ts";

export const senderSchema = z.strictObject({
  name: identity,
  title: identity,
  email: z.email(),
  replyTo: z.email(),
  monitored: z.boolean(),
});
export type Sender = z.infer<typeof senderSchema>;
export const packetSigner = z.strictObject({ name: identity, title: identity, email: z.email() });
export type PacketSigner = z.infer<typeof packetSigner>;
export type PacketSummary = {
  id: string;
  name: string;
  digest: string;
  packet: Packet;
  // As printed on the PDF. The address is the signer's own, not the mailbox.
  signer: PacketSigner;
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
  // Days Apollo waits before each step. No step is tied to a calendar date:
  // the daily plan decides when email 1 goes out.
  messages: {
    subject: string;
    body: string;
    wait: number;
    thread: boolean;
    attachments: string[];
  }[];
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
// Money talk about our own terms. Ordinary project language ("supplier costs",
// "rate limiter", "payment reconciliation") has to get through.
const price = new RegExp(
  [
    // Words that are about terms wherever they appear.
    String.raw`\b(?:pro\s*bono|free|gratis|complimentary|unpaid|paid|pay(?:ing)?|fees?|price[ds]?|discount(?:s|ed)?|affordable|inexpensive|cheaper|costless|retainers?|compensation|money|dollars?|USD)\b`,
    String.raw`\bbudget(?:s|ed)?\b(?!\s+(?:track\w*|plan\w*|forecast\w*|report\w*|data|models?|tools?|dashboards?|variances?)\b)`,
    String.raw`\bpricing\b(?!\s+(?:engines?|models?|data|tools?|systems?|logic|rules|api|software|platforms?|analytics|optimization|calculators?|tables?|sheets?|pipelines?|workflows?)\b)`,
    // Words that are about terms only in these phrases.
    String.raw`\b(?:our|my)\s+(?:(?:low|hourly|flat|student|day|weekly|usual|standard|billing)\s+)?(?:rates?|costs?|pricing|charges?|payments?)\b`,
    String.raw`\b(?:hourly|billing|consulting|student|day|flat|reduced)\s+(?:rates?|charges?|costs?)\b|\bpayment terms\b`,
    String.raw`\b(?:no|zero)\s+(?:(?:extra|additional)\s+)?(?:costs?|charges?)\b|\bcost free\b|\bat cost\b(?!\s+per\b)`,
    String.raw`\bcosts?\s+(?:to\s+(?:you|your)|you|nothing)\b|(?:\bnot|n['’]t)\s+cost\b`,
    String.raw`\b(?:we|i)\s+(?:(?:will|would|do|can|may)\s+)?(?:charge|bill)\b`,
    String.raw`[$€£¥₹]|\b\d+\s*(?:k|bucks)\b`,
  ].join("|"),
  "i",
);
// Removed before the money check: "hands-free", free open source software and
// round amounts such as "$40M" (numbers are checked against the source).
const notTerms = [
  /\b(?!(?:cost|charge|fee|price|risk|for|totally|completely)\b)\p{L}+[-‐‑]free\b/giu,
  /\bopen[- ]source(?:d)?\s+(?:and\s+)?free(?:\s+(?:for|to)\s+(?:developers|use))?\b|\bfree\s+and\s+open[- ]source\b|\bfree\s+(?:for|to)\s+developers\b/gi,
  /[$€£]\s?\d[\d,.]*\s?(?:[MB]|bn|million|billion)\b\+?/gi,
];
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
  if (
    price.test(
      normalize(notTerms.reduce((t, safe) => t.replace(safe, " "), value)),
    )
  )
    issues.push("Remove pricing or compensation language");
  if (incorrectIdentity.test(text))
    issues.push("Do not speak for the university or a firm");
  if (falseFamiliarity.test(text))
    issues.push("Remove unverified familiarity or referrals");
  if (urgency.test(text)) issues.push("Remove unsupported urgency");
  if (praise.test(text)) issues.push("Replace praise with a documented fact");
  if (
    placeholder.test(text) ||
    /[\r\n\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(
      value,
    )
  )
    issues.push("Remove placeholders, line breaks or hidden formatting");
  if (/https?:\/\/|\bwww\.|@[\w.]+/i.test(text))
    issues.push("Remove unapproved links or addresses from editable text");
  return issues;
}
export function packetName(company: string, packet: Packet) {
  return "MECG x " + company + " - " + packet + ".pdf";
}
// The automatic list shares one general PDF per packet type and signer.
export function generalPacketName(packet: Packet, signer: string) {
  return "MECG overview - " + packet + " - " + signer + ".pdf";
}
export function signedBy(sender: Pick<Sender, "name" | "title"> | null, signer: PacketSigner) {
  return !!sender && sender.name === signer.name && sender.title === signer.title;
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
  "signer_name",
] as const;

// Legal suffixes read badly in a greeting. The stored company name stays as it is.
export function plainName(name: string) {
  const short = name
    .replace(/\s*\((?:United States|USA?|U\.S\.)\)\s*$/i, "")
    .replace(/,?\s+(?:Inc|Incorporated|LLC|L\.L\.C|Ltd|Corp)\.?\s*$/i, "")
    .trim();
  return short || name;
}
// Project verbs that may arrive capitalized. Anything else keeps its capital,
// so acronyms and names ("AI", "SKU", "Salesforce") survive.
const verbs = new Set(
  (
    "add analyze assess audit automate benchmark build check classify clean compare connect create cut " +
    "define deliver design detect develop document draft estimate evaluate explore extract flag forecast " +
    "generate identify implement improve integrate investigate link map match measure merge migrate model " +
    "monitor optimize parse pilot plan predict produce prototype quantify rank reconcile redesign reduce " +
    "research review route run score segment set simulate size standardize study summarize survey test " +
    "track trace turn validate visualize write a an the"
  ).split(" "),
);
const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;
// The saved idea, shaped to sit mid-sentence. A long test spec is cut to its
// first clause here; the saved text stays whole.
export function emailIdea(saved: string) {
  const trim = (s: string) => s.trim().replace(/[\s.!?,;:]+$/u, "");
  // Email 1 already asks for a better idea, so drop endings such as
  // ", or whatever else on your winter list needs a team".
  let idea = trim(
    saved.replace(
      /,\s+or\s+(?:whatever|whichever|another|a different|some other)\b.*$/iu,
      "",
    ),
  );
  const cut = (at: RegExp) => {
    const head = trim(idea.split(at)[0]);
    if (wordCount(head) >= 4) idea = head;
  };
  if (wordCount(idea) > 25)
    cut(
      /[;:.]\s|\s[—–]\s|,\s+(?=(?:\w+ing|so|then|while|where|which|without|with|including)\b)/u,
    );
  if (wordCount(idea) > 30) cut(/,\s/u);
  return idea.replace(/^[A-Z][a-z]*(?![\w-])/u, (w) =>
    verbs.has(w.toLowerCase()) ? w.toLowerCase() : w,
  );
}
// One source for both preview and the Apollo template contract. Render one or
// two bullet variants explicitly. Do not let missing values become empty bullets.
// All sentences live in this function so the copy can be swapped in one place.
// Greetings and signatures are added by templates().
// "link" is the automatic list: one email, the packet as a link. "attached"
// is the hand-sent Gmail flow, where the sender attaches the PDF and may send
// a third, closing note.
export type PacketDelivery = "link" | "attached";
function wording(v: Record<string, string>, sender: Sender, delivery: PacketDelivery) {
  const company = v.prospect_name;
  const bullets = [v.case_line_1, v.case_line_2]
    .filter(Boolean)
    .map((line) => "- " + line);
  // Spec structure, plainer wording. No company description and no project idea.
  return {
    subject: `${company} and a Michigan student team`,
    first: [
      `I'm ${sender.name}, ${sender.title} at the Michigan Engineering Consulting Group (MECG). We're a student-run group of 80+ engineering and data students at the University of Michigan, and we take on technical projects for companies, anywhere from a few weeks to a full semester.`,
      `I think we could help ${company} with ${v.service_line_phrase}. A couple of things we've done:\n${bullets.join("\n")}`,
      delivery === "link"
        ? `Here's a short overview with more of our work and how a project usually runs: ${v.packet_link}`
        : "I've attached a short overview with more of our work and how a project usually runs.",
      // The automatic list gets one email, so it doesn't mention following up.
      "Would you have 20 minutes in the next couple of weeks to talk it through?" +
        (delivery === "link" ? "" : " If it's not relevant, just tell me and I won't follow up."),
    ],
    second: [
      "Bumping this in case it got buried. We're putting project teams together for the winter semester now, so this is a good time to talk.",
      "Happy to find a time if a quick call makes sense.",
    ],
    third: [
      `Last note from me, I don't want to clutter your inbox. If this isn't a fit this winter, is there someone on your team who handles ${v.service_line_area} I should talk to instead?`,
    ],
  };
}
// One source for both preview and the Apollo template contract. Render one or
// two bullet variants explicitly. Do not let missing values become empty bullets.
export function templates(
  v: Record<string, string>,
  sender: Sender,
  first: string,
  delivery: PacketDelivery = "link",
  postal = "",
) {
  const copy = wording(v, sender, delivery);
  // Bulk email needs a mailing address and a way to opt out.
  const footer =
    delivery === "link"
      ? [`Michigan Engineering Consulting Group, ${postal}\nReply "stop" and we won't email you again.`]
      : [];
  const body = (paragraphs: string[], signature: string) =>
    [`Hi ${first},`, ...paragraphs, signature, ...footer].join("\n\n");
  return [
    {
      subject: copy.subject,
      body: body(
        copy.first,
        `Thanks,\n${sender.name}\n${sender.title}, Michigan Engineering Consulting Group\nmecgmichigan.com`,
      ),
    },
    ...(delivery === "attached"
      ? [
          { subject: "", body: body(copy.second, sender.name) },
          { subject: "", body: body(copy.third, `Thanks either way,\n${sender.name}`) },
        ]
      : []),
  ];
}

export type MailContext = {
  policy: Policy;
  sender: Sender | null;
  approverId: string;
  approverIds?: string[];
  asOf: string;
  packet: PacketSummary | null;
  // SHA-256 of the exact PDFs approved for sending.
  approvedPdfs: ReadonlySet<string>;
  // The public link to this company's packet, or "" when it cannot be made.
  packetLink: string;
  // The mailing address in the footer, or "" when it is not configured.
  postalAddress: string;
  test: boolean;
  duplicate: boolean;
};
export function preview(c: Lead, r: Result, ctx: MailContext): Preview {
  const problems: string[] = [];
  const { choices, contact, research } = c;
  const service = research.service
    ? ctx.policy.services[research.service]
    : null;
  const packet = choices.packet ?? service?.packet ?? packets[0];
  const file = ctx.packet;
  if (r.gate.status !== "pass") problems.push(...r.gate.issues);
  if (!["A", "B"].includes(r.tier))
    problems.push("A verified, ranked company is required");
  if (!r.verified || !contact)
    problems.push("Verify one eligible work address through Apollo");
  if (ctx.duplicate)
    problems.push("Another contact or enrollment is open for this company");
  if (!service) problems.push("Choose the technical service and packet");
  if (!ctx.sender?.monitored || !senderSchema.safeParse(ctx.sender).success)
    problems.push("Confirm the real sender and monitored reply inbox");
  if (!ctx.test && c.origin === "synthetic")
    problems.push("Synthetic leads cannot be released");
  // The emails no longer carry a company-specific opening, so no opening checks.
  if (
    !file?.checked ||
    !signedBy(ctx.sender, file.signer) ||
    file.packet !== packet ||
    file.name !== generalPacketName(packet, file.signer.name) ||
    (!ctx.test && file.synthetic)
  )
    problems.push("Load the checked PDF for this packet and signer");
  else if (!ctx.approvedPdfs.has(file.digest)) problems.push("This PDF isn't on the approved list");
  if (file && !/^https:\/\/[^\s{}<>]+\/p\/[A-Za-z0-9_-]{43}$/.test(ctx.packetLink))
    problems.push("Set the packet link key and origin so email 1 can link the packet");
  if (!ctx.postalAddress) problems.push("Set the mailing address for the email footer");
  const ids =
    choices.caseIds.length || service
      ? emailCases(choices, packet, research)
      : [];
  const selected = ids.map((id) => exampleFor(id, packet));
  if (
    !ids.length ||
    ids.length > 2 ||
    new Set(ids).size !== ids.length ||
    selected.some((item) => !item)
  )
    problems.push(
      "Choose one or two distinct examples from the matching case library",
    );
  if (!selected.some((item) => item && item.inPacket !== "neither"))
    problems.push("Include an example from the linked packet");
  const next = followUpExample(ids, packet, research);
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
    packet_link: file ? ctx.packetLink : "",
    personal_line: choices.personalLine,
    service_line_phrase: service?.phrase ?? "",
    service_line_area: choices.serviceArea || service?.area || "",
    case_line_1: selected[0]?.text ?? "",
    case_line_2: selected[1]?.text ?? "",
    case_line_3: next?.text ?? "",
    project_idea: "",
    prospect_name: plainName(c.name),
    signer_name: sender.name,
  };
  // Only immutable case-library outcomes may refer to financial figures.
  const phrase = variables.service_line_phrase;
  for (const field of [
    c.name,
    contact?.first ?? "",
    sender.name,
    sender.title,
    variables.personal_line,
    variables.service_line_area,
    phrase,
  ])
    problems.push(...screenText(field));
  // The packet travels as a link. No email carries an attachment.
  const messages = templates(variables, sender, contact?.first ?? "[name]", "link", ctx.postalAddress).map(
    (mail, i) => ({
      ...mail,
      wait: 0,
      thread: i > 0,
      attachments: [] as string[],
    }),
  );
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

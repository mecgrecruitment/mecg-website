import {
  lines,
  packets,
  tiers,
  stages,
  humanStages,
  roles,
  sectorKinds,
  lockableKeys,
} from "./vocabulary.ts";
export { lines, packets, tiers, stages, humanStages, roles, sectorKinds, lockableKeys };
import { z } from "zod";

export type Line = (typeof lines)[number];
export type Packet = (typeof packets)[number];
const label = z
  .string()
  .trim()
  .min(1)
  .max(230)
  .regex(/^[^\r\n<>{}\[\]]+$/);
const terms = z.array(label).max(60);
const points = z.number().int().min(0).max(100);
const rule = z.strictObject({
  max: z.number().int().positive().nullable(),
  roles: terms.min(1),
  functions: terms,
});
const service = z.strictObject({
  name: label,
  deliverable: label,
  signals: terms.min(1),
  roleOrder: terms.optional(),
  packet: z.enum(packets),
  phrase: label,
  area: label,
});

export const policySchema = z
  .strictObject({
    services: z.record(z.enum(lines), service),
    weights: z.strictObject({
      technical: points,
      some: points,
      raised: points,
      staff: points,
      verified: points,
      warm: points,
      core: points,
      adjacent: points,
    }),
    core: terms,
    adjacent: terms,
    titleRules: z.array(rule).min(1).max(8),
    capacity: z.number().int().min(50).max(75),
    threshold: points,
    promotion: z.number().int().min(0).max(10),
  })
  .superRefine((p, ctx) => {
    const w = p.weights;
    if (
      w.technical + w.raised + w.staff + w.verified + w.warm + w.core !== 100 ||
      w.some > w.technical ||
      w.adjacent > w.core
    )
      ctx.addIssue({
        code: "custom",
        message: "Maximum factor scores must total 100. Partial scores cannot exceed full scores.",
      });
    if (
      p.titleRules.some((r, i) =>
        i === p.titleRules.length - 1
          ? r.max !== null
          : r.max === null || r.max <= (p.titleRules[i - 1]?.max ?? 0),
      )
    )
      ctx.addIssue({
        code: "custom",
        message: "Use increasing size limits and end with an unlimited group.",
      });
    if (p.core.some((s) => p.adjacent.includes(s)))
      ctx.addIssue({ code: "custom", message: "Choose one sector group for each industry." });
  });
export type Policy = z.infer<typeof policySchema>;
// The client, opt-out and open-conversation check stays good this long.
export const checkDays = 30;
// Functions whose leaders can own a technical student project.
const ownerFunctions = [
  "engineering",
  "operations",
  "product",
  "strategy",
  "innovation",
  "data",
  "analytics",
  "supply chain",
  "purchasing",
  "procurement",
  "manufacturing",
  "quality",
  "IT",
  "software",
  "automation",
  "logistics",
  "continuous improvement",
  "technology",
  "research",
  "plant",
];
const topRoles = [
  "founder",
  "co-founder",
  "CEO",
  "COO",
  "CTO",
  "chief executive officer",
  "chief operating officer",
  "chief technology officer",
  "chief product officer",
  "president",
  "owner",
];
export const initialPolicy: Policy = policySchema.parse({
  services: {
    product: {
      name: "Technical and product strategy",
      roleOrder: [
        "product",
        "software",
        "engineering",
        "innovation",
        "strategy",
        "technology",
        "CTO",
        "chief technology officer",
        "CEO",
        "chief executive officer",
      ],
      deliverable: "Roadmap, build vs. buy or feature prioritization",
      signals: ["software or hardware product", "recent launch", "product manager opening"],
      packet: packets[0],
      phrase: "your product roadmap or a build vs. buy decision",
      area: "product strategy",
    },
    data: {
      name: "Data and analytics",
      roleOrder: [
        "data",
        "analytics",
        "engineering",
        "operations",
        "IT",
        "software",
        "technology",
        "innovation",
        "strategy",
        "CTO",
        "chief technology officer",
        "COO",
        "chief operating officer",
      ],
      deliverable: "Dashboard, data pipeline or KPI design",
      signals: ["many suppliers, SKUs or sites", "analyst or data engineer opening"],
      packet: packets[0],
      phrase: "a dashboard or data pipeline your team would otherwise build by hand",
      area: "data",
    },
    automation: {
      name: "AI and automation",
      roleOrder: [
        "automation",
        "engineering",
        "software",
        "product",
        "innovation",
        "operations",
        "continuous improvement",
        "IT",
        "strategy",
        "CTO",
        "chief technology officer",
        "COO",
        "chief operating officer",
      ],
      deliverable: "Scoped prototype or workflow automation",
      signals: ["manual intake or scheduling", "engineering workflow", "AI news or job post"],
      packet: packets[0],
      phrase: "scoping and prototyping an AI tool or workflow automation",
      area: "automation",
    },
    operations: {
      name: "Operations and process",
      roleOrder: [
        "operations",
        "supply chain",
        "manufacturing",
        "logistics",
        "continuous improvement",
        "quality",
        "plant",
        "engineering",
        "strategy",
        "innovation",
        "COO",
        "chief operating officer",
        "CEO",
        "chief executive officer",
      ],
      deliverable: "Process map or manufacturing and supply chain optimization",
      signals: ["manufacturing", "logistics", "field service", "multiple sites"],
      packet: packets[1],
      phrase: "mapping a process or supply chain and finding where it loses time",
      area: "operations",
    },
    diligence: {
      name: "Market and technical due diligence",
      roleOrder: [
        "strategy",
        "product",
        "innovation",
        "research",
        "engineering",
        "CEO",
        "chief executive officer",
        "founder",
      ],
      deliverable: "Technical market sizing or competitor teardown",
      signals: ["new product or market", "recent raise", "expansion"],
      packet: packets[1],
      phrase: "sizing a market or tearing down competitors for a technical product",
      area: "market strategy",
    },
  },
  weights: { technical: 30, some: 15, raised: 15, staff: 10, verified: 15, warm: 10, core: 20, adjacent: 10 },
  core: ["hardware", "energy", "mobility", "robotics", "medtech", "b2b software", "ai"],
  adjacent: ["industrial", "logistics", "fintech"],
  titleRules: [
    {
      max: 99,
      roles: [...topRoles, "VP", "vice president", "director", "head"],
      functions: ownerFunctions,
    },
    {
      max: 1000,
      roles: ["VP", "vice president", "director", "head", "senior manager", "manager", ...topRoles],
      functions: ownerFunctions,
    },
    {
      max: null,
      roles: ["director", "VP", "vice president", "head", "senior manager"],
      functions: ownerFunctions,
    },
  ],
  capacity: 50,
  threshold: 50,
  promotion: 5,
});

export const packetSources: Record<Packet, string> = {
  [packets[0]]: "1yUXdvv42sryRTEtT3QZYfzBKQqd_KgdM",
  [packets[1]]: "1tOMHueFNGbNis_BObqAw_ZW_eUtlKGJc",
};
export type Tier = (typeof tiers)[number];
export type Stage = (typeof stages)[number];
export interface Actor {
  id: string;
  name: string;
  role: (typeof roles)[number];
  approver: boolean;
  principal: boolean;
}

export const identity = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[\p{L}\p{M}\d][\p{L}\p{M}\d .’,'&+()\/:-]*$/u);
export function canonical(raw: string) {
  const value = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/$/, "")
    .replace(/\.$/, "");
  if (value.length > 253 || !/^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,63}$/.test(value)) return "";
  return value;
}

export const familyAliases: Record<string, string> = {
  "noxmetals.co": "noxmetals.com",
  "censys.io": "censys.com",
  "atlasground.com": "atlasspace.com",
  "ilitchnewshub.com": "ilitchholdings.com",
};
export function family(raw: string) {
  const domain = canonical(raw);
  return familyAliases[domain] ?? domain;
}
export const exclusions: Record<string, string> = {
  "atomicobject.com": "Consulting firm",
  "clarkhill.com": "Law firm",
  "fraserlawfirm.com": "Law firm",
  "frasertrebilcock.com": "Law firm",
  "huroncapital.com": "Investor",
};
export const publicLink = z
  .string()
  .trim()
  .max(1800)
  .refine((s) => {
    if (!s) return true;
    try {
      const u = new URL(s);
      return (
        ["https:", "http:"].includes(u.protocol) &&
        !u.username &&
        !u.password &&
        !!canonical(u.hostname) &&
        !/(^|\.)(linkedin\.com|apollo\.io|localhost|local|internal|invalid|onion)$/.test(u.hostname) &&
        !/[\s<>]/.test(s)
      );
    } catch {
      return false;
    }
  }, "Save a public source URL. LinkedIn and Apollo URLs cannot serve as public evidence.");
export const dateValue = z.union([z.literal(""), z.iso.date()]);
export const sourceSchema = z.strictObject({
  url: publicLink.default(""),
  quote: z.string().trim().max(1600).default(""),
  date: dateValue.default(""),
});
export type Source = z.infer<typeof sourceSchema>;
const claim = sourceSchema.prefault({});
const short = z.string().trim().max(500);
const positive = z.number().int().positive().max(100000000);
// A directory's dated numeric field is a separate observation, never a quotation.
// It can support preliminary fit. Only Apollo headcount drives contact selection.
const staffObservation = z.strictObject({
  publisher: z.literal("YC"),
  url: publicLink.refine((url) => url.startsWith("https://www.ycombinator.com/companies/")),
  checked: z.iso.date(),
  domain: z.string().refine((x) => !!canonical(x)),
  count: positive,
  status: z.enum(["Active", "Public"]),
  listedName: z.string().trim().min(1).max(500),
  cache: short,
});
// A quoted range can establish a threshold without inventing a headcount.
// Estimates and parent-level numbers stay visible but cannot clear size.
export const sizeSignal = z
  .strictObject({
    domain: z.string().refine((x) => x === canonical(x) && !!x),
    url: publicLink.refine((s) => !!s),
    checked: z.iso.date(),
    reported: z.string().trim().min(1).max(80),
    label: z.string().trim().min(1).max(80),
    publisher: z.string().trim().min(1).max(120),
    excerpt: z.string().trim().min(5).max(300),
    note: z.string().trim().min(8).max(360),
    kind: z.enum(["range", "minimum", "profile", "estimate", "group", "historical"]),
    floor: positive.nullable(),
    comparison: z
      .strictObject({
        url: publicLink.refine((s) => !!s),
        checked: z.iso.date(),
        reported: label,
        publisher: label,
        excerpt: z.string().trim().min(5).max(300),
      })
      .optional(),
  })
  .superRefine((r, ctx) => {
    if (r.comparison?.url === r.url)
      ctx.addIssue({ code: "custom", message: "Use a second source for a staffing comparison." });
    const usable = ["range", "minimum", "profile"].includes(r.kind);
    const values = r.excerpt.match(/\d[\d,]*/g)?.map((n) => Number(n.replaceAll(",", ""))) ?? [];
    if (usable !== (r.floor !== null) || (r.floor !== null && (values[0] !== r.floor || r.floor < 10)))
      ctx.addIssue({
        code: "custom",
        message: "The size threshold must come from the cited employer figure.",
      });
  });
export const researchSchema = z.strictObject({
  kind: z.enum(sectorKinds).default("unknown"),
  sector: short.default(""),
  service: z.enum(lines).nullable().default(null),
  depth: z.enum(["technical", "some", "basic", "unknown"]).default("unknown"),
  website: publicLink.default(""),
  liveOn: dateValue.default(""),
  evidence: claim,
  activity: claim,
  projectIdea: short.default(""),
  weeks: positive.nullable().default(null),
  measure: short.default(""),
  stop: short.default(""),
  sizeSignal: sizeSignal.nullable().default(null),
  directoryStaff: staffObservation.nullable().default(null),
  staff: positive.nullable().default(null),
  staffSource: claim,
  funding: claim,
  trigger: short.default(""),
  michigan: z.boolean().default(false),
  warmReference: short.default(""),
  conflict: short.default(""),
  client: z.boolean().default(false),
  openConversation: z.boolean().default(false),
  otherCampaign: z.boolean().default(false),
  ledgerCheckedOn: dateValue.default(""),
  priorHold: short.default(""),
  excluded: short.default(""),
  pausedPool: z.boolean().default(false),
  judgment: z.enum(["unreviewed", "rules", "human", "model"]).default("unreviewed"),
  reason: short.default(""),
});
export type Research = z.infer<typeof researchSchema>;
export const assessmentKeys = [
  "evidence",
  "activity",
  "website",
  "liveOn",
  "staff",
  "staffSource",
  "kind",
  "service",
  "weeks",
  "projectIdea",
  "sector",
  "depth",
  "funding",
  "trigger",
  "reason",
  "measure",
  "stop",
] as const;
export const contactSchema = z.strictObject({
  first: identity,
  last: identity,
  title: label,
  address: z
    .string()
    .trim()
    .pipe(z.email().max(254))
    .transform((value) => value.toLowerCase()),
  employer: z.string().transform(canonical).pipe(z.string().min(1)),
  zone: z
    .string()
    .max(80)
    .refine((x) => {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: x });
        return !!x;
      } catch {
        return false;
      }
    }),
  alumReference: short.default(""),
  apolloPersonId: z.string().max(100).default(""),
  status: z
    .enum(["unverified", "verified", "invalid", "catch-all", "opted out", "bounced", "closed"])
    .default("unverified"),
  apolloStaff: positive.nullable().default(null),
  verifiedOn: dateValue.default(""),
});
export type Contact = z.infer<typeof contactSchema>;
export const manualContactSchema = contactSchema.omit({
  status: true,
  apolloStaff: true,
  verifiedOn: true,
  apolloPersonId: true,
});
export const projectSchema = z.strictObject({
  scope: z.string().trim().max(3000).default(""),
  size: short.default(""),
  paidFit: z.enum(["Unknown", "Yes", "No", "To discuss"]).default("Unknown"),
  kickoff: dateValue.default(""),
  callAt: z.union([z.iso.datetime({ offset: true }), z.literal("")]).default(""),
  outcome: short.default(""),
});
export type Project = z.infer<typeof projectSchema>;
export const choicesSchema = z.strictObject({
  owner: z.string().max(120).default(""),
  pm: z.string().max(120).default(""),
  personalLine: short.default(""),
  lineProof: claim,
  ideaProof: claim,
  personalAuthor: z.string().max(120).default(""),
  timeZone: z
    .string()
    .trim()
    .max(80)
    .refine((x) => {
      if (!x) return true;
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: x });
        return true;
      } catch {
        return false;
      }
    })
    .default(""),
  serviceArea: short.default(""),
  caseIds: z.array(z.string().max(60)).max(2).default([]),
  packet: z.enum(packets).nullable().default(null),
  override: z.enum(["A", "B", "C"]).nullable().default(null),
  overrideReason: short.default(""),
});
export type Choices = z.infer<typeof choicesSchema>;
export interface Lead {
  id: string;
  name: string;
  domain: string;
  parent: string;
  aliases: string[];
  origin: "engine" | "manual" | "import" | "synthetic";
  retainUntil: string;
  research: Research;
  contact: Contact | null;
  choices: Choices;
  suppressed: boolean;
  screen?: {
    hit: "client" | "conversation" | "campaign" | null;
    date: string;
    confirmed: boolean;
    digest: string;
  } | null;
  organization?: { id: string; domain: string; staff: number; checked: string; outcome: string } | null;
}
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export function proof(s: Source, asOf: string, days?: number) {
  return (
    !!s.url &&
    s.quote.trim().length >= 10 &&
    publicLink.safeParse(s.url).success &&
    ((days == null && !s.date) || recent(s.date, asOf, days))
  );
}
/** Scores, exports and the research view must agree, including on incomplete legacy leads. */
export function sourcedRaise(claim: Source, asOf: string): Source | undefined {
  return proof(claim, asOf) && withinMonths(claim.date, asOf, 24) ? claim : undefined;
}
export function recent(date: string, asOf: string, days?: number) {
  const delta = Date.parse(asOf) - Date.parse(date);
  return delta >= 0 && (days == null || delta <= days * 86400000);
}
export function withinMonths(date: string, asOf: string, months: number) {
  const d = new Date(asOf);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - months);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return !!date && date >= isoDay(d) && date <= asOf;
}

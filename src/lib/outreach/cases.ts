import { packets } from "./vocabulary.ts";
import type { Line, Packet } from "./policy.ts";

type Example = {
  id: string;
  client: string;
  line: Line;
  sectors: string[];
  inPacket: "both" | "software" | "strategy" | "neither";
  text: string;
};
// Source: W27 build brief, 21 Dec 2026. Any change requires fresh packet review and sign-off.
export const cases: readonly Example[] = [
  {
    id: "gm",
    client: "General Motors",
    line: "data",
    sectors: ["automotive", "mobility"],
    inPacket: "both",
    text: "We built a supplier cost dashboard for a General Motors cost optimization team, replacing manual lookups with live data.",
  },
  {
    // Rahil approved this wording and the name on 22 Dec 2026. Confirm the
    // client's own permission before the first send.
    id: "ctrm",
    client: "Mount Meru",
    line: "operations",
    sectors: ["commodities", "commodity", "logistics"],
    inPacket: "neither",
    text: "We built a trade and risk management system for Mount Meru, covering contracts, shipments and inventory.",
  },
  {
    id: "reports",
    client: "Dubai-based conglomerate",
    line: "automation",
    sectors: ["finance", "financial", "fintech", "banking"],
    inPacket: "software",
    text: "We built an on-premises AI tool that reviews 50 monthly financial reports for a Dubai-based conglomerate.",
  },
  {
    id: "spirits",
    client: "Michigan craft spirits brand",
    line: "automation",
    sectors: ["consumer", "beverage"],
    inPacket: "software",
    text: "We built an AI sales outreach tool for a Michigan craft spirits brand that drove 17 sales in its first campaign.",
  },
  {
    id: "events",
    client: "VC-backed events startup",
    line: "product",
    sectors: ["startup", "software", "b2b software"],
    inPacket: "software",
    text: "We designed and built a sponsor intake web app for a VC-backed startup.",
  },
  {
    id: "scheduling",
    client: "K-12 homeschool co-op",
    line: "operations",
    sectors: ["education"],
    inPacket: "software",
    text: "We built a scheduling optimization model that schedules about 200 students automatically.",
  },
  {
    id: "koops",
    client: "Koops Automation Systems",
    line: "automation",
    sectors: ["industrial", "industrial automation", "robotics"],
    inPacket: "both",
    text: "We helped a Michigan automation integrator find an AI tool projected to save 75 to 125 engineering hours per project.",
  },
  {
    id: "filtration",
    client: "Accelerated Filtration",
    line: "operations",
    sectors: ["manufacturing", "hardware"],
    inPacket: "strategy",
    text: "We redesigned Accelerated Filtration’s packaging for 75% lower cost per unit.",
  },
  {
    id: "amstron",
    client: "Amstron Power Solutions",
    line: "diligence",
    sectors: ["medtech", "energy storage", "energy"],
    inPacket: "strategy",
    text: "We sized a $500M+ market gap for Amstron’s new medical cart battery.",
  },
  {
    id: "accuproducts",
    client: "Accuproducts",
    line: "diligence",
    sectors: ["manufacturing"],
    inPacket: "strategy",
    text: "We built a market expansion plan for Accuproducts and cut its direct mail cost by 85%.",
  },
  {
    id: "storehouse",
    client: "The StoreHouse",
    line: "operations",
    sectors: ["distribution", "logistics"],
    inPacket: "strategy",
    text: "We ran a rent vs. buy vs. build analysis that steered a 30,000 SF warehouse decision away from a $1M to $2M+ build.",
  },
  {
    id: "nda",
    client: "Fortune 500 fintech",
    line: "product",
    sectors: ["fintech", "software", "b2b software"],
    inPacket: "neither",
    text: "We recently helped a Fortune 500 fintech rethink how it packages a new AI product for small businesses.",
  },
];

export function exampleFor(id: string, packet: Packet) {
  const entry = cases.find((c) => c.id === id);
  if (
    !entry ||
    (entry.inPacket === "software" && packet !== packets[0]) ||
    (entry.inPacket === "strategy" && packet !== packets[1])
  )
    return null;
  if (id === "koops")
    return packet === packets[0]
      ? { ...entry, client: "a Michigan automation integrator" }
      : {
          ...entry,
          text: entry.text.replace(
            "a Michigan automation integrator",
            "Koops Automation Systems",
          ),
        };
  return entry;
}

// What a company's research says about it. `research` itself fits this shape.
export type Match = { sector?: string; service?: Line | null };
// Words that describe how a company sells more than what it does. A named
// industry outranks them, so "logistics software" matches logistics first.
const generic = new Set(["software", "b2b software", "startup"]);
const words = (s: string) =>
  ` ${s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
function fit(entry: Example, match: Match) {
  const sector = words(match.sector ?? "");
  return {
    sector: Math.max(
      0,
      ...entry.sectors.map((s) =>
        sector.includes(words(s)) ? (generic.has(s) ? 1 : 2) : 0,
      ),
    ),
    line: entry.line === match.service ? 1 : 0,
  };
}
// Sector first, then service line. Ties keep the order given.
function matches<T extends Example>(entries: T[], match: Match) {
  return entries
    .map((entry) => ({ entry, ...fit(entry, match) }))
    .filter((m) => m.sector || m.line)
    .sort((a, b) => b.sector - a.sector || b.line - a.line)
    .map((m) => m.entry);
}
const allowed = (ids: readonly string[], packet: Packet) =>
  ids.flatMap((id) => exampleFor(id, packet) ?? []);

// Email 1 opens with General Motors, then the closest named example: sector,
// then service line, preferring examples inside the attached packet. The
// trading system (ctrm) appears only on a sector match, since it is in neither
// packet. With no match, Koops stands in: it is in both packets.
const fallback = "koops";
export function caseSuggestions(packet: Packet, match: Match = {}) {
  const pool = cases
    .map((c) => c.id)
    .filter((id) => !["gm", "nda"].includes(id));
  const ranked = matches(allowed(pool, packet), match)
    .map((entry, i) => ({ entry, i, ...fit(entry, match) }))
    .filter((m) => m.entry.id !== "ctrm" || m.sector > 0)
    .sort(
      (a, b) =>
        b.sector - a.sector ||
        b.line - a.line ||
        Number(b.entry.inPacket !== "neither") -
          Number(a.entry.inPacket !== "neither") ||
        a.i - b.i,
    );
  const second = ranked[0]?.entry ?? exampleFor(fallback, packet)!;
  return [exampleFor("gm", packet)!, second];
}
// The pair every draft stored before examples were matched to the company.
export const isStandardPair = (ids: readonly string[]) =>
  ids.join() === "gm,ctrm";
// The examples email 1 shows. A stored standard pair was a default unless a
// person saved the copy, which records a packet or an author.
export function emailCases(
  choices: { caseIds: string[]; packet: Packet | null; personalAuthor: string },
  packet: Packet,
  match: Match,
) {
  const { caseIds } = choices;
  const byDefault =
    !caseIds.length ||
    (isStandardPair(caseIds) && !choices.packet && !choices.personalAuthor);
  return byDefault ? caseSuggestions(packet, match).map((c) => c.id) : caseIds;
}
// A batch of three or more on one pair usually means nobody chose the examples.
// General Motors with a named example is what the matching produces, so it may
// repeat.
export function repeatsExamples(batch: readonly (readonly string[])[]) {
  const pairs = new Set(batch.map((ids) => [...ids].sort().join("+")));
  const byDefault =
    batch[0]?.length === 2 &&
    batch[0].includes("gm") &&
    !batch[0].includes("nda");
  return batch.length >= 3 && pairs.size === 1 && !byDefault;
}
// Email 2 adds one more example. Use General Motors if email 1 lacks it, then a
// sector or service match, then a service line that email 1 did not show.
const followUps = [
  "gm",
  "koops",
  "events",
  "scheduling",
  "reports",
  "spirits",
  "nda",
];
export function followUpExample(
  used: readonly string[],
  packet: Packet,
  match: Match = {},
) {
  const lines = new Set(used.map((id) => cases.find((c) => c.id === id)?.line));
  const order = [
    ...followUps,
    ...cases.map((c) => c.id).filter((id) => !followUps.includes(id)),
  ];
  const open = allowed(
    order.filter((id) => !used.includes(id)),
    packet,
  );
  // A named client beats the anonymous one among equal matches.
  const named = [...open].sort(
    (a, b) => Number(a.id === "nda") - Number(b.id === "nda"),
  );
  return (
    open.find((c) => c.id === "gm") ??
    matches(named, match)[0] ??
    open.find((c) => !lines.has(c.line)) ??
    open[0] ??
    null
  );
}

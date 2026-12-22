import { packets } from "./vocabulary.ts";
import type { Line, Packet } from "./policy.ts";

type Example = {
  id: string;
  client: string;
  line: Line;
  sectors: string[];
  inPacket: "both" | "software" | "strategy" | "neither";
  specificity: number;
  text: string;
};
// Source: W27 build brief, 21 Dec 2026. Specificity is an editorial tie-break,
// not a measured outcome. Any change requires fresh packet review and sign-off.
export const cases: readonly Example[] = [
  {
    id: "gm",
    client: "General Motors",
    line: "data",
    sectors: ["automotive", "mobility"],
    inPacket: "both",
    specificity: 2,
    text: "We built a supplier cost dashboard for a General Motors cost optimization team, replacing manual lookups with live data.",
  },
  {
    id: "reports",
    client: "Dubai-based conglomerate",
    line: "automation",
    sectors: ["finance", "fintech"],
    inPacket: "software",
    specificity: 3,
    text: "We built an on-premises AI tool that reviews 50 monthly financial reports for a Dubai-based conglomerate.",
  },
  {
    id: "spirits",
    client: "Michigan craft spirits brand",
    line: "automation",
    sectors: ["consumer", "beverage"],
    inPacket: "software",
    specificity: 4,
    text: "We built an AI sales outreach tool for a Michigan craft spirits brand that drove 17 sales in its first campaign.",
  },
  {
    id: "events",
    client: "VC-backed events startup",
    line: "product",
    sectors: ["startup", "software", "b2b software"],
    inPacket: "software",
    specificity: 2,
    text: "We designed and built a sponsor intake web app for a VC-backed startup.",
  },
  {
    id: "scheduling",
    client: "K-12 homeschool co-op",
    line: "operations",
    sectors: ["education"],
    inPacket: "software",
    specificity: 3,
    text: "We built a scheduling optimization model that schedules about 200 students automatically.",
  },
  {
    id: "koops",
    client: "Koops Automation Systems",
    line: "automation",
    sectors: ["industrial", "industrial automation", "robotics"],
    inPacket: "both",
    specificity: 3,
    text: "We helped a Michigan automation integrator find an AI tool projected to save 75 to 125 engineering hours per project.",
  },
  {
    id: "filtration",
    client: "Accelerated Filtration",
    line: "operations",
    sectors: ["manufacturing", "hardware"],
    inPacket: "strategy",
    specificity: 4,
    text: "We redesigned Accelerated Filtration’s packaging for 75% lower cost per unit.",
  },
  {
    id: "amstron",
    client: "Amstron Power Solutions",
    line: "diligence",
    sectors: ["medtech", "energy storage", "energy"],
    inPacket: "strategy",
    specificity: 3,
    text: "We sized a $500M+ market gap for Amstron’s new medical cart battery.",
  },
  {
    id: "accuproducts",
    client: "Accuproducts",
    line: "diligence",
    sectors: ["manufacturing"],
    inPacket: "strategy",
    specificity: 4,
    text: "We built a market expansion plan for Accuproducts and cut its direct mail cost by 85%.",
  },
  {
    id: "storehouse",
    client: "The StoreHouse",
    line: "operations",
    sectors: ["distribution", "logistics"],
    inPacket: "strategy",
    specificity: 3,
    text: "We ran a rent vs. buy vs. build analysis that steered a 30,000 SF warehouse decision away from a $1M to $2M+ build.",
  },
  {
    id: "nda",
    client: "Fortune 500 fintech",
    line: "product",
    sectors: ["fintech", "software", "b2b software"],
    inPacket: "neither",
    specificity: 1,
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
          text: entry.text.replace("a Michigan automation integrator", "Koops Automation Systems"),
        };
  return entry;
}

export function caseSuggestions(
  sector: string,
  line: Line,
  packet: Packet,
  seed: string,
  usedPairs?: ReadonlyMap<string, number>,
) {
  const fields = sector
    .toLowerCase()
    .split(/[,/&]+/)
    .map((s) => s.trim());
  const hash = (value: string) =>
    [...value].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  const eligible = cases
    .flatMap((c) => {
      const entry = exampleFor(c.id, packet);
      if (!entry) return [];
      const sectorMatch = entry.sectors.some((s) => fields.includes(s)),
        serviceMatch = entry.line === line;
      if (!sectorMatch && !serviceMatch && entry.inPacket === "neither") return [];
      const included = entry.inPacket !== "neither";
      const score =
        Number(sectorMatch) * 1000 + Number(serviceMatch) * 100 + Number(included) * 10 + entry.specificity;
      return [{ ...entry, score, sectorMatch, serviceMatch, included }];
    })
    .sort((a, b) => b.score - a.score || hash(a.id + seed) - hash(b.id + seed));
  const relevant = eligible.filter((e) => e.sectorMatch || e.serviceMatch);
  if (!relevant.length) return eligible.filter((e) => e.included).slice(0, 1);
  const candidates: (typeof eligible)[] = [];
  for (let i = 0; i < relevant.length; i++) {
    if (relevant[i].included) candidates.push([relevant[i]]);
    for (let j = i + 1; j < relevant.length; j++) {
      if (relevant[i].included || relevant[j].included) candidates.push([relevant[i], relevant[j]]);
    }
  }
  const pairKey = (items: typeof eligible) =>
    items
      .map((e) => e.id)
      .sort()
      .join(",");
  const rank = (items: typeof eligible) => {
    const hasSector = items.some((e) => e.sectorMatch);
    const hasService = items.some((e) => e.serviceMatch);
    const bothSector = items.length === 2 && items.every((e) => e.sectorMatch);
    const bothService = items.length === 2 && items.every((e) => e.serviceMatch);
    const includedCount = items.filter((e) => e.included).length;
    const specificity = items.reduce((n, e) => n + e.specificity, 0);
    const uses = usedPairs?.get(pairKey(items)) ?? 0;
    return (
      Number(hasSector) * 2000 +
      Number(hasService) * 1500 +
      Number(bothSector) * 300 +
      Number(bothService) * 200 +
      Number(items.length === 2) * 100 +
      includedCount * 20 +
      specificity -
      uses * 800
    );
  };
  candidates.sort((a, b) => rank(b) - rank(a) || hash(pairKey(a) + seed) - hash(pairKey(b) + seed));
  return candidates[0] ?? eligible.filter((e) => e.included).slice(0, 1);
}

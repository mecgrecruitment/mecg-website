// Reads the rush.site_insights payload defensively: a missing section becomes empty, never a crash.

export const RANGES = [
  { key: "24h", label: "Last 24 hours", days: 1 },
  { key: "7d", label: "Last 7 days", days: 7 },
  { key: "30d", label: "Last 30 days", days: 30 },
  { key: "90d", label: "Last 90 days", days: 90 },
  { key: "1y", label: "Last year", days: 365 },
] as const;

export function rangeStart(days: number, now = Date.now()) {
  return new Date(now - days * 24 * 60 * 60 * 1000).toISOString();
}

type Row = Record<string, unknown>;
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const numOrNull = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
const str = (value: unknown) => (typeof value === "string" ? value : "");
const strOrNull = (value: unknown) => (typeof value === "string" ? value : null);
const rows = (value: unknown): Row[] => (Array.isArray(value) ? value.filter((item): item is Row => Boolean(item) && typeof item === "object") : []);
const record = (value: unknown): Row => (value && typeof value === "object" && !Array.isArray(value) ? value as Row : {});
const named = (value: unknown) => rows(value).map((row) => ({ name: str(row.name), visitors: num(row.visitors), sessions: num(row.sessions) }));

export function readInsights(data: unknown) {
  const root = record(data);
  const totals = record(root.totals);
  const live = record(root.live);
  const funnel = record(root.funnel);
  return {
    totals: {
      visitors: num(totals.visitors), newVisitors: num(totals.newVisitors), sessions: num(totals.sessions),
      pageviews: num(totals.pageviews), bounceRate: num(totals.bounceRate), avgSessionSeconds: num(totals.avgSessionSeconds),
      pagesPerSession: num(totals.pagesPerSession), avgScroll: num(totals.avgScroll), clicks: num(totals.clicks),
      errors: num(totals.errors), rageClicks: num(totals.rageClicks),
    },
    live: { visitors: num(live.visitors), pages: rows(live.pages).map((row) => ({ path: str(row.path), visitors: num(row.visitors) })) },
    daily: rows(root.daily).map((row) => ({ day: str(row.day), visitors: num(row.visitors), pageviews: num(row.pageviews), sessions: num(row.sessions) })),
    heatmap: rows(root.heatmap).map((row) => ({ dow: num(row.dow), hour: num(row.hour), pageviews: num(row.pageviews) })),
    pages: rows(root.pages).map((row) => ({
      path: str(row.path), views: num(row.views), visitors: num(row.visitors), avgSeconds: numOrNull(row.avgSeconds),
      avgScroll: numOrNull(row.avgScroll), entries: num(row.entries), exits: num(row.exits), exitRate: num(row.exitRate),
    })),
    flows: rows(root.flows).map((row) => ({ from: str(row.from), to: str(row.to), count: num(row.count) })),
    referrers: named(root.referrers),
    campaigns: named(root.campaigns),
    countries: named(root.countries),
    cities: named(root.cities),
    devices: named(root.devices),
    browsers: named(root.browsers),
    os: named(root.os),
    screens: named(root.screens),
    languages: named(root.languages),
    clicks: rows(root.clicks).map((row) => ({ name: str(row.name), label: strOrNull(row.label), path: str(row.path), count: num(row.count), visitors: num(row.visitors) })),
    events: rows(root.events).map((row) => ({ name: str(row.name), count: num(row.count), visitors: num(row.visitors) })),
    errors: rows(root.errors).map((row) => ({ message: strOrNull(row.message), path: str(row.path), count: num(row.count) })),
    vitals: rows(root.vitals).map((row) => ({ name: str(row.name), samples: num(row.samples), p75: num(row.p75), goodShare: num(row.goodShare) })),
    vitalsByPage: rows(root.vitalsByPage).map((row) => ({
      path: str(row.path), samples: num(row.samples), lcp: numOrNull(row.lcp), inp: numOrNull(row.inp), cls: numOrNull(row.cls), ttfb: numOrNull(row.ttfb),
    })),
    funnel: { visited: num(funnel.visited), join: num(funnel.join), apply: num(funnel.apply), started: num(funnel.started), submitted: num(funnel.submitted) },
    recent: rows(root.recent).map((row) => ({
      at: str(row.at), kind: str(row.kind), path: str(row.path), name: strOrNull(row.name), label: strOrNull(row.label),
      country: strOrNull(row.country), city: strOrNull(row.city), device: strOrNull(row.device), browser: strOrNull(row.browser),
    })),
  };
}

// Google's published thresholds: [good up to, poor from].
const THRESHOLDS: Record<string, [number, number]> = {
  LCP: [2500, 4000], INP: [200, 500], CLS: [0.1, 0.25], FCP: [1800, 3000], TTFB: [800, 1800],
};

export function vitalRating(name: string, value: number): "good" | "needs-improvement" | "poor" | null {
  const limits = THRESHOLDS[name];
  if (!limits) return null;
  return value <= limits[0] ? "good" : value <= limits[1] ? "needs-improvement" : "poor";
}

export function formatVital(name: string, value: number | null) {
  if (value === null) return "–";
  if (name === "CLS") return value.toFixed(2);
  return value >= 1000 ? `${(value / 1000).toFixed(2)}s` : `${Math.round(value)}ms`;
}

import { columns, lines, stages, tiers } from "../../../lib/outreach/vocabulary.ts";
import type { Column, SummaryRow, SavedView, Workspace } from "../../../lib/outreach/contract.ts";
import type { Line } from "../../../lib/outreach/policy.ts";

export const viewNames = [
  "Pipeline",
  "Board",
  "Review",
  "Send",
  "Replies",
  "Today",
  "Projects",
  "Metrics",
  "Settings",
] as const;
export type Page = (typeof viewNames)[number];
export type RecordTab = "Evidence" | "Sequence" | "Notes" | "Project" | "History";
export const defaultView: SavedView = {
  name: "All companies",
  query: "",
  filters: {},
  columns: ["company", "stage", "tier", "score", "service", "pm"],
  sort: "tier",
  ascending: true,
};
export const columnNames: Record<Column, string> = {
  company: "Company",
  stage: "Stage",
  tier: "Tier",
  score: "Fit score",
  service: "Service",
  owner: "Owner",
  pm: "PM",
  packet: "Packet",
  status: "Contact status",
  next: "Next send",
  source: "Source",
  updated: "Updated",
};
export const explanations: Record<string, string> = {
  A: "First wave",
  B: "Later waves",
  C: "Parked",
  H: "Research hold",
  X: "Excluded",
  Community: "Community only",
};
export const order = [...tiers];
export function personName(w: Workspace, id: string) {
  return w.people.find((p) => p.id === id)?.name ?? "Unassigned";
}
export function formatDate(date: string | null, full = false) {
  if (!date) return "—";
  const only = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const at = new Date(only ? date + "T12:00:00Z" : date);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    ...(full ? { year: "numeric" as const } : {}),
    ...(!only
      ? { hour: "numeric" as const, minute: "2-digit" as const, timeZoneName: "short" as const }
      : {}),
  }).format(at);
}
export function elapsed(start: string | null, now: string) {
  if (!start) return "Unknown";
  const minutes = Math.max(0, Math.floor((Date.parse(now) - Date.parse(start)) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return minutes + " min";
  if (minutes < 1440) return Math.floor(minutes / 60) + " hr " + (minutes % 60) + " min";
  const days = Math.floor(minutes / 1440);
  return days + " day" + (days === 1 ? "" : "s");
}
export const service = (w: Workspace, id: Line | null) =>
  id ? w.config.policy.services[id].name : "Unclassified";
export function value(w: Workspace, row: SummaryRow, key: Column) {
  switch (key) {
    case "company":
      return row.name;
    case "owner":
    case "pm":
      return personName(w, row[key]);
    case "service":
      return service(w, row.service);
    case "next":
      return formatDate(row.nextAt);
    case "source":
      return row.origin;
    case "updated":
      return formatDate(row.updated);
    default:
      return String(row[key] ?? "—");
  }
}
export function filtered(w: Workspace, rows: SummaryRow[], v: SavedView) {
  const q = v.query.toLowerCase().trim(),
    direction = v.ascending ? 1 : -1;
  const filter = (row: SummaryRow) =>
    Object.entries(v.filters).every(
      ([field, wanted]) => !wanted || String(row[field as keyof SummaryRow] || "unassigned") === wanted,
    );
  const key = (row: SummaryRow) => {
    switch (v.sort) {
      case "tier":
        return order.indexOf(row.tier);
      case "score":
        return row.score ?? -1;
      case "stage":
        return stages.indexOf(row.stage);
      case "updated":
        return Date.parse(row.updated);
      case "next":
        return row.nextAt ? Date.parse(row.nextAt) : Number.MAX_SAFE_INTEGER;
      default:
        return value(w, row, v.sort);
    }
  };
  const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
  return rows
    .filter(
      (r) =>
        filter(r) &&
        (!q ||
          [r.name, r.domain, service(w, r.service), personName(w, r.owner), personName(w, r.pm), r.id]
            .join(" ")
            .toLowerCase()
            .includes(q)),
    )
    .map((r) => ({ r, k: key(r) }))
    .sort(
      ({ r: a, k: x }, { r: b, k: y }) =>
        direction *
          (typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y))) ||
        (v.sort === "tier"
          ? (a.rank ?? a.reviewOrder ?? Infinity) - (b.rank ?? b.reviewOrder ?? Infinity)
          : 0) ||
        collator.compare(a.name, b.name),
    )
    .map((r) => r.r);
}
export function safeCell(input: string) {
  const text = input.replace(/\0/g, "");
  return '"' + (/^\s*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"';
}
export function asCsv(w: Workspace, rows: SummaryRow[], visible: Column[]) {
  const ks = visible.filter((k) => k !== "company");
  return (
    [
      ["mecg_id", "name", "domain", ...ks.map((k) => columnNames[k])],
      ...rows.map((r) => [r.id, r.name, r.domain, ...ks.map((k) => value(w, r, k))]),
    ]
      .map((fields) => fields.map(safeCell).join(","))
      .join("\r\n") + "\r\n"
  );
}
export function downloadCSV(content: string) {
  const blob = URL.createObjectURL(new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = blob;
  link.download = "MECG-W27-companies.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(blob), 1000);
}
export function parseCSV(text: string) {
  if (text.length > 500000) throw Error("Choose a CSV smaller than 500 KB.");
  text = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let fields: string[] = [],
    value = "",
    quoted = false,
    afterQuote = false;
  for (let i = 0; i <= text.length; i++) {
    const char = text[i] ?? "\n";
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = false;
          afterQuote = true;
        }
      } else value += char;
      continue;
    }
    if (char === "," || char === "\n" || char === "\r") {
      fields.push(value.trim());
      value = "";
      afterQuote = false;
      if (char !== ",") {
        if (fields.some(Boolean)) rows.push(fields);
        fields = [];
        if (char === "\r" && text[i + 1] === "\n") i++;
      }
      continue;
    }
    if (afterQuote) throw Error("Check the closing quote on row " + (rows.length + 1) + ".");
    if (char === '"') {
      if (value) throw Error("Unexpected quote in row " + (rows.length + 1) + ".");
      quoted = true;
    } else value += char;
  }
  if (quoted) throw Error("Close the last quoted field.");
  const headers = rows.shift()?.map((s) => s.toLowerCase());
  const allowed = [
    "name",
    "domain",
    "parent",
    "website",
    "service",
    "sector",
    "trigger",
    "source",
    "quote",
    "idea",
    "intro",
    "first",
    "last",
    "title",
    "email",
    "zone",
  ];
  if (
    !headers?.includes("name") ||
    !headers.includes("domain") ||
    new Set(headers).size !== headers.length ||
    headers.some((h) => !allowed.includes(h))
  )
    throw Error("Include name and domain once. Remove unsupported column names.");
  if (!rows.length || rows.length > 200) throw Error("Import between 1 and 200 companies per file.");
  return rows.map((fields, i) => {
    if (fields.length !== headers.length || fields.some((field) => /^\s*[=+@-]/.test(field)))
      throw Error("Check the column count and formula prefixes in row " + (i + 2) + ".");
    const r = Object.fromEntries(headers.map((k, j) => [k, fields[j]]));
    if (!r.name || !r.domain) throw Error("Row " + (i + 2) + " needs a company name and domain.");
    if (r.service && !lines.includes(r.service as Line))
      throw Error("Choose a listed service code on row " + (i + 2) + ".");
    const person = [r.email, r.first, r.last, r.title, r.zone];
    if (person.some(Boolean) && !person.every(Boolean))
      throw Error("Complete all five contact fields on row " + (i + 2) + ".");
    return {
      name: r.name,
      domain: r.domain,
      parent: r.parent || undefined,
      research: {
        website: r.website || "",
        trigger: r.trigger || "",
        service: (r.service || null) as Line | null,
        sector: r.sector || "",
        evidence: { url: r.source || "", quote: r.quote || "", date: "" },
        projectIdea: r.idea || "",
        warmReference: r.intro || "",
      },
      ...(r.email
        ? {
            contact: {
              first: r.first,
              last: r.last,
              title: r.title,
              address: r.email,
              zone: r.zone,
              employer: r.domain,
              alumReference: "",
            },
          }
        : {}),
    };
  });
}
export function resetFilters(v: SavedView): SavedView {
  return { ...v, query: "", filters: {} };
}
export function isColumn(value: unknown): value is Column {
  return columns.some((c) => c === value);
}
export function pipelineGroups(
  rows: SummaryRow[],
  key: "tier" | "packet" | "service",
  w: Workspace,
  closedWindow = false,
) {
  const map = new Map<string, { sent: number; replied: number; calls: number; delivery: number }>();
  for (const r of rows) {
    if (!r.sent || (closedWindow && r.response !== "reply" && r.response !== "none")) continue;
    const k =
      r.sentGroup?.[key] ||
      (w.test
        ? key === "service"
          ? service(w, r.service)
          : key === "packet"
            ? (r.packetSent ?? r.packet ?? "Unassigned")
            : r.tier
        : "No approval snapshot");
    const stats = map.get(k) ?? { sent: 0, replied: 0, calls: 0, delivery: 0 };
    stats.sent++;
    if (!r.bounced) stats.delivery++;
    if (closedWindow ? r.response === "reply" : r.replied) stats.replied++;
    if (r.called) stats.calls++;
    map.set(k, stats);
  }
  return [...map].sort((a, b) => b[1].sent - a[1].sent || a[0].localeCompare(b[0]));
}

import type { SummaryRow, Workspace } from "./contract.ts";

// The directory has thousands of records whose empty/default fields are
// identical. Share those constants over the wire, never contact or project data.
const defaults = {
  stage: "Review",
  origin: "engine",
  version: 1,
  respondedAt: null,
  handledAt: null,
  project: null,
  enrollment: null,
  approval: null,
  dispatch: null,
  score: null,
  service: null,
  owner: "",
  pm: "",
  rank: null,
  reviewOrder: null,
  packet: null,
  status: "No contact",
  nextAt: null,
  verified: false,
  sent: false,
  replied: false,
  bounced: false,
  called: false,
  approved: false,
  hasPdf: false,
  alum: false,
  thread: null,
  reviewed: null,
  outOfOffice: false,
  packetSent: null,
  sentGroup: null,
} as const satisfies Partial<SummaryRow>;
type WireRow = Omit<SummaryRow, keyof typeof defaults> & Partial<Pick<SummaryRow, keyof typeof defaults>>;
export type WireWorkspace = Omit<Workspace, "rows"> & { rows: WireRow[]; encoding: "summary-v1" };
const fields = Object.keys(defaults) as (keyof typeof defaults)[];
export function pack(w: Workspace): WireWorkspace {
  const rows = w.rows.map((full) => {
    const row: WireRow = { ...full };
    for (const k of fields) if (row[k] === defaults[k]) delete row[k];
    return row;
  });
  return { ...w, rows, encoding: "summary-v1" };
}
export function unpack(value: WireWorkspace | Workspace): Workspace {
  if (!("encoding" in value)) return value;
  const { rows, encoding, ...w } = value;
  if (encoding !== "summary-v1") throw Error("Refresh the page to load the latest workspace.");
  return { ...w, rows: rows.map((row) => ({ ...defaults, ...row })) };
}

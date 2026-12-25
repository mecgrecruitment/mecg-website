// One-command backup of every applicant's data and resume for the open rush
// cycle. Writes one JSON file per recruitment table, an applicants.csv, every
// attached resume and a manifest.json under backups/<cycle>-<timestamp>/.
//
// Usage: node scripts/backup-rush.mjs [--dry-run]
// The output contains applicant PII: it is gitignored, keep it off-repo.
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { csvCell as csvEscape } from "../src/lib/cycle-records/model.ts";
import { loadSupabaseEnv, requireServiceRoleKey } from "./lib/supabase-env.mjs";

const PAGE = 1000;
const ID_CHUNK = 200; // keeps `in=(...)` filters under URL length limits
const RESUME_CONCURRENCY = 4;

export { csvEscape };

const slug = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "unnamed";
const stamp = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");

/** Fetch every row matching `filter`, paging with .range() so PostgREST's default limit never truncates. */
export async function fetchRows(db, table, filter = (q) => q, orderBy = "id") {
  const columns = orderBy.split(",");
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await columns.reduce((q, column) => q.order(column), filter(db.from(table).select("*"))).range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

// Tables without an `id` page in the order of their key columns instead.
async function fetchByIds(db, table, column, ids, orderBy = "id") {
  const rows = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) rows.push(...(await fetchRows(db, table, (q) => q.in(column, ids.slice(i, i + ID_CHUNK)), orderBy)));
  return rows;
}

// Each recruitment table: [table, column, source, key]. Rows are those whose `column`
// matches the `from` column (default `id`) of the already fetched `source`
// ("table" or "table.from"), or the cycle itself. `key` orders pages when the
// table has no `id`. Order matters: a source comes before the tables that use it.
export const BACKUP_TABLES = [
  ["rush_cycles", "id", "cycle"],
  ["applications", "cycle_id", "cycle"],
  ["pnms", "id", "applications.pnm_id"],
  ["application_questions", "cycle_id", "cycle"],
  ["application_responses", "application_id", "applications"],
  ["application_documents", "cycle_id", "cycle"],
  ["conflict_declarations", "application_id", "applications"],
  ["member_onboarding_items", "application_id", "applications", "application_id,item_key"],
  ["memberships", "cycle_id", "cycle"],
  // profiles has no cycle or application link; keep the cycle's members.
  ["profiles", "id", "memberships.user_id"],
  ["screening_batches", "cycle_id", "cycle"],
  ["screening_reviewers", "batch_id", "screening_batches", "batch_id,reviewer_id"],
  ["screening_packets", "batch_id", "screening_batches"],
  ["screening_assignments", "packet_id", "screening_packets"],
  ["screening_reviews", "assignment_id", "screening_assignments"],
  ["screening_review_drafts", "assignment_id", "screening_assignments", "assignment_id"],
  ["screening_ratings", "review_id", "screening_reviews", "review_id,criterion_id"],
  ["screening_distribution_runs", "batch_id", "screening_batches"],
  ["rounds", "cycle_id", "cycle"],
  ["rubrics", "round_id", "rounds"],
  ["rubric_criteria", "rubric_id", "rubrics"],
  ["round_participations", "round_id", "rounds"],
  ["round_calibration_acknowledgements", "round_id", "rounds", "round_id,rubric_id,evaluator_id"],
  ["evaluation_assignments", "round_id", "rounds"],
  ["evaluations", "assignment_id", "evaluation_assignments"],
  ["evaluation_drafts", "assignment_id", "evaluation_assignments", "assignment_id"],
  ["criterion_ratings", "evaluation_id", "evaluations"],
  ["group_case_write_revisions", "round_id", "rounds", "round_id,application_id,evaluator_id"],
  ["speed_dating_pairs", "round_id", "rounds"],
  ["speed_dating_pair_members", "pair_id", "speed_dating_pairs", "pair_id,application_id"],
  ["speed_dating_pair_claims", "pair_id", "speed_dating_pairs", "pair_id,evaluator_id"],
  ["hash_votes", "cycle_id", "cycle"],
  ["hash_pending_presenters", "cycle_id", "cycle", "cycle_id"],
  ["hash_ballot_openings", "application_id", "applications", "application_id,stage"],
  ["hash_ballot_seals", "application_id", "applications", "application_id,stage"],
  ["decisions", "cycle_id", "cycle"],
  ["decision_approvals", "decision_id", "decisions"],
  ["events", "cycle_id", "cycle"],
  ["checkins", "event_id", "events"],
  ["member_checkins", "event_id", "events"],
  ["event_impressions", "event_id", "events"],
  ["event_slots", "event_id", "events"],
  ["slot_rsvps", "slot_id", "event_slots"],
  ["case_groups", "cycle_id", "cycle"],
  ["case_group_members", "group_id", "case_groups", "group_id,application_id"],
  ["buddy_slots", "cycle_id", "cycle"],
  ["buddy_bookings", "slot_id", "buddy_slots"],
  ["process_surveys", "cycle_id", "cycle"],
  ["interest_signups", "cycle_id", "cycle"],
  ["referrals", "cycle_id", "cycle"],
  ["coffee_chat_requests", "cycle_id", "cycle"],
  ["messages", "cycle_id", "cycle"],
  ["notification_outbox", "cycle_id", "cycle"],
  ["audit_events", "cycle_id", "cycle"],
];

// Deliberately left to the Supabase project backup. A new table goes in one list or the other.
export const SKIPPED_TABLES = {
  "club records outside a rush cycle": ["alumni_listings", "board_decisions", "budget_requests", "client_feedback", "member_standing_settings", "member_tool_records", "member_tool_reviewers", "officer_handoffs", "officer_handoff_items", "placements", "projects", "project_delivery", "project_members", "retention_policies", "staffing_availability"],
  "access lists and sign-in bookkeeping": ["application_portal_allowlist", "membership_allowlist", "auth_identities", "auth_migration_ledger", "clerk_webhook_events", "clerk_webhook_identity_state", "provisioning_incidents"],
  "runtime state and site analytics": ["hash_live_observers", "link_visits", "mutation_receipts", "notification_worker_state", "rate_limits", "reminders_sent", "site_events"],
};

export function buildApplicantsCsv({ applications, pnms, questions, responses, documents }) {
  const pnmById = new Map(pnms.map((p) => [p.id, p]));
  const sorted = [...questions].sort((a, b) => a.sort_order - b.sort_order);
  const answers = new Map();
  for (const r of responses) answers.set(`${r.application_id}\0${r.question_key}`, r.response_text);
  const resumeName = new Map(documents.filter((d) => d.status === "ATTACHED").map((d) => [d.application_id, d.original_filename]));
  const header = ["application_id", "status", "submitted_at", "name", "preferred_name", "email", "phone", "class_year", "major", ...sorted.map((q) => q.prompt), "resume_filename"];
  const rows = applications.map((a) => {
    const p = pnmById.get(a.pnm_id) ?? {};
    return [a.id, a.status, a.submitted_at, p.name, p.preferred_name, p.contact, p.phone, p.class_year, p.major, ...sorted.map((q) => answers.get(`${a.id}\0${q.key}`)), resumeName.get(a.id)];
  });
  return `${[header, ...rows].map((row) => row.map((v) => csvEscape(String(v ?? ""))).join(",")).join("\n")}\n`;
}

async function downloadResumes(db, jobs, outDir) {
  const failures = [];
  let done = 0;
  const queue = [...jobs];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      let error = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await db.storage.from("resumes").download(job.path);
          if (res.error) throw new Error(res.error.message);
          await writeFile(join(outDir, "resumes", job.file), Buffer.from(await res.data.arrayBuffer()));
          error = null;
          break;
        } catch (err) {
          error = err;
        }
      }
      if (error) failures.push({ application_id: job.applicationId, path: job.path, error: error.message });
      else done++;
    }
  };
  await Promise.all(Array.from({ length: RESUME_CONCURRENCY }, worker));
  return { done, failures };
}

export async function backupRush({ db, root, dryRun = false, now = new Date(), headSha = null, log = console.log }) {
  const cycles = await db.from("rush_cycles").select("*").order("created_at", { ascending: false });
  if (cycles.error) throw new Error(`rush_cycles: ${cycles.error.message}`);
  const cycle = cycles.data.find((x) => x.status === "OPEN") ?? cycles.data[0];
  if (!cycle) throw new Error("no rush cycles");

  const t = {};
  for (const [table, column, source, key] of BACKUP_TABLES) {
    const [parent, from = "id"] = source.split(".");
    const ids = parent === "cycle" ? [cycle.id] : [...new Set(t[parent].map((row) => row[from]))];
    t[table] = await fetchByIds(db, table, column, ids, key);
  }

  const pnmById = new Map(t.pnms.map((p) => [p.id, p]));
  const attached = new Set(t.application_documents.filter((d) => d.status === "ATTACHED").map((d) => d.application_id));
  const resumeJobs = t.applications
    .filter((a) => a.resume_storage_path && attached.has(a.id))
    .map((a) => ({ applicationId: a.id, path: a.resume_storage_path, file: `${slug(pnmById.get(a.pnm_id)?.name)}-${a.id.slice(0, 8)}.pdf` }));

  const counts = Object.fromEntries(Object.entries(t).map(([k, v]) => [`${k}.json`, v.length]));
  for (const [file, n] of Object.entries(counts)) log(`${String(n).padStart(6)}  ${file}`);
  log(`${String(resumeJobs.length).padStart(6)}  resumes`);
  if (dryRun) return { cycle, counts, resumes: resumeJobs.length, failures: [], outDir: null };

  const outDir = join(root, "backups", `${slug(cycle.name)}-${stamp(now)}`);
  await mkdir(join(outDir, "resumes"), { recursive: true });
  for (const [name, rows] of Object.entries(t)) await writeFile(join(outDir, `${name}.json`), JSON.stringify(rows, null, 2));
  await writeFile(join(outDir, "applicants.csv"), buildApplicantsCsv({ applications: t.applications, pnms: t.pnms, questions: t.application_questions, responses: t.application_responses, documents: t.application_documents }));
  const { done, failures } = await downloadResumes(db, resumeJobs, outDir);
  const manifest = { cycle_id: cycle.id, cycle_name: cycle.name, timestamp: now.toISOString(), git_head: headSha, counts, resumes: done, failures };
  await writeFile(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
  return { ...manifest, outDir };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(import.meta.dirname, "..");
  const { url, serviceRoleKey } = loadSupabaseEnv(root);
  const db = createClient(url, requireServiceRoleKey(serviceRoleKey), { auth: { persistSession: false, autoRefreshToken: false }, db: { schema: "rush" } });
  let headSha = null;
  try { headSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim(); } catch { /* best effort */ }
  const result = await backupRush({ db, root, dryRun: process.argv.includes("--dry-run"), headSha });
  if (result.outDir) console.log(`\nWrote ${result.outDir}`);
  else console.log("\nDRY RUN. Nothing was written.");
  if (result.failures.length) console.warn(`WARNING: ${result.failures.length} resume download(s) failed; see manifest.json`);
}

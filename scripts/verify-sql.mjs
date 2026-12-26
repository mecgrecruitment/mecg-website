// Isolated PostgreSQL behavior proofs, with minimal identity/membership fixtures, each in a
// throwaway container with no network. Does not connect to Supabase or establish hosted Clerk
// integration.
//
// Usage: node scripts/verify-sql.mjs [name ...]   (no names runs every proof)
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { withProofPostgres } from './proof-postgres.mjs';

const migration = (file) => `supabase/migrations/${file}.sql`;
const fixture = (file) => `scripts/${file}.sql`;

// Files run in order. Output is printed for the ones ending in assertions.sql.
export const PROOFS = {
  'alumni-directory': [
    fixture('alumni-directory/bootstrap'),
    migration('20261118210000_alumni_directory'),
    fixture('alumni-directory/assertions'),
  ],
  'budget-log': [
    fixture('alumni-directory/bootstrap'),
    migration('20261118190000_budget_requests'),
    fixture('budget-log/assertions'),
  ],
  'client-closeout': [
    fixture('client-closeout/bootstrap'),
    migration('20261112120000_member_operations_tools'),
    migration('20261118030000_engagement_tracker'),
    migration('20261118060000_client_closeout_feedback'),
    fixture('client-closeout/assertions'),
    migration('20261118090000_staffing_planner'),
    migration('20261118110000_pipeline_rollup'),
    migration('20261215150000_retire_ai_lab'),
    migration('20261217140000_retire_member_operations_tools'),
    fixture('client-closeout/retirement-assertions'),
  ],
  'coffee-chats': [
    fixture('coffee-chats/bootstrap'),
    migration('20261203140000_coffee_chat_requests'),
    fixture('coffee-chats/assertions'),
  ],
  'cycle-records': [
    fixture('member-tools/bootstrap'),
    migration('20261112120000_member_operations_tools'),
    fixture('cycle-records/bootstrap'),
    migration('20261118170000_cycle_records_export'),
    migration('20261215150000_retire_ai_lab'),
    fixture('cycle-records/assertions'),
  ],
  'decision-log': [
    fixture('alumni-directory/bootstrap'),
    migration('20261118130000_board_decision_log'),
    fixture('decision-log/assertions'),
  ],
  'draft-reminders': [
    fixture('draft-reminders/bootstrap'),
    migration('20261203130000_application_draft_reminders'),
    fixture('draft-reminders/assertions'),
  ],
  'engagement-tracker': [
    fixture('engagement-tracker/bootstrap'),
    migration('20261118030000_engagement_tracker'),
    fixture('engagement-tracker/assertions'),
  ],
  'member-standing': [
    fixture('member-standing/bootstrap'),
    migration('20261118070000_member_standing'),
    fixture('member-standing/assertions'),
  ],
  'officer-handoff': [
    fixture('member-tools/bootstrap'),
    migration('20261112120000_member_operations_tools'),
    fixture('officer-handoff/bootstrap'),
    migration('20261118150000_officer_handoff'),
    fixture('officer-handoff/assertions'),
  ],
  'placement-map': [
    fixture('alumni-directory/bootstrap'),
    migration('20261118210000_alumni_directory'),
    migration('20261217200000_member_placements_map'),
    fixture('placement-map/assertions'),
  ],
};

export async function runProof(name) {
  await withProofPostgres(`mecg-${name}-proof-${process.pid}`, async (id) => {
    // The image's temporary initdb server does not listen on TCP, so this waits for the real one.
    for (let attempt = 0; spawnSync('docker', ['exec', id, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'], { stdio: 'ignore' }).status !== 0; attempt++) {
      if (attempt >= 60) throw new Error('Postgres did not become ready');
      await setTimeout(500);
    }
    for (const file of PROOFS[name]) {
      const run = spawnSync('docker', ['exec', '-i', id, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
        input: readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'),
        encoding: 'utf8',
      });
      if (run.status !== 0) throw new Error(`${name}: ${file}\n${run.stderr || run.stdout}`);
      if (file.endsWith('assertions.sql')) console.log((run.stdout + run.stderr).trim().split('\n').slice(-8).join('\n'));
    }
  });
  console.log(`Passed ${name}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(PROOFS);
  for (const name of names) {
    if (!Object.hasOwn(PROOFS, name)) throw new Error(`Unknown proof ${name}. Choose from: ${Object.keys(PROOFS).join(', ')}`);
  }
  for (const name of names) await runProof(name);
}

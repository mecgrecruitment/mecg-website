// Isolated PostgreSQL proof for the APPLICATION_DRAFT branch of rush.pending_reminders,
// on synthetic stand-in tables in a throwaway container with no network. Never touches Supabase.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
const name = `mecg-draft-reminders-proof-${process.pid}`;
function docker(args, input) {
  const result = spawnSync('docker', args, { input, encoding: 'utf8', stdio: input ? ['pipe', 'pipe', 'pipe'] : 'pipe' });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || 'Docker failed');
  return result.stdout + result.stderr;
}
try {
  docker(['run', '--name', name, '--network', 'none', '--memory', '256m', '--cpus', '0.5', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', '-d', 'postgres:17-alpine']);
  let ready = false;
  for (let i = 0; i < 40; i++) {
    if (spawnSync('docker', ['exec', name, 'pg_isready', '-U', 'postgres'], { stdio: 'ignore' }).status === 0) { ready = true; break; }
    await setTimeout(500);
  }
  if (!ready) throw new Error('Postgres did not become ready');
  await setTimeout(1000);
  for (const file of ['scripts/draft-reminders/bootstrap.sql', 'supabase/migrations/20261203130000_application_draft_reminders.sql', 'scripts/draft-reminders/assertions.sql']) {
    const output = docker(['exec', '-i', name, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1'], readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
    if (file.endsWith('assertions.sql')) console.log(output.trim().split('\n').slice(-3).join('\n'));
  }
} finally { spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore' }); }

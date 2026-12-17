// Isolated PostgreSQL behavior proof for client close-out, with minimal identity/membership fixtures.
// Does not connect to Supabase or establish hosted Clerk integration.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
const name = `mecg-client-closeout-proof-${process.pid}`;
function docker(args, input) {
  const result = spawnSync('docker', args, { input, encoding: 'utf8', stdio: input ? ['pipe','pipe','pipe'] : 'pipe' });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || 'Docker failed');
  return result.stdout;
}
try {
  docker(['run','--name',name,'--network','none','--memory','256m','--cpus','0.5','-e','POSTGRES_HOST_AUTH_METHOD=trust','-d','postgres:17-alpine']);
  let ready = false;
  for (let i = 0; i < 30; i++) {
    if (spawnSync('docker',['exec',name,'pg_isready','-h','127.0.0.1','-U','postgres'],{stdio:'ignore'}).status === 0) { ready = true; break; }
    await setTimeout(500);
  }
  if (!ready) throw new Error('Postgres did not become ready');
  for (const file of ['scripts/client-closeout/bootstrap.sql','supabase/migrations/20261112120000_member_operations_tools.sql','supabase/migrations/20261118030000_engagement_tracker.sql','supabase/migrations/20261118060000_client_closeout_feedback.sql','scripts/client-closeout/assertions.sql',
    'supabase/migrations/20261118090000_staffing_planner.sql',
    'supabase/migrations/20261118110000_pipeline_rollup.sql',
    'supabase/migrations/20261215150000_retire_ai_lab.sql',
    'supabase/migrations/20261217140000_retire_member_operations_tools.sql',
    'scripts/client-closeout/retirement-assertions.sql',
  ]) {
    const output = docker(['exec','-i',name,'psql','-U','postgres','-v','ON_ERROR_STOP=1'],readFileSync(new URL(`../${file}`,import.meta.url),'utf8'));
    if (file.endsWith('assertions.sql')) console.log(output.slice(-1000));
  }
} finally { spawnSync('docker',['rm','-f',name],{stdio:'ignore'}); }

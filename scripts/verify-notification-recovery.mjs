// Offline PostgreSQL proof. It never reads a project URL or contacts an email provider.
import { readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { withProofPostgres } from './proof-postgres.mjs';

const run = promisify(execFile);
await withProofPostgres(`mecg-notification-proof-${process.pid}`, async (container) => {
  const command = ['exec', container, 'psql', '-XqAt', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c'];
  const sql = async (text) => (await run('docker', [...command, text])).stdout.trim();
  // The entrypoint's temporary init server does not listen on TCP.
  for (let attempt = 0; ; attempt++) {
    try {
      await run('docker', ['exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']);
      break;
    } catch (error) {
      if (attempt >= 60) throw error;
      await setTimeout(500);
    }
  }
  for (const file of [
    'scripts/member-tools/bootstrap.sql',
    'scripts/notification-recovery/bootstrap.sql',
    'supabase/migrations/20260901130000_notification_outbox.sql',
    'scripts/notification-recovery/fixtures.sql',
    'supabase/migrations/20261219163000_notification_recovery.sql',
    'scripts/notification-recovery/assertions.sql',
    'supabase/migrations/20260901060000_message_log_and_batch_release.sql',
    'supabase/migrations/20261219164500_reviewed_message_batches.sql',
    'scripts/notification-recovery/message-batches.sql',
    'scripts/notification-recovery/stages.sql',
    'scripts/notification-recovery/rounds.sql',
    'supabase/migrations/20260914120000_group_case_self_service.sql',
    'supabase/migrations/20261219170000_scoped_application_moves.sql',
    'scripts/notification-recovery/stage-assertions.sql',
    'supabase/migrations/20261016194000_round_close_summary.sql',
    'supabase/migrations/20261219171500_reviewed_round_status.sql',
    'scripts/notification-recovery/round-assertions.sql',
    'scripts/notification-recovery/settings.sql',
    'supabase/migrations/20260821150000_board_functions.sql',
    'supabase/migrations/20260902100000_application_questions_and_word_limits.sql',
    'supabase/migrations/20260902110000_cycle_application_window.sql',
    'supabase/migrations/20261219173000_reviewed_cycle_settings.sql',
    'scripts/notification-recovery/settings-assertions.sql',
  ]) {
    try {
      const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
      // Exercise the actual manual transition RPC without installing unrelated
      // Group Case roster and scoring functions in the minimal test schema.
      if (file.endsWith('group_case_self_service.sql')) {
        const transition = source.match(/create or replace function rush\.set_application_status\([\s\S]*?end; \$\$;/i);
        assert.ok(transition, 'Expected the deployed transition function');
        await sql(transition[0]);
        const round = source.match(/create or replace function rush\.set_round_status\([\s\S]*?end; \$\$;/i);
        assert.ok(round, 'Expected the deployed round writer');
        await sql(round[0]);
      } else if (file.endsWith('board_functions.sql')) {
        const phase = source.match(/create function rush\.set_cycle_status\([\s\S]*?end; \$\$;/i);
        assert.ok(phase, 'Expected the deployed phase writer');
        await sql(phase[0]);
      } else if (file.endsWith('application_questions_and_word_limits.sql')) {
        const start = source.indexOf('create or replace function rush.set_application_questions(');
        const end = source.indexOf('create or replace function rush.intake_schema()');
        assert.ok(start >= 0 && end > start, 'Expected the deployed question writer and reader');
        await sql(source.slice(start,end));
      } else {
        await sql(source);
      }
    } catch (error) {
      throw new Error(`${file}: ${error.stderr || error.message}`);
    }
  }
  const claim = () => sql(`begin; set local role service_role; set local test.role = 'service_role';
    select coalesce(rush.claim_notification('race')->>'attemptCount', 'skipped');
    select pg_sleep(0.1); commit;`);
  assert.deepEqual((await Promise.all([claim(), claim()])).sort(), ['1', 'skipped']);
  const move = (status) => sql(`begin; set local role authenticated;
    set local test.actor = '00000000-0000-4000-8000-000000000001';
    select rush.move_application_stage('cycle','race-move','SUBMITTED','${status}')->>'status';
    select pg_sleep(0.1); commit;`);
  const moves = await Promise.allSettled([move('NEEDS_INFO'), move('ELIGIBLE')]);
  assert.equal(moves.filter((result) => result.status === 'fulfilled').length, 1);
  assert.match(moves.find((result) => result.status === 'rejected').reason.stderr, /Application stage changed/);
  assert.equal(await sql("select count(*) from rush.audit_events where resource_id='race-move'"), '1');
  const freeze = () => sql(`begin; set local role authenticated;
    set local test.actor = '00000000-0000-4000-8000-000000000001';
    select rush.set_reviewed_round_status('cycle','race-close','ACTIVE','FROZEN',rush.round_close_summary('race-close'))->>'status';
    select pg_sleep(0.1); commit;`);
  const closes = await Promise.allSettled([freeze(),freeze()]);
  assert.equal(closes.filter((result) => result.status === 'fulfilled').length, 1);
  assert.match(closes.find((result) => result.status === 'rejected').reason.stderr, /round status changed/);
  assert.equal(await sql("select count(*) from rush.audit_events where resource_id='race-close'"), '1');
  console.log('Passed isolated notification recovery, access, telemetry, all five templates, reviewed batches, scoped stage moves, reviewed round close, settings revisions, and concurrent claim, move and close checks.');
});

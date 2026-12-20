import { spawnSync } from 'node:child_process';

// Use the ID returned by this launch. A name collision must never remove another container.
export async function withProofPostgres(name, verify) {
  const run = spawnSync('docker', [
    'run', '--rm', '--name', name, '--network', 'none',
    '--memory', '256m', '--cpus', '0.5',
    '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', '-d', 'postgres:17-alpine',
  ], { encoding: 'utf8' });
  if (run.status !== 0) throw run.error ?? new Error(run.stderr || 'Postgres launch failed');

  const id = run.stdout.trim();
  if (!/^[0-9a-f]{64}$/.test(id)) throw new Error('Docker did not return a full container ID');
  try {
    return await verify(id);
  } finally {
    // Remove this disposable database and its anonymous data volume even on a failed assertion.
    const result = spawnSync('docker', ['rm', '--force', '--volumes', id], { encoding: 'utf8' });
    if (result.status !== 0 && !result.stderr?.includes('No such container')) {
      console.warn('Could not confirm cleanup of the temporary Postgres container ' + id.slice(0, 12));
    }
  }
}

import assert from 'node:assert/strict';
import test from 'node:test';
import { checkProjectKeys, checkedOrigin, checkedProject, supabaseTarget } from './lib/supabase-target.mjs';

const production = supabaseTarget([]);
const staging = supabaseTarget(['--environment', 'staging']);

test('the release path stays pinned and staging selection is explicit', () => {
  assert.equal(production.ref, 'chrxtsohxazngabdcpzb');
  assert.equal(staging.ref, 'pvyrzwxivtngguvopuiz');
  assert.equal(supabaseTarget(['--environment', 'production']), production);
  for (const args of [['staging'], ['--environment'], ['--environment', 'constructor'],
    ['--environment', 'preview'], ['--environment', 'production', '--environment', 'staging']]) {
    assert.throws(() => supabaseTarget(args));
  }
});

test('a CLI link and bare HTTPS origin must agree with the named target', () => {
  const origin = `https://${staging.ref}.supabase.co`;
  assert.equal(checkedOrigin(staging, origin + '/', staging.ref), origin);
  assert.throws(() => checkedOrigin(staging, origin, production.ref));
  assert.throws(() => checkedOrigin(production, origin, production.ref));
  for (const address of [origin + '/path', origin + '?value=1', origin + '.invalid', origin.replace('https:', 'http:'), '', undefined]) {
    assert.throws(() => checkedOrigin(staging, address, staging.ref));
  }
});

test('project metadata rejects missing access, unhealthy states and a renamed production project', () => {
  const good = { ref: production.ref, name: production.name, status: 'ACTIVE_HEALTHY' };
  assert.equal(checkedProject(production, [good]), good);
  assert.throws(() => checkedProject(staging, [good]));
  assert.throws(() => checkedProject(production, [{ ...good, name: 'wrong' }]));
  assert.throws(() => checkedProject(production, [{ ...good, status: 'OFFLINE' }]));
});

test('a missing or mismatched staging credential fails without disclosing its value', () => {
  const keys = [{ type: 'publishable', api_key: 'synthetic-public' }, { type: 'secret', api_key: 'synthetic-server' }];
  checkProjectKeys(staging, keys, 'synthetic-public', 'synthetic-server');
  for (const pair of [['synthetic-public', 'other-private'], ['wrong-public', 'synthetic-server'], ['synthetic-public','synthetic-public']]) {
    assert.throws(() => checkProjectKeys(staging, keys, ...pair), (error) => {
      assert.ok(!error.message.includes(pair[1]));
      return true;
    });
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseExecutable, startsUp } from '../dist/app/install.js';

test('a wrapper that starts is used', async () => {
  const chosen = await chooseExecutable('/app/MonkGuard', '/usr/bin/node', async () => true);
  assert.deepEqual(chosen, { executable: '/app/MonkGuard', wrapped: true });
});

test('a wrapper that crashes on launch falls back to plain node', async () => {
  const chosen = await chooseExecutable('/app/MonkGuard', '/usr/bin/node', async () => false);
  assert.deepEqual(chosen, { executable: '/usr/bin/node', wrapped: false });
});

test('no wrapper asked for means plain node, without a check', async () => {
  const chosen = await chooseExecutable(null, '/usr/bin/node', async () => { throw new Error('not asked'); });
  assert.deepEqual(chosen, { executable: '/usr/bin/node', wrapped: false });
});

test('a program that runs counts, and a missing or broken one does not', async () => {
  assert.equal(await startsUp(process.execPath), true);
  assert.equal(await startsUp('/nonexistent/node'), false);
  assert.equal(await startsUp('/usr/bin/false'), false);
});

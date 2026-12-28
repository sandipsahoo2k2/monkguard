import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileStore } from '../dist/infra/store.js';
import { buildView } from '../dist/server/view.js';
import { installedVersion, watchForUpdate } from '../dist/app/selfUpdate.js';

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

test('the version of the code on disk can be read', () => {
  assert.match(installedVersion(), /^\d+\.\d+\.\d+/);
});

test('a newer version on disk restarts the service once', async () => {
  const calls = [];
  const stop = watchForUpdate('1.0.0', () => '1.1.0', (from, to) => calls.push([from, to]), 10);
  await wait(60);
  stop();
  assert.deepEqual(calls[0], ['1.0.0', '1.1.0']);
});

test('the same version, or a file being replaced, changes nothing', async () => {
  const calls = [];
  const readings = ['1.0.0', null, '1.0.0'];
  const stop = watchForUpdate('1.0.0', () => readings.shift() ?? null, () => calls.push(1), 10);
  await wait(60);
  stop();
  assert.equal(calls.length, 0);
});

test('with an unknown running version it never restarts', async () => {
  const calls = [];
  const stop = watchForUpdate(null, () => '9.9.9', () => calls.push(1), 10);
  await wait(40);
  stop();
  assert.equal(calls.length, 0);
});

test('the admin page is told which version is running', () => {
  const directory = mkdtempSync(join(tmpdir(), 'monk-version-'));
  try {
    const view = buildView(new FileStore(directory), { live: [], banned: [] });
    assert.equal(view.version, installedVersion());
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

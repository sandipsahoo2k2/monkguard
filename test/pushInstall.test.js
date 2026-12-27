import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findAccount, installCommand, publishShared, splitArguments } from '../dist/app/pushInstall.js';

const child = { name: 'anya', uid: 502, loggedIn: true };

test('a logged-in child is set up from inside their own desktop session', () => {
  const { command, args } = installCommand(child, '/node', '/shared/index.js', ['--pin', '4821']);
  assert.equal(command, '/bin/launchctl');
  assert.deepEqual(args, ['asuser', '502', '/usr/bin/sudo', '-u', 'anya', '-H', '/node', '/shared/index.js', 'install', '--pin', '4821']);
});

test('a child who is logged out is set up to start at their next login', () => {
  const { command, args } = installCommand({ ...child, loggedIn: false }, '/node', '/shared/index.js', []);
  assert.equal(command, '/usr/bin/sudo');
  assert.deepEqual(args, ['-u', 'anya', '-H', '/node', '/shared/index.js', 'install', '--at-login']);
});

test('names come first and options are handed on to install', () => {
  assert.deepEqual(splitArguments(['anya', 'ravi', '--pin', '1234']),
    { names: ['anya', 'ravi'], passthrough: ['--pin', '1234'] });
  assert.deepEqual(splitArguments(['anya']), { names: ['anya'], passthrough: [] });
  assert.deepEqual(splitArguments([]), { names: [], passthrough: [] });
});

test('the shared copy is replaced whole, and tests and sources are left out', async () => {
  const source = mkdtempSync(join(tmpdir(), 'monkguard-src-'));
  mkdirSync(join(source, 'dist'));
  mkdirSync(join(source, 'src'));
  writeFileSync(join(source, 'dist', 'index.js'), 'new');
  writeFileSync(join(source, 'src', 'index.ts'), 'source');
  writeFileSync(join(source, 'package.json'), '{"version":"2.0.0"}');

  const target = join(mkdtempSync(join(tmpdir(), 'monkguard-dst-')), 'monkguard');
  mkdirSync(join(target, 'dist'), { recursive: true });
  writeFileSync(join(target, 'dist', 'old.js'), 'old');

  const entry = await publishShared(source, target);
  assert.equal(entry, join(target, 'dist', 'index.js'));
  assert.equal(readFileSync(entry, 'utf8'), 'new');
  assert.equal(existsSync(join(target, 'dist', 'old.js')), false);
  assert.equal(existsSync(join(target, 'src')), false);
  assert.equal(existsSync(`${target}.new`), false);
});

test('an account that does not exist, or a system account, is refused', async () => {
  await assert.rejects(findAccount('no-such-person-xyz'), /not a regular user account/);
  await assert.rejects(findAccount('root'), /not a regular user account/);
});

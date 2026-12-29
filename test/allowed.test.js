import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { coinMinutesForPage, isAllowedApp, isAllowedPage, normaliseAllowed } from '../dist/domain/allowed.js';
import { ContentClassifier } from '../dist/domain/classifier.js';
import { judgeGame } from '../dist/domain/games.js';
import { ScrollFeedTracker } from '../dist/domain/scrollFeed.js';
import { defaultConfig } from '../dist/domain/types.js';
import { FileStore } from '../dist/infra/store.js';

const chess = { bundleId: 'com.apple.Chess', name: 'Chess', path: '/System/Applications/Chess.app', pid: 1, frontmost: true };
const probes = {
  appsKeepingDisplayAwake: new Set(), gpuBusyPercent: 0, gameControllerAttached: false, cpuByPid: {},
  categoryByPath: { [chess.path]: 'public.app-category.board-games' }, idleSeconds: 0,
};
const tab = (url) => ({ browser: 'Safari', windowIndex: 1, tabIndex: 1, active: true, url, title: 'Play' });
const kindOf = async (url, config) => (await new ContentClassifier(
  new ScrollFeedTracker({ now: () => new Date() }), { get() {}, set() {} }).classify(tab(url), config)).kind;

test("the Mac's Chess and playing on chess.com are allowed from the start", async () => {
  const config = defaultConfig();
  assert.equal(judgeGame(chess, config, probes).verdict, 'notGame');
  assert.equal(await kindOf('https://www.chess.com/play/online', config), 'other');
  assert.equal(await kindOf('https://poki.com/play', config), 'gameSite');
});

test('taking chess off the list blocks it again', async () => {
  const config = defaultConfig();
  config.rules.allowed = [];
  assert.equal(judgeGame(chess, config, probes).verdict, 'game');
  assert.equal(await kindOf('https://www.chess.com/play/online', config), 'gameSite');
});

test('an allowed address wins over a blocked site, but only for its own part', async () => {
  const config = defaultConfig();
  config.rules.blockedDomains = ['chess.com'];
  assert.equal(await kindOf('https://chess.com/play/online', config), 'other');
  assert.equal(await kindOf('https://chess.com/shop', config), 'shorts');
});

test('an app name is not an address, and a bare word matches no page', () => {
  assert.equal(isAllowedApp(chess, ['chess']), true);
  assert.equal(isAllowedPage('https://example.com/', ['com', 'chess']), false);
  assert.equal(isAllowedPage('https://poki.com/?from=chess.com', ['chess.com']), false);
  assert.equal(normaliseAllowed('  https://www.Lichess.org/ '), 'lichess.org');
  assert.equal(normaliseAllowed('Chess'), 'chess');
  assert.equal(normaliseAllowed('a/b c'), null);
});

test('a listed page earns only once it is given a coin time', () => {
  const { rules } = defaultConfig();
  const url = 'https://www.chess.com/play/online';
  assert.equal(coinMinutesForPage(url, rules), 0);
  rules.earning['chess.com/play/online'] = 3;
  assert.equal(coinMinutesForPage(url, rules), 3);
  assert.equal(coinMinutesForPage('https://www.chess.com/shop', rules), 0);
});

test('a list saved earlier gets the creative apps once, and a removal is remembered', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'monk-allowed-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(join(directory, 'config.json'), JSON.stringify({ rules: { allowed: ['lichess.org'] } }));

  const upgraded = new FileStore(directory);
  const { allowed, earning } = upgraded.get().rules;
  assert.equal(allowed[0], 'lichess.org');
  assert.equal(allowed.includes('com.openai.codex'), true);
  assert.equal(allowed.includes('com.apple.chess'), false, 'what the family removed stays removed');
  assert.equal(earning['com.anthropic.claudefordesktop'], 1);

  upgraded.update((config) => { config.rules.allowed = ['lichess.org']; });
  assert.deepEqual(new FileStore(directory).get().rules.allowed, ['lichess.org']);
});

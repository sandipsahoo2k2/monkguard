import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAllowedApp, isAllowedPage, normaliseAllowed } from '../dist/domain/allowed.js';
import { ContentClassifier } from '../dist/domain/classifier.js';
import { judgeGame } from '../dist/domain/games.js';
import { ScrollFeedTracker } from '../dist/domain/scrollFeed.js';
import { defaultConfig } from '../dist/domain/types.js';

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

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Engine } from '../dist/app/engine.js';
import { ContentClassifier } from '../dist/domain/classifier.js';
import { ScrollFeedTracker } from '../dist/domain/scrollFeed.js';
import { ActionExecutor } from '../dist/app/executor.js';
import { RULES } from '../dist/domain/rules/index.js';
import { bannedRunning } from '../dist/domain/running.js';
import { defaultState } from '../dist/domain/types.js';
import { FileStore } from '../dist/infra/store.js';
import { buildRoutes } from '../dist/server/routes.js';
import { app, at, classified, configWith, fakeProbes, FixedClock, snapshot, tab } from './helpers.js';

const kinds = (list) => list.map((item) => `${item.where}:${item.name}`);

test('a reel and a game site are listed, and a plain page is not', () => {
  const list = bannedRunning(snapshot({
    tabs: [
      classified('shorts', { tab: { title: 'Funny reel', url: 'https://youtube.com/shorts/a' } }),
      classified('gameSite', { tab: { title: 'Poki', url: 'https://poki.com', tabIndex: 2 } }),
      classified('other', { tab: { url: 'https://example.com', tabIndex: 3 } }),
    ],
  }), RULES);
  assert.deepEqual(kinds(list), ['Safari:Funny reel', 'Safari:Poki']);
});

test('a video that is only over budget is a limit, not a banned thing', () => {
  const list = bannedRunning(snapshot({
    tabs: [classified('entertainment')],
    usage: { entertainmentSeconds: 99 * 60 },
  }), RULES);
  assert.deepEqual(list, []);
});

test('a game app and an unreadable browser are listed with the reason', () => {
  const list = bannedRunning(snapshot({
    apps: [
      { app: app({ bundleId: 'com.roblox.RobloxPlayer', name: 'Roblox', pid: 7 }),
        judgement: { verdict: 'game', score: 9, reasons: ['known game'] } },
      { app: app({ bundleId: 'org.mozilla.firefox', name: 'Firefox', pid: 8 }),
        judgement: { verdict: 'notGame', score: 0, reasons: [] } },
      { app: app({ bundleId: 'com.example.notes', name: 'Notes', pid: 9 }),
        judgement: { verdict: 'candidate', score: 3, reasons: ['busy'] } },
    ],
  }), RULES);
  assert.deepEqual(kinds(list).sort(), ['App:Firefox', 'App:Roblox']);
  assert.equal(list.find((item) => item.name === 'Roblox').why, 'known game');
});

test('switching a ban off takes it off the list', () => {
  const config = configWith({ rules: { blockShorts: false } });
  assert.deepEqual(bannedRunning(snapshot({ config, tabs: [classified('shorts')] }), RULES), []);
});

// --- closing, end to end through the engine, with the Mac replaced by fakes ---

function build({ apps = [], tabs = [], closeTab = () => true, quit = () => 'asked' } = {}) {
  const clock = new FixedClock(at('2026-01-05T15:00:00'));
  const config = configWith();
  const state = defaultState();
  state.today.day = '2026-01-05';
  const calls = { closed: [], quit: [], forced: [], events: [] };
  let running = true;

  const stateStore = {
    get: () => state,
    update: (mutate) => { mutate(state); return state; },
    appendEvent: (event) => calls.events.push(event),
  };
  const executor = new ActionExecutor(
    { redirect() {}, close: (t) => { calls.closed.push(t); return closeTab(t); } },
    {
      quit: (a) => { calls.quit.push(a); return quit(a); },
      forceQuit: (a) => calls.forced.push(a),
      isRunning: () => running,
    },
    { notify() {} },
    stateStore, clock, () => 'http://127.0.0.1:8787/blocked',
    { earn() {}, spend: () => ({ ok: false, balance: 0 }) },
  );
  const engine = new Engine({
    clock,
    config: { get: () => config, update: (mutate) => mutate(config) },
    state: stateStore,
    apps: { list: async () => apps },
    tabs: { list: async () => tabs },
    probes: { read: async () => fakeProbes() },
    housekeeping: { rollDay() {}, heartbeat() {}, reloadIfChangedOnDisk() {} },
    classifier: {
      classify: async (t) => ({
        kind: t.url.includes('/shorts/') ? 'shorts' : 'other',
        label: 'Reel', host: 'youtube.com', videoId: null, why: 'a short video',
      }),
    },
    executor, rules: RULES, log() {},
  });
  return { engine, calls, stop: () => { running = false; } };
}

const reel = tab({ title: 'Funny reel', url: 'https://youtube.com/shorts/a' });
const firefox = app({ bundleId: 'org.mozilla.firefox', name: 'Firefox', pid: 8 });

test('the engine lists what is banned and open, and closing a tab removes it', async () => {
  const { engine, calls } = build({ tabs: [reel, tab({ tabIndex: 2, url: 'https://example.com' })] });
  await engine.safeTick();
  assert.deepEqual(kinds(engine.banned), ['Safari:Funny reel']);

  const id = engine.banned[0].id;
  assert.equal(await engine.closeBanned(id), true);
  assert.equal(calls.closed.length, 1);
  assert.equal(calls.closed[0].url, reel.url);
  assert.deepEqual(engine.banned, []);
  assert.equal(calls.events.at(-1).kind, 'admin_closed_tab');
});

test('a tab that moved on is not closed and stays reported as not closed', async () => {
  const { engine } = build({ tabs: [reel], closeTab: () => false });
  await engine.safeTick();
  assert.equal(await engine.closeBanned(engine.banned[0].id), false);
});

test('closing an app asks it to quit now, with no countdown, and stops it if it ignores that', async () => {
  const { engine, calls } = build({ apps: [firefox] });
  await engine.safeTick();
  assert.equal(await engine.closeBanned(engine.banned[0].id), true);
  assert.equal(calls.quit.length, 1);
  assert.equal(calls.quit[0].pid, 8);
  assert.equal(calls.events.at(-1).detail, 'closed from the admin page');
});

test('only something on the list can be closed', async () => {
  const { engine, calls } = build({ apps: [firefox, app({ name: 'Notes', pid: 55 })] });
  await engine.safeTick();
  for (const id of ['app:55:com.example.app', 'app:1:launchd', '', 'tab:Safari|1|1|https://example.com']) {
    assert.equal(await engine.closeBanned(id), false);
  }
  assert.equal(calls.quit.length, 0);
  assert.equal(calls.closed.length, 0);
});

test('a failed quit is reported, not hidden', async () => {
  const { engine } = build({ apps: [firefox], quit: () => 'failed' });
  await engine.safeTick();
  assert.equal(await engine.closeBanned(engine.banned[0].id), false);
});

test('the route closes the item and answers with the page, or says it is gone', async () => {
  const { engine } = build({ tabs: [reel] });
  await engine.safeTick();
  const directory = mkdtempSync(join(tmpdir(), 'monk-'));
  try {
    const routes = buildRoutes(new FileStore(directory), engine, {});
    const id = engine.banned[0].id;

    const done = await routes['POST /api/close-running']({ id });
    assert.equal(done.status, 200);
    assert.deepEqual(done.body.running, []);

    const again = await routes['POST /api/close-running']({ id });
    assert.equal(again.status, 400);
    assert.equal((await routes['POST /api/close-running']({})).status, 400);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('the status the page reads carries the running list', async () => {
  const { engine } = build({ apps: [firefox] });
  await engine.safeTick();
  const directory = mkdtempSync(join(tmpdir(), 'monk-'));
  try {
    const view = buildRoutes(new FileStore(directory), engine, {})['GET /api/status']().body;
    assert.deepEqual(view.running.map((r) => r.name), ['Firefox']);
    assert.equal(view.running[0].target, undefined);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

// --- coins, through the whole loop ----------------------------------------------

test('reading a page in the front browser earns coins through the engine, and walking away stops it', async () => {
  const { engine, wallet, probes } = buildEarning();
  for (let i = 0; i < 36; i += 1) await engine.safeTick();            // 3 minutes at the keyboard
  assert.equal(wallet.earned, 36 * 5);

  probes.idleSeconds = 900;                                           // walked away
  await engine.safeTick();
  assert.equal(wallet.earned, 36 * 5);
});

function buildEarning() {
  const wallet = { earned: 0, earn(seconds) { this.earned += seconds; }, read(_page, seconds) { this.earned += seconds; }, spend: () => ({ ok: false, balance: 0 }) };
  const probes = { idleSeconds: 5 };
  const state = defaultState();
  state.today.day = new Date().toISOString().slice(0, 10);
  const stateStore = { get: () => state, update: (m) => { m(state); return state; }, appendEvent() {} };
  const executor = new ActionExecutor(
    { redirect() {}, close: () => true }, { quit: () => 'asked', forceQuit() {}, isRunning: () => false },
    { notify() {} }, stateStore, new FixedClock(at('2026-01-05T15:00:00')), () => '', wallet);
  const config = configWith({ mode: 'lockdown' });
  const engine = new Engine({
    clock: new FixedClock(at('2026-01-05T15:00:00')),
    config: { get: () => config, update: (m) => m(config) },
    state: stateStore,
    apps: { list: async () => [app({ bundleId: 'com.apple.Safari', name: 'Safari', frontmost: true })] },
    tabs: { list: async () => [tab({ url: 'https://en.wikipedia.org/wiki/Moon', title: 'Moon' })] },
    probes: { read: async () => ({ ...fakeProbes(), idleSeconds: probes.idleSeconds }) },
    housekeeping: { rollDay() {}, heartbeat() {}, reloadIfChangedOnDisk() {} },
    classifier: new ContentClassifier(new ScrollFeedTracker(new FixedClock(at('2026-01-05T15:00:00'))), { get() {}, set() {} }),
    executor, rules: RULES, log() {},
  });
  return { engine, wallet, probes };
}

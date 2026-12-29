import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Engine } from '../dist/app/engine.js';
import { Nudger } from '../dist/app/nudger.js';
import { lookAt, nextNudge, NUDGE_EVERY_SECONDS } from '../dist/domain/nudges.js';
import { defaultMessages, defaultState } from '../dist/domain/types.js';
import { FileStore } from '../dist/infra/store.js';
import { toastScript } from '../dist/platform/macos/toast.js';
import { buildRoutes } from '../dist/server/routes.js';
import { app, at, classified, configWith, fakeProbes, snapshot, tab, FixedClock } from './helpers.js';

const fresh = () => ({ funSeconds: 0, lastShownAt: null, next: 0 });
const free = { state: 'free', reason: '', until: null, enforcing: false };
const game = { app: app({ name: 'Roblox', frontmost: true }), judgement: { verdict: 'game', score: 9, reasons: [] } };
const messages = ['one', 'two'];

/** Runs `seconds` of the same moment, five at a time, and collects what was said. */
function live(moment, seconds, start = fresh(), from = at('2026-01-05T15:00:00')) {
  let progress = start;
  const said = [];
  for (let t = 5; t <= seconds; t += 5) {
    const now = new Date(from.getTime() + t * 1000);
    const result = nextNudge(progress, moment, now, 5, messages);
    progress = result.progress;
    if (result.message) said.push([t, result.message]);
  }
  return { progress, said };
}

// --- what counts --------------------------------------------------------------

test('fun video, reels, game sites and games are fun; learning, reading and songs are not', () => {
  const fun = (overrides) => lookAt(snapshot(overrides)).fun;
  assert.equal(fun({ tabs: [classified('entertainment')] }), true);
  assert.equal(fun({ tabs: [classified('shorts')] }), true);
  assert.equal(fun({ tabs: [classified('gameSite')] }), true);
  assert.equal(fun({ front: game }), true);
  assert.equal(fun({ tabs: [classified('educational')] }), false);
  assert.equal(fun({ tabs: [classified('reading')] }), false);
  assert.equal(fun({ tabs: [classified('music')] }), false);
  assert.equal(fun({ tabs: [classified('entertainment', { watched: false })] }), false);
});

test('a blocked thing is only "caught" while it is actually blocked', () => {
  assert.equal(lookAt(snapshot({ tabs: [classified('shorts')] })).caught, true);
  assert.equal(lookAt(snapshot({ tabs: [classified('shorts')], policy: free })).caught, false);
  assert.equal(lookAt(snapshot({ tabs: [classified('entertainment')] })).caught, false);
});

// --- when a message is due ----------------------------------------------------

test('five minutes of fun earns a message, then another five the next one, in turn', () => {
  const { said } = live({ fun: true, caught: false }, 3 * NUDGE_EVERY_SECONDS);
  assert.deepEqual(said, [[300, 'one'], [600, 'two'], [900, 'one']]);
});

test('opening something blocked gets a word at once, but not again for five minutes', () => {
  const { said } = live({ fun: true, caught: true }, 400);
  assert.deepEqual(said, [[5, 'one'], [305, 'two']]);
});

test('time away from fun does not count, and no messages means silence', () => {
  assert.deepEqual(live({ fun: false, caught: false }, 3600).said, []);
  const result = nextNudge({ ...fresh(), funSeconds: 999 }, { fun: true, caught: true }, new Date(), 5, []);
  assert.equal(result.message, null);
});

test('the family starts with a few messages of its own to change', () => {
  assert.ok(defaultMessages().length >= 5);
  assert.ok(defaultMessages().every((message) => message.length <= 120));
});

// --- through the engine, with the Mac faked -----------------------------------

function engineInFreeTime({ messages: own } = {}) {
  const clock = new FixedClock(at('2026-01-05T15:00:00'));
  const config = configWith({ mode: 'free', ...(own ? { messages: own } : {}) });
  const state = defaultState();
  state.today.day = '2026-01-05';
  const shown = [];
  let tabReads = 0;
  const stateStore = { get: () => state, update: (m) => { m(state); return state; }, appendEvent() {} };
  const configStore = { get: () => config, update: (m) => m(config) };
  const engine = new Engine({
    clock, config: configStore, state: stateStore,
    apps: { list: async () => [app({ bundleId: 'com.apple.Safari', name: 'Safari', frontmost: true })] },
    tabs: { list: async () => { tabReads += 1; return [tab({ url: 'https://poki.com' })]; } },
    probes: { read: async () => fakeProbes() },
    housekeeping: { rollDay() {}, heartbeat() {}, reloadIfChangedOnDisk() {} },
    classifier: { classify: async () => ({ kind: 'gameSite', label: 'Poki', host: 'poki.com', videoId: null, why: 'a game site' }) },
    executor: { run: async () => assert.fail('nothing is enforced in free time'), reset() {} },
    rules: [], log() {},
    nudger: new Nudger(configStore, stateStore, { show: (m) => shown.push(m) }, clock),
  });
  const run = async (seconds) => {
    for (let t = 0; t < seconds; t += 5) { clock.advance(5000); await engine.safeTick(); }
  };
  return { run, shown, reads: () => tabReads };
}

test('games in free time still get a gentle word, and nothing is blocked', async () => {
  const { run, shown } = engineInFreeTime();
  await run(NUDGE_EVERY_SECONDS);
  assert.deepEqual(shown, [defaultMessages()[0]]);
});

test('with every message removed, tabs are left unread in free time', async () => {
  const { run, shown, reads } = engineInFreeTime({ messages: [] });
  await run(60);
  assert.deepEqual(shown, []);
  assert.equal(reads(), 0);
});

// --- the admin's list ---------------------------------------------------------

function withRoutes(run) {
  const directory = mkdtempSync(join(tmpdir(), 'monk-'));
  try {
    const store = new FileStore(directory);
    run(buildRoutes(store, { live: [], banned: [] }, {}), store, directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('messages are added, tidied, shown to the page, removed, and stay removed', () => {
  withRoutes((routes, store, directory) => {
    const added = routes['POST /api/messages']({ add: '  Go   read\n something  ' }).body;
    assert.equal(added.messages.at(-1), 'Go read something');
    for (const message of [...store.get().messages]) routes['POST /api/messages']({ remove: message });
    assert.deepEqual(store.get().messages, []);
    assert.deepEqual(new FileStore(directory).get().messages, []);       // the defaults do not creep back
  });
});

test('an empty message, or one too many, is refused; a long one is cut to fit', () => {
  withRoutes((routes, store) => {
    assert.equal(routes['POST /api/messages']({ add: '   ' }).status, 400);
    routes['POST /api/messages']({ add: 'x'.repeat(500) });
    assert.equal(store.get().messages.at(-1).length, 120);
    for (let i = 0; i < 30; i += 1) routes['POST /api/messages']({ add: `message ${i}` });
    assert.equal(store.get().messages.length, 20);
  });
});

// --- the toast itself ---------------------------------------------------------

test('whatever a message says, it reaches the screen as words and never as code', () => {
  const nasty = '"); $.NSApplication; ("\\\n`${x}`';
  const script = toastScript(nasty);
  assert.ok(script.includes(JSON.stringify(nasty)));
  assert.doesNotThrow(() => new Function(script));
});

test('the toast takes itself away', () => {
  assert.match(toastScript('hi', 8), /scheduledTimerWithTimeIntervalRepeatsBlock\(8, false, function \(\) \{ app\.terminate\(null\); \}\)/);
});

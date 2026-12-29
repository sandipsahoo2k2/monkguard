import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CoinWallet } from '../dist/app/wallet.js';
import { coinsStatus } from '../dist/app/coinsStatus.js';
import { StatusFeed } from '../dist/app/statusFeed.js';
import { earn, spendChoices } from '../dist/domain/coins.js';
import { ContentClassifier } from '../dist/domain/classifier.js';
import { isPlayingVideo } from '../dist/domain/playback.js';
import { articleKey, isReadingSite, readingLinks } from '../dist/domain/readingSites.js';
import { paidSeconds } from '../dist/domain/reading.js';
import { earnCoinsRule, videoBudgetRule } from '../dist/domain/rules/index.js';
import { ScrollFeedTracker } from '../dist/domain/scrollFeed.js';
import { defaultState } from '../dist/domain/types.js';
import { matchesSite } from '../dist/domain/url.js';
import { FileStore } from '../dist/infra/store.js';
import { MenuBar, helperScript } from '../dist/platform/macos/menuBar.js';
import { parseIdleSeconds } from '../dist/platform/macos/probes.js';
import { buildKidRoutes, buildRoutes } from '../dist/server/routes.js';
import { app, classified, configWith, snapshot, tab, at, FixedClock } from './helpers.js';

const purse = (balance = 0, progressSeconds = 0) => ({ balance, progressSeconds });

// --- the maths ----------------------------------------------------------------

test('every three minutes of useful time is one coin, and the rest is kept for next time', () => {
  const first = earn(purse(), 170, 3);                              // 2 min 50 s
  assert.deepEqual(first, { purse: purse(0, 170), earned: 0 });
  const second = earn(first.purse, 20, 3);                          // now 3 min 10 s
  assert.deepEqual(second, { purse: purse(1, 10), earned: 1 });
});

test('a different price changes how long a coin takes, from one minute to ten', () => {
  assert.equal(earn(purse(), 5 * 60, 5).earned, 1);
  assert.equal(earn(purse(), 5 * 60 - 1, 5).earned, 0);
  assert.equal(earn(purse(), 60, 1).earned, 1);
  assert.equal(earn(purse(), 10 * 60, 10).earned, 1);
});

test('the block page offers small amounts, never more than is owned', () => {
  assert.deepEqual(spendChoices(0), []);
  assert.deepEqual(spendChoices(3), [3]);
  assert.deepEqual(spendChoices(7), [5]);
  assert.deepEqual(spendChoices(40), [5, 10, 15]);
});

// --- what counts as a reading page --------------------------------------------

test('a site matches itself and its subdomains, not a lookalike', () => {
  assert.equal(matchesSite('https://en.wikipedia.org/wiki/Moon', 'wikipedia.org'), true);
  assert.equal(matchesSite('https://wikipedia.org', 'wikipedia.org'), true);
  assert.equal(matchesSite('https://notwikipedia.org', 'wikipedia.org'), false);
});

test('a game page that only mentions a reading site in its address does not count', () => {
  assert.equal(matchesSite('https://poki.com/play?from=wikipedia.org', 'wikipedia.org'), false);
  assert.equal(isReadingSite('https://poki.com/play?from=wikipedia.org', []), false);
});

test('a site with a path only matches that part of the site', () => {
  assert.equal(matchesSite('https://www.bbc.co.uk/bitesize/subjects', 'bbc.co.uk/bitesize'), true);
  assert.equal(matchesSite('https://www.bbc.co.uk/news', 'bbc.co.uk/bitesize'), false);
});

test('the built-in list and the family list both count', () => {
  assert.equal(isReadingSite('https://en.wikipedia.org/wiki/Moon', []), true);
  assert.equal(isReadingSite('https://myschool.example/library', []), false);
  assert.equal(isReadingSite('https://myschool.example/library', ['myschool.example']), true);
});

test('the classifier calls a reading page reading', async () => {
  const clock = new FixedClock(at('2026-01-05T15:00:00'));
  const classifier = new ContentClassifier(new ScrollFeedTracker(clock), { get() {}, set() {} });
  const verdict = await classifier.classify(tab({ url: 'https://en.wikipedia.org/wiki/Moon', title: 'Moon' }), configWith());
  assert.equal(verdict.kind, 'reading');
});

// --- is a video playing? -------------------------------------------------------

test('a browser that holds the screen awake is playing; a quiet one is not', () => {
  assert.equal(isPlayingVideo('Google Chrome', new Set(['Google Chrome'])), true);
  assert.equal(isPlayingVideo('Google Chrome', new Set(['Zoom'])), false);
  assert.equal(isPlayingVideo('Safari', new Set(['com.apple.WebKit.GPU'])), true);
  assert.equal(isPlayingVideo('Google Chrome', new Set(['com.apple.WebKit.GPU'])), false);
});

// --- the earning rule ---------------------------------------------------------

const earned = (state) => earnCoinsRule.evaluate(state).filter((a) => a.type === 'earn');

test('watching a learning video that is playing earns time', () => {
  const state = snapshot({ tabs: [classified('educational')], awakeApps: new Set(['Safari']) });
  assert.equal(earned(state).length, 1);
  assert.equal(earned(state)[0].seconds, 5);
});

test('a paused learning video earns nothing', () => {
  assert.equal(earned(snapshot({ tabs: [classified('educational')] })).length, 0);
});

const page = (url) => classified('reading', { tab: { url } });
const moon = () => page('https://en.wikipedia.org/wiki/Moon');
const reads = (state) => earnCoinsRule.evaluate(state).filter((a) => a.type === 'read');

test('reading an article counts while the kid is at the keyboard and stops when they walk away', () => {
  assert.deepEqual(reads(snapshot({ tabs: [moon()], idleSeconds: 30 })),
    [{ type: 'read', page: 'en.wikipedia.org/wiki/moon', seconds: 5 }]);
  assert.equal(reads(snapshot({ tabs: [moon()], idleSeconds: 90 })).length, 0);
});

test('a listed app earns at its own pace, whatever a coin costs elsewhere', () => {
  const config = configWith({ coins: { ...configWith().coins, minutesPerCoin: 3 } });
  const front = (bundleId) => ({ app: app({ bundleId, frontmost: true }), judgement: { verdict: 'notGame', score: 0, reasons: [] } });
  const run = (bundleId, idleSeconds = 0) => earnCoinsRule.evaluate(snapshot({ config, front: front(bundleId), idleSeconds }));
  for (const bundleId of ['com.anthropic.claudefordesktop', 'com.google.antigravity', 'com.google.antigravity-ide',
    'com.openai.codex', 'com.openai.chat']) {
    const [action] = run(bundleId);
    assert.equal(earn({ balance: 0, progressSeconds: 0 }, action.seconds * 12, 3).earned, 1, bundleId);
  }
  assert.equal(run('com.apple.chess').length, 0, 'listed, but with no coin time');
  config.rules.earning['com.apple.chess'] = 2;
  assert.equal(earn(purse(), run('com.apple.chess')[0].seconds * 24, 3).earned, 1);
  config.rules.allowed = config.rules.allowed.filter((entry) => entry !== 'com.openai.chat');
  assert.equal(run('com.openai.chat').length, 0, 'taken off the list');
  assert.equal(run('com.example.app').length, 0);
  assert.equal(run('com.anthropic.claudefordesktop', 90).length, 0);
});

test('front pages, searches and menus are not something being read', () => {
  for (const url of [
    'https://en.wikipedia.org/', 'https://en.wikipedia.org/wiki/Main_Page',
    'https://en.wikipedia.org/wiki/Special:Search?search=moon', 'https://www.bbc.co.uk/bitesize',
    'https://www.gutenberg.org/ebooks/search?query=alice',
  ]) assert.equal(articleKey(url), null, url);
  assert.equal(articleKey('https://www.bbc.co.uk/bitesize/articles/abc#x'), 'bbc.co.uk/bitesize/articles/abc');
  assert.equal(articleKey('https://myschool.example/library'), 'myschool.example/library');
});

test('a page pays nothing for its first minute and no more than ten minutes a day', () => {
  assert.equal(paidSeconds(0, 60), 0);
  assert.equal(paidSeconds(55, 10), 5);
  assert.equal(paidSeconds(0, 3600), 600);
  assert.equal(paidSeconds(660, 5), 0);
});

test('the wallet pays reading only after the first minute, and each page only so long', () => {
  withWallet((wallet, store) => {
    for (let i = 0; i < 12; i += 1) wallet.read('a', 5);            // the first minute
    assert.equal(store.stateView.get().coins.progressSeconds, 0);
    for (let i = 0; i < 300; i += 1) wallet.read('a', 5);           // 25 more minutes on one page
    assert.equal(store.stateView.get().coins.balance, 3);           // 10 paid minutes at 3 a coin
    for (let i = 0; i < 36; i += 1) wallet.read('b', 5);            // a new page pays again
    assert.equal(store.stateView.get().coins.balance, 4);
  });
});

test('fun video, a background tab, switched-off coins and free time earn nothing', () => {
  const awake = new Set(['Safari']);
  assert.equal(earned(snapshot({ tabs: [classified('entertainment')], awakeApps: awake })).length, 0);
  assert.equal(reads(snapshot({ tabs: [classified('reading', { watched: false, tab: { url: 'https://en.wikipedia.org/wiki/Moon' } })] })).length, 0);
  const off = configWith({ coins: { minutesPerCoin: 0 } });
  assert.equal(reads(snapshot({ config: off, tabs: [moon()] })).length, 0);
  const free = { state: 'free', reason: '', until: null, enforcing: false };
  assert.equal(reads(snapshot({ policy: free, tabs: [moon()] })).length, 0);
});

// --- spending buys fun time, and only fun time ---------------------------------

test('bought minutes lift the fun-video limit', () => {
  const over = { entertainmentSeconds: 31 * 60 };
  const blocked = videoBudgetRule.evaluate(snapshot({ tabs: [classified('entertainment')], usage: over }));
  assert.equal(blocked.filter((a) => a.type === 'stopTab').length, 1);

  const bought = videoBudgetRule.evaluate(snapshot({
    tabs: [classified('entertainment')], usage: { ...over, bonusSeconds: 10 * 60 },
  }));
  assert.equal(bought.filter((a) => a.type === 'stopTab').length, 0);
});

test('bought minutes do not stretch the music limit', () => {
  const config = configWith({ rules: { musicBudgetMin: 10, musicMode: 'all' } });
  const actions = videoBudgetRule.evaluate(snapshot({
    config, tabs: [classified('music')], usage: { musicSeconds: 11 * 60, bonusSeconds: 3600 },
  }));
  assert.equal(actions.filter((a) => a.type === 'stopTab').length, 1);
});

// --- the wallet ---------------------------------------------------------------

function withWallet(run, settings = {}, balance = 0) {
  const directory = mkdtempSync(join(tmpdir(), 'monk-'));
  try {
    const store = new FileStore(directory);
    store.update((config) => Object.assign(config.coins, settings));
    store.stateView.update((state) => { state.coins.balance = balance; });
    run(new CoinWallet(store, store.stateView), store);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('ticks of useful time turn into coins in the purse and in today\'s count', () => {
  withWallet((wallet, store) => {
    for (let i = 0; i < 36; i += 1) wallet.earn(5);                  // 3 minutes
    assert.equal(store.stateView.get().coins.balance, 1);
    assert.equal(store.stateView.get().today.coinsEarned, 1);
  });
});

test('a slower rate from the admin page applies at once', () => {
  withWallet((wallet, store) => {
    for (let i = 0; i < 36; i += 1) wallet.earn(5);
    assert.equal(store.stateView.get().coins.balance, 0);            // 3 min is not 5
  }, { minutesPerCoin: 5 });
});

test('a price of 0 minutes switches coins off', () => {
  withWallet((wallet, store) => {
    wallet.earn(3600);
    assert.equal(store.stateView.get().coins.balance, 5);             // nothing was added
    assert.equal(wallet.spend(1).ok, false);
  }, { minutesPerCoin: 0 }, 5);
});

test('spending takes coins and adds fun minutes for today', () => {
  withWallet((wallet, store) => {
    const result = wallet.spend(5);
    assert.deepEqual([result.ok, result.balance, result.minutes], [true, 5, 5]);   // 1 coin = 1 minute
    const state = store.stateView.get();
    assert.equal(state.today.coinsSpent, 5);
    assert.equal(state.today.bonusSeconds, 300);
    assert.equal(state.events[0].kind, 'coins_spent');
  }, {}, 10);
});

test('nobody can spend coins they do not have, or odd amounts', () => {
  withWallet((wallet, store) => {
    for (const amount of [4, 0, -1, 1.5, NaN]) {
      assert.equal(wallet.spend(amount).ok, false, `amount ${amount}`);
    }
    assert.equal(store.stateView.get().coins.balance, 3);
  }, {}, 3);
});

// --- routes ---------------------------------------------------------------

function withRoutes(run) {
  withWallet((wallet, store) => {
    run(buildRoutes(store, { live: [], banned: [] }, wallet), store, wallet);
  });
}

test('the price of a coin is saved between 0 and 10 minutes, and nothing else can be set', () => {
  withRoutes((routes, store) => {
    assert.equal(routes['POST /api/coins']({ minutesPerCoin: 4 }).body.coins.minutesPerCoin, 4);
    routes['POST /api/coins']({ minutesPerCoin: 99 });
    assert.equal(store.get().coins.minutesPerCoin, 10);
    routes['POST /api/coins']({ minutesPerCoin: -3 });
    assert.equal(store.get().coins.minutesPerCoin, 0);
    routes['POST /api/coins']({ minutesPerCoin: 'abc' });
    assert.equal(store.get().coins.minutesPerCoin, 0);                // junk changes nothing
  });
});

test('reading sites are added and removed like blocked ones, and shown to the page', () => {
  withRoutes((routes, store) => {
    const view = routes['POST /api/reading-sites']({ add: 'https://www.MySchool.example/library?x=1' }).body;
    assert.deepEqual(view.coins.readingSites.mine, ['myschool.example/library']);
    assert.ok(view.coins.readingSites.defaults.some((site) => site.site === 'wikipedia.org'));
    routes['POST /api/reading-sites']({ remove: 'myschool.example/library' });
    assert.deepEqual(store.get().coins.readingSites, []);
    assert.equal(routes['POST /api/reading-sites']({ add: 'nonsense' }).status, 400);
  });
});

test('the kid\'s spend route spends, and refuses what cannot be afforded', () => {
  withWallet((wallet) => {
    const kid = buildKidRoutes(wallet);
    assert.equal(kid['POST /api/spend']({ coins: 6 }).status, 400);
    const done = kid['POST /api/spend']({ coins: 5 });
    assert.equal(done.status, 200);
    assert.equal(done.body.balance, 0);
  }, {}, 5);
});

// --- what the menu bar says -----------------------------------------------------

test('the menu bar shows a monk and the coins, with where they came from', () => {
  const state = defaultState();
  Object.assign(state.coins, { balance: 12 });
  Object.assign(state.today, { coinsEarned: 8, coinsSpent: 3, entertainmentSeconds: 10 * 60, bonusSeconds: 5 * 60 });
  const status = coinsStatus(configWith(), state, new Date(2026, 0, 5, 13));
  assert.equal(status.title, '🧘 12');
  assert.match(status.lines.splice(2, 1)[0], /^Fun video left until 6.*: 25 minutes$/);
  assert.deepEqual(status.lines, [
    '12 coins',
    'Earned today: 8 · Spent today: 3',
    '1 coin for every 3 minutes of learning or reading',
    "Some apps on the family's list earn coins too",
  ]);
  assert.match(status.link.url, /^http:\/\/127\.0\.0\.1:8787\/coins$/);
});

test('with coins switched off there is nothing in the menu bar', () => {
  assert.equal(coinsStatus(configWith({ coins: { minutesPerCoin: 0 } }), defaultState()), null);
});

test('the status feed passes on what it reads, and a failure does not stop it', () => {
  const shown = [];
  const feed = new StatusFeed({ show: (s) => shown.push(s) }, () => ({ title: 'x', lines: [] }));
  feed.push();
  assert.equal(shown.length, 1);
  assert.doesNotThrow(() => new StatusFeed({ show() { throw new Error('boom'); } }, () => null).push());
});

function menuBar(directory) {
  const started = [];
  const clock = { time: 100_000 };
  const bar = new MenuBar(directory, (script) => {
    const helper = { exitCode: null, kill() {} };
    started.push({ script, helper });
    return helper;
  }, () => clock.time);
  return { bar, started, clock };
}

test('the menu bar writes the words and starts one helper, not one per refresh', () => {
  const directory = mkdtempSync(join(tmpdir(), 'monk-'));
  try {
    const { bar, started } = menuBar(directory);
    bar.show({ title: '🧘 3', lines: ['3 coins'] });
    bar.show({ title: '🧘 3', lines: ['3 coins'] });
    assert.equal(started.length, 1);
    assert.deepEqual(JSON.parse(readFileSync(join(directory, 'menubar.json'), 'utf8')), { title: '🧘 3', lines: ['3 coins'] });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a helper that was stopped comes back, but not in a tight loop', () => {
  const directory = mkdtempSync(join(tmpdir(), 'monk-'));
  try {
    const { bar, started, clock } = menuBar(directory);
    bar.show({ title: '🧘 1', lines: [] });
    started[0].helper.exitCode = 1;                                  // somebody stopped it
    bar.show({ title: '🧘 1', lines: [] });
    assert.equal(started.length, 1);                                 // too soon
    clock.time += 6000;
    bar.show({ title: '🧘 1', lines: [] });
    assert.equal(started.length, 2);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('taking the status away hides the item and does not start a helper', () => {
  const directory = mkdtempSync(join(tmpdir(), 'monk-'));
  try {
    const { bar, started } = menuBar(directory);
    bar.show(null);
    assert.equal(started.length, 0);
    assert.equal(JSON.parse(readFileSync(join(directory, 'menubar.json'), 'utf8')).title, '');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('the helper script has no way to quit and names the right file', () => {
  const script = helperScript('/tmp/a "b"/menubar.json');
  assert.match(script, /\/tmp\/a \\"b\\"\/menubar\.json/);
  assert.doesNotMatch(script, /quit/i);
  assert.equal(script.match(/terminate\(null\)/g).length, 1);       // only when the service is gone
  assert.match(script, /getppid\(\) === 1/);
});

test('idle time is read from the HID counter', () => {
  assert.equal(parseIdleSeconds('| "HIDIdleTime" = 165445916'), 0);
  assert.equal(parseIdleSeconds('| "HIDIdleTime" = 125000000000'), 125);
  assert.equal(parseIdleSeconds('nothing here'), 0);
});

// --- over real HTTP: the block page and the spend call -------------------------

import { AdminServer } from '../dist/server/http.js';

async function withServer(run, { balance = 7, price = 3 } = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'monk-'));
  const store = new FileStore(directory);
  store.update((config) => { config.serverPort = 18740; config.bindAddress = '127.0.0.1'; config.coins.minutesPerCoin = price; });
  const wallet = new CoinWallet(store, store.stateView);
  store.stateView.update((state) => { state.coins.balance = balance; });
  const admin = new AdminServer(store, { live: [], banned: [] }, wallet);
  try {
    const port = await admin.listen();
    await run(`http://127.0.0.1:${port}`, store);
  } finally {
    admin.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

test('when the fun video is used up the block page offers coins; for other blocks it does not', async () => {
  await withServer(async (base) => {
    const budget = await (await fetch(`${base}/blocked?reason=budget&detail=x`)).text();
    assert.match(budget, /data-coins="5"/);
    assert.match(budget, /<b id="balance">7<\/b>/);
    assert.match(budget, /id="balance">7<.*id="countWords">coins</);
    assert.match(budget, /data-balance="7"/);
    const shorts = await (await fetch(`${base}/blocked?reason=shorts&detail=x`)).text();
    assert.doesNotMatch(shorts, /data-coins/);
  });
});

test('with no coins the block page says how to earn some, and switched off it says nothing', async () => {
  await withServer(async (base) => {
    const page = await (await fetch(`${base}/blocked?reason=budget`)).text();
    assert.match(page, /no coins yet/);
    assert.match(page, /every 3 minutes/);
  }, { balance: 0 });
  await withServer(async (base) => {
    const page = await (await fetch(`${base}/blocked?reason=budget`)).text();
    assert.doesNotMatch(page, /class="coins"/);
  }, { price: 0 });
});

test('a coin spend from this Mac needs no PIN and lifts today\'s limit', async () => {
  await withServer(async (base, store) => {
    const answer = await fetch(`${base}/api/spend`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ coins: 5 }),
    });
    assert.equal(answer.status, 200);
    assert.deepEqual((({ balance, minutes }) => ({ balance, minutes }))(await answer.json()), { balance: 2, minutes: 5 });
    assert.equal(store.stateView.get().today.bonusSeconds, 300);
  });
});

test('a page on some other website cannot spend the coins', async () => {
  await withServer(async (base, store) => {
    const answer = await fetch(`${base}/api/spend`, {
      method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ coins: 5 }),
    });
    assert.equal(answer.status, 403);
    assert.equal(store.stateView.get().coins.balance, 7);
  });
});

test('the admin routes still need the PIN', async () => {
  await withServer(async (base) => {
    const answer = await fetch(`${base}/api/coins`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ minutesPerCoin: 1 }),
    });
    assert.equal(answer.status, 401);
  });
});

test('the break screen shows the coins and things to read, but no way to skip the break', async () => {
  await withServer(async (base, store) => {
    store.update((config) => { config.coins.readingSites = ['myschool.example/library']; });
    const page = await (await fetch(`${base}/blocked?reason=break&detail=x&until=2026-01-05T15:05:00`)).text();
    assert.match(page, /You can watch again at/);
    assert.match(page, /data-balance="23"/);
    assert.match(page, /href="https:\/\/simple\.wikipedia\.org\/wiki\/Moon" target="_blank"/);
    assert.match(page, /href="https:\/\/myschool\.example\/library"/);
    assert.match(page, /Opening a page is not enough/);
    assert.doesNotMatch(page, /data-coins/);
  }, { balance: 23 });
});

test('every suggested link is a page that can actually earn', () => {
  for (const { url } of readingLinks([])) {
    assert.ok(isReadingSite(url, []), url);
    assert.ok(articleKey(url), url);
  }
});

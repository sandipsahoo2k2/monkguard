import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Courier } from '../dist/app/courier.js';
import { CoinWallet } from '../dist/app/wallet.js';
import { cashChoices, cashRoomCents } from '../dist/domain/cash.js';
import { currentStreak, settleDay } from '../dist/domain/savings.js';
import { defaultState } from '../dist/domain/types.js';
import { FileStore } from '../dist/infra/store.js';
import { buildKidRoutes, buildRoutes } from '../dist/server/routes.js';
import { blockedPage } from '../dist/server/pages.js';
import { snapshot, FixedClock } from './helpers.js';

const fresh = () => defaultState().savings;
const days = (savings, ...list) => list.reduce((all, day) => settleDay(all, day, 5, 0), savings);
const week = ['01', '02', '03', '04', '05', '06', '07'].map((day) => `2026-03-${day}`);

function family(t, balance = 30) {
  const directory = mkdtempSync(join(tmpdir(), 'monk-savings-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const store = new FileStore(directory);
  store.stateView.update((state) => { state.coins.balance = balance; });
  return { directory, store, state: store.stateView, wallet: new CoinWallet(store, store.stateView) };
}

test('a day kept earns a Day certificate, and seven in a row a Weekly one', () => {
  const six = days(fresh(), ...week.slice(0, 6));
  assert.deepEqual([six.days, six.weeks, six.streak], [6, 0, 6]);
  const seven = days(six, week[6]);
  assert.deepEqual([seven.days, seven.weeks, seven.streak], [7, 1, 7]);
  assert.deepEqual(seven.recent.slice(0, 2).map((one) => one.kind), ['week', 'day']);
  assert.match(seven.news, /Weekly certificate/);
});

test('a day with coins used, or nothing earned, or a gap starts the run again', () => {
  const two = days(fresh(), '2026-03-01', '2026-03-02');
  assert.equal(settleDay(two, '2026-03-03', 5, 1), two);
  assert.equal(settleDay(two, '2026-03-03', 0, 0), two);
  assert.equal(currentStreak(two, '2026-03-03'), 2);
  assert.equal(currentStreak(two, '2026-03-04'), 0);
  const after = days(two, '2026-03-04');
  assert.deepEqual([after.streak, after.bestStreak, after.days], [1, 2, 3]);
  assert.equal(days(after, '2026-03-04'), after, 'the same day is never counted twice');
});

test('the day is closed when the next one starts', (t) => {
  const { directory } = family(t);
  const path = join(directory, 'state.json');
  const saved = JSON.parse(readFileSync(path, 'utf8'));
  saved.today = { ...saved.today, day: '2026-03-01', coinsEarned: 2, coinsSpent: 0 };
  writeFileSync(path, JSON.stringify(saved));
  const { savings } = new FileStore(directory).stateView.get();
  assert.deepEqual([savings.days, savings.lastDay], [1, '2026-03-01']);
});

test('the weekly limit counts waiting and paid cash, not declined or old', () => {
  const now = new Date('2026-03-10T12:00:00Z');
  const request = (status, at) => ({ id: at, coins: 6, cents: 300, at, day: '', status });
  const requests = [
    request('paid', '2026-03-09T12:00:00Z'), request('waiting', '2026-03-08T12:00:00Z'),
    request('declined', '2026-03-09T13:00:00Z'), request('paid', '2026-03-01T12:00:00Z'),
  ];
  assert.equal(cashRoomCents(requests, 1000, now), 400);
  assert.ok(cashRoomCents(requests, 0, now) > 1_000_000);
  assert.deepEqual(cashChoices(30, 50, 400), [5]);
  assert.deepEqual(cashChoices(30, 0, 400), []);
});

test('coins handed in are held until the admin pays or declines', (t) => {
  const { wallet, state } = family(t);
  assert.equal(wallet.askCash(10).ok, true);
  assert.equal(state.get().coins.balance, 20);
  assert.equal(state.get().today.coinsSpent, 10, 'asking for cash uses coins');
  assert.equal(wallet.askCash(1).ok, false, 'one request at a time');

  const [first] = state.get().cashRequests;
  assert.equal(first.cents, 500);
  assert.equal(wallet.decideCash(first.id, false), true);
  assert.deepEqual([state.get().coins.balance, state.get().today.coinsSpent], [30, 0]);
  assert.equal(wallet.decideCash(first.id, true), false, 'answered once');

  assert.equal(wallet.askCash(21).ok, false, 'more than the weekly limit of $10');
  assert.equal(wallet.askCash(20).ok, true);
  const [second] = state.get().cashRequests;
  wallet.decideCash(second.id, true);
  assert.deepEqual(state.get().totals, { watched: 0, cashed: 20, paidCents: 1000 });
});

test('the admin answers cash and sends a message from the page', (t) => {
  const { store, state, wallet } = family(t);
  const routes = buildRoutes(store, { live: [], banned: [] }, wallet);
  const kid = buildKidRoutes(wallet);

  assert.equal(kid['POST /api/cash']({ coins: 5 }).status, 200);
  const { coins } = routes['GET /api/status']().body;
  assert.equal(coins.waiting.cents, 250);
  assert.equal(routes['POST /api/cash-decision']({ id: coins.waiting.id }).status, 400);
  assert.equal(routes['POST /api/cash-decision']({ id: coins.waiting.id, paid: true }).body.coins.totals.cashed, 5);

  routes['POST /api/coins']({ centsPerCoin: 25 });
  assert.equal(store.get().coins.centsPerCoin, 25);
  assert.equal(store.get().coins.minutesPerCoin, 3, 'what was not sent stays');

  assert.equal(routes['POST /api/note']({ text: '  ' }).status, 400);
  routes['POST /api/note']({ text: 'Dinner at 7' });
  assert.equal(state.get().note.text, 'Dinner at 7');
});

test('a message waits until somebody is at the Mac, and is shown once', (t) => {
  const { state } = family(t);
  const shown = [];
  const courier = new Courier(state, { show: (words) => shown.push(words) }, new FixedClock(new Date()));
  state.update((next) => { next.note = { text: 'Well done', sentAt: '', shownAt: null }; });

  courier.look(snapshot({ idleSeconds: 600 }));
  assert.equal(shown.length, 0);
  courier.look(snapshot({ idleSeconds: 0 }));
  courier.look(snapshot({ idleSeconds: 0 }));
  assert.deepEqual(shown, ['From your admin: Well done']);
});

test('the break page shows certificates and cash, with the message safely as words', () => {
  const saving = {
    note: '<b>hi</b>', savings: days(fresh(), ...week), streak: 7, earnedToday: 1, spentToday: 0,
    centsPerCoin: 50, balance: 12, waiting: null, choices: [5, 10],
  };
  const offer = {
    balance: 12, progressSeconds: 0, minutesPerCoin: 3, listEarns: false, canSpend: false,
    choices: [], links: [], saving,
  };
  const page = blockedPage('break', '', '', '', offer);
  assert.match(page, /Weekly certificate/);
  assert.match(page, /Day certificate/);
  assert.match(page, /5 coins &rarr; \$2\.50/);
  assert.match(page, /&lt;b&gt;hi&lt;\/b&gt;/);
  assert.match(page, /Keep them and earn certificates/);
  assert.match(page, /real money, \$0\.50 a coin/);
  assert.match(page, /watch a video and learn something/);
  assert.doesNotMatch(page, /of fun video/);
  const noCash = blockedPage('break', '', '', '', { ...offer, saving: { ...saving, centsPerCoin: 0 } });
  assert.doesNotMatch(noCash, /real money/);
  assert.doesNotMatch(blockedPage('break', '', '', '', { ...offer, saving: null }), /Day certificate|data-cash/);
});

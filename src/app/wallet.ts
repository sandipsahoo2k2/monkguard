import { cashRoomCents, dollars } from '../domain/cash.js';
import { SECONDS_PER_COIN_BOUGHT, coinsOn, earn } from '../domain/coins.js';
import { Clock, ConfigStore, SpendResult, StateStore, Wallet } from '../domain/ports.js';
import { paidSeconds } from '../domain/reading.js';
import { CashRequest } from '../domain/types.js';

const KEPT_REQUESTS = 100;

/**
 * The kid's coins. It owns the balance and the story told about it, and
 * nothing else: the rules say when time was useful, the maths says what that is
 * worth, and this is the one place that writes the result down.
 */
export class CoinWallet implements Wallet {
  constructor(
    private readonly config: ConfigStore,
    private readonly state: StateStore,
    private readonly clock: Clock = { now: () => new Date() },
  ) {}

  earn(seconds: number): void {
    const { coins } = this.config.get();
    if (!coinsOn(coins)) return;
    this.state.update((state) => {
      const result = earn(state.coins, seconds, coins.minutesPerCoin);
      state.coins = result.purse;
      state.today.coinsEarned += result.earned;
    });
  }

  read(page: string, seconds: number): void {
    if (!coinsOn(this.config.get().coins)) return;
    const before = this.state.get().today.pageSeconds[page] ?? 0;
    this.state.update((state) => { state.today.pageSeconds[page] = before + seconds; });
    const paid = paidSeconds(before, seconds);
    if (paid > 0) this.earn(paid);
  }

  spend(coins: number): SpendResult {
    const balance = this.state.get().coins.balance;
    if (!coinsOn(this.config.get().coins)) return { ok: false, error: 'Coins are switched off.', balance };
    if (!Number.isInteger(coins) || coins < 1) return { ok: false, error: 'Choose how many coins to spend.', balance };
    if (coins > balance) return { ok: false, error: 'You do not have that many coins.', balance };

    const next = this.state.update((state) => {
      state.coins.balance -= coins;
      state.today.coinsSpent += coins;
      state.today.bonusSeconds += coins * SECONDS_PER_COIN_BOUGHT;
      state.totals.watched += coins;
    });
    this.state.appendEvent({
      kind: 'coins_spent',
      subject: `${coins} coin${coins === 1 ? '' : 's'}`,
      detail: `bought ${coins} more minute${coins === 1 ? '' : 's'} of fun video`,
    });
    return { ok: true, balance: next.coins.balance, minutes: coins };
  }

  askCash(coins: number): SpendResult {
    const { coins: balanceNow } = this.state.get();
    const { centsPerCoin, weeklyCashLimitCents, minutesPerCoin } = this.config.get().coins;
    const refuse = (error: string): SpendResult => ({ ok: false, error, balance: balanceNow.balance });
    if (!coinsOn({ minutesPerCoin }) || centsPerCoin <= 0) return refuse('Cash is switched off.');
    if (!Number.isInteger(coins) || coins < 1) return refuse('Choose how many coins to hand in.');
    if (coins > balanceNow.balance) return refuse('You do not have that many coins.');
    const { cashRequests } = this.state.get();
    if (cashRequests.some((request) => request.status === 'waiting')) return refuse('One request is already waiting.');
    const now = this.clock.now();
    const cents = coins * centsPerCoin;
    if (cents > cashRoomCents(cashRequests, weeklyCashLimitCents, now)) return refuse('That is over the weekly cash limit.');

    const next = this.state.update((state) => {
      state.coins.balance -= coins;
      state.today.coinsSpent += coins;
      const request: CashRequest = {
        id: now.getTime().toString(36), coins, cents,
        at: now.toISOString(), day: state.today.day, status: 'waiting',
      };
      state.cashRequests = [request, ...state.cashRequests].slice(0, KEPT_REQUESTS);
    });
    this.state.appendEvent({
      kind: 'cash_asked', subject: dollars(cents), detail: `asked for ${dollars(cents)} for ${coins} coins`,
    });
    return { ok: true, balance: next.coins.balance };
  }

  /** Declined coins go back, and if asked today they no longer count as used. */
  decideCash(id: string, paid: boolean): boolean {
    const waiting = this.state.get().cashRequests.find((request) => request.id === id && request.status === 'waiting');
    if (!waiting) return false;
    const askedToday = waiting.day === this.state.get().today.day;

    this.state.update((state) => {
      for (const request of state.cashRequests) {
        if (request.id === id) request.status = paid ? 'paid' : 'declined';
      }
      if (paid) {
        state.totals.cashed += waiting.coins;
        state.totals.paidCents += waiting.cents;
        return;
      }
      state.coins.balance += waiting.coins;
      if (askedToday) state.today.coinsSpent = Math.max(0, state.today.coinsSpent - waiting.coins);
    });
    this.state.appendEvent({
      kind: paid ? 'cash_paid' : 'cash_declined',
      subject: dollars(waiting.cents),
      detail: paid ? 'marked as paid' : `${waiting.coins} coins given back`,
    });
    return true;
  }
}

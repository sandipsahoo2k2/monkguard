import { SECONDS_PER_COIN_BOUGHT, coinsOn, earn } from '../domain/coins.js';
import { ConfigStore, SpendResult, StateStore, Wallet } from '../domain/ports.js';
import { paidSeconds } from '../domain/reading.js';

/**
 * The kid's coins. It owns the balance and the story told about it, and
 * nothing else: the rules say when time was useful, the maths says what that is
 * worth, and this is the one place that writes the result down.
 */
export class CoinWallet implements Wallet {
  constructor(
    private readonly config: ConfigStore,
    private readonly state: StateStore,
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
    });
    this.state.appendEvent({
      kind: 'coins_spent',
      subject: `${coins} coin${coins === 1 ? '' : 's'}`,
      detail: `bought ${coins} more minute${coins === 1 ? '' : 's'} of fun video`,
    });
    return { ok: true, balance: next.coins.balance, minutes: coins };
  }
}

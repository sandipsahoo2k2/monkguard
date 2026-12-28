import { CoinSettings, Purse } from './types.js';

/** One coin buys one minute of fun video. Not a setting: it keeps the sums obvious. */
export const SECONDS_PER_COIN_BOUGHT = 60;

/** Setting the price to 0 minutes is how a parent switches coins off. */
export const coinsOn = (coins: Pick<CoinSettings, 'minutesPerCoin'>): boolean => coins.minutesPerCoin > 0;

export interface Earning {
  purse: Purse;
  /** Whole coins added by this step. */
  earned: number;
}

/**
 * Adds some useful seconds. Every `minutesPerCoin` minutes becomes one coin, and
 * the seconds that are not yet a whole coin are kept for next time.
 */
export function earn(purse: Purse, seconds: number, minutesPerCoin: number): Earning {
  const step = Math.max(1, minutesPerCoin) * 60;
  const progress = purse.progressSeconds + Math.max(0, seconds);
  const earned = Math.floor(progress / step);
  return {
    purse: { balance: purse.balance + earned, progressSeconds: progress - earned * step },
    earned,
  };
}

/** The amounts the block page offers: small, medium, large, and never more than is owned. */
export function spendChoices(balance: number): number[] {
  if (balance <= 0) return [];
  const choices = [5, 10, 15].filter((amount) => amount <= balance);
  return choices.length > 0 ? choices : [balance];
}

import { spendChoices } from './coins.js';
import { CashRequest } from './types.js';

const WEEK_MS = 7 * 86_400_000;

export const dollars = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

/** What can still be asked for under the weekly limit. A limit of 0 means none. */
export function cashRoomCents(requests: CashRequest[], weeklyLimitCents: number, now: Date): number {
  if (weeklyLimitCents <= 0) return Number.MAX_SAFE_INTEGER;
  const used = requests
    .filter((request) => request.status !== 'declined' && now.getTime() - Date.parse(request.at) < WEEK_MS)
    .reduce((sum, request) => sum + request.cents, 0);
  return Math.max(0, weeklyLimitCents - used);
}

/** The amounts offered for cash: owned, and still inside the week's limit. */
export function cashChoices(balance: number, centsPerCoin: number, roomCents: number): number[] {
  if (centsPerCoin <= 0) return [];
  return spendChoices(Math.min(balance, Math.floor(roomCents / centsPerCoin)));
}

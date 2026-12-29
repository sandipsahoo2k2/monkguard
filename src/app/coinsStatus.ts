import { listEarnsCoins } from '../domain/allowed.js';
import { coinsOn } from '../domain/coins.js';
import { currentStreak } from '../domain/savings.js';
import { MenuStatus } from '../domain/ports.js';
import { funSeconds, zoneEnd } from '../domain/videoZones.js';
import { Config, State } from '../domain/types.js';

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

/**
 * The little status the kid always sees: how many coins there are, where they
 * came from, and how much fun video is left today. Nothing here can be changed
 * from the menu, it is only looked at.
 */
export function coinsStatus(config: Config, state: State, now = new Date()): MenuStatus | null {
  const { coins } = config;
  if (!coinsOn(coins)) return null;

  const lines = [
    plural(state.coins.balance, 'coin'),
    `Earned today: ${state.today.coinsEarned} · Spent today: ${state.today.coinsSpent}`,
  ];

  const budget = config.rules.entertainmentVideoBudgetMin;
  if (budget > 0) {
    const leftSeconds = budget * 60 + state.today.bonusSeconds - funSeconds(state.today);
    const hours = config.rules.videoResetHours;
    const when = hours < 24
      ? `until ${zoneEnd(now, hours).toLocaleTimeString([], { hour: 'numeric' })}`
      : 'today';
    lines.push(`Fun video left ${when}: ${plural(Math.max(0, Math.ceil(leftSeconds / 60)), 'minute')}`);
  }
  lines.push(`1 coin for every ${plural(coins.minutesPerCoin, 'minute')} of learning or reading`);
  if (listEarnsCoins(config.rules)) lines.push("Some apps on the family's list earn coins too");

  const streak = currentStreak(state.savings, state.today.day);
  if (streak > 0) lines.push(`Saving streak: ${plural(streak, 'day')}`);

  return {
    title: `🧘 ${state.coins.balance}`,
    lines,
    link: { label: 'My coins and certificates…', url: `http://127.0.0.1:${config.serverPort}/coins` },
  };
}

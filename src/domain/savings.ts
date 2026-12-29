import { Certificate, Savings } from './types.js';

/** This many Day certificates in a row make a Weekly one. */
export const DAYS_FOR_A_WEEK = 7;
const KEPT_CERTIFICATES = 60;

export function dayBefore(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

/** A day earns its certificate when coins were earned and none were used. */
export const keptItsCoins = (earned: number, spent: number): boolean => earned > 0 && spent === 0;

/** Days in a row with a certificate, as it stands on `today`, before today is over. */
export function currentStreak(savings: Savings, today: string): number {
  return savings.lastDay && today && savings.lastDay === dayBefore(today) ? savings.streak : 0;
}

/**
 * Closes a day that is over. Only days back to back count: a day with coins used,
 * or with nothing earned, starts the run again.
 */
export function settleDay(savings: Savings, day: string, earned: number, spent: number): Savings {
  if (!keptItsCoins(earned, spent) || savings.lastDay >= day) return savings;

  const streak = currentStreak(savings, day) + 1;
  const week = streak % DAYS_FOR_A_WEEK === 0;
  const awarded: Certificate[] = [{ kind: 'day', date: day }];
  if (week) awarded.unshift({ kind: 'week', date: day });

  return {
    streak,
    bestStreak: Math.max(savings.bestStreak, streak),
    lastDay: day,
    days: savings.days + 1,
    weeks: savings.weeks + (week ? 1 : 0),
    recent: [...awarded, ...savings.recent].slice(0, KEPT_CERTIFICATES),
    news: week
      ? `Weekly certificate! ${DAYS_FOR_A_WEEK} days in a row without using a coin.`
      : `Day certificate earned. ${streak} day${streak === 1 ? '' : 's'} in a row.`,
  };
}

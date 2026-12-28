import { DayUsage, Rules } from './types.js';

/**
 * The fun-video limit can come back several times a day. The day is cut into
 * equal parts from midnight (four of six hours each, by default), and each part
 * starts with the full allowance.
 */
export const RESET_HOURS_CHOICES = [6, 24] as const;

const atHour = (now: Date, hour: number): Date => {
  const date = new Date(now);
  date.setHours(hour, 0, 0, 0);                  // 24 rolls over to tomorrow
  return date;
};

const startHour = (now: Date, hours: number): number => Math.floor(now.getHours() / hours) * hours;

/** When the allowance comes back. */
export const zoneEnd = (now: Date, hours: number): Date => atHour(now, startHour(now, hours) + hours);

/** Fun video watched in the current part of the day. */
export const funSeconds = (usage: DayUsage): number => usage.entertainmentSeconds - usage.zoneUsedBefore;

/** Starts the current part of the day if it has not started yet. Bought minutes
 *  that were not watched come along, so coins are never lost at a boundary. */
export function enterZone(usage: DayUsage, now: Date, rules: Rules): void {
  const zone = atHour(now, startHour(now, rules.videoResetHours)).toISOString();
  if (usage.zone === zone) return;
  const boughtAndWatched = Math.max(0, funSeconds(usage) - rules.entertainmentVideoBudgetMin * 60);
  usage.bonusSeconds = Math.max(0, usage.bonusSeconds - boughtAndWatched);
  usage.zoneUsedBefore = usage.entertainmentSeconds;
  usage.zone = zone;
}

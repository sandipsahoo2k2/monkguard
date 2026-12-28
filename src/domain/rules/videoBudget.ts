import { Action, notify, stopTab } from '../actions.js';
import { countSongAs } from '../music.js';
import { funSeconds, zoneEnd } from '../videoZones.js';
import { ClassifiedTab, Rule, Snapshot } from '../snapshot.js';

const COUNTS: ClassifiedTab['verdict']['kind'][] =
  ['entertainment', 'educational', 'music', 'musicVideo'];

const isVideo = ({ verdict }: ClassifiedTab): boolean => COUNTS.includes(verdict.kind);

/** Midnight tonight: when the learning and music budgets come back. */
function endOfDay(now: Date): Date {
  const date = new Date(now);
  date.setHours(24, 0, 0, 0);
  return date;
}

/** The caps: fun video per part of the day, learning and music per day. */
export const videoBudgetRule: Rule = {
  name: 'video-budget',
  evaluate(snapshot: Snapshot): Action[] {
    const { rules } = snapshot.config;
    const actions: Action[] = [];

    for (const { tab, verdict, watched } of snapshot.tabs.filter(isVideo)) {
      if (!watched) continue;

      // Listening while working is not screen time; a music video is. One
      // function decides which, so no two rules can disagree about it.
      const asMusic = countSongAs(verdict.kind, rules) === 'music';
      const educational = verdict.kind === 'educational';
      const budgetMinutes = asMusic ? rules.musicBudgetMin
        : educational ? rules.educationalVideoBudgetMin
        : rules.entertainmentVideoBudgetMin;
      if (budgetMinutes <= 0) continue;          // 0 means unlimited

      // Coins buy extra fun video, and only fun video: they never stretch the
      // music or learning caps, and a banned thing stays banned.
      const bonus = asMusic || educational ? 0 : snapshot.usage.bonusSeconds;
      const limitSeconds = budgetMinutes * 60 + bonus;
      const usedSeconds = asMusic ? snapshot.usage.musicSeconds
        : educational ? snapshot.usage.educationalSeconds
        : funSeconds(snapshot.usage);
      const fun = !asMusic && !educational;
      const inParts = fun && rules.videoResetHours < 24;

      if (usedSeconds >= limitSeconds) {
        actions.push(stopTab({
          tab,
          reason: 'budget',
          detail: inParts
            ? `You have used your ${budgetMinutes} minutes of fun video`
            : `${budgetMinutes} minutes of ${asMusic ? 'music' : educational ? 'learning' : 'entertainment'} today`,
          until: fun ? zoneEnd(snapshot.now, rules.videoResetHours) : endOfDay(snapshot.now),
          subject: verdict.label,
          eventKind: 'blocked_budget',
        }));
        continue;
      }

      const secondsLeft = limitSeconds - usedSeconds;
      if (secondsLeft <= 120) {
        const minutesLeft = Math.ceil(secondsLeft / 60);
        actions.push(notify(`budget-warning:${verdict.kind}`,
          `About ${minutesLeft} more minute${minutesLeft === 1 ? '' : 's'} of `
          + `${asMusic ? 'music' : 'video'} ${inParts ? 'for now' : 'today'}.`, 300_000));
      }
    }
    return actions;
  },
};

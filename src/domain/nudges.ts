import { countSongAs } from './music.js';
import { Snapshot } from './snapshot.js';
import { NudgeProgress } from './types.js';

/** A message after this much fun, and never two closer together than this. */
export const NUDGE_EVERY_SECONDS = 300;

export interface Moment {
  /** Fun video, a reel or a game is in front right now. */
  fun: boolean;
  /** And it is something blocked during focus time, which it is now. */
  caught: boolean;
}

/** What is in front, seen only as far as a gentle word needs to know it. */
export function lookAt(snapshot: Snapshot): Moment {
  const { rules } = snapshot.config;
  let fun = false;
  let banned = false;

  if (snapshot.front?.judgement.verdict === 'game') {
    fun = true;
    banned = rules.blockGames;
  }
  for (const { verdict, watched } of snapshot.tabs) {
    if (!watched) continue;
    if (verdict.kind === 'shorts') { fun = true; banned = banned || rules.blockShorts; }
    else if (verdict.kind === 'gameSite') { fun = true; banned = banned || rules.blockBrowserGames; }
    else if (verdict.kind === 'entertainment' || countSongAs(verdict.kind, rules) === 'video') fun = true;
  }
  return { fun, caught: banned && snapshot.policy.enforcing };
}

/**
 * Decides whether it is time for a message, and which one. Five minutes of fun
 * earns one; opening something blocked gets one straight away, unless one was
 * shown in the last five minutes. They are taken in turn. Pure: time comes in
 * as an argument.
 */
export function nextNudge(
  progress: NudgeProgress, moment: Moment, now: Date, tickSeconds: number, messages: string[],
): { progress: NudgeProgress; message: string | null } {
  if (!moment.fun || messages.length === 0) return { progress, message: null };

  const funSeconds = progress.funSeconds + tickSeconds;
  const since = progress.lastShownAt
    ? (now.getTime() - Date.parse(progress.lastShownAt)) / 1000
    : Infinity;
  const due = funSeconds >= NUDGE_EVERY_SECONDS || (moment.caught && since >= NUDGE_EVERY_SECONDS);
  if (!due) return { progress: { ...progress, funSeconds }, message: null };

  const turn = progress.next % messages.length;
  return {
    progress: { funSeconds: 0, lastShownAt: now.toISOString(), next: turn + 1 },
    message: messages[turn]!,
  };
}

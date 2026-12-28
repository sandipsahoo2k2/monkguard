import { Action, earnCoins } from '../actions.js';
import { coinsOn } from '../coins.js';
import { isPlayingVideo } from '../playback.js';
import { Rule, Snapshot } from '../snapshot.js';

/** Two minutes without touching anything and the reading stops counting. */
export const READING_IDLE_LIMIT_SECONDS = 120;

/**
 * Useful time earns coins. Something is "useful" when it is on screen, in front,
 * and either an educational video that is really playing or a reading page the
 * kid is really at the keyboard for. One look at the machine is one tick of
 * time; turning ticks into coins is the wallet's job, not this rule's.
 */
export const earnCoinsRule: Rule = {
  name: 'earn-coins',
  evaluate(snapshot: Snapshot): Action[] {
    if (!coinsOn(snapshot.config.coins) || !snapshot.policy.enforcing) return [];

    for (const { tab, verdict, watched } of snapshot.tabs) {
      if (!watched) continue;
      if (verdict.kind === 'educational' && isPlayingVideo(tab.browser, snapshot.awakeApps)) {
        return [earnCoins(snapshot.tickSeconds)];
      }
      if (verdict.kind === 'reading' && snapshot.idleSeconds <= READING_IDLE_LIMIT_SECONDS) {
        return [earnCoins(snapshot.tickSeconds)];
      }
    }
    return [];
  },
};

import { Action, earnCoins, readPage } from '../actions.js';
import { coinsOn } from '../coins.js';
import { CREATIVE_APPS } from '../creativeApps.js';
import { isPlayingVideo } from '../playback.js';
import { articleKey } from '../readingSites.js';
import { Rule, Snapshot } from '../snapshot.js';

/** A minute without scrolling or typing and reading or making stops counting. */
export const READING_IDLE_LIMIT_SECONDS = 60;

/**
 * Useful time earns coins. Something is "useful" when it is on screen, in front,
 * and either an educational video that is really playing, or a reading page or
 * creative app the kid is really at the keyboard for. Creative apps pay 1:1,
 * whatever the price of a coin is for the rest. One look at the machine is one tick of
 * time; turning ticks into coins is the wallet's job, not this rule's.
 */
export const earnCoinsRule: Rule = {
  name: 'earn-coins',
  evaluate(snapshot: Snapshot): Action[] {
    if (!coinsOn(snapshot.config.coins) || !snapshot.policy.enforcing) return [];

    const front = snapshot.front?.app.bundleId;
    if (front && CREATIVE_APPS.has(front) && snapshot.idleSeconds <= READING_IDLE_LIMIT_SECONDS) {
      // The wallet charges minutesPerCoin a coin, so this many seconds makes 1:1.
      return [earnCoins(snapshot.tickSeconds * snapshot.config.coins.minutesPerCoin)];
    }

    for (const { tab, verdict, watched } of snapshot.tabs) {
      if (!watched) continue;
      if (verdict.kind === 'educational' && isPlayingVideo(tab.browser, snapshot.awakeApps)) {
        return [earnCoins(snapshot.tickSeconds)];
      }
      if (verdict.kind === 'reading' && snapshot.idleSeconds <= READING_IDLE_LIMIT_SECONDS) {
        const page = articleKey(tab.url);
        if (page) return [readPage(page, snapshot.tickSeconds)];
      }
    }
    return [];
  },
};

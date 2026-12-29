import { Action, earnCoins, readPage } from '../actions.js';
import { coinMinutesForApp, coinMinutesForPage } from '../allowed.js';
import { coinsOn } from '../coins.js';
import { isPlayingVideo } from '../playback.js';
import { articleKey } from '../readingSites.js';
import { Rule, Snapshot } from '../snapshot.js';

/** A minute without scrolling or typing and reading or making stops counting. */
export const READING_IDLE_LIMIT_SECONDS = 60;

/**
 * Useful time earns coins. Something is "useful" when it is on screen, in front,
 * and either an educational video that is really playing, or a reading page or
 * listed app or site the kid is really at the keyboard for. A listed entry has
 * its own minutes for a coin, whatever a coin costs for the rest. One look at
 * the machine is one tick of time; turning ticks into coins is the wallet's job,
 * not this rule's.
 */
export const earnCoinsRule: Rule = {
  name: 'earn-coins',
  evaluate(snapshot: Snapshot): Action[] {
    if (!coinsOn(snapshot.config.coins) || !snapshot.policy.enforcing) return [];

    const listed = snapshot.idleSeconds <= READING_IDLE_LIMIT_SECONDS ? listedCoinMinutes(snapshot) : 0;
    if (listed > 0) {
      // The wallet charges minutesPerCoin a coin, so scale to the entry's own minutes.
      return [earnCoins(snapshot.tickSeconds * snapshot.config.coins.minutesPerCoin / listed)];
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

/** The coin time of whatever listed app or site is in front, or 0. */
function listedCoinMinutes({ front, tabs, config }: Snapshot): number {
  const app = front ? coinMinutesForApp(front.app, config.rules) : 0;
  const pages = tabs.filter((each) => each.watched).map((each) => coinMinutesForPage(each.tab.url, config.rules));
  return app || (pages.find((minutes) => minutes > 0) ?? 0);
}

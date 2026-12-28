import { Rule, Snapshot } from './snapshot.js';
import { AppObservation, TabObservation } from './types.js';

/** What can be closed from the admin page. */
export type BannedTarget =
  | { type: 'app'; app: AppObservation }
  | { type: 'tab'; tab: TabObservation };

/** Something that is open right now and that the rules would stop. */
export interface RunningBan {
  /** Stable between ticks, so the button the admin pressed means the same thing on the server. */
  id: string;
  /** "Roblox", or the title of the page. */
  name: string;
  /** Where it is: "App", or the browser the tab is in. */
  where: string;
  why: string;
  target: BannedTarget;
}

const appId = (app: AppObservation): string => `app:${app.pid}:${app.bundleId}`;
const tabId = (tab: TabObservation): string =>
  `tab:${tab.browser}|${tab.windowIndex}|${tab.tabIndex}|${tab.url}`;

/**
 * The banned things that are running, taken from what the rules themselves ask
 * to stop, so this list can never drift from what MonkGuard really blocks. Only
 * bans count: the video budget and the forced break are limits, not a list, and
 * a tab that is merely over budget is not something to close.
 */
export function bannedRunning(snapshot: Snapshot, rules: Rule[]): RunningBan[] {
  const found = new Map<string, RunningBan>();
  for (const rule of rules) {
    for (const action of rule.evaluate(snapshot)) {
      if (action.type === 'stopApp') {
        found.set(appId(action.app), {
          id: appId(action.app),
          name: action.app.name,
          where: 'App',
          why: action.why,
          target: { type: 'app', app: action.app },
        });
      } else if (action.type === 'stopTab' && (action.reason === 'shorts' || action.reason === 'game')) {
        found.set(tabId(action.tab), {
          id: tabId(action.tab),
          name: action.tab.title.trim() || action.subject,
          where: action.tab.browser,
          why: action.detail,
          target: { type: 'tab', tab: action.tab },
        });
      }
    }
  }
  return [...found.values()];
}

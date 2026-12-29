import { normaliseSite } from './blockedSites.js';
import { AppObservation, Rules } from './types.js';
import { matchesSite } from './url.js';

/**
 * What the family has said is always fine, such as a chess game: web addresses
 * and Mac apps in one list. It is never blocked and never counted as fun video,
 * and each entry may earn coins at its own pace.
 */
export function isAllowedPage(url: string, allowed: string[]): boolean {
  return allowed.some((entry) => namesPage(entry, url));
}

export function isAllowedApp(app: AppObservation, allowed: string[]): boolean {
  return allowed.some((entry) => namesApp(entry, app));
}

/** Only an entry with a dot can be an address; an app's name never matches a page. */
function namesPage(entry: string, url: string): boolean {
  return entry.includes('.') && matchesSite(url, entry.toLowerCase());
}

/** An entry names an app by what it is called or by its bundle identifier. */
function namesApp(entry: string, app: AppObservation): boolean {
  return [app.bundleId.toLowerCase(), app.name.toLowerCase()].includes(entry.toLowerCase());
}

type Listed = Pick<Rules, 'allowed' | 'earning'>;

/** Minutes of use that earn one coin on this page. 0 = it earns nothing. */
export function coinMinutesForPage(url: string, rules: Listed): number {
  return coinMinutes(rules, (entry) => namesPage(entry, url));
}

export function coinMinutesForApp(app: AppObservation, rules: Listed): number {
  return coinMinutes(rules, (entry) => namesApp(entry, app));
}

export function listEarnsCoins(rules: Listed): boolean {
  return coinMinutes(rules, () => true) > 0;
}

function coinMinutes({ allowed, earning }: Listed, matches: (entry: string) => boolean): number {
  const entry = allowed.find((each) => Number(earning[each]) > 0 && matches(each));
  return entry === undefined ? 0 : Number(earning[entry]);
}

/** What was typed, in the form that is kept. Null when it is neither an address nor a name. */
export function normaliseAllowed(input: string): string | null {
  const text = input.trim().toLowerCase();
  const site = normaliseSite(text);
  if (site) return site;
  return text && !text.includes('/') && text.length <= 100 ? text : null;
}

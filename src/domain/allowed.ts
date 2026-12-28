import { normaliseSite } from './blockedSites.js';
import { AppObservation } from './types.js';
import { matchesSite } from './url.js';

/**
 * What the family has said is always fine, such as a chess game: web addresses
 * and Mac apps in one list. It is never blocked and never counted as fun video.
 */
export function isAllowedPage(url: string, allowed: string[]): boolean {
  // Only an entry with a dot can be an address; an app's name never matches a page.
  return allowed.some((entry) => entry.includes('.') && matchesSite(url, entry.toLowerCase()));
}

/** An entry names an app by what it is called or by its bundle identifier. */
export function isAllowedApp(app: AppObservation, allowed: string[]): boolean {
  const names = [app.bundleId.toLowerCase(), app.name.toLowerCase()];
  return allowed.some((entry) => names.includes(entry.toLowerCase()));
}

/** What was typed, in the form that is kept. Null when it is neither an address nor a name. */
export function normaliseAllowed(input: string): string | null {
  const text = input.trim().toLowerCase();
  const site = normaliseSite(text);
  if (site) return site;
  return text && !text.includes('/') && text.length <= 100 ? text : null;
}

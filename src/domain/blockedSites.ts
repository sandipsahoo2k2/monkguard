import { GAME_SITE_PATTERNS, SHORTS_PATTERNS } from './patterns.js';

export interface DefaultSite {
  /** What is matched against the address in the tab. */
  site: string;
  /** What the parent reads. */
  name: string;
  kind: 'shorts' | 'game' | 'reading';
}

/** The sites a parent expects to see first, in this order. */
export const TOP_SITES = [
  'youtube.com/shorts', 'instagram.com/reels', 'tiktok.com', 'roblox.com/games', 'poki.com',
];

const NAMES: Record<string, string> = {
  'youtube.com/shorts': 'YouTube Shorts', 'instagram.com/reels': 'Instagram Reels',
  'tiktok.com': 'TikTok', 'roblox.com/games': 'Roblox', 'poki.com': 'Poki games',
  'facebook.com/reel': 'Facebook Reels', 'snapchat.com/spotlight': 'Snapchat Spotlight',
  'crazygames.com': 'CrazyGames', 'miniclip.com': 'Miniclip', 'store.steampowered.com': 'Steam store',
  'geforcenow.com': 'GeForce Now', 'xbox.com/play': 'Xbox Cloud Gaming', 'coolmathgames.com': 'Coolmath Games',
};

/**
 * Every site MonkGuard blocks without being told, read from the same lists the
 * detection uses, so what the page shows can never drift from what is blocked.
 */
function catalog(): DefaultSite[] {
  const seen = new Set<string>();
  const sites: DefaultSite[] = [];
  const add = (site: string, kind: DefaultSite['kind']) => {
    if (seen.has(site)) return;
    seen.add(site);
    sites.push({ site, name: NAMES[site] ?? site, kind });
  };
  // Bare paths such as "/shorts/" match any site; they are not a site a parent could name.
  for (const pattern of SHORTS_PATTERNS) if (!pattern.startsWith('/')) add(pattern, 'shorts');
  for (const pattern of GAME_SITE_PATTERNS) add(pattern, 'game');
  return sites;
}

export function defaultBlockedSites(): { top: DefaultSite[]; more: DefaultSite[] } {
  const all = catalog();
  const top = TOP_SITES.flatMap((site) => all.filter((entry) => entry.site === site));
  const more = all
    .filter((entry) => !TOP_SITES.includes(entry.site))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { top, more };
}

/**
 * Turns whatever was typed or pasted into the form that is matched against
 * addresses: "https://www.Example.com/path?x=1" becomes "example.com/path".
 * Returns null for anything that is not a site address, because a bare word
 * such as "com" would block every page that contains it.
 */
export function normaliseSite(input: string): string | null {
  let site = input.trim().toLowerCase();
  site = site.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/^www\./, '');
  site = site.split(/[?#]/)[0]!.replace(/\/+$/, '');
  if (site.length > 100) return null;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[a-z0-9._~%/-]*)?$/.test(site) ? site : null;
}

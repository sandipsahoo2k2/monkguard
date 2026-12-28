export function hostOf(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.startsWith('www.') ? host.slice(4) : host;
  } catch {
    return '';
  }
}

export function youtubeId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = hostOf(url);
    if (host === 'youtu.be') return parsed.pathname.replace(/\//g, '') || null;
    if (!host.endsWith('youtube.com')) return null;
    if (parsed.pathname.startsWith('/shorts/')) return parsed.pathname.split('/')[2] ?? null;
    return parsed.searchParams.get('v');
  } catch {
    return null;
  }
}

/**
 * Does this address belong to a listed site? "wikipedia.org" matches the site
 * and every subdomain of it; "bbc.co.uk/bitesize" matches that part of the site
 * only. The host is compared, not the text, so a game page whose address merely
 * mentions wikipedia.org in its query does not count.
 */
export function matchesSite(url: string, site: string): boolean {
  const host = hostOf(url);
  if (!host) return false;
  const slash = site.indexOf('/');
  const siteHost = slash === -1 ? site : site.slice(0, slash);
  const sitePath = slash === -1 ? '' : site.slice(slash);
  if (host !== siteHost && !host.endsWith(`.${siteHost}`)) return false;
  if (!sitePath) return true;
  try {
    return new URL(url).pathname.toLowerCase().startsWith(sitePath);
  } catch {
    return false;
  }
}

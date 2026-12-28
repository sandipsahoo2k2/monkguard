import { DefaultSite } from './blockedSites.js';
import { matchesSite } from './url.js';

/** Places where a page is, nearly always, something worth reading. The family
 *  adds its own on the admin page. */
const READING: { site: string; name: string }[] = [
  { site: 'wikipedia.org', name: 'Wikipedia' },
  { site: 'britannica.com', name: 'Encyclopaedia Britannica' },
  { site: 'kids.nationalgeographic.com', name: 'National Geographic Kids' },
  { site: 'nationalgeographic.com', name: 'National Geographic' },
  { site: 'bbc.co.uk/bitesize', name: 'BBC Bitesize' },
  { site: 'ncert.nic.in', name: 'NCERT books' },
  { site: 'gutenberg.org', name: 'Project Gutenberg' },
  { site: 'wikibooks.org', name: 'Wikibooks' },
  { site: 'ducksters.com', name: 'Ducksters' },
  { site: 'dkfindout.com', name: 'DK Find Out' },
  { site: 'sciencenewsforstudents.org', name: 'Science News for Students' },
  { site: 'smithsonianmag.com', name: 'Smithsonian Magazine' },
  { site: 'storynory.com', name: 'Storynory' },
  { site: 'archive.org', name: 'Internet Archive' },
];

export function defaultReadingSites(): DefaultSite[] {
  return READING.map(({ site, name }) => ({ site, name, kind: 'reading' }));
}

/** A page on a built-in or family-added reading site. */
export function isReadingSite(url: string, own: string[]): boolean {
  return READING.some(({ site }) => matchesSite(url, site))
    || own.some((site) => matchesSite(url, site));
}

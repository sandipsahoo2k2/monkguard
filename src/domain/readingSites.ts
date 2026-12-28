import { DefaultSite } from './blockedSites.js';
import { hostOf, matchesSite } from './url.js';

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

/** Sections of a built-in site whose first page is a menu, not something to read. */
const SECTION_ROOTS = new Set(READING.filter(({ site }) => site.includes('/')).map(({ site }) => site));

/**
 * The page's name for counting purposes, or null when it is only a way to find
 * something to read: a front page, a search, a menu.
 */
export function articleKey(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const path = parsed.pathname.toLowerCase().replace(/\/+$/, '');
  if (!path || /main_page|special:|\/search\b/.test(path)) return null;
  if (['q', 'search', 'query'].some((name) => parsed.searchParams.has(name))) return null;
  const key = `${hostOf(url)}${path}`;
  return SECTION_ROOTS.has(key) ? null : key;
}

export interface ReadingLink {
  title: string;
  from: string;
  url: string;
}

/** Good places to start, shown on the break screen. */
const STARTERS: ReadingLink[] = [
  { title: 'How did we get the Moon?', from: 'Wikipedia', url: 'https://simple.wikipedia.org/wiki/Moon' },
  { title: 'Why do volcanoes erupt?', from: 'Wikipedia', url: 'https://simple.wikipedia.org/wiki/Volcano' },
  { title: 'The age of dinosaurs', from: 'Wikipedia', url: 'https://simple.wikipedia.org/wiki/Dinosaur' },
  { title: 'The Jungle Book', from: 'Project Gutenberg', url: 'https://www.gutenberg.org/ebooks/236.html.images' },
  { title: 'Alice in Wonderland', from: 'Project Gutenberg', url: 'https://www.gutenberg.org/ebooks/11.html.images' },
  { title: 'Animals of the world', from: 'National Geographic Kids', url: 'https://kids.nationalgeographic.com/animals' },
  { title: 'Your school textbooks', from: 'NCERT', url: 'https://ncert.nic.in/textbook.php' },
];

/** The family's own sites first, then the starters. */
export function readingLinks(own: string[]): ReadingLink[] {
  return [
    ...own.slice(0, 10).map((site) => ({ title: site, from: 'Picked for you', url: `https://${site}` })),
    ...STARTERS,
  ];
}

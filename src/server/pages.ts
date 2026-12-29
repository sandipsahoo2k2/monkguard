import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ReadingLink } from '../domain/readingSites.js';

const WEB_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web');

const cache = new Map<string, string>();

function page(name: string): string {
  const cached = cache.get(name);
  if (cached) return cached;
  try {
    const html = readFileSync(join(WEB_DIR, name), 'utf8');
    cache.set(name, html);
    return html;
  } catch {
    return `<!doctype html><meta charset="utf-8"><p>Missing ${name}. Reinstall MonkGuard.</p>`;
  }
}

export const adminPage = (): string => page('admin.html');

function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (character) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[character] ?? character));
}

const HEADLINES: Record<string, string> = {
  shorts: 'Reels and shorts are off right now',
  game: 'Games are off right now',
  budget: 'Video time is used up for now',
  break: 'Time for a short break',
};

export interface CoinOffer {
  balance: number;
  /** Useful seconds already collected towards the next coin. */
  progressSeconds: number;
  minutesPerCoin: number;
  /** Whether anything on the family's list earns coins as well. */
  listEarns: boolean;
  /** Coins buy more fun video when the day's is used up, but never skip a break. */
  canSpend: boolean;
  choices: number[];
  links: ReadingLink[];
}

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

function spendButtons(offer: CoinOffer): string {
  if (!offer.canSpend) return '';
  if (offer.choices.length === 0) return '<p class="small">You have no coins yet.</p>';
  const buttons = offer.choices.map((coins) =>
    `<button data-coins="${coins}">${plural(coins, 'coin')} &rarr; `
    + `${plural(coins, 'minute')}</button>`).join('');
  return `<div class="buy">${buttons}</div><p id="coinMsg" class="msg"></p>`;
}

/** The coin section of the block page: what is owned, and how to get more. */
function coinSection(offer: CoinOffer | null): string {
  if (!offer) return '';
  const step = offer.minutesPerCoin * 60;
  const done = Math.min(step, offer.progressSeconds);
  const minutesLeft = Math.max(1, Math.ceil((step - done) / 60));
  const links = offer.links.map((link) =>
    `<li><a href="${escapeHtml(link.url)}" target="_blank" rel="noreferrer">${escapeHtml(link.title)} `
    + `<small>${escapeHtml(link.from)}</small></a></li>`).join('');

  return `<div class="card coins" id="coins">`
    + `<div class="count"><b id="balance">${offer.balance}</b> `
    + `<span id="countWords">${offer.balance === 1 ? 'coin' : 'coins'} = ${plural(offer.balance, 'minute')} of fun video</span></div>`
    + `<div class="stacks" id="stacks" data-balance="${offer.balance}"></div>`
    + `<div class="bar"><i style="width:${Math.round((done / step) * 100)}%"></i></div>`
    + `<p class="small">${plural(minutesLeft, 'more minute')} for your next coin. `
    + `1 coin every ${plural(offer.minutesPerCoin, 'minute')} of learning video or reading.`
    + `${offer.listEarns ? " Some apps on the family's list earn coins too." : ''}</p>`
    + spendButtons(offer)
    + `</div>`
    + `<div class="card"><h2>Read something and earn coins</h2><ul>${links}</ul>`
    + `<p class="small">Opening a page is not enough. Coins start after the first minute, while you keep `
    + `reading and scrolling. One page pays for up to 10 minutes a day.</p></div>`;
}

/** The page a blocked tab lands on. It is the only part of MonkGuard most
 *  people ever see, so it says what happened and when it comes back, names no
 *  authority figure, and never scolds. */
export function blockedPage(
  reason: string, detail: string, until: string, note = '', offer: CoinOffer | null = null,
): string {
  let untilText = '';
  if (until) {
    const date = new Date(until);
    if (!Number.isNaN(date.getTime())) {
      const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      const sameDay = date.toDateString() === new Date().toDateString();
      const comesBack = reason === 'break' || reason === 'budget' ? 'You can watch again at' : 'Back at';
      untilText = sameDay
        ? `${comesBack} ${time}`
        : `${comesBack} ${time} on ${date.toLocaleDateString([], { weekday: 'long' })}`;
    }
  }
  return page('blocked.html')
    .replace('{{headline}}', escapeHtml(HEADLINES[reason] ?? 'Blocked during focus time'))
    .replace('{{detail}}', escapeHtml(detail))
    .replace('{{until}}', escapeHtml(untilText))
    .replace('{{note}}', note ? ` · ${escapeHtml(note)}` : '')
    .replace('{{coins}}', coinSection(offer));
}

import { dollars } from '../domain/cash.js';
import { DAYS_FOR_A_WEEK, keptItsCoins } from '../domain/savings.js';
import { Certificate, Savings } from '../domain/types.js';
import { escapeHtml, plural } from './html.js';

/** The kid's own side of saving: the admin's note, certificates and cash. */
export interface SavingsOffer {
  note: string;
  savings: Savings;
  /** Days in a row, not counting today. */
  streak: number;
  earnedToday: number;
  spentToday: number;
  /** 0 = no cash on offer. */
  centsPerCoin: number;
  balance: number;
  waiting: { coins: number; cents: number } | null;
  choices: number[];
}

function noteCard(note: string): string {
  return note ? `<div class="card"><h2>From your admin</h2><p class="note">${escapeHtml(note)}</p></div>` : '';
}

function todayLine({ earnedToday, spentToday }: SavingsOffer): string {
  if (spentToday > 0) return 'You used coins today, so today has no certificate. Tomorrow starts a new one.';
  return keptItsCoins(earnedToday, spentToday)
    ? "Keep your coins until tonight and today's Day certificate is yours."
    : 'Earn a coin today and keep it for a Day certificate.';
}

function certificate({ kind, date }: Certificate): string {
  const when = new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  return `<div class="cert ${kind}"><span>${kind === 'week' ? '🏆' : '🏅'}</span>`
    + `<b>${kind === 'week' ? 'Weekly' : 'Day'} certificate</b><small>${when}</small></div>`;
}

function certificateCard(offer: SavingsOffer): string {
  const { savings, streak } = offer;
  const toGo = DAYS_FOR_A_WEEK - (streak % DAYS_FOR_A_WEEK);
  return `<div class="card"><h2>Saving streak: ${plural(streak, 'day')}</h2>`
    + `<p class="small">${todayLine(offer)} ${plural(toGo, 'day')} in a row to the next Weekly certificate.</p>`
    + `<div class="certs">${savings.recent.slice(0, 8).map(certificate).join('')}</div>`
    + `<p class="small">${plural(savings.days, 'Day certificate')} · ${savings.weeks} Weekly</p></div>`;
}

function cashCard({ centsPerCoin, balance, waiting, choices }: SavingsOffer): string {
  if (centsPerCoin <= 0) return '';
  const buttons = choices.map((coins) =>
    `<button data-cash="${coins}">${plural(coins, 'coin')} &rarr; ${dollars(coins * centsPerCoin)}</button>`).join('');
  const body = waiting
    ? `<p class="small">Waiting for your admin: ${plural(waiting.coins, 'coin')} for ${dollars(waiting.cents)}.</p>`
    : choices.length > 0
      ? `<div class="buy">${buttons}</div><p class="small">Asking for cash uses coins, so today gets no certificate.</p>`
      : `<p class="small">${balance === 0 ? 'Earn coins first.' : 'The weekly cash limit is reached.'}</p>`;
  return `<div class="card coins" id="cash"><h2>Cash: ${dollars(centsPerCoin)} a coin</h2>`
    + `<p class="small">Your coins are worth ${dollars(balance * centsPerCoin)}.</p>${body}<p id="cashMsg" class="msg"></p></div>`;
}

export function savingsSection(offer: SavingsOffer | null): string {
  return offer ? noteCard(offer.note) + certificateCard(offer) + cashCard(offer) : '';
}

import { RESET_HOURS_CHOICES } from '../domain/videoZones.js';
import { randomBytes } from 'node:crypto';
import { Engine } from '../app/engine.js';
import { Wallet } from '../domain/ports.js';
import { normaliseAllowed } from '../domain/allowed.js';
import { normaliseSite } from '../domain/blockedSites.js';
import { minutesOfDay } from '../domain/schedule.js';
import { Config, TimeWindow } from '../domain/types.js';
import { FileStore } from '../infra/store.js';
import { lastKnownNetwork } from '../platform/macos/wifi.js';
import { buildView } from './view.js';

export interface RouteResult {
  status: number;
  body: unknown;
}

export type Route = (body: Record<string, unknown>) => RouteResult | Promise<RouteResult>;

function clamp(value: unknown, low: number, high: number, fallback: number): number {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(high, Math.max(low, Math.round(number)));
}

function parseWindows(input: unknown): TimeWindow[] {
  if (!Array.isArray(input)) return [];
  const windows: TimeWindow[] = [];
  for (const item of input as Record<string, unknown>[]) {
    const start = String(item.start ?? '');
    const end = String(item.end ?? '');
    const days = Array.isArray(item.days)
      ? (item.days as unknown[]).map(Number).filter((day) => day >= 1 && day <= 7)
      : [];
    if (minutesOfDay(start) === null || minutesOfDay(end) === null || days.length === 0) continue;
    windows.push({
      id: typeof item.id === 'string' && item.id ? item.id : randomBytes(6).toString('hex'),
      label: String(item.label ?? 'Free time').trim().slice(0, 40) || 'Free time',
      days,
      start,
      end,
      enabled: item.enabled !== false,
    });
  }
  return windows;
}

function applyRules(body: Record<string, unknown>, config: Config): void {
  const { rules } = config;
  for (const key of ['blockShorts', 'blockGames', 'blockBrowserGames',
    'blockUnreadableBrowsers'] as const) {
    if (typeof body[key] === 'boolean') rules[key] = body[key] as boolean;
  }
  const numbers = [
    ['entertainmentVideoBudgetMin', 0, 1440],
    ['educationalVideoBudgetMin', 0, 1440],
    ['musicBudgetMin', 0, 1440],
    ['continuousWatchLimitMin', 0, 480],
    ['forcedBreakMin', 1, 120],
    ['gameGraceSeconds', 5, 600],
  ] as const;
  for (const [key, low, high] of numbers) {
    if (key in body) rules[key] = clamp(body[key], low, high, rules[key]);
  }
  const resetHours = RESET_HOURS_CHOICES.find((hours) => hours === Number(body.videoResetHours));
  if (resetHours) rules.videoResetHours = resetHours;
  if (Array.isArray(body.blockedDomains)) {
    rules.blockedDomains = (body.blockedDomains as unknown[])
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
  }
  if (body.musicMode === 'audio' || body.musicMode === 'all' || body.musicMode === 'off') {
    rules.musicMode = body.musicMode;
  }
  if (typeof body.llmApiKey === 'string') {
    rules.llmApiKey = body.llmApiKey.trim() || null;
  }
  if (typeof body.displayName === 'string' && body.displayName.trim()) {
    config.displayName = body.displayName.trim().slice(0, 40);
  }
  if (typeof body.blockPageNote === 'string') config.blockPageNote = body.blockPageNote.trim().slice(0, 120);
}

const MAX_OWN_SITES = 200;
const MOST_MINUTES_PER_COIN = 10;
const MOST_CENTS_PER_COIN = 10_000;
const MOST_CENTS_A_WEEK = 1_000_000;
const MOST_MESSAGES = 20;
const LONGEST_MESSAGE = 120;

/** Adding to and removing from a list of site addresses, one way for every such list. */
function siteEditor(
  store: FileStore,
  view: () => RouteResult,
  list: (config: Config) => string[],
  words: { added: string; removed: string; toAdd: string; toRemove: string },
  read: (input: string) => string | null = normaliseSite,
  hint = 'Type a site address, like example.com',
): Route {
  return (body) => {
    if (typeof body.remove === 'string') {
      const gone = body.remove.trim().toLowerCase();
      store.update((config) => {
        const sites = list(config);
        const at = sites.indexOf(gone);
        if (at !== -1) sites.splice(at, 1);
      });
      store.appendEvent({ kind: words.removed, subject: gone, detail: words.toRemove });
      return view();
    }
    const site = typeof body.add === 'string' ? read(body.add) : null;
    if (!site) return { status: 400, body: { error: hint } };
    if (list(store.get()).length >= MAX_OWN_SITES) {
      return { status: 400, body: { error: `The list is full (${MAX_OWN_SITES} sites). Remove one first.` } };
    }
    store.update((config) => {
      const sites = list(config);
      if (!sites.includes(site)) sites.push(site);
    });
    store.appendEvent({ kind: words.added, subject: site, detail: words.toAdd });
    return view();
  };
}

/**
 * One function per thing a parent can do. Each returns a status and a body; the
 * transport layer knows nothing about what any of them mean.
 */
export function buildRoutes(store: FileStore, engine: Engine, wallet: Wallet): Record<string, Route> {
  const view = (): RouteResult => ({ status: 200, body: buildView(store, engine) });

  return {
    'POST /api/mode': (body) => {
      const mode = body.mode;
      if (mode !== 'auto' && mode !== 'free' && mode !== 'lockdown') {
        return { status: 400, body: { error: 'mode must be auto, free or lockdown' } };
      }
      store.update((config) => {
        config.mode = mode;
        if (mode !== 'free') config.tempUnlockUntil = null;
      });
      store.appendEvent({ kind: 'mode_changed', subject: mode, detail: 'set from the admin page' });
      return view();
    },

    'POST /api/unlock': (body) => {
      const minutes = clamp(body.minutes, 1, 480, 15);
      const until = new Date(Date.now() + minutes * 60_000);
      // A pause sits on top of the chosen mode and never changes it, so
      // "Always" is still "Always" when the pause runs out.
      store.update((config) => { config.tempUnlockUntil = until.toISOString(); });
      store.appendEvent({
        kind: 'temp_unlock',
        subject: `${minutes} min`,
        detail: 'blocking paused from the admin page',
      });
      return view();
    },

    'POST /api/endunlock': () => {
      store.update((config) => { config.tempUnlockUntil = null; });
      store.appendEvent({ kind: 'temp_unlock_ended', subject: 'pause', detail: 'ended from the admin page' });
      return view();
    },

    'POST /api/rules': (body) => {
      store.update((config) => applyRules(body, config));
      return view();
    },

    /** The family's own blocked sites: {add: "example.com"} or {remove: "example.com"}. */
    'POST /api/sites': siteEditor(store, view, (config) => config.rules.blockedDomains,
      { added: 'site_added', removed: 'site_removed', toAdd: 'added to the blocked list', toRemove: 'taken off the blocked list' }),

    /** Apps and sites that are always fine, edited the same way. */
    'POST /api/allowed': siteEditor(store, view, (config) => config.rules.allowed,
      { added: 'allowed_added', removed: 'allowed_removed', toAdd: 'added to the allowed list', toRemove: 'taken off the allowed list' },
      normaliseAllowed, 'Type an app name, or a site address like example.com'),

    /** How long one entry of that list takes to earn a coin: {entry, minutes: 0..10}. */
    'POST /api/allowed-coins': (body) => {
      const entry = typeof body.entry === 'string' ? body.entry : '';
      if (!store.get().rules.allowed.includes(entry)) {
        return { status: 400, body: { error: 'That is not on the allowed list.' } };
      }
      store.update((config) => {
        config.rules.earning[entry] = clamp(body.minutes, 0, MOST_MINUTES_PER_COIN, 0);
      });
      return view();
    },

    /** Reading sites that earn coins, edited the same way. */
    'POST /api/reading-sites': siteEditor(store, view, (config) => config.coins.readingSites,
      { added: 'reading_site_added', removed: 'reading_site_removed', toAdd: 'now earns coins', toRemove: 'no longer earns coins' }),

    /**
     * What a coin costs and is worth: {minutesPerCoin: 0..10}, 0 switches coins off;
     * {centsPerCoin}, 0 switches cash off; {weeklyCashLimitCents}, 0 = no limit.
     */
    'POST /api/coins': (body) => {
      store.update(({ coins }) => {
        coins.minutesPerCoin = clamp(body.minutesPerCoin, 0, MOST_MINUTES_PER_COIN, coins.minutesPerCoin);
        coins.centsPerCoin = clamp(body.centsPerCoin, 0, MOST_CENTS_PER_COIN, coins.centsPerCoin);
        coins.weeklyCashLimitCents = clamp(body.weeklyCashLimitCents, 0, MOST_CENTS_A_WEEK, coins.weeklyCashLimitCents);
      });
      return view();
    },

    /** The admin's answer to a request for cash: {id, paid: true|false}. */
    'POST /api/cash-decision': (body) => {
      if (typeof body.paid !== 'boolean' || !wallet.decideCash(String(body.id), body.paid)) {
        return { status: 400, body: { error: 'That request is no longer waiting.' } };
      }
      return view();
    },

    /** Words for the screen of this Mac, shown once somebody is at it: {text}. */
    'POST /api/note': (body) => {
      const text = typeof body.text === 'string' ? body.text.trim().slice(0, LONGEST_MESSAGE) : '';
      if (!text) return { status: 400, body: { error: 'Write a message first.' } };
      store.stateView.update((state) => {
        state.note = { text, sentAt: new Date().toISOString(), shownAt: null };
      });
      store.appendEvent({ kind: 'note_sent', subject: text, detail: 'sent from the admin page' });
      return view();
    },

    /** The encouraging messages: {add: "words"} or {remove: "words"}. */
    'POST /api/messages': (body) => {
      if (typeof body.remove === 'string') {
        const gone = body.remove;
        store.update((config) => { config.messages = config.messages.filter((message) => message !== gone); });
        return view();
      }
      const message = typeof body.add === 'string'
        ? body.add.replace(/\s+/g, ' ').trim().slice(0, LONGEST_MESSAGE)
        : '';
      if (!message) return { status: 400, body: { error: 'Type a message first.' } };
      if (store.get().messages.length >= MOST_MESSAGES) {
        return { status: 400, body: { error: `The list is full (${MOST_MESSAGES}). Remove one first.` } };
      }
      store.update((config) => { if (!config.messages.includes(message)) config.messages.push(message); });
      return view();
    },

    /** Closes one banned app or tab that is open right now: {id} from the "running" list. */
    'POST /api/close-running': async (body) => {
      const id = typeof body.id === 'string' ? body.id : '';
      if (!id || !(await engine.closeBanned(id))) {
        return { status: 400, body: { error: 'That is not open any more.' } };
      }
      return view();
    },

    'POST /api/windows': (body) => {
      const windows = parseWindows(body.windows);
      store.update((config) => { config.windows = windows; });
      store.appendEvent({
        kind: 'schedule_changed',
        subject: `${windows.length} windows`,
        detail: 'set from the admin page',
      });
      return view();
    },

    'POST /api/verdict': (body) => {
      const bundleId = typeof body.bundleId === 'string' ? body.bundleId : '';
      if (!bundleId) return { status: 400, body: { error: 'bundleId required' } };
      const isGame = body.isGame === true;
      store.update((config) => { config.learned.appVerdicts[bundleId] = isGame; });
      store.stateView.update((state) => {
        state.pending = state.pending.filter((question) => question.bundleId !== bundleId);
      });
      store.appendEvent({
        kind: 'verdict',
        subject: bundleId,
        detail: isGame ? 'marked as a game' : 'marked as not a game',
      });
      return view();
    },

    // The browser derives the new verifier itself and sends only that, so a PIN
    // change puts no more on the network than a login does.
    'POST /api/pin': (body) => {
      const salt = String(body.salt ?? '');
      const verifier = String(body.verifier ?? '');
      const iterations = Number(body.iterations ?? 0);
      const valid = /^[0-9a-f]{32}$/.test(salt)
        && /^[0-9a-f]{64}$/.test(verifier)
        && iterations >= 50_000 && iterations <= 1_000_000;
      if (!valid) return { status: 400, body: { error: 'that PIN could not be saved' } };

      store.setVerifier(salt, verifier, iterations);
      store.appendEvent({
        kind: 'pin_changed',
        subject: 'admin page',
        detail: 'the PIN was changed, and every signed-in device was signed out',
      });
      return view();
    },

    'POST /api/endbreak': () => {
      store.stateView.update((state) => {
        state.breakUntil = null;
        state.watchStreakStart = null;
      });
      return view();
    },

    'POST /api/resetbudget': () => {
      store.stateView.update((state) => {
        state.today.entertainmentSeconds = 0;
        state.today.zoneUsedBefore = 0;
        state.today.educationalSeconds = 0;
        state.breakUntil = null;
        state.watchStreakStart = null;
      });
      store.appendEvent({
        kind: 'budget_reset',
        subject: 'today',
        detail: "today's video budget was cleared",
      });
      return view();
    },

    /** Says "this is the network my family's phones may use", once, from the Mac. */
    'POST /api/trust-network': () => {
      const network = lastKnownNetwork();
      if (!network.id) {
        return { status: 400, body: { error: 'this network cannot be recognised yet, try again in a moment' } };
      }
      store.update((config) => {
        config.homeNetwork = network.id;
        config.lanAccess = 'home';
      });
      store.appendEvent({
        kind: 'network_trusted',
        subject: network.gateway,
        detail: 'phones on this network may now open the admin page',
      });
      return view();
    },

    'POST /api/lan-access': (body) => {
      const mode = body.mode;
      if (mode !== 'home' && mode !== 'always' && mode !== 'never') {
        return { status: 400, body: { error: 'mode must be home, always or never' } };
      }
      store.update((config) => { config.lanAccess = mode; });
      store.appendEvent({ kind: 'lan_access_changed', subject: mode, detail: 'set from the admin page' });
      return view();
    },

    'GET /api/status': () => view(),
  };
}

/**
 * What the kid may do without a PIN, from this Mac only: spend coins they own.
 * Kept apart from the admin routes so nothing here can ever change a setting.
 */
export function buildKidRoutes(wallet: Wallet): Record<string, Route> {
  return {
    'POST /api/spend': (body) => {
      const result = wallet.spend(Number(body.coins));
      return { status: result.ok ? 200 : 400, body: result };
    },
    'POST /api/cash': (body) => {
      const result = wallet.askCash(Number(body.coins));
      return { status: result.ok ? 200 : 400, body: result };
    },
  };
}

/** Everything the owner of this Mac can change. Written to config.json. */
export interface Config {
  version: number;
  /** `auto` follows the schedule; `free` and `lockdown` override it until changed. */
  mode: 'auto' | 'free' | 'lockdown';
  /** Free-time windows: inside one nothing is enforced. */
  windows: TimeWindow[];
  rules: Rules;
  learned: Learned;
  /** Free time granted from the phone. Expires by itself so it cannot be forgotten. */
  tempUnlockUntil: string | null;
  serverPort: number;
  /** 0.0.0.0 to reach it from a phone on the same wifi, 127.0.0.1 for this Mac only. */
  bindAddress: string;
  /** A hash of the home router. Other devices are answered on this network only. */
  homeNetwork: string | null;
  /** `home` answers other devices at home only, `always` anywhere, `never` keeps
   *  the admin page on this Mac. */
  lanAccess: 'home' | 'always' | 'never';
  pinSalt: string;
  /** PBKDF2 of the PIN. The PIN itself is never stored and never transmitted. */
  pinVerifier: string;
  pinIterations: number;
  /** What the admin decided to call this Mac. Empty means it is known by its
   *  address instead; macOS's own name for the machine is never used as the
   *  identity, only offered as a suggestion. */
  displayName: string;
  /** An optional line on the block page. Leave it empty for the default. */
  blockPageNote: string;
  coins: CoinSettings;
  /** Encouraging words shown on screen, in turn. None at all switches them off. */
  messages: string[];
}

/** Useful time earns coins; one coin buys one minute of fun video. */
export interface CoinSettings {
  /** Minutes of learning or reading that earn one coin. 0 switches coins off. */
  minutesPerCoin: number;
  /** Reading sites the family added to the built-in list. */
  readingSites: string[];
  /** Real money the admin pays for one coin, in cents. 0 = no cash. */
  centsPerCoin: number;
  /** Most cash that can be asked for in seven days, in cents. 0 = no limit. */
  weeklyCashLimitCents: number;
}

export interface TimeWindow {
  id: string;
  label: string;
  /** 1 = Sunday … 7 = Saturday. */
  days: number[];
  /** HH:MM, local time. A window may cross midnight. */
  start: string;
  end: string;
  enabled: boolean;
}

export interface Rules {
  blockShorts: boolean;
  blockGames: boolean;
  blockBrowserGames: boolean;
  /** Close browsers whose tabs cannot be read (Firefox, Tor, Opera) during focus time. */
  blockUnreadableBrowsers: boolean;
  /** Minutes of non-educational video in each part of the day. 0 = none allowed. */
  entertainmentVideoBudgetMin: number;
  /** How long each part is: 6 gives four a day, 24 makes it a daily limit. */
  videoResetHours: number;
  /** Apps and web addresses that are always fine. */
  allowed: string[];
  /** Minutes of use that earn one coin, by entry of `allowed`. 0 or missing = none. */
  earning: Record<string, number>;
  /** Minutes of educational video per day. 0 = unlimited. */
  educationalVideoBudgetMin: number;
  /** Music is its own thing: something to have on while working, not a video
   *  to sit and watch. */
  musicMode: MusicMode;
  /** Minutes of music per day. 0 = unlimited. */
  musicBudgetMin: number;
  /** Minutes of watching in a row before a forced break. 0 = off. */
  continuousWatchLimitMin: number;
  forcedBreakMin: number;
  /** Seconds of warning before a game is closed, so work can be saved. */
  gameGraceSeconds: number;
  blockedDomains: string[];
  channelAllow: string[];
  channelBlock: string[];
  /** Optional Claude key for ambiguous video titles. Everything works without it. */
  llmApiKey: string | null;
}

/** Answers already given in the admin page, so nothing is ever asked twice. */
export interface Learned {
  appVerdicts: Record<string, boolean>;
  videoVerdicts: Record<string, 'edu' | 'fun' | 'music' | 'musicVideo'>;
}

export type ContentKind =
  | 'shorts'
  | 'entertainment'
  | 'educational'
  /** Listening: a music service, an artist's audio track, a lyric video. */
  | 'music'
  /** Watching: an official music video, a live performance, a dance number. */
  | 'musicVideo'
  | 'gameSite'
  /** A page on a reading site: an encyclopedia, a textbook, a library. */
  | 'reading'
  | 'other';

/**
 * What songs count as.
 *  `audio`  listening is unlimited, but a music video is screen time like any other
 *  `all`    any song counts as music, videos included
 *  `off`    songs are ordinary entertainment and share that budget
 */
export type MusicMode = 'audio' | 'all' | 'off';

export interface TabObservation {
  browser: string;
  windowIndex: number;
  tabIndex: number;
  active: boolean;
  url: string;
  title: string;
}

export interface AppObservation {
  bundleId: string;
  name: string;
  path: string;
  pid: number;
  frontmost: boolean;
}

export interface GameJudgement {
  verdict: 'game' | 'candidate' | 'notGame';
  score: number;
  reasons: string[];
}

export interface Event {
  at: string;
  kind: string;
  subject: string;
  detail: string;
}

export interface DayUsage {
  day: string;
  entertainmentSeconds: number;
  educationalSeconds: number;
  musicSeconds: number;
  shortsBlocked: number;
  gamesBlocked: number;
  appSeconds: Record<string, number>;
  coinsEarned: number;
  coinsSpent: number;
  /** Which part of the day the fun-video limit is counting, and what had already
   *  been watched today when it began. */
  zone: string;
  zoneUsedBefore: number;
  /** Extra fun-video seconds bought with coins today. */
  bonusSeconds: number;
  /** Seconds spent on each reading page today, so no page pays for ever. */
  pageSeconds: Record<string, number>;
}

/** How far along the next encouraging message is. */
export interface NudgeProgress {
  funSeconds: number;
  lastShownAt: string | null;
  /** Which message comes next. */
  next: number;
}

/** Kept across days: coins do not vanish at midnight. */
export interface Purse {
  balance: number;
  /** Useful seconds not yet worth a whole coin. */
  progressSeconds: number;
}

export interface Certificate {
  kind: 'day' | 'week';
  date: string;
}

/** Certificates for days on which coins were earned and none used. */
export interface Savings {
  /** Day certificates back to back, ending on `lastDay`. */
  streak: number;
  bestStreak: number;
  lastDay: string;
  days: number;
  weeks: number;
  /** The newest first. */
  recent: Certificate[];
  /** A certificate not yet announced on screen, or ''. */
  news: string;
}

/** Coins handed in for money. The admin pays by hand: nothing here moves money. */
export interface CashRequest {
  id: string;
  coins: number;
  cents: number;
  at: string;
  /** The day it was asked on, so declining it that day undoes the spending. */
  day: string;
  status: 'waiting' | 'paid' | 'declined';
}

/** What has been done with coins since this was first counted. */
export interface CoinTotals {
  watched: number;
  cashed: number;
  paidCents: number;
}

/** The admin's own words to whoever uses the Mac. */
export interface Note {
  text: string;
  sentAt: string;
  shownAt: string | null;
}

export interface PendingQuestion {
  bundleId: string;
  name: string;
  secondsToday: number;
  reasons: string[];
  firstSeen: string;
}

export interface State {
  today: DayUsage;
  events: Event[];
  pending: PendingQuestion[];
  /** Start of the current uninterrupted watching streak. */
  watchStreakStart: string | null;
  breakUntil: string | null;
  lastHeartbeat: string | null;
  downtime: Event[];
  coins: Purse;
  nudge: NudgeProgress;
  savings: Savings;
  cashRequests: CashRequest[];
  totals: CoinTotals;
  note: Note | null;
}

/** Apps where the kid makes things: allowed, and a coin a minute, from the start. */
const CREATIVE_APPS = [
  'com.anthropic.claudefordesktop', // Claude
  'com.google.antigravity', // Antigravity
  'com.google.antigravity-ide', // Antigravity IDE
  'com.openai.codex', // ChatGPT
  'com.openai.chat', // ChatGPT Classic
];

export function defaultRules(): Rules {
  return {
    blockShorts: true,
    blockGames: true,
    blockBrowserGames: true,
    blockUnreadableBrowsers: true,
    entertainmentVideoBudgetMin: 30,
    videoResetHours: 6,
    allowed: ['com.apple.chess', 'chess.com/play/online', ...CREATIVE_APPS],
    earning: Object.fromEntries(CREATIVE_APPS.map((app) => [app, 1])),
    educationalVideoBudgetMin: 0,
    musicMode: 'audio',
    musicBudgetMin: 0,
    continuousWatchLimitMin: 25,
    forcedBreakMin: 5,
    gameGraceSeconds: 60,
    blockedDomains: [],
    channelAllow: ['Khan Academy', 'CrashCourse', 'Veritasium', '3Blue1Brown'],
    channelBlock: [],
    llmApiKey: null,
  };
}

export function defaultCoins(): CoinSettings {
  return { minutesPerCoin: 3, readingSites: [], centsPerCoin: 50, weeklyCashLimitCents: 1000 };
}

export function defaultMessages(): string[] {
  return [
    'You are the creator of your future.',
    "Time is valuable. Don't waste your future on this.",
    'Read something good and earn a coin.',
    'A learning video earns coins. Try one next.',
    'Good work today makes a big tomorrow.',
    'Is this what you wanted to do today?',
  ];
}

export function defaultConfig(): Config {
  return {
    version: 1,
    mode: 'auto',
    windows: [
      { id: 'after-school', label: 'After school', days: [2, 3, 4, 5, 6], start: '16:00', end: '17:30', enabled: true },
      { id: 'weekend', label: 'Weekend morning', days: [1, 7], start: '09:00', end: '11:00', enabled: true },
    ],
    rules: defaultRules(),
    learned: { appVerdicts: {}, videoVerdicts: {} },
    tempUnlockUntil: null,
    serverPort: 8787,
    bindAddress: '0.0.0.0',
    homeNetwork: null,
    lanAccess: 'home',
    pinSalt: '',
    pinVerifier: '',
    pinIterations: 120_000,
    displayName: '',
    blockPageNote: '',
    coins: defaultCoins(),
    messages: defaultMessages(),
  };
}

export function defaultState(): State {
  return {
    today: emptyDay(''),
    events: [],
    pending: [],
    watchStreakStart: null,
    breakUntil: null,
    lastHeartbeat: null,
    downtime: [],
    coins: { balance: 0, progressSeconds: 0 },
    nudge: { funSeconds: 0, lastShownAt: null, next: 0 },
    savings: { streak: 0, bestStreak: 0, lastDay: '', days: 0, weeks: 0, recent: [], news: '' },
    cashRequests: [],
    totals: { watched: 0, cashed: 0, paidCents: 0 },
    note: null,
  };
}

export function emptyDay(day: string): DayUsage {
  return {
    day,
    entertainmentSeconds: 0,
    educationalSeconds: 0,
    musicSeconds: 0,
    shortsBlocked: 0,
    gamesBlocked: 0,
    appSeconds: {},
    coinsEarned: 0,
    coinsSpent: 0,
    bonusSeconds: 0,
    zone: '',
    zoneUsedBefore: 0,
    pageSeconds: {},
  };
}

import { funSeconds, zoneEnd } from '../domain/videoZones.js';
import { Engine } from '../app/engine.js';
import { installedVersion } from '../app/selfUpdate.js';
import { defaultBlockedSites } from '../domain/blockedSites.js';
import { defaultReadingSites } from '../domain/readingSites.js';
import { currentStreak } from '../domain/savings.js';
import { policyStatus } from '../domain/schedule.js';
import { FileStore } from '../infra/store.js';
import { deviceIdentity } from '../platform/macos/device.js';
import { lastKnownNetwork } from '../platform/macos/wifi.js';
import { permissions } from '../platform/macos/exec.js';

const toMinutes = (seconds: number): number => Math.floor(seconds / 60);

/** Read once, at start: the code this process runs, not what is on disk by now. */
const RUNNING_VERSION = installedVersion() ?? '';

/** Everything the admin page shows, in one object, shaped for the page rather
 *  than for storage. Keeping it here means the page never reads raw state. */
export function buildView(store: FileStore, engine: Engine): Record<string, unknown> {
  const config = store.get();
  const state = store.stateView.get();
  const status = policyStatus(config);

  const device = deviceIdentity();
  const network = lastKnownNetwork();

  return {
    version: RUNNING_VERSION,
    network: {
      onHomeNetwork: Boolean(config.homeNetwork) && network.id === config.homeNetwork,
      homeNetworkChosen: Boolean(config.homeNetwork),
      lanAccess: config.lanAccess,
      bindAddress: config.bindAddress,
    },
    // Which Mac this page controls, and only this one: every Mac runs its own
    // MonkGuard with its own settings. The address comes first, because that is
    // what tells two machines apart before anybody has named them; the name is
    // whatever the admin typed, never what macOS decided to call the machine.
    device: {
      name: config.displayName,
      addresses: device.addresses,
      port: config.serverPort,
      account: device.account,
      /** Offered as a suggestion when naming it, nothing more. */
      systemName: device.name,
      hostName: device.hostName,
    },
    displayName: config.displayName,
    blockPageNote: config.blockPageNote,
    mode: config.mode,
    state: status.state,
    reason: status.reason,
    until: status.until?.toISOString() ?? '',
    tempUnlockUntil: config.tempUnlockUntil ?? '',
    breakUntil: state.breakUntil ?? '',
    today: {
      /** Fun video in the current part of the day, and when the next one starts. */
      entertainmentMin: toMinutes(funSeconds(state.today)),
      resetsAt: config.rules.videoResetHours < 24
        ? zoneEnd(new Date(), config.rules.videoResetHours).toISOString() : '',
      educationalMin: toMinutes(state.today.educationalSeconds),
      musicMin: toMinutes(state.today.musicSeconds),
      shortsBlocked: state.today.shortsBlocked,
      gamesBlocked: state.today.gamesBlocked,
      /** Fun minutes bought with coins, added to the day's limit. */
      bonusMin: toMinutes(state.today.bonusSeconds),
    },
    rules: { ...config.rules, llmApiKey: undefined, hasLLMKey: Boolean(config.rules.llmApiKey) },
    windows: config.windows,
    blockedSites: { ...defaultBlockedSites(), mine: config.rules.blockedDomains },
    pending: state.pending.map((question) => ({
      bundleId: question.bundleId,
      name: question.name,
      minutes: toMinutes(question.secondsToday),
      reasons: question.reasons,
    })),
    coins: {
      balance: state.coins.balance,
      earnedToday: state.today.coinsEarned,
      spentToday: state.today.coinsSpent,
      minutesPerCoin: config.coins.minutesPerCoin,
      centsPerCoin: config.coins.centsPerCoin,
      weeklyCashLimitCents: config.coins.weeklyCashLimitCents,
      /** What has been done with coins: watched, handed in for cash, or kept. */
      totals: state.totals,
      waiting: state.cashRequests.find((request) => request.status === 'waiting') ?? null,
      certificates: {
        streak: currentStreak(state.savings, state.today.day),
        bestStreak: state.savings.bestStreak,
        days: state.savings.days,
        weeks: state.savings.weeks,
      },
      readingSites: { defaults: defaultReadingSites(), mine: config.coins.readingSites },
    },
    messages: config.messages,
    note: state.note,
    live: engine.live,
    running: engine.banned.map(({ id, name, where, why }) => ({ id, name, where, why })),
    events: state.events.slice(0, 40),
    downtime: state.downtime.slice(0, 5),
    permissionProblems: permissions.current(),
  };
}

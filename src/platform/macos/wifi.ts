import { createHash } from 'node:crypto';
import { run } from './exec.js';

export interface NetworkFingerprint {
  /** A hash of the router this Mac is talking through. Never the address itself. */
  id: string;
  /** The gateway address, shown so a person can recognise their own network. */
  gateway: string;
}

const UNKNOWN: NetworkFingerprint = { id: '', gateway: '' };

/**
 * Which network this Mac is on, identified by its router rather than its name.
 *
 * The router's hardware address is stable for a given network and needs no
 * permission to read, unlike the wifi name, which modern macOS hides behind
 * Location Services. Only a hash of it is kept, so the settings file says
 * nothing about where the family lives.
 */
/** The first default route that goes through a router. A Mac with two ways out
 *  (wifi and a cable, a bridge) also lists defaults that point at "link#12". */
export function parseGateway(netstat: string): string {
  for (const line of netstat.split('\n')) {
    if (!/^default\s/.test(line)) continue;
    const gateway = line.split(/\s+/)[1] ?? '';
    if (/^\d+\.\d+\.\d+\.\d+$/.test(gateway)) return gateway;
  }
  return '';
}

export const parseMac = (arp: string): string | undefined =>
  /([0-9a-f]{1,2}(?::[0-9a-f]{1,2}){5})/i.exec(arp)?.[1];

export async function readNetwork(): Promise<NetworkFingerprint> {
  const gateway = parseGateway(await run('/usr/sbin/netstat', ['-rn', '-f', 'inet'], 5000));
  if (!gateway) return UNKNOWN;

  let mac = parseMac(await run('/usr/sbin/arp', ['-n', gateway], 5000));
  if (!mac) {
    // The address table forgets a router it has not spoken to lately, which is
    // exactly the state of a Mac nobody has been using. Speak to it, then look again.
    await run('/sbin/ping', ['-c', '1', '-t', '2', gateway], 4000);
    mac = parseMac(await run('/usr/sbin/arp', ['-n', gateway], 5000));
  }
  if (!mac) return { id: '', gateway };

  return {
    id: createHash('sha256').update(mac.toLowerCase()).digest('hex').slice(0, 16),
    gateway,
  };
}

let current: NetworkFingerprint = UNKNOWN;
let checkedAt = 0;

/** Cached, because the answer only changes when somebody moves house or cafe. */
export async function currentNetwork(maxAgeMs = 30_000): Promise<NetworkFingerprint> {
  const age = Date.now() - checkedAt;
  if (age < (current.id ? maxAgeMs : Math.min(maxAgeMs, 5000))) return current;   // a miss is retried soon
  current = await readNetwork();
  checkedAt = Date.now();
  return current;
}

export function lastKnownNetwork(): NetworkFingerprint {
  return current;
}

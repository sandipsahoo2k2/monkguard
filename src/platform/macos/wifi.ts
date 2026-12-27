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
export interface DefaultRoute {
  gateway: string;
  iface: string;
}

/** The first default route that goes through a router. A Mac with two ways out
 *  (wifi and a cable, a bridge) also lists defaults that point at "link#12". */
export function parseDefaultRoute(netstat: string): DefaultRoute | null {
  for (const line of netstat.split('\n')) {
    if (!/^default\s/.test(line)) continue;
    const [, gateway = '', , iface = ''] = line.trim().split(/\s+/);
    if (/^\d+\.\d+\.\d+\.\d+$/.test(gateway)) return { gateway, iface };
  }
  return null;
}

const MAC = /([0-9a-f]{1,2}(?::[0-9a-f]{1,2}){5})/i;

/** One spelling for a hardware address (no zero padding, as macOS prints it),
 *  so the same router gives the same fingerprint however it was read. */
const spell = (mac: string): string => mac.split(':').map((group) => parseInt(group, 16).toString(16)).join(':');

/** The router's hardware address from the whole address table. Asking for one
 *  host (`arp -n <ip>`) finds nothing when the entry is tied to an interface
 *  ("ifscope"), which is how a Mac that is not on its first network port lists it. */
export function parseMac(arp: string, gateway: string): string | undefined {
  const line = arp.split('\n').find((candidate) => candidate.includes(`(${gateway})`));
  const mac = line ? MAC.exec(line)?.[1] : undefined;
  return mac ? spell(mac) : undefined;
}

/** The router's IPv6 address, as it announced itself on this interface. */
export function routerFromAdvertisement(summary: string): string | undefined {
  return /RouterAdvertisement\s*:\s*from\s+(fe80::[0-9a-f:]+)/i.exec(summary)?.[1];
}

export function macFromNdp(ndp: string, router: string): string | undefined {
  const line = ndp.split('\n').find((candidate) => candidate.toLowerCase().startsWith(router.toLowerCase()));
  const mac = line ? MAC.exec(line)?.[1] : undefined;
  return mac ? spell(mac) : undefined;
}

/** Most routers build their IPv6 address from their hardware address
 *  (fe80::5a07:f8ff:fe05:bad2 is 58:07:f8:05:ba:d2 with one bit flipped). */
export function macFromEui64(address: string): string | undefined {
  const [head = '', tail = ''] = address.split('%')[0]!.split('::');
  const groups = tail.split(':').filter(Boolean);
  const last = groups.slice(-4).map((group) => group.padStart(4, '0'));
  if (head.split(':').filter(Boolean).length + groups.length > 7 || last.length < 4) return undefined;
  const [a, b, c, d] = last as [string, string, string, string];
  if (b.slice(2) !== 'ff' || c.slice(0, 2) !== 'fe') return undefined;
  const bytes = [parseInt(a.slice(0, 2), 16) ^ 2, parseInt(a.slice(2), 16), parseInt(b.slice(0, 2), 16),
    parseInt(c.slice(2), 16), parseInt(d.slice(0, 2), 16), parseInt(d.slice(2), 16)];
  return bytes.map((byte) => byte.toString(16)).join(':');
}

/**
 * macOS can hide the address table from a program, depending on how it was
 * started (a Homebrew node run as a login service sees an empty one). The
 * router's IPv6 announcement is not hidden, and gives the same hardware address.
 */
async function routerMac(route: DefaultRoute): Promise<string | undefined> {
  const fromTable = async () => parseMac(await run('/usr/sbin/arp', ['-an'], 5000), route.gateway);

  let mac = await fromTable();
  if (mac) return mac;

  const router = routerFromAdvertisement(await run('/usr/sbin/ipconfig', ['getsummary', route.iface], 5000));
  if (router) {
    mac = macFromNdp(await run('/usr/sbin/ndp', ['-an'], 5000), router) ?? macFromEui64(router);
    if (mac) return mac;
  }

  // The table forgets a router it has not spoken to lately, which is exactly
  // the state of a Mac nobody has been using. Speak to it, then look again.
  await run('/sbin/ping', ['-c', '1', '-t', '2', route.gateway], 4000);
  return fromTable();
}

export async function readNetwork(): Promise<NetworkFingerprint> {
  const route = parseDefaultRoute(await run('/usr/sbin/netstat', ['-rn', '-f', 'inet'], 5000));
  if (!route) return UNKNOWN;
  const mac = await routerMac(route);
  if (!mac) return { id: '', gateway: route.gateway };
  return { id: createHash('sha256').update(mac).digest('hex').slice(0, 16), gateway: route.gateway };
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

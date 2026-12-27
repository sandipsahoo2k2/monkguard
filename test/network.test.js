import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  macFromEui64, macFromNdp, parseDefaultRoute, parseMac, readNetwork, routerFromAdvertisement,
} from '../dist/platform/macos/wifi.js';

const table = (...lines) => ['Routing tables', '', 'Internet:', 'Destination Gateway Flags Netif Expire', ...lines].join('\n');

test('the gateway is the first default route that goes through a router', () => {
  assert.deepEqual(parseDefaultRoute(table('default 192.168.1.254 UGScg en0')), { gateway: '192.168.1.254', iface: 'en0' });
});

test('a default route pointing at a link is skipped, not mistaken for no router', () => {
  assert.deepEqual(parseDefaultRoute(table('default link#12 UCSIg bridge100 !', 'default 192.168.1.254 UGScg en1')), { gateway: '192.168.1.254', iface: 'en1' });
});

test('no default route means no gateway', () => {
  assert.equal(parseDefaultRoute(table('127 127.0.0.1 UCS lo0')), null);
});

// Taken from a real Mac whose router entry is tied to its network port.
const arpTable = [
  '? (192.168.1.71) at 4a:1c:63:82:e1:40 on en1 ifscope [ethernet]',
  '? (192.168.1.254) at 58:7:f8:5:ba:d2 on en1 ifscope [ethernet]',
  '? (192.168.1.255) at ff:ff:ff:ff:ff:ff on en1 ifscope [ethernet]',
].join('\n');

test('the router is found in the whole table even when its entry is tied to a port', () => {
  assert.equal(parseMac(arpTable, '192.168.1.254'), '58:7:f8:5:ba:d2');
});

test('another machine on the network is never taken for the router', () => {
  assert.equal(parseMac(arpTable, '192.168.1.71'), '4a:1c:63:82:e1:40');
  assert.equal(parseMac(arpTable, '192.168.1.1'), undefined);
});

test('a router entry that is not complete yet gives nothing', () => {
  assert.equal(parseMac('? (192.168.1.254) at (incomplete) on en0 ifscope [ethernet]', '192.168.1.254'), undefined);
});

test('reading the network on this Mac never throws', async () => {
  const network = await readNetwork();
  assert.equal(typeof network.id, 'string');
});

// From the Mac mini, where the address table is hidden from the service.
const summary = '  RouterAdvertisement : from fe80::5a07:f8ff:fe05:bad2, length 136, hop limit 64, lifetime 1800s';
const ndpTable = [
  'Neighbor                        Linklayer Address  Netif Expire    St Flgs Prbs',
  'fe80::1%lo0                     (incomplete)       lo0   permanent R',
  'fe80::5a07:f8ff:fe05:bad2%en1   58:7:f8:5:ba:d2    en1   23h59m40s S  R',
].join('\n');

test('the router announces its IPv6 address, which is found in the summary', () => {
  assert.equal(routerFromAdvertisement(summary), 'fe80::5a07:f8ff:fe05:bad2');
  assert.equal(routerFromAdvertisement('no announcement here'), undefined);
});

test('the router is found in the IPv6 neighbour table by its address', () => {
  assert.equal(macFromNdp(ndpTable, 'fe80::5a07:f8ff:fe05:bad2'), '58:7:f8:5:ba:d2');
  assert.equal(macFromNdp(ndpTable, 'fe80::dead:beef'), undefined);
});

test('the hardware address is rebuilt from the IPv6 address, spelled as the address table spells it', () => {
  assert.equal(macFromEui64('fe80::5a07:f8ff:fe05:bad2'), '58:7:f8:5:ba:d2');
  assert.equal(macFromEui64('fe80::5a07:f8ff:fe05:bad2%en1'), '58:7:f8:5:ba:d2');
});

test('an IPv6 address not built from a hardware address gives nothing', () => {
  assert.equal(macFromEui64('fe80::1'), undefined);
  assert.equal(macFromEui64('fe80::dead:beef:1234:5678'), undefined);
});

test('every way of reading the router gives the same fingerprint input', () => {
  const fromTable = parseMac(arpTable, '192.168.1.254');
  assert.equal(fromTable, macFromNdp(ndpTable, 'fe80::5a07:f8ff:fe05:bad2'));
  assert.equal(fromTable, macFromEui64('fe80::5a07:f8ff:fe05:bad2'));
});

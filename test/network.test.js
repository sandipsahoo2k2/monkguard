import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGateway, parseMac, readNetwork } from '../dist/platform/macos/wifi.js';

const table = (...lines) => ['Routing tables', '', 'Internet:', 'Destination Gateway Flags Netif Expire', ...lines].join('\n');

test('the gateway is the first default route that goes through a router', () => {
  assert.equal(parseGateway(table('default 192.168.1.254 UGScg en0')), '192.168.1.254');
});

test('a default route pointing at a link is skipped, not mistaken for no router', () => {
  assert.equal(parseGateway(table('default link#12 UCSIg bridge100 !', 'default 192.168.1.254 UGScg en0')), '192.168.1.254');
});

test('no default route means no gateway', () => {
  assert.equal(parseGateway(table('127 127.0.0.1 UCS lo0')), '');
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

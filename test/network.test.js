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

test('the router hardware address is read from the address table, short groups included', () => {
  assert.equal(parseMac('? (192.168.1.254) at 0:1a:2b:3c:4d:5e on en0 ifscope [ethernet]'), '0:1a:2b:3c:4d:5e');
  assert.equal(parseMac('192.168.1.254 (192.168.1.254) -- no entry'), undefined);
});

test('reading the network on this Mac never throws', async () => {
  const network = await readNetwork();
  assert.equal(typeof network.id, 'string');
});

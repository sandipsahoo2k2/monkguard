import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TOP_SITES, defaultBlockedSites, normaliseSite } from '../dist/domain/blockedSites.js';
import { GAME_SITE_PATTERNS, SHORTS_PATTERNS } from '../dist/domain/patterns.js';
import { FileStore } from '../dist/infra/store.js';
import { buildRoutes } from '../dist/server/routes.js';

function withRoutes(run) {
  const directory = mkdtempSync(join(tmpdir(), 'monk-'));
  try {
    const store = new FileStore(directory);
    run(store, buildRoutes(store, { live: [], banned: [] }, {}));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('five sites come first, in the order a parent expects', () => {
  const { top } = defaultBlockedSites();
  assert.deepEqual(top.map((entry) => entry.site), TOP_SITES);
  assert.equal(top.length, 5);
  assert.equal(top[0].name, 'YouTube Shorts');
});

test('every other site is listed once, after the five', () => {
  const { top, more } = defaultBlockedSites();
  const all = [...top, ...more].map((entry) => entry.site);
  assert.equal(new Set(all).size, all.length);
  assert.ok(more.length > 15);
  assert.ok(more.every((entry) => !TOP_SITES.includes(entry.site)));
});

test('the page lists exactly the sites the detection blocks, so the two cannot drift', () => {
  const { top, more } = defaultBlockedSites();
  const listed = new Set([...top, ...more].map((entry) => entry.site));
  for (const pattern of GAME_SITE_PATTERNS) assert.ok(listed.has(pattern), `${pattern} is blocked but not listed`);
  for (const pattern of SHORTS_PATTERNS.filter((entry) => !entry.startsWith('/'))) {
    assert.ok(listed.has(pattern), `${pattern} is blocked but not listed`);
  }
});

test('whatever is pasted is reduced to the site', () => {
  assert.equal(normaliseSite('https://www.Example.com/Path/?x=1#top'), 'example.com/path');
  assert.equal(normaliseSite('  example.com  '), 'example.com');
  assert.equal(normaliseSite('sub.example.co.uk/'), 'sub.example.co.uk');
});

test('words that are not a site address are refused, since "com" would block everything', () => {
  for (const bad of ['', 'com', 'fortnite', 'two words.com', 'exa mple.com', 'http://', '.com', 'a'.repeat(120) + '.com']) {
    assert.equal(normaliseSite(bad), null, JSON.stringify(bad));
  }
});

test('a site can be added, shows in the page data, and is only kept once', () => {
  withRoutes((store, routes) => {
    routes['POST /api/sites']({ add: 'https://www.Example.com/' });
    const view = routes['POST /api/sites']({ add: 'example.com' }).body;
    assert.deepEqual(view.blockedSites.mine, ['example.com']);
    assert.equal(view.blockedSites.top.length, 5);
    assert.deepEqual(store.get().rules.blockedDomains, ['example.com']);
  });
});

test('adding rubbish is refused with a reason and changes nothing', () => {
  withRoutes((store, routes) => {
    const result = routes['POST /api/sites']({ add: 'fortnite' });
    assert.equal(result.status, 400);
    assert.match(result.body.error, /example\.com/);
    assert.deepEqual(store.get().rules.blockedDomains, []);
  });
});

test('a site can be removed again', () => {
  withRoutes((store, routes) => {
    routes['POST /api/sites']({ add: 'one.com' });
    routes['POST /api/sites']({ add: 'two.com' });
    const view = routes['POST /api/sites']({ remove: 'one.com' }).body;
    assert.deepEqual(view.blockedSites.mine, ['two.com']);
  });
});

test('saving the limits leaves the family\'s own sites alone', () => {
  withRoutes((store, routes) => {
    routes['POST /api/sites']({ add: 'one.com' });
    routes['POST /api/rules']({ forcedBreakMin: 10 });
    assert.deepEqual(store.get().rules.blockedDomains, ['one.com']);
  });
});

test('the admin page no longer has the old comma box, and its script still parses', () => {
  const page = readFileSync(new URL('../web/admin.html', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /id="blockedDomains"/);
  assert.match(page, /\/api\/sites/);
  const script = /<script>([\s\S]*)<\/script>/.exec(page)?.[1] ?? '';
  assert.doesNotThrow(() => new Function(script));
});

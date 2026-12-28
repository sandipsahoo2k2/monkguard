import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { FileStore } from '../dist/infra/store.js';
import { AdminServer } from '../dist/server/http.js';

test('the admin page offers a name and icons to install, without a PIN', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'monk-install-'));
  const store = new FileStore(directory);
  store.update((config) => { config.serverPort = 18760; config.bindAddress = '127.0.0.1'; });
  const admin = new AdminServer(store, { live: [], banned: [] }, { spend() {} });
  try {
    const base = `http://127.0.0.1:${await admin.listen()}`;
    const page = await fetch(`${base}/`);
    assert.match(page.headers.get('content-security-policy'), /manifest-src 'self'/);
    assert.match(await page.text(), /rel="manifest" href="\/manifest\.webmanifest"/);

    const manifest = await (await fetch(`${base}/manifest.webmanifest`)).json();
    assert.equal(manifest.display, 'standalone');
    for (const icon of manifest.icons) {
      const bytes = Buffer.from(await (await fetch(base + icon.src)).arrayBuffer());
      assert.equal(bytes.subarray(1, 4).toString(), 'PNG', icon.src);
    }
  } finally {
    admin.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

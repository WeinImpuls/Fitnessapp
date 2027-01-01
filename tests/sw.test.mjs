import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { currentVersion, expectedVersion } from '../tools/update-sw.mjs';

test('Offline-Version passt zum Dateistand (sonst "npm run build" ausführen)', () => {
  assert.equal(currentVersion(), expectedVersion());
});

test('alle Programmdateien stehen in der Offline-Liste', () => {
  const sw = readFileSync(new URL('../docs/sw.js', import.meta.url), 'utf8');
  for (const f of readdirSync(new URL('../docs/js/', import.meta.url))) assert.ok(sw.includes(`'js/${f}'`), f);
});

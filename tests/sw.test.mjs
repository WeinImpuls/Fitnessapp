import test from 'node:test';
import assert from 'node:assert/strict';
import { currentVersion, expectedVersion } from '../tools/update-sw.mjs';

test('Offline-Version passt zum Dateistand (sonst "npm run build" ausführen)', () => {
  assert.equal(currentVersion(), expectedVersion());
});

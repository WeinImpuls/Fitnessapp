// Berechnet die Version des Offline-Speichers aus dem Inhalt aller App-Dateien.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const docs = new URL('../docs/', import.meta.url);
const swUrl = new URL('sw.js', docs);

export const currentVersion = () => readFileSync(swUrl, 'utf8').match(/const VERSION = '(.*)'/)[1];

export const expectedVersion = () => {
  const source = readFileSync(swUrl, 'utf8');
  const files = [...source.match(/const FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  const hash = createHash('sha256').update(source.replace(/const VERSION = '.*'/, ''));
  for (const f of files.filter(f => f !== './')) hash.update(f).update(readFileSync(new URL(f, docs)));
  return hash.digest('hex').slice(0, 10);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const version = expectedVersion();
  writeFileSync(swUrl, readFileSync(swUrl, 'utf8').replace(/const VERSION = '.*'/, `const VERSION = '${version}'`));
  console.log(`Version ${version}`);
}

// Kleiner Webserver für die Browsertests.
const http = require('node:http');
const { readFileSync, existsSync } = require('node:fs');
const path = require('node:path');

const docs = path.join(__dirname, '../docs');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

exports.serve = () => http.createServer((req, res) => {
  const file = path.join(docs, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'text/plain' });
  res.end(readFileSync(file));
}).listen(0);

/** Startet einen Tag, klappt ihn vorher auf, falls er nicht der nächste ist. */
exports.startDay = async (page, name) => {
  const card = page.locator('details.day').filter({ has: page.getByRole('heading', { name, exact: true }) });
  await card.waitFor();
  if (!await card.evaluate(d => d.open)) await card.locator('summary').click();
  await card.getByRole('button', { name: `${name} starten` }).click();
};

/** Hakt den aktuellen Satz ab und beendet die Pause. */
exports.doSet = async page => {
  await page.getByRole('button', { name: 'Satz geschafft' }).click();
  await page.getByRole('button', { name: 'Pause beenden' }).click();
};

/** Der aktuelle Satz muss ohne Scrollen vollständig sichtbar sein. */
exports.assertSetVisible = async (page, label) => {
  const r = await page.evaluate(() => ({
    bottom: document.querySelector('.set.active').getBoundingClientRect().bottom,
    dock: document.querySelector('.dock').getBoundingClientRect().top, scroll: window.scrollY
  }));
  if (r.bottom > r.dock || r.scroll > 0) throw new Error(`${label}: Satz verdeckt oder gescrollt ${JSON.stringify(r)}`);
};

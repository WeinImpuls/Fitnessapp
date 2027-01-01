// Kompletter Durchlauf im Browser. Start: node tests/e2e.cjs [Ordner für Screenshots]
const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');
const { serve, startDay, doSet, assertSetVisible } = require('./serve.cjs');

const shots = process.argv[2];
const API = 'https://script.google.com/macros/s/TEST/exec';

(async () => {
  const { createBackend } = await import('./fake-sheet.mjs');
  const { defaultPlan } = await import('../docs/js/default-plan.js');
  const backend = createBackend();
  backend.run('einrichten');
  const history = [];
  for (let w = 10; w >= 1; w--) {
    defaultPlan.days.forEach((d, i) => {
      const t = new Date(Date.now() - (w * 7 - i * 3) * 864e5);
      const date = t.toLocaleDateString('sv');
      history.push({ id: `h${w}${i}`, date, day: d.name, start: `${date} 18:00`, end: `${date} 19:05`, minutes: 65, bodyweight: 84 - (10 - w) * 0.2, note: '',
        exercises: d.exercises.map((e, k) => ({ name: e.name, muscle: e.muscle, note: '', sets: Array.from({ length: e.sets }, () => ({ w: 40 + k * 5 + (10 - w) * e.step, r: w === 1 && k === 0 ? e.repMax : e.repMin + 1 })) })) });
    });
  }

  const server = serve();
  const base = `http://localhost:${server.address().port}/`;

  const browser = await chromium.launch();
  const context = await browser.newContext({ ...devices['Pixel 7'], locale: 'de-AT' });
  let online = true;
  await context.route('https://script.google.com/**', route => online
    ? route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(backend.post(JSON.parse(route.request().postData()))) })
    : route.abort());
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  const shot = async name => {
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(wide <= 0, `${name}: Inhalt ragt ${wide}px über den Rand`);
    if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
  };
  const sets = () => backend.sheets['Sätze'].rows.filter(r => r.some(v => v !== '')).length - 1;

  // Erster Start ohne Verbindung
  await page.goto(base);
  await page.getByText('Als Nächstes dran').waitFor();
  await shot('01-start');
  await startDay(page, 'Tag A');
  await page.getByRole('button', { name: 'Satz geschafft' }).click();
  await page.getByText('Bitte zuerst das Gewicht eintragen').waitFor();
  await page.getByLabel('Gewicht (kg)', { exact: true }).fill('82,5');
  const weight = page.getByLabel('Gewicht (kg)', { exact: true });
  for (const [button, value] of [['plus 5', '87,5'], ['plus 2,5', '90'], ['minus 5', '85'], ['minus 2,5', '82,5']]) {
    await page.getByRole('button', { name: `Gewicht (kg) ${button}`, exact: true }).click();
    assert.equal(await weight.inputValue(), value);
    assert.ok((await page.locator('.set.active').textContent()).includes(`${value} kg`));
  }
  await page.getByRole('button', { name: 'Wiederholungen plus 1' }).click();
  await shot('02-erster-satz');
  await page.getByRole('button', { name: 'Satz geschafft' }).click();
  await page.locator('.rest-time').waitFor();
  assert.match(await page.locator('.rest-time').textContent(), /^(3:00|2:5\d)$/);
  await page.locator('.up-next', { hasText: 'Danach Satz 2 von 4' }).getByText('82,5 kg × 6').waitFor();
  await page.waitForTimeout(600);
  await shot('03-pause');

  // Neu laden mitten im Training darf nichts verlieren
  await page.reload();
  assert.match(await page.locator('.set').first().textContent(), /82,5 kg × 7/);
  await page.locator('.rest.big').waitFor();
  // Eingabe während der Pause, der Timer läuft als Leiste weiter
  await page.locator('.up-next').click();
  await page.getByRole('button', { name: 'Satz geschafft' }).waitFor();
  assert.equal(await page.locator('.rest-time').count(), 1);
  assert.equal(await page.locator('.rest.big').count(), 0);
  await page.getByRole('button', { name: 'Pause beenden' }).click();
  await doSet(page);
  await doSet(page);
  // Pause läuft von selbst ab
  await page.getByRole('button', { name: 'Satz geschafft' }).click();
  await page.locator('.up-next', { hasText: 'Nächste Übung' }).waitFor();
  await page.evaluate(() => { const real = Date.now; Date.now = () => real() + 181000; });
  await page.getByRole('button', { name: 'Nächste Übung: Bankdrücken' }).waitFor();
  assert.equal(await page.locator('.rest').count(), 0);
  await page.getByRole('button', { name: 'Nächste Übung: Bankdrücken' }).click();
  await page.getByRole('heading', { name: 'Bankdrücken' }).waitFor();
  await page.getByRole('button', { name: /Übung 2 von 7/ }).click();
  await page.waitForTimeout(100);
  await shot('04-uebungen');
  await page.goBack().catch(() => {});
  await page.goto(`${base}#/training`);
  await page.getByRole('button', { name: 'Beenden', exact: true }).click();
  await page.getByLabel('Körpergewicht in kg').fill('83,4');
  await page.getByLabel('Notiz zum Training').fill('=Test');
  await shot('05-beenden');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByText('Training gespeichert').waitFor();
  await page.getByText('erstes Mal').waitFor();
  await page.getByRole('link', { name: 'Verlauf', exact: true }).click();
  await shot('06-verlauf');

  // Verbinden, falscher Code zuerst
  await page.goto(`${base}#/einstellungen`);
  await page.getByLabel('Adresse der Web-App').fill(API);
  await page.getByLabel('Verbindungscode').fill('falsch');
  await page.getByRole('button', { name: 'Verbinden', exact: true }).click();
  await page.getByText('Der Verbindungscode stimmt nicht.').waitFor();
  await shot('07-einstellungen');
  await page.getByLabel('Verbindungscode').fill(backend.token);
  await page.getByRole('button', { name: 'Verbinden', exact: true }).click();
  await page.getByText('Jetzt abgleichen').waitFor();
  await page.getByText('Im Sheet gespeichert').first().waitFor();
  assert.equal(sets(), 4);
  assert.equal(backend.sheets.Plan.getLastRow(), 21);
  await page.getByRole('button', { name: 'Handy verbinden' }).click();
  await page.locator('.qr').waitFor();
  await page.waitForTimeout(100);
  await shot('08-qr');

  // Verlauf aus dem Sheet, offline trainieren, später übertragen
  backend.post({ action: 'sync', token: backend.token, sessions: history });
  const before = sets();
  await page.goto(`${base}#/`);
  await page.reload();
  await page.getByText(/zuletzt \d/).first().waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(async () => (await caches.keys()).length > 0);
  await page.waitForTimeout(500);
  online = false;
  await context.setOffline(true);
  await page.reload();
  await startDay(page, 'Tag B');
  await page.getByText(/Heute 2,5 kg mehr/).waitFor();
  await shot('09-steigerung');
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Wiederholungen plus 1' }).click();
  await page.getByRole('button', { name: 'Satz geschafft' }).click();
  await page.getByRole('button', { name: 'Beenden', exact: true }).click();
  await page.getByText('Neue Bestleistung').waitFor();
  await page.waitForTimeout(100);
  await shot('10-bestleistung');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByText('Neue Bestleistung').waitFor();
  await page.getByText('1 von 2 Trainings').or(page.getByText('Wochenziel geschafft')).first().waitFor();
  await shot('10b-zusammenfassung');
  if (shots) await page.screenshot({ path: `${shots}/10c-ganz.png`, fullPage: true });
  await page.getByRole('link', { name: 'Verlauf', exact: true }).click();
  await page.getByText('Noch nicht im Sheet').waitFor();
  assert.equal(sets(), before);
  online = true;
  await context.setOffline(false);
  await page.waitForFunction(() => !document.querySelector('.badge.warn'));
  assert.equal(sets(), before + 1);

  // Satz korrigieren und Training löschen
  await page.locator('.history a').first().click();
  await page.locator('.chip').first().click();
  await page.getByLabel('Wiederholungen').fill('5');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByText('Im Sheet gespeichert').waitFor();
  const col = backend.sheets['Sätze'];
  assert.equal(col.rows[col.getLastRow() - 1][6], 5);
  await shot('11-detail');
  await page.getByRole('button', { name: 'Training löschen' }).click();
  await page.getByRole('button', { name: 'Löschen', exact: true }).click();
  await page.waitForFunction(() => location.hash === '#/verlauf');
  await page.getByText('Im Sheet gespeichert').waitFor();
  assert.equal(sets(), before);

  // Statistik
  await page.goto(`${base}#/statistik`);
  await page.locator('.trend').first().waitFor();
  assert.match(await page.locator('.trend').first().textContent(), /^Kniebeuge.*\+[\d,]+ kg$/);
  await shot('12-statistik');
  const ticksOk = () => page.evaluate(() => [...document.querySelectorAll('.chart .tick')].every(t => t.getBBox().x >= 0));
  assert.ok(await ticksOk(), 'Achsenbeschriftung abgeschnitten');
  if (shots) await page.screenshot({ path: `${shots}/13-statistik-ganz.png`, fullPage: true });
  await page.locator('.trend').nth(1).click();
  await page.getByRole('heading', { name: 'Bankdrücken' }).waitFor();
  await page.locator('.chart').click({ position: { x: 150, y: 80 } });
  await page.locator('.tip.show').waitFor();
  assert.ok(await ticksOk(), 'Achsenbeschriftung abgeschnitten');
  await shot('13b-uebung');
  await page.getByRole('button', { name: 'Volumen' }).click();
  await page.goBack();
  await page.locator('.trend').first().waitFor();
  await page.getByRole('button', { name: '30 Tage' }).click();

  // Plan ändern in der App und im Sheet
  await page.goto(`${base}#/plan/0`);
  await shot('14-plan');
  await page.getByRole('button', { name: 'Übung hinzufügen' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Dips');
  await page.waitForTimeout(100);
  await shot('15-uebung');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByText('Im Sheet gespeichert').waitFor();
  assert.equal(backend.sheets.Plan.rows[8][1], 'Dips');
  backend.sheets.Plan.rows[8][1] = 'Dips schwer';
  await page.goto(`${base}#/`);
  await page.reload();
  await page.getByText('Dips schwer').waitFor({ state: 'attached' });

  // Zweites Gerät über den Verbindungslink, schmaler Bildschirm
  const setup = Buffer.from(JSON.stringify([API, backend.token])).toString('base64url');
  const small = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, locale: 'de-AT' });
  await small.route('https://script.google.com/**', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(backend.post(JSON.parse(r.request().postData()))) }));
  const p2 = await small.newPage();
  p2.on('pageerror', e => errors.push(String(e)));
  await p2.goto(`${base}#verbinden=${setup}`);
  await p2.locator('dialog').getByRole('button', { name: 'Verbinden' }).click();
  await p2.getByText('Im Sheet gespeichert').first().waitFor();
  assert.ok(!p2.url().includes('verbinden'));
  await p2.goto(`${base}#/`);
  await p2.getByText('Dips schwer').waitFor({ state: 'attached' });
  await startDay(p2, 'Tag A');
  await p2.getByRole('button', { name: 'Satz geschafft' }).click();
  await p2.locator('.up-next').click();
  await p2.waitForTimeout(300);
  assert.ok(await p2.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.ok(await p2.evaluate(() =>
    document.querySelector('.set.active').getBoundingClientRect().bottom <= document.querySelector('.dock').getBoundingClientRect().top), 'Aktiver Satz ist verdeckt');
  await p2.getByLabel('Gewicht (kg)', { exact: true }).fill('182,5');
  assert.ok(await p2.evaluate(() => { const i = document.querySelector('[data-field=w]'); return i.scrollWidth <= i.clientWidth; }), 'Gewicht ist abgeschnitten');
  await p2.waitForTimeout(3600);
  if (shots) await p2.screenshot({ path: `${shots}/16-schmal.png` });

  // Aufwärmsätze und Tauschen, erledigte Sätze bleiben bei der alten Übung
  await p2.getByRole('button', { name: 'Nächste Übung' }).click();
  await p2.getByLabel('Gewicht (kg)', { exact: true }).fill('100');
  assert.deepEqual(await p2.locator('.warm').allTextContents(), ['50 × 8', '70 × 5', '85 × 3']);
  await p2.locator('.warm').first().click();
  await p2.locator('.warm.done').waitFor();
  assert.match(await p2.locator('.rest-time').textContent(), /^(1:00|0:5\d)$/);
  if (shots) await p2.screenshot({ path: `${shots}/19-aufwaermen.png` });
  await p2.getByRole('button', { name: 'Pause beenden' }).click();
  await p2.getByRole('button', { name: 'Satz geschafft' }).click();
  assert.equal(await p2.locator('.warm:visible').count(), 0);
  await p2.getByRole('button', { name: 'Tauschen' }).click();
  await p2.waitForTimeout(150);
  if (shots) await p2.screenshot({ path: `${shots}/20-tauschen.png` });
  await p2.getByRole('button', { name: /^Brustpresse Maschine/ }).click();
  await p2.getByRole('heading', { name: 'Brustpresse Maschine' }).waitFor();
  assert.equal(await p2.locator('.set').count(), 3);
  await p2.getByText('Ersatz für Bankdrücken').waitFor();
  await p2.getByRole('button', { name: 'Tauschen' }).click();
  await p2.getByLabel('Andere Übung').fill('kniebeuge');
  await p2.getByRole('button', { name: 'Übernehmen' }).click();
  await p2.getByText('steht heute schon im Training').waitFor();
  await p2.getByLabel('Andere Übung').fill('Meine Presse');
  await p2.getByRole('button', { name: 'Übernehmen' }).click();
  await p2.getByRole('heading', { name: 'Meine Presse' }).waitFor();
  assert.equal(await p2.getByText(/^Übung 3 von 9$/).count(), 1);
  const active = await p2.evaluate(() => JSON.parse(localStorage['fitnessapp.v1']).active.exercises.slice(1, 3).map(e => [e.name, e.muscle, e.sets.length]));
  assert.deepEqual(active, [['Bankdrücken', 'Brust', 1], ['Meine Presse', 'Brust', 3]]);
  await p2.waitForTimeout(200);
  if (shots) await p2.screenshot({ path: `${shots}/21-getauscht.png` });

  // Tag zurücksetzen, im Training und auf der Startseite
  const saved = sets();
  await p2.getByRole('button', { name: /Übung 3 von/ }).click();
  await p2.waitForTimeout(200);
  if (shots) await p2.screenshot({ path: `${shots}/17-zuruecksetzen.png` });
  await p2.getByRole('button', { name: 'Tag zurücksetzen' }).click();
  await p2.getByRole('button', { name: 'Zurücksetzen', exact: true }).click();
  await p2.waitForFunction(() => !document.querySelector('.set.done, .rest'));
  await p2.getByRole('button', { name: 'Satz geschafft' }).click();
  await p2.getByRole('button', { name: 'Zur Startseite' }).click();
  await p2.getByText('Tag A läuft').waitFor();
  if (shots) await p2.screenshot({ path: `${shots}/18-start-laufend.png` });
  await p2.getByRole('button', { name: 'Tag zurücksetzen' }).click();
  await p2.getByRole('button', { name: 'Zurücksetzen', exact: true }).click();
  await p2.getByRole('button', { name: 'Tag A starten', includeHidden: true }).waitFor({ state: 'attached' });
  assert.equal(await p2.getByText('Tag A läuft').count(), 0);
  assert.equal(sets(), saved);

  assert.deepEqual(errors, []);
  await browser.close();
  server.close();
  console.log('Durchlauf erfolgreich');
})().catch(async e => { console.error(e); process.exit(1); });

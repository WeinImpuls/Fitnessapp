// Browsertest für Stillstand, Wiedereinstieg und Zusatztag. Start: node tests/e2e-progress.cjs [Ordner]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { serve, startDay, doSet, assertSetVisible } = require('./serve.cjs');

const shots = process.argv[2];
const day = ago => new Date(Date.now() - ago * 864e5).toLocaleDateString('sv');
const session = (ago, w, r = 7) => ({
  id: `s${ago}`, date: day(ago), start: `${day(ago)} 18:00`, end: `${day(ago)} 19:00`, minutes: 60, day: 'Tag A', bodyweight: null, note: '',
  exercises: [{ name: 'Kniebeuge', muscle: 'Beine vorne', note: '', sets: Array.from({ length: 4 }, () => ({ w, r })) }]
});

(async () => {
  const server = serve();
  const browser = await chromium.launch();
  const errors = [];
  const open = async sessions => {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, locale: 'de-AT', serviceWorkers: 'block' });
    context.setDefaultTimeout(8000);
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(s => { if (!localStorage['fitnessapp.v1']) localStorage['fitnessapp.v1'] = s; }, JSON.stringify({ sessions }));
    await page.goto(`http://localhost:${server.address().port}/`);
    return page;
  };
  const rows = async p => (await p.locator('.set-val').allTextContents())[0];
  const shot = (p, name) => shots && p.screenshot({ path: `${shots}/${name}.png` });

  const stall = async () => {
    const p = await open([28, 21, 14, 7].map(d => session(d, 100)));
    assert.match(await p.locator('.card.next').textContent(), /^Tag B/);
    await startDay(p, 'Tag A');
    await p.getByText('Seit 3 Trainings kein Fortschritt').waitFor();
    await assertSetVisible(p, 'Stillstand');
    await shot(p, '30-stillstand');
    await p.getByRole('button', { name: 'Heute leichter' }).click();
    assert.equal(await rows(p), '90 kg × 7');
    await p.getByRole('button', { name: 'Rückgängig' }).click();
    assert.equal(await rows(p), '100 kg × 7');
    await p.getByRole('button', { name: 'Heute leichter' }).click();
    await p.getByRole('button', { name: 'Satz geschafft' }).click();
    assert.equal(await p.getByRole('button', { name: 'Rückgängig' }).count(), 0);
    await shot(p, '31-leichter');
    await p.getByRole('button', { name: 'Beenden', exact: true }).click();
    await p.getByRole('button', { name: 'Speichern' }).click();
    await p.getByText('bewusst leichter').waitFor();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot(p, '41-abschluss');
    await p.getByRole('link', { name: 'Statistik', exact: true }).click();
    await p.locator('.trend').first().waitFor();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot(p, '42-statistik');
    await p.getByRole('link', { name: 'Training', exact: true }).click();
    await startDay(p, 'Tag A');
    await p.getByText('zurück zu deinem Arbeitsgewicht').waitFor();
    assert.equal(await rows(p), '100 kg × 7');
  };
  const comeback = async () => {
    const p = await open([session(30, 95), session(23, 100)]);
    await startDay(p, 'Tag A');
    await p.getByText('Nach 23 Tagen Pause').waitFor();
    assert.equal(await rows(p), '90 kg × 7');
    await assertSetVisible(p, 'Wiedereinstieg');
    await shot(p, '32-wiedereinstieg');
    await p.setViewportSize({ width: 360, height: 640 });
    await p.reload();
    await p.locator('.set.active').waitFor();
    await assertSetVisible(p, 'Kleines Display');
    await shot(p, '37-klein');
    await p.locator('.warm').first().click();
    await p.waitForTimeout(300);
    await shot(p, '38-klein-pause');
  };
  const goal = async () => {
    // Zwei volle Wochen, dann eine ausgelassene, unabhängig vom heutigen Wochentag
    const weekday = (new Date().getDay() + 6) % 7;
    const p = await open([21, 20, 14, 13].map(d => session(d + weekday, 100)));
    await p.getByText('0 von 2 Trainings diese Woche').waitFor();
    await p.getByText('Noch keine Woche in Folge').waitFor();
    await p.locator('.goal-card').click();
    await p.getByRole('button', { name: /^\d.* Pause$/ }).click();
    await p.waitForTimeout(150);
    await shot(p, '34-wochen');
    await p.getByRole('button', { name: 'Schließen' }).click();
    await p.getByText('2 Wochen in Folge geschafft').waitFor();
    await shot(p, '35-start');
    await p.reload();
    await p.getByText('2 Wochen in Folge geschafft').waitFor();
    await p.getByRole('link', { name: 'Einstellungen' }).last().click();
    await p.getByRole('button', { name: '3', exact: true }).click();
    assert.ok((await p.locator('.bar').boundingBox()).height <= 64, 'Kopfzeile bricht um');
    await shot(p, '36-einstellungen');
    await p.getByRole('link', { name: 'Training', exact: true }).click();
    await p.getByText('0 von 3 Trainings diese Woche').waitFor();
  };
  const previous = async () => {
    const p = await open([session(14, 95), session(7, 97.5, 8)]);
    await startDay(p, 'Tag A');
    await p.locator('.last-time', { hasText: '97,5 kg × 8/8/8/8' }).waitFor();
    const reps = p.getByLabel('Wiederholungen', { exact: true });
    const weight = p.getByLabel('Gewicht (kg)', { exact: true });
    await assertSetVisible(p, 'Steigerung');
    for (const [w, r] of [['100', '6'], ['97,5', '9'], ['97,5', '8'], ['97,5', '7']]) {
      await weight.fill(w);
      await reps.fill(r);
      await doSet(p);
    }
    assert.deepEqual(await p.locator('.delta').allTextContents(), ['+2,5 kg', '+1 Wdh.', 'wie zuletzt', '−1 Wdh.']);
    await shot(p, '40-vergleich');
    await p.locator('.last-time').click();
    assert.equal(await p.locator('dialog li').count(), 2);
    await p.waitForTimeout(150);
    await shot(p, '41-verlauf');
  };
  const optional = async () => {
    const p = await open([]);
    await p.locator('.day[open]').waitFor();
    assert.equal(await p.locator('.day[open]').count(), 1);
    await shot(p, '39-startseite');
    await startDay(p, 'Tag C (optional)');
    await p.getByRole('heading', { name: 'Brustpresse Maschine' }).waitFor();
    await p.goBack();
    await p.getByText('Tag C (optional) läuft').waitFor();
    await shot(p, '33-tag-c');
  };
  await Promise.all([stall(), comeback(), goal(), previous(), optional()]);
  assert.deepEqual(errors, []);
  await browser.close();
  server.close();
  console.log('Fortschrittstest erfolgreich');
})().catch(e => { console.error(e); process.exit(1); });

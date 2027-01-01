// Browsertest für Stillstand, Wiedereinstieg und Zusatztag. Start: node tests/e2e-progress.cjs [Ordner]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { serve } = require('./serve.cjs');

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
    await p.getByText('Zusatztag').waitFor();
    assert.match(await p.locator('.card.next').textContent(), /^Tag B/);
    await p.getByRole('button', { name: 'Tag A starten' }).click();
    await p.getByText('Seit 3 Trainings kein Fortschritt').waitFor();
    await shot(p, '30-stillstand');
    await p.getByRole('button', { name: 'Heute leichter' }).click();
    assert.equal(await rows(p), '90 kg × 7');
    await p.getByRole('button', { name: 'Rückgängig' }).click();
    assert.equal(await rows(p), '100 kg × 7');
    await p.getByRole('button', { name: 'Heute leichter' }).click();
    await p.getByRole('button', { name: 'Satz geschafft' }).click();
    assert.equal(await p.getByRole('button', { name: 'Rückgängig' }).count(), 0);
    await shot(p, '31-leichter');
    await p.getByRole('button', { name: 'Beenden' }).click();
    await p.getByRole('button', { name: 'Speichern' }).click();
    await p.getByRole('link', { name: 'Training', exact: true }).click();
    await p.getByRole('button', { name: 'Tag A starten' }).click();
    await p.getByText('zurück zu deinem Arbeitsgewicht').waitFor();
    assert.equal(await rows(p), '100 kg × 7');
  };
  const comeback = async () => {
    const p = await open([session(30, 95), session(23, 100)]);
    await p.getByRole('button', { name: 'Tag A starten' }).click();
    await p.getByText('Nach 23 Tagen Pause').waitFor();
    assert.equal(await rows(p), '90 kg × 7');
    await shot(p, '32-wiedereinstieg');
  };
  const optional = async () => {
    const p = await open([]);
    await p.getByRole('button', { name: 'Tag C (optional) starten' }).click();
    await p.getByRole('heading', { name: 'Brustpresse Maschine' }).waitFor();
    await p.goBack();
    await p.getByText('Tag C (optional) läuft').waitFor();
    await p.locator('.card').last().scrollIntoViewIfNeeded();
    await shot(p, '33-tag-c');
  };
  await Promise.all([stall(), comeback(), optional()]);
  assert.deepEqual(errors, []);
  await browser.close();
  server.close();
  console.log('Fortschrittstest erfolgreich');
})().catch(e => { console.error(e); process.exit(1); });

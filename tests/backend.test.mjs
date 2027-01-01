import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackend } from './fake-sheet.mjs';
import { defaultPlan } from '../docs/js/default-plan.js';

const session = (id, over = {}) => ({
  id, date: '2027-01-04', day: 'Tag A', start: '2027-01-04 18:05', end: '2027-01-04 19:10', minutes: 65,
  bodyweight: 82.5, note: '', exercises: [
    { name: 'Kniebeuge', muscle: 'Beine vorne', note: 'Gut', sets: [{ w: 100, r: 8 }, { w: 102.5, r: 6 }] },
    { name: 'Klimmzüge', muscle: 'Rücken', note: '', sets: [{ w: 0, r: 9 }] }
  ], ...over
});
const ready = () => {
  const b = createBackend();
  b.run('einrichten');
  return { ...b, b, sync: body => b.post({ action: 'sync', token: b.token, ...body }) };
};

test('ohne Einrichtung und mit falschem Code gibt es keinen Zugriff', () => {
  const b = createBackend();
  assert.equal(b.post({ action: 'sync', token: null }).error, 'setup');
  b.run('einrichten');
  assert.equal(b.post({ action: 'sync', token: 'falsch' }).error, 'token');
  assert.equal(b.post({ action: 'ping', token: b.token }).ok, true);
  assert.match(b.logs[0], new RegExp(b.token));
});

test('Plan kommt unverändert zurück, kürzerer Plan hinterlässt keine Reste', () => {
  const { sync } = ready();
  assert.deepEqual(sync({}).plan, { days: [] });
  assert.deepEqual(sync({ plan: defaultPlan }).plan, defaultPlan);
  const short = { days: [{ name: 'Tag A', exercises: defaultPlan.days[0].exercises.slice(0, 1) }, { name: 'Leer', exercises: [] }] };
  assert.deepEqual(sync({ plan: short }).plan, short);
  assert.deepEqual(sync({}).plan, short);
});

test('Training kommt unverändert zurück und wird beim erneuten Senden nicht doppelt', () => {
  const { sync, sheets } = ready();
  const s = session('a');
  assert.deepEqual(sync({ sessions: [s] }).sessions, [s]);
  assert.deepEqual(sync({ sessions: [s, session('b')] }).sessions.map(x => x.id), ['a', 'b']);
  assert.equal(sheets['Sätze'].getLastRow(), 7);
  s.exercises[0].sets.pop();
  const again = sync({ sessions: [s] }).sessions;
  assert.deepEqual(again.find(x => x.id === 'a'), s);
});

test('Löschen entfernt nur das gewählte Training', () => {
  const { sync } = ready();
  sync({ sessions: ['a', 'b', 'c'].map(id => session(id)) });
  assert.deepEqual(sync({ deleted: ['b'] }).sessions, [session('a'), session('c')]);
  assert.deepEqual(sync({ deleted: ['a', 'c'] }).sessions, []);
});

test('Löschen klappt auch, wenn das Blatt keine Leerzeilen mehr hat', () => {
  const { sync, sheets } = ready();
  sync({ sessions: [session('a')] });
  sheets['Sätze'].max = sheets['Sätze'].getLastRow();
  assert.deepEqual(sync({ sessions: [session('a'), session('b')] }).sessions, [session('a'), session('b')]);
});

test('Texte werden nicht als Formel oder Datum gedeutet', () => {
  const { sync } = ready();
  const s = session('1e5', { note: '=SUMME(A1)', day: '2027-01-02' });
  assert.deepEqual(sync({ sessions: [s] }).sessions, [s]);
});

test('Spalten dürfen im Sheet umsortiert sein, fehlende werden gemeldet', () => {
  const { sync, sheets } = ready();
  sync({ sessions: [session('a')] });
  sheets['Sätze'].rows.forEach(r => r.reverse());
  assert.deepEqual(sync({ sessions: [session('b')] }).sessions, [session('a'), session('b')]);
  sheets['Sätze'].rows[0][0] = 'Anders';
  assert.match(sync({}).error, /Training-ID/);
});

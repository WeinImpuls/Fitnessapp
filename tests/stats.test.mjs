import test from 'node:test';
import assert from 'node:assert/strict';
import * as s from '../docs/js/stats.js';
import { alternatives, catalogEntry } from '../docs/js/alternatives.js';
import { defaultPlan } from '../docs/js/default-plan.js';

const sess = (date, day, name, sets, extra = {}) =>
  ({ id: date, date, start: `${date} 18:00`, day, exercises: [{ name, muscle: 'Brust', sets: sets.map(([w, r]) => ({ w, r })) }], ...extra });
const bench = { name: 'Bankdrücken', sets: 3, repMin: 6, repMax: 8, step: 2.5 };

test('Maximalkraft nach Epley', () => {
  assert.equal(s.e1rm(100, 1), 100);
  assert.equal(s.e1rm(90, 10), 120);
  assert.equal(s.e1rm(0, 10), 0);
});

test('Gewicht steigt nur, wenn alle geplanten Sätze oben angekommen sind', () => {
  const last = sets => ({ sets: sets.map(([w, r]) => ({ w, r })) });
  assert.equal(s.suggest(bench, null).sets[0].w, null);
  assert.deepEqual(s.suggest(bench, last([[80, 8], [80, 8], [80, 8]])), { kind: 'up', sets: Array(3).fill({ w: 82.5, r: 6 }) });
  assert.equal(s.suggest(bench, last([[80, 8], [80, 8], [80, 7]])).kind, 'hold');
  assert.equal(s.suggest(bench, last([[80, 8], [80, 8]])).kind, 'hold');
});

test('nächster Trainingstag wechselt ab und ignoriert unbekannte Tage', () => {
  assert.equal(s.nextDayIndex(defaultPlan, []), 0);
  const a = sess('2027-01-04', 'Tag A', 'x', [[1, 1]]);
  assert.equal(s.nextDayIndex(defaultPlan, [a]), 1);
  assert.equal(s.nextDayIndex(defaultPlan, [a, sess('2027-01-06', 'Alt', 'x', [[1, 1]])]), 1);
  assert.equal(s.nextDayIndex(defaultPlan, [sess('2027-01-07', 'Tag B', 'x', [[1, 1]]), a]), 0);
});

test('Wochen beginnen am Montag, auch über Jahreswechsel und Zeitumstellung', () => {
  assert.equal(s.mondayOf('2027-01-01'), '2026-12-28');
  assert.equal(s.mondayOf('2027-01-03'), '2026-12-28');
  assert.equal(s.mondayOf('2027-01-04'), '2027-01-04');
  const w = s.weekly([sess('2027-03-25', 'A', 'x', [[10, 10]])], '2027-04-06');
  assert.deepEqual(w.map(x => [x.date, x.volume]), [['2027-03-22', 100], ['2027-03-29', 0], ['2027-04-05', 0]]);
});

test('Bestleistungen und neue Rekorde', () => {
  const old = [sess('2027-01-04', 'A', 'Bankdrücken', [[80, 8], [85, 5]]), sess('2027-01-11', 'A', 'bankdrücken ', [[80, 6]])];
  const r = s.records(old);
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].w, r[0].r, r[0].date], [80, 8, '2027-01-04']);
  assert.equal(s.newRecords(sess('2027-01-18', 'A', 'Bankdrücken', [[85, 8]]), old).length, 1);
  assert.equal(s.newRecords(sess('2027-01-18', 'A', 'Bankdrücken', [[80, 8]]), old).length, 0);
  assert.equal(s.newRecords(sess('2027-01-18', 'A', 'Neu', [[80, 8]]), old).length, 0);
});

test('Sätze pro Muskelgruppe werden über Wochen gemittelt', () => {
  const list = [sess('2027-01-04', 'A', 'x', [[1, 1], [1, 1]]), sess('2027-01-11', 'A', 'x', [[1, 1], [1, 1], [1, 1], [1, 1]])];
  assert.deepEqual(s.muscleSetsPerWeek(list, '2027-01-12'), [{ muscle: 'Brust', value: 3 }]);
});

test('Aufwärmsätze steigen an, sind gerundet und bleiben unter dem Arbeitsgewicht', () => {
  const list = (w, repMax, step) => s.warmupSets(w, { repMax, step }).map(x => `${x.w}x${x.r}`);
  assert.deepEqual(list(100, 8, 2.5), ['50x8', '70x5', '85x3']);
  assert.deepEqual(list(82.5, 8, 2.5), ['42.5x8', '57.5x5', '70x3']);
  assert.deepEqual(list(24, 10, 2), ['12x8', '16x5']);
  assert.deepEqual(list(5, 8, 2.5), ['2.5x8']);
  assert.deepEqual(list(null, 8, 2.5), []);
  assert.deepEqual(list(0, 8, 0), []);
});

test('jede Übung im Startplan hat Alternativen', () => {
  for (const e of defaultPlan.days.flatMap(d => d.exercises)) {
    const list = alternatives(e.name, e.muscle);
    assert.ok(list.length >= 2, e.name);
    assert.ok(!list.includes(e.name));
    assert.equal(catalogEntry(e.name).muscle, e.muscle);
    assert.equal(catalogEntry(e.name).step, e.step, e.name);
  }
  assert.ok(alternatives('Eigene Übung', 'Waden').includes('Wadenheben'));
  assert.deepEqual(alternatives('Unbekannt', ''), []);
  assert.ok(alternatives('Latzug', 'Rücken', [{ name: 'Mein Zug', muscle: 'rücken' }]).includes('Mein Zug'));
});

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

const squat = { name: 'Kniebeuge', sets: 2, repMin: 6, repMax: 8, step: 2.5 };
const hist = (...list) => list.map(([date, w, r = 7]) => sess(date, 'Tag A', 'Kniebeuge', [[w, r], [w, r]]));
const weekly4 = [['2027-02-01', 100], ['2027-02-08', 100], ['2027-02-15', 100], ['2027-02-22', 100]];

test('Stillstand erst nach drei Trainings ohne Verbesserung', () => {
  const at = (list, today) => s.recommend(squat, hist(...list), today);
  assert.equal(at(weekly4.slice(0, 3), '2027-02-22').kind, 'hold');
  assert.deepEqual([at(weekly4, '2027-03-01').kind, at(weekly4, '2027-03-01').count], ['stall', 3]);
  const better = [...weekly4.slice(0, 3), ['2027-02-22', 102.5, 7]];
  assert.equal(at(better, '2027-03-01').kind, 'hold');
  const topped = [...weekly4.slice(0, 3), ['2027-02-22', 100, 8]];
  assert.equal(at(topped, '2027-03-01').kind, 'up');
});

test('nach leichter Einheit zurück zum Arbeitsgewicht, Zähler beginnt neu', () => {
  const list = [...weekly4, ['2027-03-01', 90]];
  const r = s.recommend(squat, hist(...list), '2027-03-08');
  assert.equal(r.kind, 'return');
  assert.deepEqual(r.sets, Array(2).fill({ w: 100, r: 7 }));
  list.push(['2027-03-08', 100], ['2027-03-15', 100]);
  assert.equal(s.recommend(squat, hist(...list), '2027-03-22').kind, 'hold');
  list.push(['2027-03-22', 100]);
  assert.equal(s.recommend(squat, hist(...list), '2027-03-29').kind, 'stall');
  // zwei leichtere Einheiten hintereinander sind Absicht
  const lower = s.recommend(squat, hist(...weekly4, ['2027-03-01', 90], ['2027-03-08', 90]), '2027-03-15');
  assert.equal(lower.sets[0].w, 90);
  // war schon die leichte Einheit zu schwer, geht es nicht wieder hinauf
  assert.equal(s.recommend(squat, hist(...weekly4, ['2027-03-01', 90, 4]), '2027-03-08').sets[0].w, 90);
});

test('Wiedereinstieg ab 14 Tagen Pause, auch für die zweite Einheit danach', () => {
  const list = hist(['2027-02-01', 100, 8]);
  assert.equal(s.recommend(squat, list, '2027-02-14').kind, 'up');
  const r = s.recommend(squat, list, '2027-02-15');
  assert.deepEqual(r, { kind: 'comeback', days: 14, sets: Array(2).fill({ w: 90, r: 8 }) });
  const other = sess('2027-02-22', 'Tag B', 'Latzug', [[60, 8]]);
  assert.equal(s.recommend(squat, [...list, other], '2027-02-25').kind, 'comeback');
  // nur die Übung fehlte, trainiert wurde trotzdem
  const busy = ['2027-02-08', '2027-02-15', '2027-02-22'].map(d => sess(d, 'Tag B', 'Latzug', [[60, 8]]));
  assert.equal(s.recommend(squat, [...list, ...busy], '2027-02-25').kind, 'up');
});

test('leichtere Gewichte werden bei jedem Ausgangsgewicht als leicht erkannt', () => {
  for (const step of [1, 2, 2.5, 5]) {
    for (let n = 5; n <= 60; n++) {
      const w = n * step;
      const [x] = s.lighterSets([{ w, r: 7 }], { step, repMin: 6 });
      assert.ok(x.w < w && x.w <= 0.94 * w && x.w >= 0.79 * w, `${w} ${x.w}`);
    }
  }
  assert.deepEqual(s.lighterSets([{ w: 0, r: 9 }, { w: 5, r: 7 }], { step: 2.5, repMin: 6 }), [{ w: 0, r: 6 }, { w: 5, r: 5 }]);
});

test('Zusatztag wird nie als nächster Tag vorgeschlagen', () => {
  const c = defaultPlan.days[2].name;
  assert.ok(s.isOptional(c));
  const a = sess('2027-01-04', 'Tag A', 'x', [[1, 1]]);
  const b = sess('2027-01-07', 'Tag B', 'x', [[1, 1]]);
  const extra = sess('2027-01-09', c, 'x', [[1, 1]]);
  assert.equal(s.nextDayIndex(defaultPlan, [a, b]), 0);
  assert.equal(s.nextDayIndex(defaultPlan, [a, extra]), 1);
  assert.equal(s.nextDayIndex({ days: [{ name: 'optional' }] }, []), 0);
});

test('Wochenserie: laufende Woche bricht nicht ab, Pausen werden übersprungen', () => {
  // Montage: 4., 11., 18., 25. Jänner und 1. Februar
  const t = (...dates) => dates.map(d => sess(d, 'A', 'x', [[1, 1]]));
  const full = t('2027-01-04', '2027-01-07', '2027-01-11', '2027-01-17', '2027-01-25', '2027-01-28');
  assert.equal(s.weekStreak([], 2, [], '2027-02-02'), 0);
  assert.equal(s.weekStreak(full, 2, [], '2027-02-02'), 1);
  assert.equal(s.weekStreak(full, 2, ['2027-01-18'], '2027-02-02'), 3);
  assert.equal(s.weekStreak([...full, ...t('2027-02-01', '2027-02-02')], 2, ['2027-01-18'], '2027-02-02'), 4);
  assert.equal(s.weekStreak([...full, ...t('2027-02-01', '2027-02-01')], 2, ['2027-01-18'], '2027-02-02'), 3);
  assert.equal(s.weekStreak(full, 2, ['2027-01-18'], '2027-02-09'), 0);
  assert.equal(s.trainingsInWeek(full, '2027-01-11'), 2);
});

test('letzte Trainings einer Übung, neuestes zuerst, Sätze zusammengefasst', () => {
  const list = [sess('2027-01-11', 'A', 'Latzug', [[60, 8], [60, 7], [55, 9]]), sess('2027-01-04', 'A', 'latzug', [[55, 8]]), sess('2027-01-18', 'B', 'x', [[1, 1]])];
  assert.deepEqual(s.exerciseHistory(list, 'Latzug').map(x => x.date), ['2027-01-11', '2027-01-04']);
  assert.equal(s.lastExercise(list, 'Dips'), null);
  assert.deepEqual(s.groupSets(s.lastExercise(list, 'Latzug').sets), [{ w: 60, reps: [8, 7] }, { w: 55, reps: [9] }]);
});

test('Übersicht ignoriert leichte Einheiten und beachtet den Zeitraum', () => {
  const list = hist(['2027-02-01', 90], ['2027-02-08', 100], ['2027-02-15', 90]);
  const t = s.exerciseTrend(list, 'Kniebeuge');
  assert.deepEqual([t.points.length, t.delta, t.metric, t.stalled], [2, 12.3, 'e1rm', false]);
  assert.equal(s.exerciseTrend(list, 'Kniebeuge', '2027-02-05').delta, null);
  assert.equal(s.exerciseTrend(list, 'Kniebeuge', '2027-03-01'), null);
  assert.equal(s.exerciseTrend(hist(...weekly4), 'Kniebeuge').stalled, true);
  const body = s.exerciseTrend(hist(['2027-02-01', 0, 8], ['2027-02-08', 0, 10]), 'Kniebeuge');
  assert.deepEqual([body.metric, body.delta, body.last], ['reps', 2, 10]);
});

test('Vergleich zweier Einheiten und frühere Einheiten', () => {
  const sets = (...l) => l.map(([w, r]) => ({ w, r }));
  assert.deepEqual(s.compareSets(sets([102.5, 6]), sets([100, 8])), { diff: 2.5, unit: 'kg' });
  assert.deepEqual(s.compareSets(sets([100, 8], [100, 8]), sets([100, 8], [100, 6])), { diff: 2, unit: 'Wdh.' });
  const list = hist(['2027-02-08', 100], ['2027-02-01', 90]);
  assert.deepEqual(s.sessionsBefore(list, list[0]).map(x => x.date), ['2027-02-01']);
  assert.deepEqual(s.sessionsBefore(list, list[1]), []);
});

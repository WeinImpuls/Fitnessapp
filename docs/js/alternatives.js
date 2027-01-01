// Austauschbare Übungen. Innerhalb einer Gruppe ist das Bewegungsmuster ähnlich,
// daher passen Satzzahl und Wiederholungen meist auch für die Alternative.
import { key } from './stats.js';

// [Muskelgruppe, { Übung: Steigerung in kg }]
const GROUPS = [
  ['Beine vorne', { 'Kniebeuge': 2.5, 'Beinpresse': 5, 'Hackenschmidt Kniebeuge': 5, 'Frontkniebeuge': 2.5, 'Bulgarische Kniebeuge Kurzhantel': 2, 'Beinstrecker Maschine': 2.5 }],
  ['Beine hinten', { 'Rumänisches Kreuzheben': 2.5, 'Rumänisches Kreuzheben Kurzhantel': 2, 'Hip Thrust': 5, 'Rückenstrecker': 2.5 }],
  ['Beine hinten', { 'Beinbeuger Maschine': 2.5, 'Beinbeuger liegend': 2.5, 'Beinbeuger am Kabel': 2.5, 'Beinbeuger mit Gymnastikball': 0 }],
  ['Brust', { 'Bankdrücken': 2.5, 'Bankdrücken Kurzhantel': 2, 'Brustpresse Maschine': 2.5, 'Dips': 2.5, 'Liegestütze': 0 }],
  ['Brust', { 'Schrägbankdrücken Kurzhantel': 2, 'Schrägbankdrücken Langhantel': 2.5, 'Schrägbankdrücken Maschine': 2.5, 'Kabelzug Fliegende': 2.5 }],
  ['Rücken', { 'Kabelrudern sitzend': 2.5, 'Langhantelrudern': 2.5, 'Rudern Kurzhantel einarmig': 2, 'Rudermaschine mit Bruststütze': 2.5, 'T-Bar Rudern': 2.5 }],
  ['Rücken', { 'Latzug': 2.5, 'Latzug enger Griff': 2.5, 'Klimmzüge': 2.5, 'Klimmzugmaschine': 2.5, 'Überzüge am Kabel': 2.5 }],
  ['Schultern', { 'Seitheben Kurzhantel': 1, 'Seitheben Kabel': 1, 'Seitheben Maschine': 2.5 }],
  ['Schultern', { 'Face Pulls Kabel': 2.5, 'Butterfly Reverse': 2.5, 'Vorgebeugtes Seitheben Kurzhantel': 1 }],
  ['Bizeps', { 'Bizepscurls Kurzhantel': 1, 'Bizepscurls SZ-Stange': 2.5, 'Bizepscurls Kabel': 2.5, 'Hammercurls Kurzhantel': 1 }],
  ['Trizeps', { 'Trizepsdrücken Kabel': 2.5, 'Trizepsdrücken über Kopf Kabel': 2.5, 'Stirndrücken SZ-Stange': 2.5, 'Trizepsmaschine': 2.5 }],
  ['Waden', { 'Wadenheben': 5, 'Wadenheben sitzend': 2.5, 'Wadenheben an der Beinpresse': 5 }],
  ['Bauch', { 'Kabelcrunch': 2.5, 'Bauchmaschine': 2.5, 'Beinheben hängend': 0, 'Crunches': 0 }]
];

/** Bekannte Eckdaten einer Übung oder null. */
export const catalogEntry = name => {
  for (const [muscle, exercises] of GROUPS) {
    const found = Object.keys(exercises).find(n => key(n) === key(name));
    if (found) {
      return {
        name: found, muscle, step: exercises[found],
        hint: /kurzhantel/i.test(found) ? 'Gewicht pro Hantel eintragen' : ''
      };
    }
  }
  return null;
};

/**
 * Vorschläge zum Tauschen, beste zuerst: zuerst gleiche Bewegung, dann eigene
 * frühere Übungen derselben Muskelgruppe. Für unbekannte Übungen zählt die Muskelgruppe.
 */
export const alternatives = (name, muscle, own = []) => {
  const same = GROUPS.find(([, ex]) => Object.keys(ex).some(n => key(n) === key(name)));
  const groups = same ? [same] : GROUPS.filter(([m]) => key(m) === key(muscle));
  const names = [
    ...groups.flatMap(([, ex]) => Object.keys(ex)),
    ...own.filter(e => muscle && key(e.muscle) === key(muscle)).map(e => e.name)
  ];
  const seen = new Set([key(name)]);
  return names.filter(n => !seen.has(key(n)) && seen.add(key(n)));
};

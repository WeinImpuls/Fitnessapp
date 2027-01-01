// Startplan: Ganzkörper an 2 Tagen pro Woche plus kurzer Zusatztag, Ziel Muskelaufbau.
// Wird nur verwendet, solange im Google Sheet noch kein eigener Plan steht.
const ex = (name, muscle, sets, repMin, repMax, rest, step, hint) =>
  ({ name, muscle, sets, repMin, repMax, rest, step, hint });

export const defaultPlan = {
  days: [
    {
      name: 'Tag A',
      exercises: [
        ex('Kniebeuge', 'Beine vorne', 4, 6, 8, 180, 2.5, 'Vorher 2 bis 3 leichtere Aufwärmsätze'),
        ex('Bankdrücken', 'Brust', 4, 6, 8, 180, 2.5, 'Vorher 2 leichtere Aufwärmsätze'),
        ex('Kabelrudern sitzend', 'Rücken', 4, 8, 10, 120, 2.5, 'Schulterblätter am Ende zusammenziehen'),
        ex('Beinbeuger Maschine', 'Beine hinten', 3, 10, 12, 90, 2.5, 'Langsam ablassen, etwa 3 Sekunden'),
        ex('Seitheben Kurzhantel', 'Schultern', 3, 12, 15, 60, 1, 'Gewicht pro Hantel eintragen'),
        ex('Bizepscurls Kurzhantel', 'Bizeps', 2, 10, 12, 60, 1, 'Gewicht pro Hantel eintragen'),
        ex('Trizepsdrücken Kabel', 'Trizeps', 2, 10, 12, 60, 2.5, 'Ellbogen bleiben am Körper')
      ]
    },
    {
      name: 'Tag B',
      exercises: [
        ex('Rumänisches Kreuzheben', 'Beine hinten', 4, 6, 8, 180, 2.5, 'Rücken gerade, Hüfte nach hinten schieben'),
        ex('Latzug', 'Rücken', 4, 8, 10, 120, 2.5, 'Zur oberen Brust ziehen'),
        ex('Schrägbankdrücken Kurzhantel', 'Brust', 4, 8, 10, 120, 2, 'Gewicht pro Hantel eintragen'),
        ex('Beinpresse', 'Beine vorne', 3, 10, 12, 120, 5, 'Gewicht ohne Schlitten eintragen'),
        ex('Face Pulls Kabel', 'Schultern', 3, 12, 15, 60, 2.5, 'Zur Stirn ziehen, Ellbogen hoch'),
        ex('Wadenheben', 'Waden', 3, 10, 15, 60, 5, 'Unten kurz dehnen, oben kurz halten'),
        ex('Kabelcrunch', 'Bauch', 2, 10, 15, 60, 2.5, 'Aus dem Bauch einrollen, nicht ziehen')
      ]
    },
    {
      name: 'Tag C (optional)',
      exercises: [
        ex('Brustpresse Maschine', 'Brust', 3, 8, 12, 90, 2.5, 'Schultern tief und hinten halten'),
        ex('Rudermaschine mit Bruststütze', 'Rücken', 3, 8, 12, 90, 2.5, 'Brust bleibt am Polster'),
        ex('Beinstrecker Maschine', 'Beine vorne', 3, 10, 15, 60, 2.5, 'Oben kurz halten'),
        ex('Seitheben Kabel', 'Schultern', 2, 12, 15, 60, 1, 'Gewicht pro Seite eintragen'),
        ex('Bizepscurls Kabel', 'Bizeps', 2, 10, 12, 60, 2.5, 'Ellbogen bleiben am Körper'),
        ex('Trizepsdrücken über Kopf Kabel', 'Trizeps', 2, 10, 12, 60, 2.5, 'Arme ganz strecken')
      ]
    }
  ]
};

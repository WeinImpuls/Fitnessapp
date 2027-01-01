// Einstieg: Navigation und alle Ansichten außerhalb des laufenden Trainings.
import { h, icon, fmt, parseNum, toast, sheet, confirmSheet } from './dom.js';
import { chart, sparkline } from './chart.js';
import { workoutView, tile, delta, setsText } from './workout.js';
import {
  state, save, startWorkout, deleteSession, discardWorkout, touchSession, togglePausedWeek, savePlan, sync, connect,
  onSync, syncStatus, isConnected, pendingCount
} from './store.js';
import {
  dateStr, filterRange, sortSessions, nextDayIndex, sessionSets, sessionVolume, weekSpan, weekly, mondayOf, addDays, trainingsInWeek, weekStreak,
  exerciseNames, exerciseHistory, exerciseTrend, markedSeries, compareSets, sessionsBefore, newRecords,
  muscleSetsPerWeek, bodyweightSeries, records, key
} from './stats.js';

const app = document.getElementById('app');
const today = () => dateStr(new Date());
const go = hash => {
  if (location.hash === hash || (hash === '#/' && !location.hash)) render();
  else location.hash = hash;
};

// ---------- Rahmen ----------

const TABS = [
  ['#/', 'Training', 'train'], ['#/verlauf', 'Verlauf', 'history'],
  ['#/statistik', 'Statistik', 'stats'], ['#/plan', 'Plan', 'plan']
];

const syncText = () => {
  if (!isConnected()) return 'Nicht verbunden';
  if (syncStatus.running) return 'Wird übertragen';
  if (syncStatus.error) return 'Nicht übertragen';
  return pendingCount() ? 'Noch nicht übertragen' : 'Im Sheet gespeichert';
};
const syncClass = () => (!isConnected() || syncStatus.error || pendingCount() ? 'warn' : 'ok');

const page = (title, content, { back, status = true } = {}) => {
  const active = '#/' + (location.hash.split('/')[1] || '');
  app.className = '';
  app.replaceChildren(
    h('header', { class: 'bar' },
      back && h('a', { class: 'icon-btn', href: back, 'aria-label': 'Zurück' }, icon('back')),
      h('h1', { class: 'bar-title' }, title),
      status && h('a', { class: 'sync', href: '#/einstellungen' }, h('i', { class: syncClass() }), h('span', {}, syncText())),
      status && h('a', { class: 'icon-btn', href: '#/einstellungen', 'aria-label': 'Einstellungen' }, icon('gear'))),
    h('main', {}, content),
    h('nav', { class: 'tabs', 'aria-label': 'Hauptnavigation' }, TABS.map(([href, label, ic]) =>
      h('a', { href, 'aria-current': href === active ? 'page' : null }, icon(ic), h('span', {}, label)))));
};

// ---------- Startseite ----------

const weekState = monday => {
  const goal = state.settings.weeklyGoal;
  const done = trainingsInWeek(state.sessions, monday);
  return { done, goal, reached: done >= goal, paused: done < goal && state.pausedWeeks.includes(monday) };
};

const goalCard = () => {
  const { done, goal, reached, paused } = weekState(mondayOf(today()));
  const streak = weekStreak(state.sessions, goal, state.pausedWeeks, today());
  return h('button', { class: 'card goal-card', onclick: weeksSheet },
    h('span', { class: 'goal-text' },
      h('strong', {}, paused ? 'Diese Woche pausiert' : reached ? 'Wochenziel geschafft' : `${done} von ${goal} Trainings diese Woche`),
      h('span', { class: 'muted small' }, streak ? `${fmt.count(streak, 'Woche', 'Wochen')} in Folge geschafft` : 'Noch keine Woche in Folge')),
    h('span', { class: 'goal-dots', 'aria-hidden': 'true' }, Array.from({ length: goal }, (_, i) =>
      h('i', { class: i < done ? 'on' : '' }, i < done && icon('check')))));
};

const weeksSheet = () => sheet('Wochenziel', () => {
  const list = h('ul', { class: 'weeks' });
  const draw = () => {
    const current = mondayOf(today());
    const first = state.sessions.length ? mondayOf(sortSessions(state.sessions)[0].date) : current;
    const weeks = Array.from({ length: 8 }, (_, i) => addDays(current, -7 * i)).filter(w => w === current || w >= first);
    list.replaceChildren(...weeks.map(w => {
      const { done, goal, reached } = weekState(w);
      const isPaused = state.pausedWeeks.includes(w);
      const label = w === current ? 'Diese Woche' : `${fmt.dateShort(w)} bis ${fmt.dateShort(addDays(w, 6))}`;
      return h('li', {},
        h('span', {}, label, h('span', { class: 'muted small block' }, `${done} von ${goal} Trainings`)),
        reached
          ? h('span', { class: 'good week-ok' }, icon('check'), 'Geschafft')
          : h('button', {
            class: `btn small ${isPaused ? 'on' : ''}`, 'aria-pressed': String(isPaused), 'aria-label': `${label} Pause`,
            onclick: () => { togglePausedWeek(w); draw(); render(); }
          }, isPaused && icon('check'), 'Pause'));
    }));
  };
  draw();
  return [
    h('p', { class: 'muted' }, 'Warst du im Urlaub oder krank? Mit "Pause" bleibt deine Serie erhalten.'),
    list,
    h('p', { class: 'muted small' }, 'Die Anzahl pro Woche änderst du in den Einstellungen.')
  ];
});

// Von Hand auf- oder zugeklappte Tage, damit ein Abgleich im Hintergrund sie nicht zurücksetzt
const dayToggled = new Map();

const homeView = () => {
  const { days } = state.plan;
  const next = nextDayIndex(state.plan, state.sessions);
  const a = state.active;
  const lastOf = name => sortSessions(state.sessions).reverse().find(s => key(s.day) === key(name));
  page('Training', [
    a && h('section', { class: 'card resume' },
      h('h2', {}, `${a.day} läuft`),
      h('p', { class: 'muted' }, `${fmt.int(a.exercises.flatMap(e => e.sets).filter(s => s.done).length)} von ${fmt.int(a.exercises.flatMap(e => e.sets).length)} Sätzen erledigt`),
      h('button', { class: 'btn primary big', onclick: () => go('#/training') }, 'Training fortsetzen'),
      h('button', {
        class: 'btn text danger', onclick: () => confirmSheet('Tag zurücksetzen?',
          'Alle abgehakten Sätze und Notizen dieses Trainings werden gelöscht. Bereits gespeicherte Trainings bleiben erhalten.', 'Zurücksetzen',
          () => { discardWorkout(); render(); })
      }, icon('reset'), 'Tag zurücksetzen')),
    !isConnected() && state.sessions.length > 0 && h('a', { class: 'hint', href: '#/einstellungen' },
      'Deine Trainings liegen nur auf diesem Gerät. Tippe hier, um dein Google Sheet zu verbinden.'),
    goalCard(),
    days.map((d, i) => {
      const last = lastOf(d.name);
      const minutes = Math.round((d.exercises.reduce((n, e) => n + e.sets * (40 + e.rest), 0) / 60 + 8) / 5) * 5;
      const begin = () => {
        if (!d.exercises.length) return toast('Dieser Tag hat noch keine Übungen.');
        dayToggled.clear();
        startWorkout(i);
        go('#/training');
      };
      const isNext = i === next && !a;
      return h('details', {
        class: `card day ${isNext ? 'next' : ''}`, open: dayToggled.get(key(d.name)) ?? isNext
      },
      h('summary', { onclick: ev => dayToggled.set(key(d.name), !ev.currentTarget.parentElement.open) },
        h('div', { class: 'card-head' }, h('h2', {}, d.name),
          isNext && h('span', { class: 'badge' }, 'Als Nächstes dran')),
        h('span', { class: 'muted small' }, `${fmt.count(d.exercises.length, 'Übung', 'Übungen')}, etwa ${minutes} Min.`,
          last && `, zuletzt ${fmt.dateShort(last.date)}`),
        icon('down')),
      h('div', { class: 'day-body' },
        h('ul', { class: 'ex-list' }, d.exercises.map(e =>
          h('li', {}, h('span', {}, e.name), h('span', { class: 'muted' }, `${e.sets} × ${fmt.reps(e)}`)))),
        !a && h('button', { class: `btn big ${isNext ? 'primary' : ''}`, onclick: begin }, `${d.name} starten`)));
    }),
    !days.length && empty('Noch kein Trainingstag', 'Lege unter Plan deinen ersten Trainingstag an.')
  ]);
};

const empty = (title, text) => h('div', { class: 'empty' }, h('h2', {}, title), h('p', { class: 'muted' }, text));

// ---------- Verlauf ----------

const historyView = () => {
  const list = sortSessions(state.sessions).reverse();
  page('Verlauf', list.length
    ? h('ul', { class: 'history' }, list.map(s =>
      h('li', {}, h('a', { class: 'card', href: `#/verlauf/${encodeURIComponent(s.id)}` },
        h('div', { class: 'card-head' }, h('h2', {}, s.day || 'Training'),
          s.dirty && h('span', { class: 'badge warn' }, 'Noch nicht im Sheet')),
        h('p', {}, fmt.dateLong(s.date), s.date.slice(0, 4) !== today().slice(0, 4) && ` ${s.date.slice(0, 4)}`),
        h('p', { class: 'muted' }, [
          s.minutes && `${fmt.int(s.minutes)} Min.`, fmt.count(sessionSets(s), 'Satz', 'Sätze'),
          `${fmt.int(sessionVolume(s))} kg bewegt`
        ].filter(Boolean).join(', '))))))
    : empty('Noch keine Trainings', 'Nach deinem ersten Training findest du hier alle Sätze und Gewichte.'));
};

const sessionView = id => {
  const s = state.sessions.find(x => x.id === id);
  if (!s) return go('#/verlauf');
  const edit = (ex, i) => sheet(`${ex.name}, Satz ${i + 1}`, close => {
    const w = h('input', { type: 'text', inputmode: 'decimal', id: 'ew', autocomplete: 'off', value: fmt.kg(ex.sets[i].w) });
    const r = h('input', { type: 'text', inputmode: 'numeric', id: 'er', autocomplete: 'off', value: ex.sets[i].r });
    const done = () => { touchSession(s); close(); render(); sync(); };
    return h('form', {
      onsubmit: ev => {
        ev.preventDefault();
        const nw = parseNum(w.value);
        const nr = Math.round(parseNum(r.value) || 0);
        if (nw === null || !nr) return toast('Bitte gültige Zahlen eintragen.');
        ex.sets[i] = { w: nw, r: nr };
        done();
      }
    },
    h('label', { for: 'ew' }, 'Gewicht in kg'), w,
    h('label', { for: 'er' }, 'Wiederholungen'), r,
    h('button', { class: 'btn primary big' }, 'Speichern'),
    h('button', { type: 'button', class: 'btn text', onclick: () => { ex.sets.splice(i, 1); done(); } }, 'Satz löschen'));
  });
  page(s.day || 'Training', [
    h('p', { class: 'lead' }, `${fmt.dateLong(s.date)} ${s.date.slice(0, 4)}`),
    h('div', { class: 'tiles' },
      tile('Dauer', s.minutes ? `${fmt.int(s.minutes)} Min.` : 'k. A.'), tile('Sätze', fmt.int(sessionSets(s))),
      tile('Volumen', `${fmt.int(sessionVolume(s))} kg`)),
    s.bodyweight > 0 && h('p', {}, `Körpergewicht: ${fmt.kg(s.bodyweight)} kg`),
    s.note && h('p', { class: 'hint' }, s.note),
    s.exercises.map(e => h('section', { class: 'card' },
      h('h2', {}, e.name),
      h('div', { class: 'chips' }, e.sets.map((x, i) =>
        h('button', { class: 'chip', onclick: () => edit(e, i) }, `${fmt.weight(x.w)} × ${x.r}`))),
      e.note && h('p', { class: 'muted' }, e.note))),
    h('p', { class: 'muted' }, 'Tippe auf einen Satz, um ihn zu korrigieren.'),
    h('button', {
      class: 'btn text danger', onclick: () =>
        confirmSheet('Training löschen?', 'Das Training wird auch aus dem Google Sheet entfernt.', 'Löschen', () => {
          deleteSession(s.id);
          go('#/verlauf');
        })
    }, icon('trash'), 'Training löschen')
  ], { back: '#/verlauf' });
};

// ---------- Abschluss ----------

const doneView = id => {
  const s = state.sessions.find(x => x.id === id);
  if (!s) return go('#/');
  const earlier = sessionsBefore(state.sessions, s);
  const previous = earlier.filter(x => key(x.day) === key(s.day)).pop();
  const best = newRecords(s, earlier);
  const diff = (value, unit) => previous && delta(value, unit, 'gleich');
  page('Abschluss', [
    h('div', { class: 'done-head' }, h('span', { class: 'done-check' }, icon('check')),
      h('h2', {}, `${s.day} geschafft`), h('p', { class: 'muted' }, 'Training gespeichert')),
    h('div', { class: 'tiles' },
      tile('Dauer', `${fmt.int(s.minutes || 0)} Min.`),
      tile('Sätze', fmt.int(sessionSets(s)), diff(sessionSets(s) - (previous && sessionSets(previous)), '')),
      tile('Volumen', `${fmt.int(sessionVolume(s))} kg`, diff(Math.round(sessionVolume(s) - (previous && sessionVolume(previous))), 'kg'))),
    previous && h('p', { class: 'muted small' }, `Verglichen mit ${previous.day} am ${fmt.date(previous.date)}.`),
    best.length > 0 && h('section', { class: 'card' },
      h('h2', { class: 'good' }, best.length === 1 ? 'Neue Bestleistung' : `${best.length} neue Bestleistungen`),
      h('ul', { class: 'result-list' }, best.map(b => h('li', {}, h('span', {}, b.name,
        h('span', { class: 'muted small block' }, `Geschätzte Maximalkraft ${fmt.one(b.now)} kg`)),
      delta(Math.round((b.now - b.before) * 10) / 10, 'kg'))))),
    goalCard(),
    h('section', { class: 'card' }, h('h2', {}, 'Deine Übungen'),
      h('ul', { class: 'result-list' }, s.exercises.filter(e => e.sets.length).map(e => {
        const last = exerciseHistory(earlier, e.name)[0];
        const c = last && compareSets(e.sets, last.sets);
        const { light } = markedSeries([...earlier, s], e.name).pop();
        return h('li', {}, h('span', {}, e.name, h('span', { class: 'muted small block' }, setsText(e.sets))),
          light ? h('span', { class: 'delta muted' }, 'bewusst leichter') : c ? delta(c.diff, c.unit) : h('span', { class: 'delta muted' }, 'erstes Mal'));
      }))),
    h('button', { class: 'btn primary big', onclick: () => go('#/') }, 'Fertig'),
    h('a', { class: 'btn text', href: `#/verlauf/${encodeURIComponent(s.id)}` }, 'Training korrigieren')
  ]);
};

// ---------- Statistik ----------

const filters = { days: 90, metric: 'e1rm' };
const RANGES = [[30, '30 Tage'], [90, '3 Monate'], [365, '1 Jahr'], [0, 'Alles']];
const METRICS = [['e1rm', 'Maximalkraft'], ['weight', 'Gewicht'], ['volume', 'Volumen']];
const METRIC_TEXT = {
  e1rm: 'Geschätztes Gewicht, das du einmal schaffen würdest. Ab etwa 12 Wiederholungen wird die Schätzung ungenau.',
  weight: 'Höchstes Gewicht pro Training.',
  volume: 'Gewicht mal Wiederholungen, alle Sätze eines Trainings zusammen.',
  reps: 'Meiste Wiederholungen in einem Satz.'
};

const segmented = (label, options, value, onchange) =>
  h('div', { class: 'segmented', role: 'group', 'aria-label': label }, options.map(([v, text]) =>
    h('button', { 'aria-pressed': String(v === value), onclick: () => onchange(v) }, text)));

/** Ändert einen Filter und zeichnet die Ansicht an derselben Stelle neu. */
const setFilter = (k, v) => {
  const y = window.scrollY;
  filters[k] = v;
  render();
  window.scrollTo(0, y);
};
const chartWidth = () => Math.max(240, Math.min(app.clientWidth || innerWidth, 640) - 64);
const rangeFilter = () => segmented('Zeitraum', RANGES, filters.days, v => setFilter('days', v));
const rangeStart = () => (filters.days ? addDays(today(), -filters.days) : '');

const trendRow = t => {
  const unit = t.metric === 'e1rm' ? 'kg' : 'Wdh.';
  return h('li', {}, h('a', { class: 'trend', href: `#/statistik/${encodeURIComponent(t.name)}` },
    h('span', { class: 'trend-name' }, t.name,
      h('span', { class: 'muted small block' }, t.stalled ? 'Kein Fortschritt seit mehreren Trainings' : `zuletzt ${fmt.one(t.last)} ${unit}`)),
    sparkline(t.points),
    t.delta === null ? h('span', { class: 'delta muted' }, 'neu') : delta(t.delta, unit, 'gleich')));
};

const statsView = () => {
  if (!state.sessions.length) {
    return page('Statistik', empty('Noch nichts auszuwerten', 'Nach dem ersten Training siehst du hier Kraftverlauf, Volumen und Sätze pro Muskelgruppe.'));
  }
  const width = chartWidth();
  const list = filterRange(state.sessions, filters.days, today());
  const weeks = weekSpan(list, today());
  const body = [rangeFilter()];

  if (!list.length) {
    page('Statistik', [...body, empty('Kein Training in diesem Zeitraum', 'Wähle oben einen längeren Zeitraum.')]);
    return;
  }

  body.push(h('div', { class: 'tiles' },
    tile('Trainings', fmt.int(list.length)),
    tile('Pro Woche', fmt.one(list.length / weeks)),
    tile('Bewegt', `${fmt.one(list.reduce((n, s) => n + sessionVolume(s), 0) / 1000)} t`)));

  // Reihenfolge wie im Plan, danach alle übrigen Übungen
  const planned = state.plan.days.flatMap(d => d.exercises).map(e => key(e.name));
  const rank = n => (planned.includes(key(n)) ? planned.indexOf(key(n)) : planned.length);
  const trends = exerciseNames(state.sessions).sort((x, y) => rank(x) - rank(y))
    .map(n => exerciseTrend(state.sessions, n, rangeStart())).filter(Boolean);
  body.push(h('section', { class: 'card' },
    h('h2', {}, 'Fortschritt pro Übung'),
    h('p', { class: 'muted small' }, 'Veränderung der geschätzten Maximalkraft im Zeitraum. Tippe für Details.'),
    h('ul', { class: 'trends' }, trends.map(trendRow))));

  const muscles = muscleSetsPerWeek(list, today());
  const max = Math.max(...muscles.map(m => m.value));
  body.push(h('section', { class: 'card' },
    h('h2', {}, 'Sätze pro Muskelgruppe'),
    h('p', { class: 'muted small' }, 'Durchschnitt pro Woche. Für Muskelaufbau gelten etwa 10 Sätze als guter Richtwert, Mitbelastung durch andere Übungen ist hier nicht eingerechnet.'),
    h('dl', { class: 'hbars' }, muscles.map(m => [
      h('dt', {}, m.muscle),
      h('dd', {}, h('span', { class: 'hbar', style: `width:${(m.value / max) * 100}%` }), h('span', {}, fmt.one(m.value)))
    ]))));

  body.push(h('section', { class: 'card' },
    h('h2', {}, 'Volumen pro Woche'),
    chart({
      type: 'bar', unit: 'kg', label: 'Volumen pro Woche', format: fmt.int, width,
      points: weekly(list, today()).map(w => ({ date: w.date, value: w.volume })),
      dateLabel: d => `ab ${fmt.date(d)}`
    })));

  const bw = bodyweightSeries(list);
  body.push(h('section', { class: 'card' },
    h('h2', {}, 'Körpergewicht'),
    bw.length ? chart({ type: 'line', points: bw, unit: 'kg', label: 'Körpergewicht', width })
      : h('p', { class: 'muted' }, 'Trage dein Gewicht beim Beenden eines Trainings ein, dann erscheint hier der Verlauf.')));

  body.push(h('details', { class: 'card' },
    h('summary', {}, 'Bestleistungen aller Übungen'),
    h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Übung'), h('th', { class: 'num' }, 'Bester Satz'), h('th', { class: 'num' }, 'Max. kg'))),
      h('tbody', {}, records(state.sessions).map(r => h('tr', {},
        h('td', {}, r.name, h('span', { class: 'muted small block' }, fmt.date(r.date))),
        h('td', { class: 'num' }, `${fmt.kg(r.w)} × ${r.r}`),
        h('td', { class: 'num' }, r.e1rm ? fmt.one(r.e1rm) : 'k. A.')))))));
  page('Statistik', body);
};

const exerciseView = name => {
  const history = exerciseHistory(state.sessions, name);
  if (!history.length) return go('#/statistik');
  const series = markedSeries(state.sessions, name).filter(p => p.date > rangeStart());
  // Ohne Zusatzgewicht gibt es keine Kilogramm auszuwerten, dann zählen die Wiederholungen.
  const weighted = series.some(p => p.weight > 0);
  const metric = weighted ? filters.metric : 'reps';
  const unit = weighted ? 'kg' : 'Wdh.';
  const points = series.map(p => ({ date: p.date, value: p[metric] }));
  const full = series.filter(p => !p.light);
  const change = full.length > 1 ? Math.round((full[full.length - 1][metric] - full[0][metric]) * 10) / 10 : null;
  const best = records(state.sessions).find(r => key(r.name) === key(name));
  page(history[0].name, [
    rangeFilter(),
    h('section', { class: 'card' },
      weighted && segmented('Kennzahl', METRICS, filters.metric, v => setFilter('metric', v)),
      points.length ? [
        h('p', { class: 'figure' }, h('strong', {}, `${fmt.one(points[points.length - 1].value)} ${unit}`),
          change !== null && delta(change, `${unit} im Zeitraum`, 'unverändert')),
        chart({ type: 'line', points, unit, label: history[0].name, width: chartWidth() }),
        h('p', { class: 'muted small' }, METRIC_TEXT[metric], series.some(p => p.light) && ' Bewusst leichtere Einheiten zählen bei der Veränderung nicht mit.')
      ] : h('p', { class: 'muted' }, 'In diesem Zeitraum nicht trainiert.')),
    best && h('div', { class: 'tiles two' },
      tile('Bester Satz', best.w ? `${fmt.kg(best.w)} kg × ${best.r}` : `${best.r} Wdh.`),
      tile('Erreicht am', fmt.date(best.date))),
    h('section', { class: 'card' }, h('h2', {}, 'Letzte Trainings'),
      h('ul', { class: 'weeks' }, history.slice(0, 10).map(x => h('li', {},
        h('span', {}, h('span', { class: 'muted small block' }, fmt.date(x.date)), setsText(x.sets),
          x.note && h('span', { class: 'muted small block' }, x.note))))))
  ], { back: '#/statistik', status: false });
};

// ---------- Plan ----------

const planView = () => page('Plan', [
  state.plan.days.map((d, i) => h('a', { class: 'card', href: `#/plan/${i}` },
    h('div', { class: 'card-head' }, h('h2', {}, d.name), icon('next')),
    h('p', { class: 'muted' }, d.exercises.map(e => e.name).join(', ') || 'Noch keine Übungen'))),
  h('button', {
    class: 'btn big', onclick: () => {
      const plan = structuredClone(state.plan);
      const taken = new Set(plan.days.map(d => key(d.name)));
      let n = plan.days.length;
      let name;
      do { name = `Tag ${String.fromCharCode(65 + (n % 26))}${n >= 26 ? n : ''}`; n++; } while (taken.has(key(name)));
      plan.days.push({ name, exercises: [] });
      savePlan(plan);
      go(`#/plan/${plan.days.length - 1}`);
    }
  }, icon('plus'), 'Trainingstag hinzufügen'),
  h('p', { class: 'muted' }, 'Steht "optional" im Namen eines Trainingstags, schlägt die App ihn nie als nächsten Tag vor.'),
  h('p', { class: 'muted' }, 'Du kannst den Plan auch im Google Sheet im Blatt "Plan" ändern. Die App übernimmt ihn beim nächsten Abgleich.')
]);

const dayView = index => {
  const day = state.plan.days[index];
  if (!day) return go('#/plan');
  const update = fn => {
    const plan = structuredClone(state.plan);
    fn(plan.days[index], plan);
    savePlan(plan);
    render();
  };
  const move = (i, by) => update(d => { d.exercises.splice(i + by, 0, ...d.exercises.splice(i, 1)); });
  page(day.name, [
    h('label', { for: 'day-name' }, 'Name des Trainingstags'),
    h('input', {
      type: 'text', id: 'day-name', value: day.name, autocomplete: 'off', onchange: ev => {
        const name = ev.target.value.trim();
        if (!name || state.plan.days.some((d, i) => i !== index && key(d.name) === key(name))) {
          toast(name ? 'Diesen Namen gibt es schon.' : 'Der Name darf nicht leer sein.');
          ev.target.value = day.name;
          return;
        }
        update(d => { d.name = name; });
      }
    }),
    h('ol', { class: 'plan-list' }, day.exercises.map((e, i) => h('li', { class: 'card' },
      h('button', { class: 'plan-ex', onclick: () => exerciseForm(index, i, update) },
        h('strong', {}, e.name),
        h('span', { class: 'muted' }, `${e.sets} × ${fmt.reps(e)}, Pause ${fmt.clock(e.rest)}`)),
      h('button', { class: 'icon-btn', 'aria-label': `${e.name} nach oben`, disabled: i === 0, onclick: () => move(i, -1) }, icon('up')),
      h('button', { class: 'icon-btn', 'aria-label': `${e.name} nach unten`, disabled: i === day.exercises.length - 1, onclick: () => move(i, 1) }, icon('down'))))),
    h('button', { class: 'btn big', onclick: () => exerciseForm(index, -1, update) }, icon('plus'), 'Übung hinzufügen'),
    h('button', {
      class: 'btn text danger', onclick: () => confirmSheet('Trainingstag löschen?', 'Bereits gespeicherte Trainings bleiben erhalten.', 'Löschen', () => {
        const plan = structuredClone(state.plan);
        plan.days.splice(index, 1);
        savePlan(plan);
        go('#/plan');
      })
    }, icon('trash'), 'Trainingstag löschen')
  ], { back: '#/plan' });
};

const exerciseForm = (dayIndex, i, update) => {
  const isNew = i < 0;
  const e = isNew
    ? { name: '', muscle: '', sets: 3, repMin: 8, repMax: 12, rest: 90, step: 2.5, hint: '' }
    : state.plan.days[dayIndex].exercises[i];
  sheet(isNew ? 'Übung hinzufügen' : 'Übung bearbeiten', close => {
    const fields = {};
    const field = (k, label, mode, list) => {
      fields[k] = h('input', {
        type: 'text', id: `f-${k}`, inputmode: mode, autocomplete: 'off', list,
        value: mode ? fmt.kg(e[k]).replace(/\s/g, '') : e[k]
      });
      return h('div', {}, h('label', { for: `f-${k}` }, label), fields[k]);
    };
    const muscles = [...new Set(state.plan.days.flatMap(d => d.exercises.map(x => x.muscle)).filter(Boolean))];
    return h('form', {
      onsubmit: ev => {
        ev.preventDefault();
        const n = k => parseNum(fields[k].value);
        const next = {
          name: fields.name.value.trim(), muscle: fields.muscle.value.trim(), hint: fields.hint.value.trim(),
          sets: Math.round(n('sets') || 0), repMin: Math.round(n('repMin') || 0), repMax: Math.round(n('repMax') || 0),
          rest: n('rest'), step: n('step')
        };
        if (!next.name) return toast('Bitte einen Namen eintragen.');
        if (next.sets < 1 || next.sets > 20) return toast('Sätze: bitte 1 bis 20.');
        if (next.repMin < 1 || next.repMax < next.repMin) return toast('Wiederholungen: "von" darf nicht größer als "bis" sein.');
        if (next.rest === null || next.step === null) return toast('Pause und Steigerung brauchen eine Zahl.');
        next.rest = Math.round(next.rest);
        close();
        update(d => { if (isNew) d.exercises.push(next); else d.exercises[i] = next; });
      }
    },
    field('name', 'Name'),
    !isNew && h('p', { class: 'muted small' }, 'Mit einem neuen Namen beginnt auch eine neue Statistik.'),
    field('muscle', 'Muskelgruppe', null, 'muscles'),
    h('datalist', { id: 'muscles' }, muscles.map(m => h('option', { value: m }))),
    h('div', { class: 'grid3' }, field('sets', 'Sätze', 'numeric'), field('repMin', 'Wdh. von', 'numeric'), field('repMax', 'Wdh. bis', 'numeric')),
    h('div', { class: 'grid2' }, field('rest', 'Pause in Sekunden', 'numeric'), field('step', 'Steigerung in kg', 'decimal')),
    field('hint', 'Hinweis'),
    h('button', { class: 'btn primary big' }, 'Speichern'),
    !isNew && h('button', {
      type: 'button', class: 'btn text danger', onclick: () => { close(); update(d => { d.exercises.splice(i, 1); }); }
    }, icon('trash'), 'Aus dem Plan entfernen'));
  });
};

// ---------- Einstellungen ----------

const encodeSetup = ({ url, token }) =>
  btoa(JSON.stringify([url, token])).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decodeSetup = text => JSON.parse(atob(text.replace(/-/g, '+').replace(/_/g, '/')));

const statusBlock = () => h('div', { id: 'status' },
  h('p', { class: 'sync-line' }, h('i', { class: syncClass() }), h('strong', {}, syncText())),
  syncStatus.error && h('p', { class: 'hint' }, syncStatus.error),
  state.lastSync && h('p', { class: 'muted' }, `Letzter Abgleich: ${new Date(state.lastSync).toLocaleString('de-AT', { dateStyle: 'medium', timeStyle: 'short' })}`));

const settingsView = () => {
  const url = h('input', { type: 'url', id: 'url', autocomplete: 'off', placeholder: 'https://script.google.com/…/exec', value: state.settings.url });
  const token = h('input', { type: 'text', id: 'token', autocomplete: 'off', spellcheck: 'false', value: state.settings.token });
  const submit = h('button', { class: 'btn primary big' }, isConnected() ? 'Verbindung ändern' : 'Verbinden');
  const connected = isConnected();
  const form = h('form', {
    onsubmit: async ev => {
      ev.preventDefault();
      submit.disabled = true;
      submit.textContent = 'Wird geprüft';
      try {
        await connect(url.value, token.value);
        toast(syncStatus.error || 'Verbunden');
      } catch (err) {
        toast(err.message);
        submit.disabled = false;
        submit.textContent = 'Verbinden';
        return;
      }
      if (location.hash === '#/einstellungen') settingsView();
    }
  },
  h('label', { for: 'url' }, 'Adresse der Web-App'), url,
  h('label', { for: 'token' }, 'Verbindungscode'), token, submit);

  page('Einstellungen', [
    h('section', { class: 'card' }, h('h2', {}, 'Google Sheet'), statusBlock(),
      connected && h('div', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => sync() }, 'Jetzt abgleichen'),
        h('button', { class: 'btn', onclick: showQr }, 'Handy verbinden')),
      connected ? h('details', {}, h('summary', {}, 'Zugangsdaten'), form) : form),
    h('section', { class: 'card' }, h('h2', {}, 'Wochenziel'),
      h('p', { class: 'muted' }, 'Trainings pro Woche'),
      segmented('Trainings pro Woche', [1, 2, 3, 4, 5].map(n => [n, String(n)]), state.settings.weeklyGoal, n => {
        state.settings.weeklyGoal = n;
        save();
        const y = window.scrollY;
        settingsView();
        window.scrollTo(0, y);
      })),
    h('section', { class: 'card' }, h('h2', {}, 'Pausentimer'),
      h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: state.settings.sound, onchange: ev => { state.settings.sound = ev.target.checked; save(); } }),
        'Ton am Ende der Pause'),
      h('p', { class: 'muted small' }, 'Die Vibration bleibt immer an. Der Bildschirm bleibt während des Trainings eingeschaltet.'))
  ], { back: '#/', status: false });
};

const showQr = () => sheet('Handy verbinden', () => {
  const qr = window.qrcode(0, 'M');
  qr.addData(`${location.origin}${location.pathname}#verbinden=${encodeSetup(state.settings)}`);
  qr.make();
  return [
    h('p', {}, 'Scanne den Code mit der Kamera deines Handys und öffne den Link in Chrome.'),
    h('img', { class: 'qr', src: qr.createDataURL(6, 24), alt: 'QR-Code mit den Zugangsdaten' }),
    h('p', { class: 'muted small' }, 'Der Code enthält deine Zugangsdaten. Zeige ihn niemandem und verschicke ihn nicht.')
  ];
});

const handleSetupLink = () => {
  const match = location.hash.match(/^#verbinden=([\w-]+)$/);
  if (!match) return false;
  history.replaceState(null, '', `${location.pathname}#/einstellungen`);
  let setup;
  try { setup = decodeSetup(match[1]); } catch { toast('Der Link ist unvollständig.'); return false; }
  // Rückfrage, damit ein fremder Link die Daten nicht unbemerkt in ein anderes Sheet leitet.
  setTimeout(() => sheet('Mit Google Sheet verbinden?', close => [
    h('p', {}, 'Dieses Gerät speichert deine Trainings dann im verknüpften Google Sheet. Bestätige nur, wenn du den Code selbst erzeugt hast.'),
    h('button', {
      class: 'btn primary big', onclick: async () => {
        close();
        try {
          await connect(String(setup[0]), String(setup[1]));
          toast(syncStatus.error || 'Verbunden');
        } catch (err) { toast(err.message); }
        render();
      }
    }, 'Verbinden')
  ]));
  return true;
};

// ---------- Navigation ----------

const render = () => {
  const [, name = '', param] = location.hash.split('/');
  if (name === 'training') {
    if (!state.active) { history.replaceState(null, '', '#/'); return homeView(); }
    app.className = 'in-workout';
    return workoutView(app, go);
  }
  if (name === 'verlauf') return param ? sessionView(decodeURIComponent(param)) : historyView();
  if (name === 'statistik') return param ? exerciseView(decodeURIComponent(param)) : statsView();
  if (name === 'fertig') return doneView(decodeURIComponent(param || ''));
  if (name === 'plan') return param ? dayView(Number(param)) : planView();
  if (name === 'einstellungen') return settingsView();
  return homeView();
};

window.addEventListener('hashchange', () => {
  handleSetupLink();
  document.querySelectorAll('dialog').forEach(d => d.close());
  window.scrollTo(0, 0);
  render();
});

onSync(() => {
  const dot = document.querySelector('.sync');
  if (dot) dot.replaceChildren(h('i', { class: syncClass() }), h('span', {}, syncText()));
  document.getElementById('status')?.replaceWith(statusBlock());
  const busy = document.querySelector('dialog') || document.activeElement?.matches('input, textarea, select');
  const name = location.hash.split('/')[1] || '';
  if (!syncStatus.running && !busy && !['training', 'einstellungen'].includes(name)) {
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }
});

window.addEventListener('online', () => sync());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
let lastWidth = innerWidth;
window.addEventListener('resize', () => {
  if (innerWidth !== lastWidth && location.hash.startsWith('#/statistik')) render();
  lastWidth = innerWidth;
});

history.scrollRestoration = 'manual';
handleSetupLink();
render();
sync();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

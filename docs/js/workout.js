// Ansicht während des Trainings: eine Übung pro Bildschirm, große Tasten im Daumenbereich.
import { h, icon, fmt, parseNum, toast, sheet, confirmSheet } from './dom.js';
import { state, save, addActiveExercise, buildSession, finishWorkout, discardWorkout, resetWorkout, swapOptions, swapExercise, toggleLight } from './store.js';
import { lastExercise, exerciseHistory, groupSets, key, newRecords, warmupSets, sessionSets, sessionVolume, bodyweightSeries } from './stats.js';

const WEIGHT_STEP = 5; // kg, dazu kommt die Steigerung der Übung als kleiner Schritt
const WARMUP_REST = 60; // Sekunden

let root;
let go;
let selected = null; // angetippter Satz, sonst der nächste offene
let noteOpen = false;
let wakeLock = null;
let audio = null;
let beeps = [];
let restDone = true;

const isOpen = () => Boolean(root && root.isConnected);
const exercise = () => state.active.exercises[state.active.current];
const openIndex = e => e.sets.findIndex(s => !s.done);
const activeIndex = e => (selected !== null && e.sets[selected] ? selected : openIndex(e));
const isDone = e => e.sets.length > 0 && e.sets.every(s => s.done);

// ---------- Bildschirm wach halten ----------

const keepAwake = async () => {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || !isOpen()) return;
  if (wakeLock && !wakeLock.released) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch { /* z. B. Energiesparmodus */ }
};
document.addEventListener('visibilitychange', keepAwake);

// ---------- Pausentimer ----------

const cancelBeeps = () => {
  beeps.forEach(o => { try { o.stop(); } catch { /* schon beendet */ } });
  beeps = [];
};
// Der Ton wird im Voraus eingeplant, damit er auch kommt, wenn der Browser Zeitgeber bremst.
const scheduleBeeps = seconds => {
  cancelBeeps();
  if (!state.settings.sound) return;
  try {
    audio = audio || new AudioContext();
    audio.resume();
    [0, 0.25, 0.5].forEach((offset, i) => {
      const at = audio.currentTime + seconds + offset;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = i === 2 ? 1175 : 880;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.5, at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
      osc.connect(gain).connect(audio.destination);
      osc.start(at);
      osc.stop(at + 0.2);
      beeps.push(osc);
    });
  } catch { /* ohne Ton weiter */ }
};
const startRest = seconds => {
  if (!seconds) return stopRest();
  state.active.restTotal = seconds;
  state.active.restEnd = Date.now() + seconds * 1000;
  restDone = false;
  scheduleBeeps(seconds);
};
const stopRest = () => {
  state.active.restEnd = null;
  restDone = true;
  cancelBeeps();
};
const extendRest = seconds => {
  const left = Math.max(0, (state.active.restEnd - Date.now()) / 1000) + seconds;
  state.active.restTotal = Math.max(state.active.restTotal, left);
  state.active.restEnd = Date.now() + left * 1000;
  restDone = false;
  scheduleBeeps(left);
};

const tick = () => {
  if (!isOpen() || !state.active) return;
  const clock = root.querySelector('[data-elapsed]');
  if (clock) clock.textContent = fmt.clock((Date.now() - state.active.startedAt) / 1000);
  const bar = root.querySelector('.rest');
  if (!bar || !state.active.restEnd) return;
  const left = (state.active.restEnd - Date.now()) / 1000;
  if (left <= 0 && !restDone) {
    restDone = true;
    if (left > -3) navigator.vibrate?.([250, 120, 250]);
  }
  bar.classList.toggle('over', left <= 0);
  bar.querySelector('.rest-time').textContent = left > 0 ? fmt.clock(Math.ceil(left)) : 'Weiter geht\'s';
  bar.querySelector('.rest-fill').style.transform = `scaleX(${Math.max(0, left / state.active.restTotal)})`;
};
setInterval(tick, 250);

// ---------- Aktionen ----------

const change = fn => {
  fn();
  save();
  draw();
};

const jump = i => change(() => {
  state.active.current = i;
  selected = null;
  noteOpen = false;
  window.scrollTo(0, 0);
});

const nextOpen = () => {
  const { exercises, current } = state.active;
  for (let n = 1; n < exercises.length; n++) {
    const i = (current + n) % exercises.length;
    if (!isDone(exercises[i])) return i;
  }
  return -1;
};

const completeSet = (e, i) => {
  const set = e.sets[i];
  if (set.w === null) {
    toast('Bitte zuerst das Gewicht eintragen, 0 steht für Körpergewicht.');
    root.querySelector('[data-field=w]')?.focus();
    return;
  }
  if (!set.r) {
    toast('Bitte die Wiederholungen eintragen.');
    root.querySelector('[data-field=r]')?.focus();
    return;
  }
  change(() => {
    const first = !set.done;
    set.done = true;
    selected = null;
    if (first) {
      state.active.lastDoneAt = Date.now();
      // Beim ersten Mal gibt es keine Vorgabe, dann gilt das eben benutzte Gewicht weiter.
      e.sets.forEach(s => { if (!s.done && s.w === null) s.w = set.w; });
      if (state.active.exercises.every(isDone)) stopRest();
      else startRest(e.rest);
    }
  });
};

const overview = () => sheet('Übungen', close => [
  h('ol', { class: 'pick-list' }, state.active.exercises.map((e, i) =>
    h('li', {}, h('button', {
      class: `pick ${isDone(e) ? 'done' : ''} ${i === state.active.current ? 'current' : ''}`,
      onclick: () => { close(); jump(i); }
    }, h('span', {}, e.name), h('span', { class: 'muted' }, `${e.sets.filter(s => s.done).length} von ${e.sets.length}`))))),
  h('button', { class: 'btn', onclick: () => { close(); addExercise(); } }, icon('plus'), 'Übung hinzufügen'),
  h('button', { class: 'btn text danger', onclick: () => { close(); confirmReset(); } }, icon('reset'), 'Tag zurücksetzen')
]);

const confirmReset = () => confirmSheet('Tag zurücksetzen?',
  'Alle heute abgehakten Sätze und Notizen werden gelöscht, das Training beginnt von vorne.', 'Zurücksetzen', () => {
    stopRest();
    resetWorkout();
    selected = null;
    noteOpen = false;
    draw();
    window.scrollTo(0, 0);
  });

const swap = () => {
  const e = exercise();
  const done = e.sets.filter(s => s.done).length;
  const choose = (name, close) => {
    close();
    stopRest();
    swapExercise(state.active.current, name);
    selected = null;
    noteOpen = false;
    draw();
    window.scrollTo(0, 0);
  };
  sheet('Übung tauschen', close => {
    const input = h('input', { type: 'text', id: 'swap-name', autocomplete: 'off', placeholder: 'Name der Übung' });
    return [
      h('p', { class: 'muted' }, done
        ? `${done === 1 ? 'Dein erledigter Satz bleibt' : `Deine ${done} erledigten Sätze bleiben`} bei ${e.name}. Die neue Übung übernimmt den Rest.`
        : `Ersatz für ${e.name}, nur für heute.`),
      h('ol', { class: 'pick-list' }, swapOptions(e).map(name => {
        const last = lastExercise(state.sessions, name);
        return h('li', {}, h('button', { class: 'pick', onclick: () => choose(name, close) },
          h('span', {}, name),
          h('span', { class: 'muted' }, key(name) === key(e.planned) ? 'laut Plan' : last ? `zuletzt ${fmt.kg(Math.max(...last.sets.map(s => s.w)))} kg` : '')));
      })),
      h('form', {
        onsubmit: ev => {
          ev.preventDefault();
          const name = input.value.trim();
          if (!name) return;
          if (state.active.exercises.some(x => key(x.name) === key(name))) return toast('Diese Übung steht heute schon im Training.');
          choose(name, close);
        }
      }, h('label', { for: 'swap-name' }, 'Andere Übung'), input, h('button', { class: 'btn' }, 'Übernehmen'))
    ];
  });
};

const setsText = sets => groupSets(sets).map(g => `${fmt.weight(g.w)} × ${g.reps.join('/')}`).join(', ');

const showHistory = e => sheet(e.name, () => h('ul', { class: 'weeks' },
  exerciseHistory(state.sessions, e.name).slice(0, 8).map(x => h('li', {},
    h('span', {}, h('span', { class: 'muted small block' }, fmt.date(x.date)), setsText(x.sets),
      x.note && h('span', { class: 'muted small block' }, x.note))))));

/** Vergleich eines erledigten Satzes mit demselben Satz vom letzten Mal. */
const compare = (now, before) => {
  const kg = Math.round((now.w - before.w) * 100) / 100;
  const diff = kg || now.r - before.r;
  const unit = kg ? 'kg' : 'Wdh.';
  return h('span', { class: diff > 0 ? 'delta good' : 'delta muted' },
    diff ? `${diff > 0 ? '+' : '−'}${fmt.kg(Math.abs(diff))} ${unit}` : 'wie zuletzt');
};

/** Hinweis zur heutigen Vorgabe. */
const advice = e => {
  const started = e.sets.some(s => s.done);
  if (e.kind === 'up') return h('p', { class: 'hint good' }, `Letztes Mal alle Sätze geschafft. Heute ${fmt.kg(e.step)} kg mehr.`);
  if (e.kind === 'new') return h('p', { class: 'hint' }, 'Erstes Mal: Wähle ein Gewicht, bei dem am Satzende noch 1 bis 2 Wiederholungen möglich wären.');
  if (e.kind === 'comeback') return h('p', { class: 'hint' }, `Nach ${e.days} Tagen Pause steigst du heute leichter ein. Nächstes Mal geht es zurück zum alten Gewicht.`);
  if (e.kind === 'return') return h('p', { class: 'hint good' }, 'Nach der leichten Einheit geht es zurück zu deinem Arbeitsgewicht.');
  if (e.kind !== 'stall') return null;
  if (e.beforeLight) {
    return h('div', { class: 'hint' }, 'Heute leichter zur Erholung. Nächstes Mal geht es zurück zum alten Gewicht.',
      !started && h('button', { class: 'btn small', onclick: () => change(() => toggleLight(e)) }, 'Rückgängig'));
  }
  return !started && h('div', { class: 'hint' },
    `Seit ${e.count} Trainings kein Fortschritt. Trainiere heute leichter oder tausche die Übung.`,
    h('button', { class: 'btn small', onclick: () => change(() => toggleLight(e)) }, 'Heute leichter'));
};

const hasWarmup = e => e.repMax <= 10 || e.warmShow;
const warmup = e => {
  const sets = hasWarmup(e) && !e.sets.some(s => s.done) ? warmupSets(e.sets[0]?.w, e) : [];
  const done = e.warmDone || [];
  return h('div', { class: 'warmup', hidden: !sets.length },
    h('span', { class: 'muted small' }, 'Aufwärmen, zählt nicht in die Statistik'),
    h('div', { class: 'warm-sets' }, sets.map((s, i) => h('button', {
      class: `warm ${done.includes(i) ? 'done' : ''}`, 'aria-pressed': String(done.includes(i)),
      onclick: () => change(() => {
        if (done.includes(i)) {
          e.warmDone = done.filter(x => x !== i);
        } else {
          e.warmDone = [...done, i];
          startRest(WARMUP_REST);
        }
      })
    }, done.includes(i) && icon('check'), `${fmt.kg(s.w)} × ${s.r}`))));
};

const addExercise = () => sheet('Übung hinzufügen', close => {
  const input = h('input', { type: 'text', id: 'new-ex', list: 'known-ex', autocomplete: 'off', placeholder: 'z. B. Klimmzüge' });
  const names = new Set([
    ...state.plan.days.flatMap(d => d.exercises.map(e => e.name)),
    ...state.sessions.flatMap(s => s.exercises.map(e => e.name))
  ]);
  return h('form', {
    onsubmit: ev => {
      ev.preventDefault();
      const name = input.value.trim();
      if (!name) return;
      close();
      selected = null;
      addActiveExercise(name);
      draw();
    }
  },
  h('label', { for: 'new-ex' }, 'Name der Übung'), input,
  h('datalist', { id: 'known-ex' }, [...names].map(n => h('option', { value: n }))),
  h('p', { class: 'muted' }, 'Gilt nur für das heutige Training. Dauerhaft änderst du Übungen unter Plan.'),
  h('button', { class: 'btn primary' }, 'Hinzufügen'));
});

const finish = () => {
  const preview = buildSession(state.active);
  const done = sessionSets(preview);
  if (!done) {
    confirmSheet('Training verwerfen?', 'Du hast noch keinen Satz abgeschlossen. Es wird nichts gespeichert.', 'Verwerfen', leave(discardWorkout));
    return;
  }
  const total = state.active.exercises.reduce((n, e) => n + e.sets.length, 0);
  const lastWeight = bodyweightSeries(state.sessions).pop();
  const best = newRecords(preview, state.sessions);
  sheet('Training beenden', close => {
    const weight = h('input', {
      type: 'text', inputmode: 'decimal', id: 'bw', autocomplete: 'off',
      placeholder: lastWeight ? `zuletzt ${fmt.kg(lastWeight.value)}` : 'optional'
    });
    const note = h('textarea', { id: 'note', rows: 2, placeholder: 'optional' });
    return [
      done < total && h('p', { class: 'hint' }, `${fmt.count(total - done, 'Satz ist', 'Sätze sind')} noch offen. Gespeichert werden nur erledigte Sätze.`),
      h('div', { class: 'tiles' },
        tile('Dauer', `${preview.minutes} Min.`), tile('Sätze', fmt.int(done)), tile('Volumen', `${fmt.int(sessionVolume(preview))} kg`)),
      best.length > 0 && h('div', { class: 'hint good' }, h('strong', {}, 'Neue Bestleistung: '), best.map(b => b.name).join(', ')),
      h('label', { for: 'bw' }, 'Körpergewicht in kg'), weight,
      h('label', { for: 'note' }, 'Notiz zum Training'), note,
      h('button', {
        class: 'btn primary big', onclick: () => {
          const bodyweight = parseNum(weight.value);
          if (weight.value.trim() && !bodyweight) {
            toast('Das Körpergewicht ist keine gültige Zahl.');
            weight.focus();
            return;
          }
          close();
          leave(() => finishWorkout({ bodyweight, note: note.value.trim() }), '#/verlauf')();
          toast('Training gespeichert');
        }
      }, 'Speichern'),
      h('button', {
        class: 'btn text', onclick: () => {
          close();
          confirmSheet('Training verwerfen?', `${fmt.count(done, 'erledigter Satz geht', 'erledigte Sätze gehen')} verloren.`, 'Verwerfen', leave(discardWorkout));
        }
      }, 'Training verwerfen')
    ];
  });
};

const leave = (fn, target = '#/') => () => {
  cancelBeeps();
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  selected = null;
  noteOpen = false;
  fn();
  go(target);
};

export const tile = (label, value, sub) =>
  h('div', { class: 'tile' }, h('span', { class: 'tile-label' }, label), h('span', { class: 'tile-value' }, value), sub);

// ---------- Darstellung ----------

const setText = s => (s.w === null ? 'Gewicht offen' : `${fmt.weight(s.w)} × ${s.r || 0}`);
const setChanged = set => {
  root.querySelector('.set.active .set-val').textContent = setText(set);
  root.querySelector('.warmup')?.replaceWith(warmup(exercise()));
  save();
};

const weightSteps = e => (e.step > 0 && e.step !== WEIGHT_STEP ? [WEIGHT_STEP, e.step].sort((a, b) => b - a) : [WEIGHT_STEP]);

const stepper = (set, field, label, steps, mode) => {
  const input = h('input', {
    type: 'text', inputmode: mode, 'data-field': field, 'aria-label': label, autocomplete: 'off', placeholder: '?',
    value: set[field] === null ? '' : fmt.kg(set[field]),
    onfocus: ev => ev.target.select(),
    onkeydown: ev => { if (ev.key === 'Enter') ev.target.blur(); },
    oninput: ev => {
      const v = parseNum(ev.target.value);
      set[field] = v === null ? null : field === 'r' ? Math.round(v) : v;
      setChanged(set);
    },
    onblur: ev => { ev.target.value = set[field] === null ? '' : fmt.kg(set[field]); }
  });
  const button = delta => h('button', {
    class: 'step-btn', 'aria-label': `${label} ${delta > 0 ? 'plus' : 'minus'} ${fmt.kg(Math.abs(delta))}`,
    onclick: () => {
      set[field] = Math.max(0, Math.round(((set[field] || 0) + delta) * 100) / 100);
      input.value = fmt.kg(set[field]);
      setChanged(set);
    }
  }, steps.length > 1 ? `${delta > 0 ? '+' : '−'}${fmt.kg(Math.abs(delta))}` : icon(delta > 0 ? 'plus' : 'minus'));
  // Große Schritte außen, kleine innen neben der Zahl.
  return h('div', { class: `stepper ${steps.length > 1 ? 'two' : ''}` },
    h('span', { class: 'stepper-label' }, label),
    steps.map(v => button(-v)), input, [...steps].reverse().map(v => button(v)));
};

const draw = () => {
  const a = state.active;
  if (!a) return;
  const e = exercise();
  const at = activeIndex(e);
  const last = lastExercise(state.sessions, e.name);
  const allDone = a.exercises.every(isDone);
  const next = nextOpen();

  const goal = [
    `${e.sets.length} × ${fmt.reps(e)} Wdh.`,
    e.rest ? `${fmt.clock(e.rest)} Pause` : null
  ].filter(Boolean).join(', ');

  const rows = h('ol', { class: 'sets' }, e.sets.map((s, i) =>
    h('li', {}, h('button', {
      class: `set ${s.done ? 'done' : ''} ${i === at ? 'active' : ''}`,
      'aria-current': i === at ? 'true' : null,
      onclick: () => { selected = i; draw(); }
    },
    h('span', { class: 'set-no' }, s.done ? icon('check') : `${i + 1}`),
    h('span', { class: 'set-val' }, setText(s)),
    last?.sets[i] && (s.done ? compare(s, last.sets[i])
      : h('span', { class: 'muted' }, `zuletzt ${fmt.kg(last.sets[i].w)} × ${last.sets[i].r}`))))));

  const panel = at >= 0
    ? h('div', { class: 'panel' },
      h('div', { class: 'panel-title' }, `Satz ${at + 1} von ${e.sets.length}`),
      stepper(e.sets[at], 'w', 'Gewicht (kg)', weightSteps(e), 'decimal'),
      stepper(e.sets[at], 'r', 'Wiederholungen', [1], 'numeric'),
      e.sets[at].done
        ? h('div', { class: 'btn-row' },
          h('button', { class: 'btn', onclick: () => change(() => { e.sets[at].done = false; }) }, 'Wieder öffnen'),
          h('button', { class: 'btn primary', onclick: () => completeSet(e, at) }, 'Übernehmen'))
        : h('button', { class: 'btn primary big', onclick: () => completeSet(e, at) }, icon('check'), 'Satz geschafft'))
    : h('div', { class: 'panel' },
      allDone
        ? h('button', { class: 'btn primary big', onclick: finish }, 'Training beenden')
        : h('button', { class: 'btn primary big', onclick: () => jump(next) }, `Weiter: ${a.exercises[next].name}`, icon('next')));

  const noteField = h('textarea', {
    rows: 2, 'aria-label': 'Notiz zur Übung', placeholder: 'z. B. Sitzhöhe 4, enger Griff', value: e.note,
    oninput: ev => { e.note = ev.target.value; save(); }
  });

  root.replaceChildren(
    h('header', { class: 'bar' },
      h('button', { class: 'icon-btn', 'aria-label': 'Zur Startseite', onclick: () => go('#/') }, icon('back')),
      h('div', { class: 'bar-title' }, h('strong', {}, a.day), h('span', { class: 'muted', 'data-elapsed': true })),
      h('button', { class: 'btn small', onclick: finish }, 'Beenden')),
    h('div', { class: 'progress', 'aria-hidden': 'true' }, a.exercises.map((x, i) =>
      h('span', { class: i === a.current ? 'current' : '' },
        h('i', { style: `transform:scaleX(${x.sets.length ? x.sets.filter(s => s.done).length / x.sets.length : 0})` })))),
    h('main', { class: 'workout' },
      h('div', { class: 'ex-nav' },
        h('button', { class: 'icon-btn', 'aria-label': 'Vorige Übung', disabled: a.current === 0, onclick: () => jump(a.current - 1) }, icon('back')),
        h('button', { class: 'btn small', onclick: overview }, icon('list'), `Übung ${a.current + 1} von ${a.exercises.length}`),
        h('button', { class: 'icon-btn', 'aria-label': 'Nächste Übung', disabled: a.current === a.exercises.length - 1, onclick: () => jump(a.current + 1) }, icon('next'))),
      h('div', { class: 'ex-title' }, h('h1', {}, e.name),
        !isDone(e) && h('button', { class: 'btn small', onclick: swap }, icon('swap'), 'Tauschen')),
      e.planned && h('p', { class: 'muted' }, `Ersatz für ${e.planned}`),
      h('p', { class: 'goal' }, goal),
      last && h('button', { class: 'last-time', onclick: () => showHistory(e) },
        h('span', {}, h('span', { class: 'muted small block' }, `Letztes Mal am ${fmt.date(last.date)}`),
          h('strong', {}, setsText(last.sets))),
        icon('history')),
      // Der Aufwärmhinweis aus dem Plan ist überflüssig, sobald die App die Sätze selbst berechnet.
      e.hint && !(/aufwärms/i.test(e.hint) && e.sets[0]?.w > 0) && h('p', { class: 'muted' }, e.hint),
      last?.note && h('p', { class: 'muted' }, `Letzte Notiz: ${last.note}`),
      advice(e),
      warmup(e),
      rows,
      h('div', { class: 'row-actions' },
        h('button', {
          class: 'btn text', onclick: () => change(() => {
            const p = e.sets[e.sets.length - 1];
            e.sets.push({ w: p ? p.w : null, r: p ? p.r : e.repMin, done: false });
            selected = null;
          })
        }, icon('plus'), 'Satz'),
        e.sets.length > 1 && !e.sets[e.sets.length - 1].done && h('button', {
          class: 'btn text', onclick: () => change(() => { e.sets.pop(); selected = null; })
        }, icon('minus'), 'Satz'),
        !noteOpen && !e.note && h('button', {
          class: 'btn text', onclick: () => { noteOpen = true; draw(); root.querySelector('textarea').focus(); }
        }, 'Notiz'),
        !hasWarmup(e) && !e.sets.some(s => s.done) && h('button', {
          class: 'btn text', onclick: () => {
            if (!(e.sets[0]?.w > 0)) return toast('Bitte zuerst das Arbeitsgewicht eintragen.');
            change(() => { e.warmShow = true; });
          }
        }, 'Aufwärmen')),
      (noteOpen || e.note) && noteField),
    h('div', { class: 'dock' },
      a.restEnd && h('div', { class: 'rest' },
        h('div', { class: 'rest-fill' }),
        h('span', { class: 'rest-time', role: 'timer' }),
        h('button', { class: 'btn small', onclick: () => change(() => extendRest(30)) }, '+30 Sek.'),
        h('button', { class: 'btn small', onclick: () => change(stopRest) }, 'Weiter')),
      panel));
  const current = root.querySelector('.set.active');
  if (current) {
    // Der aktive Satz darf auf kleinen Bildschirmen nicht hinter dem Eingabefeld verschwinden.
    current.style.scrollMarginBottom = `${root.querySelector('.dock').offsetHeight + 8}px`;
    current.scrollIntoView({ block: 'nearest' });
  }
  tick();
};

export const workoutView = (container, navigate) => {
  root = container;
  go = navigate;
  selected = null;
  noteOpen = false;
  restDone = !state.active.restEnd || state.active.restEnd < Date.now();
  draw();
  keepAwake();
};

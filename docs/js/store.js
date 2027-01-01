// Zustand, Speicherung am Gerät und Abgleich mit dem Google Sheet.
import { defaultPlan } from './default-plan.js';
import { alternatives, catalogEntry } from './alternatives.js';
import { dateStr, dateTimeStr, key, lighterSets, recommend } from './stats.js';

const STORAGE_KEY = 'fitnessapp.v1';

const fresh = () => ({
  plan: structuredClone(defaultPlan),
  planDirty: false,
  planRev: 0,
  sessions: [],
  deleted: [],
  active: null,
  pausedWeeks: [],
  settings: { url: '', token: '', sound: true, weeklyGoal: 2 },
  lastSync: null
});

const load = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!raw) return fresh();
    const base = fresh();
    const merged = { ...base, ...raw, settings: { ...base.settings, ...raw.settings } };
    // Ohne Sheet und ohne eigene Änderungen gilt immer der aktuelle Startplan der App.
    if (!merged.settings.url && !merged.planRev && !merged.planDirty) merged.plan = base.plan;
    return merged;
  } catch {
    return fresh();
  }
};

export const state = load();
export const syncStatus = { running: false, error: '' };

const listeners = new Set();
export const onSync = fn => listeners.add(fn);
const emit = () => listeners.forEach(fn => fn());

export const save = () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
};

const newId = () => `${dateStr(new Date())}-${Math.random().toString(36).slice(2, 8)}`;

// ---------- Training ----------

const activeExercise = planEx => {
  const { sets, ...advice } = recommend(planEx, state.sessions, dateStr(new Date()));
  return { ...planEx, note: '', ...advice, sets: sets.map(s => ({ ...s, done: false })) };
};

/** Leichtere Einheit bei Stillstand ein- oder ausschalten, solange noch kein Satz erledigt ist. */
export const toggleLight = e => {
  if (e.beforeLight) {
    e.sets = e.beforeLight;
    e.beforeLight = null;
  } else {
    e.beforeLight = e.sets;
    e.sets = lighterSets(e.sets, e).map(s => ({ ...s, done: false }));
  }
};

export const startWorkout = dayIndex => {
  const day = state.plan.days[dayIndex];
  state.active = {
    id: newId(),
    day: day.name,
    startedAt: Date.now(),
    lastDoneAt: null,
    current: 0,
    restEnd: null,
    restTotal: 0,
    exercises: day.exercises.map(activeExercise)
  };
  save();
};

/** Setzt das laufende Training auf den Anfang zurück, als wäre der Tag gerade erst gestartet worden. */
export const resetWorkout = () => {
  const index = state.plan.days.findIndex(d => d.name === state.active.day);
  if (index >= 0 && state.plan.days[index].exercises.length) return startWorkout(index);
  // Der Tag wurde inzwischen aus dem Plan entfernt: Übungen behalten, Häkchen und Notizen löschen.
  const a = state.active;
  a.exercises.forEach(e => { e.note = ''; e.sets.forEach(s => { s.done = false; }); });
  Object.assign(a, { startedAt: Date.now(), lastDoneAt: null, current: 0, restEnd: null });
  save();
};

const plannedExercise = name => state.plan.days.flatMap(d => d.exercises).find(e => key(e.name) === key(name));

/** Alternativen zur Übung, ohne die, die heute ohnehin im Training stehen. */
export const swapOptions = e => {
  const own = state.sessions.flatMap(s => s.exercises);
  const today = new Set(state.active.exercises.map(x => key(x.name)));
  const back = e.planned && !today.has(key(e.planned)) ? [e.planned] : [];
  const rest = alternatives(e.name, e.muscle, own).filter(n => !today.has(key(n)) && key(n) !== key(e.planned));
  return [...back, ...rest];
};

/**
 * Tauscht die Übung nur für heute. Bereits erledigte Sätze bleiben bei der
 * alten Übung, die neue übernimmt dann die restlichen Sätze.
 */
export const swapExercise = (index, name) => {
  const old = state.active.exercises[index];
  const done = old.sets.filter(s => s.done);
  const base = plannedExercise(name) || {
    name, muscle: old.muscle, step: 2.5, hint: '', ...catalogEntry(name),
    repMin: old.repMin, repMax: old.repMax, rest: old.rest
  };
  const next = {
    ...activeExercise({ ...base, sets: Math.max(1, old.sets.length - done.length) }),
    planned: old.planned || old.name
  };
  if (done.length) {
    old.sets = done;
    state.active.exercises.splice(index + 1, 0, next);
    state.active.current = index + 1;
  } else {
    state.active.exercises[index] = next;
  }
  save();
};

export const addActiveExercise = name => {
  state.active.exercises.push(activeExercise(plannedExercise(name) || {
    name, muscle: '', step: 2.5, hint: '', ...catalogEntry(name), sets: 3, repMin: 8, repMax: 12, rest: 90
  }));
  state.active.current = state.active.exercises.length - 1;
  save();
};

/** Macht aus dem laufenden Training eine speicherbare Einheit, nur erledigte Sätze zählen. */
export const buildSession = (active, { bodyweight = null, note = '' } = {}) => {
  const start = new Date(active.startedAt);
  const end = new Date(active.lastDoneAt || active.startedAt);
  return {
    id: active.id,
    date: dateStr(start),
    day: active.day,
    start: dateTimeStr(start),
    end: dateTimeStr(end),
    minutes: Math.max(1, Math.round((end - start) / 60000)),
    bodyweight,
    note,
    exercises: active.exercises
      .map(e => ({
        name: e.name,
        muscle: e.muscle,
        note: e.note.trim(),
        sets: e.sets.filter(s => s.done).map(({ w, r }) => ({ w, r }))
      }))
      .filter(e => e.sets.length || e.note)
  };
};

export const finishWorkout = extra => {
  const session = { ...buildSession(state.active, extra), dirty: true, rev: 1 };
  state.sessions.push(session);
  state.active = null;
  save();
  sync();
  return session;
};

export const discardWorkout = () => {
  state.active = null;
  save();
};

export const touchSession = session => {
  session.dirty = true;
  session.rev = (session.rev || 0) + 1;
  save();
};

export const togglePausedWeek = monday => {
  state.pausedWeeks = state.pausedWeeks.includes(monday)
    ? state.pausedWeeks.filter(w => w !== monday) : [...state.pausedWeeks, monday];
  save();
};

export const deleteSession = id => {
  state.sessions = state.sessions.filter(s => s.id !== id);
  state.deleted.push(id);
  save();
  sync();
};

export const savePlan = plan => {
  state.plan = plan;
  state.planDirty = true;
  state.planRev += 1;
  save();
  sync();
};

// ---------- Abgleich ----------

export const isConnected = () => Boolean(state.settings.url && state.settings.token);
export const pendingCount = () =>
  state.sessions.filter(s => s.dirty).length + state.deleted.length + (state.planDirty ? 1 : 0);

const MESSAGES = {
  token: 'Der Verbindungscode stimmt nicht.',
  setup: 'Im Script wurde die Funktion "einrichten" noch nicht ausgeführt.',
  busy: 'Das Sheet ist gerade beschäftigt. Bitte gleich noch einmal versuchen.'
};

const call = async (settings, payload) => {
  let res;
  try {
    // Ohne eigenen Content-Type bleibt es eine einfache Anfrage ohne CORS-Vorabprüfung.
    res = await fetch(settings.url, {
      method: 'POST',
      body: JSON.stringify({ ...payload, token: settings.token }),
      signal: AbortSignal.timeout(45000)
    });
  } catch {
    throw new Error(navigator.onLine
      ? 'Keine Antwort vom Sheet. Prüfe die Adresse und ob der Zugriff auf "Jeder" steht.'
      : 'Gerade keine Internetverbindung.');
  }
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error('Unerwartete Antwort. Prüfe, ob der Zugriff der Web-App auf "Jeder" steht.');
  }
  if (!data.ok) throw new Error(MESSAGES[data.error] || `Fehler im Script: ${data.error}`);
  return data;
};

const wire = ({ dirty, rev, ...session }) => session;

let inFlight = null;
let again = false;

export const sync = () => {
  if (!isConnected()) return Promise.resolve(false);
  if (inFlight) {
    again = true;
    return inFlight;
  }
  inFlight = run().finally(() => {
    inFlight = null;
    if (again) {
      again = false;
      sync();
    }
  });
  return inFlight;
};

const run = async () => {
  syncStatus.running = true;
  emit();
  const sent = new Map(state.sessions.filter(s => s.dirty).map(s => [s.id, s.rev]));
  const sentDeleted = new Set(state.deleted);
  const sentPlanRev = state.planDirty ? state.planRev : null;
  const url = state.settings.url;
  try {
    let data = await call(state.settings, {
      action: 'sync',
      sessions: state.sessions.filter(s => s.dirty).map(wire),
      deleted: [...sentDeleted],
      plan: sentPlanRev === null ? null : state.plan
    });
    if (url !== state.settings.url) return false;
    // Was während der Übertragung geändert wurde, bleibt lokal und geht beim nächsten Mal mit.
    const keep = state.sessions.filter(s => s.dirty && sent.get(s.id) !== s.rev);
    const keepIds = new Set(keep.map(s => s.id));
    state.deleted = state.deleted.filter(id => !sentDeleted.has(id));
    const gone = new Set(state.deleted);
    state.sessions = [...data.sessions.filter(s => !keepIds.has(s.id) && !gone.has(s.id)), ...keep];
    if (state.planDirty && state.planRev === sentPlanRev) state.planDirty = false;
    if (!state.planDirty) {
      if (data.plan.days.length) {
        state.plan = data.plan;
      } else {
        state.planDirty = true;
        again = true;
      }
    }
    state.lastSync = Date.now();
    syncStatus.error = '';
    save();
    return true;
  } catch (err) {
    syncStatus.error = err.message;
    return false;
  } finally {
    syncStatus.running = false;
    emit();
  }
};

/** Prüft die Zugangsdaten zuerst und übernimmt sie nur bei Erfolg. */
export const connect = async (url, token) => {
  const next = { url: url.trim(), token: token.trim() };
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(next.url)) {
    throw new Error('Die Adresse muss mit https://script.google.com beginnen und mit /exec enden.');
  }
  await call(next, { action: 'ping' });
  if (next.url !== state.settings.url) {
    // Anderes Sheet: alles am Gerät gilt als noch nicht übertragen.
    state.sessions.forEach(s => { s.dirty = true; s.rev = (s.rev || 0) + 1; });
  }
  Object.assign(state.settings, next);
  save();
  return sync();
};

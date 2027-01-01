// Reine Rechenfunktionen ohne DOM und ohne Speicherzugriff.

export const key = name => String(name || '').trim().toLowerCase();

const pad = n => String(n).padStart(2, '0');
export const dateStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dateTimeStr = d => `${dateStr(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const parseDate = s => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
export const mondayOf = s => {
  const d = parseDate(s);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dateStr(d);
};
export const addDays = (s, n) => {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return dateStr(d);
};

/** Geschätzte Maximalkraft nach Epley. */
export const e1rm = (w, r) => (w > 0 && r > 0 ? (r === 1 ? w : w * (1 + r / 30)) : 0);
export const volume = sets => sets.reduce((sum, s) => sum + (s.w || 0) * (s.r || 0), 0);
export const sessionVolume = s => s.exercises.reduce((sum, e) => sum + volume(e.sets), 0);
export const sessionSets = s => s.exercises.reduce((sum, e) => sum + e.sets.length, 0);

export const sortSessions = list =>
  [...list].sort((a, b) => (a.start || a.date).localeCompare(b.start || b.date));

/** Zeitraum in Tagen, 0 bedeutet alles. */
export const filterRange = (sessions, days, today) =>
  days ? sessions.filter(s => s.date > addDays(today, -days)) : sessions;

/** Frühere Trainings einer Übung, neuestes zuerst. */
export const exerciseHistory = (sessions, name) => {
  const k = key(name);
  return sortSessions(sessions).reverse().flatMap(s => {
    const e = s.exercises.find(x => key(x.name) === k && x.sets.length);
    return e ? [{ ...e, date: s.date }] : [];
  });
};
export const lastExercise = (sessions, name) => exerciseHistory(sessions, name)[0] ?? null;

/** Fasst aufeinanderfolgende Sätze mit gleichem Gewicht zusammen. */
export const groupSets = sets => {
  const out = [];
  for (const { w, r } of sets) {
    const prev = out[out.length - 1];
    if (prev && prev.w === w) prev.reps.push(r);
    else out.push({ w, reps: [r] });
  }
  return out;
};

/**
 * Doppelte Progression: Wurden beim letzten Mal alle geplanten Sätze mit der
 * oberen Wiederholungszahl geschafft, steigt das Gewicht und die
 * Wiederholungen beginnen wieder unten.
 */
export const suggest = (planEx, last) => {
  const n = Math.max(1, planEx.sets);
  if (!last) {
    return { kind: 'new', sets: Array.from({ length: n }, () => ({ w: null, r: planEx.repMin })) };
  }
  const topped = last.sets.length >= n && last.sets.every(s => s.r >= planEx.repMax);
  const up = topped && planEx.step > 0;
  const sets = Array.from({ length: n }, (_, i) => {
    const p = last.sets[Math.min(i, last.sets.length - 1)];
    return up
      ? { w: Math.round((p.w + planEx.step) * 100) / 100, r: planEx.repMin }
      : { w: p.w, r: p.r };
  });
  return { kind: up ? 'up' : 'hold', sets };
};

/**
 * Aufwärmsätze aus dem Arbeitsgewicht, gerundet auf die Steigerung der Übung.
 * Schwere Übungen (bis 8 Wiederholungen) bekommen drei Stufen, alle anderen zwei.
 */
export const warmupSets = (weight, { repMax, step }) => {
  if (!(weight > 0)) return [];
  const unit = step > 0 ? step : 2.5;
  const out = [];
  for (const [share, r] of repMax <= 8 ? [[0.5, 8], [0.7, 5], [0.85, 3]] : [[0.5, 8], [0.7, 5]]) {
    const w = Math.round(Math.round((weight * share) / unit) * unit * 100) / 100;
    if (w > (out.length ? out[out.length - 1].w : 0) && w < weight) out.push({ w, r });
  }
  return out;
};

/** Tage mit "optional" im Namen werden angeboten, aber nie als nächster Pflichttag vorgeschlagen. */
export const isOptional = name => /optional/i.test(name || '');

export const nextDayIndex = (plan, sessions) => {
  const all = plan.days.map((_, i) => i);
  const required = all.filter(i => !isOptional(plan.days[i].name));
  const cycle = required.length ? required : all;
  for (const s of sortSessions(sessions).reverse()) {
    const at = cycle.findIndex(i => key(plan.days[i].name) === key(s.day));
    if (at >= 0) return cycle[(at + 1) % cycle.length];
  }
  return cycle[0] ?? 0;
};

export const exerciseNames = sessions => {
  const seen = new Map();
  for (const s of sortSessions(sessions).reverse()) {
    for (const e of s.exercises) if (!seen.has(key(e.name))) seen.set(key(e.name), e.name);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'de'));
};

/** Verlauf einer Übung, ein Punkt pro Training. */
export const exerciseSeries = (sessions, name) => {
  const k = key(name);
  return sortSessions(sessions).flatMap(s => {
    const sets = s.exercises.filter(e => key(e.name) === k).flatMap(e => e.sets);
    if (!sets.length) return [];
    return [{
      date: s.date,
      e1rm: Math.max(...sets.map(x => e1rm(x.w, x.r))),
      weight: Math.max(...sets.map(x => x.w)),
      volume: volume(sets),
      reps: Math.max(...sets.map(x => x.r)),
      sets
    }];
  });
};

export const BREAK_DAYS = 14;
export const STALL_SESSIONS = 3;
const LIGHT_SHARE = 0.9;
const LIGHT_LIMIT = 0.94; // wegen Rundung etwas über 0,9

/** Längste Trainingspause in Tagen zwischen zwei Daten, egal welche Übungen trainiert wurden. */
export const longestBreak = (sessions, from, to) => {
  const dates = [from, ...sessions.map(s => s.date).filter(d => d > from && d < to).sort(), to];
  let max = 0;
  for (let i = 1; i < dates.length; i++) {
    max = Math.max(max, Math.round((parseDate(dates[i]) - parseDate(dates[i - 1])) / 864e5));
  }
  return max;
};

/** Etwa 10 % weniger Gewicht. Wäre der kleinste Schritt zu groß, sinken stattdessen die Wiederholungen. */
export const lighterSets = (sets, { step, repMin }) => {
  const unit = step > 0 ? step : 2.5;
  return sets.map(({ w, r }) => {
    let light = Math.round(Math.round((w * LIGHT_SHARE) / unit) * unit * 100) / 100;
    if (light >= w && unit / w <= 0.2) light = Math.round((w - unit) * 100) / 100;
    return light > 0 && light < w ? { w: light, r } : { w, r: Math.max(1, Math.min(repMin, r - 2)) };
  });
};

/**
 * Verlauf einer Übung mit der Markierung "light" für bewusst leichtere Einheiten.
 * Zwei leichtere Einheiten in Folge gelten als neues, niedrigeres Arbeitsgewicht.
 */
export const markedSeries = (sessions, name) => {
  let ref = null;
  return exerciseSeries(sessions, name).map(p => {
    const light = Boolean(ref) && !ref.skipped && p.weight > 0 && p.weight <= LIGHT_LIMIT * ref.weight;
    const out = { ...p, light, ref: light ? ref : p };
    ref = light ? { ...ref, skipped: true } : p;
    return out;
  });
};

/** Wie viele Trainings in Folge ohne Verbesserung. Pausen und leichte Einheiten setzen den Zähler zurück. */
const stalledFor = (sessions, series) => {
  const best = { e1rm: 0, volume: 0, reps: 0 };
  let count = 0;
  series.forEach((p, i) => {
    const better = p.e1rm > best.e1rm + 0.01 || p.volume > best.volume + 0.01 || (!p.weight && p.reps > best.reps);
    const paused = i > 0 && longestBreak(sessions, series[i - 1].date, p.date) >= BREAK_DAYS;
    for (const k of Object.keys(best)) best[k] = Math.max(best[k], p[k]);
    count = better || p.light || paused ? 0 : count + 1;
  });
  return count;
};

/**
 * Kurzfassung für die Übersicht. Leichte Einheiten zählen nicht mit, sonst sähe
 * Erholung wie ein Rückschritt aus. Ohne Zusatzgewicht zählen die Wiederholungen.
 */
export const exerciseTrend = (sessions, name, from = '') => {
  const all = markedSeries(sessions, name);
  const series = all.filter(p => p.date > from && !p.light);
  if (!series.length) return null;
  const metric = series[series.length - 1].e1rm > 0 ? 'e1rm' : 'reps';
  const points = series.filter(p => p[metric] > 0).map(p => ({ date: p.date, value: p[metric] }));
  const last = points[points.length - 1].value;
  return {
    name, metric, points, last,
    delta: points.length > 1 ? Math.round((last - points[0].value) * 10) / 10 : null,
    stalled: stalledFor(sessions, all) >= STALL_SESSIONS
  };
};

/** Vergleich zweier Einheiten derselben Übung: zuerst das höchste Gewicht, dann alle Wiederholungen. */
export const compareSets = (now, before) => {
  const top = sets => Math.max(...sets.map(s => s.w));
  const reps = sets => sets.reduce((n, s) => n + s.r, 0);
  const kg = Math.round((top(now) - top(before)) * 100) / 100;
  return kg ? { diff: kg, unit: 'kg' } : { diff: reps(now) - reps(before), unit: 'Wdh.' };
};

/** Alle Einheiten vor der angegebenen. */
export const sessionsBefore = (sessions, session) => {
  const sorted = sortSessions(sessions);
  return sorted.slice(0, sorted.findIndex(s => s.id === session.id));
};

/**
 * Vorgabe für heute. kind: new, up, hold, stall (Stillstand), comeback (nach
 * einer Trainingspause leichter), return (nach leichter Einheit zurück).
 */
export const recommend = (planEx, sessions, today) => {
  const series = markedSeries(sessions, planEx.name);
  const last = series[series.length - 1];
  if (!last) return suggest(planEx, null);
  const normal = suggest(planEx, last);
  const pause = longestBreak(sessions, last.date, today);
  if (pause >= BREAK_DAYS) {
    const before = { ...planEx, step: 0 };
    return { kind: 'comeback', days: pause, sets: lighterSets(suggest(before, last.ref).sets, planEx) };
  }
  if (last.light && last.sets.every(s => s.r >= planEx.repMin)) {
    return { ...suggest(planEx, last.ref), kind: 'return' };
  }
  const count = stalledFor(sessions, series);
  return normal.kind === 'hold' && count >= STALL_SESSIONS ? { ...normal, kind: 'stall', count } : normal;
};

export const records = sessions =>
  exerciseNames(sessions).map(name => {
    const series = exerciseSeries(sessions, name);
    const best = series.reduce((a, b) => (b.e1rm > a.e1rm || (b.e1rm === a.e1rm && b.reps > a.reps) ? b : a));
    const set = best.sets.reduce((a, b) =>
      (e1rm(b.w, b.r) > e1rm(a.w, a.r) || (e1rm(b.w, b.r) === e1rm(a.w, a.r) && b.r > a.r) ? b : a));
    return { name, w: set.w, r: set.r, e1rm: best.e1rm, date: best.date };
  });

/** Übungen, bei denen die Einheit den bisherigen Bestwert übertrifft. */
export const newRecords = (session, earlier) =>
  session.exercises.flatMap(e => {
    const past = exerciseSeries(earlier, e.name);
    if (!past.length || !e.sets.length) return [];
    const before = Math.max(...past.map(p => p.e1rm));
    const now = Math.max(...e.sets.map(s => e1rm(s.w, s.r)));
    return now > before + 0.01 ? [{ name: e.name, before, now }] : [];
  });

/** Anzahl Kalenderwochen, über die gemittelt wird. */
export const weekSpan = (sessions, today) => {
  if (!sessions.length) return 0;
  const first = mondayOf(sortSessions(sessions)[0].date);
  const diff = parseDate(mondayOf(today)) - parseDate(first);
  return Math.max(1, Math.round(diff / 6048e5) + 1);
};

/** Lückenlose Wochenreihe, auch Wochen ohne Training erscheinen mit 0. */
export const weekly = (sessions, today) => {
  const n = weekSpan(sessions, today);
  if (!n) return [];
  const first = mondayOf(sortSessions(sessions)[0].date);
  const weeks = Array.from({ length: n }, (_, i) => ({ date: addDays(first, i * 7), volume: 0, trainings: 0 }));
  const byDate = new Map(weeks.map(w => [w.date, w]));
  for (const s of sessions) {
    const w = byDate.get(mondayOf(s.date));
    if (!w) continue;
    w.volume += sessionVolume(s);
    w.trainings += 1;
  }
  return weeks;
};

/** Trainingstage in der Woche, die am angegebenen Montag beginnt. */
export const trainingsInWeek = (sessions, monday) =>
  new Set(sessions.filter(s => s.exercises.some(e => e.sets.length) && mondayOf(s.date) === monday).map(s => s.date)).size;

/**
 * Wochen in Folge mit erreichtem Ziel. Die laufende Woche zählt erst, wenn sie
 * geschafft ist, unterbricht aber nicht. Pausenwochen werden übersprungen.
 */
export const weekStreak = (sessions, goal, paused, today) => {
  if (!sessions.length) return 0;
  const first = mondayOf(sortSessions(sessions)[0].date);
  const current = mondayOf(today);
  let streak = 0;
  for (let week = current; week >= first; week = addDays(week, -7)) {
    if (trainingsInWeek(sessions, week) >= goal) streak += 1;
    else if (week !== current && !paused.includes(week)) break;
  }
  return streak;
};

export const muscleSetsPerWeek = (sessions, today) => {
  const n = weekSpan(sessions, today);
  const total = new Map();
  for (const s of sessions) {
    for (const e of s.exercises) {
      const m = e.muscle || 'Ohne Zuordnung';
      total.set(m, (total.get(m) || 0) + e.sets.length);
    }
  }
  return [...total].map(([muscle, sets]) => ({ muscle, value: sets / n })).sort((a, b) => b.value - a.value);
};

export const bodyweightSeries = sessions =>
  sortSessions(sessions).filter(s => s.bodyweight > 0).map(s => ({ date: s.date, value: s.bodyweight }));

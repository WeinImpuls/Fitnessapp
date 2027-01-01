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

export const lastExercise = (sessions, name) => {
  const k = key(name);
  for (const s of sortSessions(sessions).reverse()) {
    const e = s.exercises.find(x => key(x.name) === k && x.sets.length);
    if (e) return { ...e, date: s.date };
  }
  return null;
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

export const nextDayIndex = (plan, sessions) => {
  const sorted = sortSessions(sessions);
  for (let i = sorted.length - 1; i >= 0; i--) {
    const idx = plan.days.findIndex(d => key(d.name) === key(sorted[i].day));
    if (idx >= 0) return (idx + 1) % plan.days.length;
  }
  return 0;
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

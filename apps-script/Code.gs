/**
 * Verbindung zwischen der Fitness App und diesem Google Sheet.
 *
 * Einrichtung:
 * 1. Im Sheet: Erweiterungen > Apps Script, diesen Code einfügen und speichern.
 * 2. Funktion "einrichten" auswählen und ausführen. Der Verbindungscode steht danach im Ausführungsprotokoll.
 * 3. Bereitstellen > Neue Bereitstellung > Web-App, ausführen als "Ich", Zugriff "Jeder".
 *
 * @OnlyCurrentDoc
 */

var TABS = {
  plan: {
    name: 'Plan',
    columns: [
      ['day', 'Trainingstag', 'text'], ['name', 'Übung', 'text'], ['muscle', 'Muskelgruppe', 'text'],
      ['sets', 'Sätze', 'number'], ['repMin', 'Wdh von', 'number'], ['repMax', 'Wdh bis', 'number'],
      ['rest', 'Pause (Sek.)', 'number'], ['step', 'Steigerung (kg)', 'number'], ['hint', 'Hinweis', 'text']
    ]
  },
  trainings: {
    name: 'Trainings',
    columns: [
      ['date', 'Datum', 'date'], ['day', 'Trainingstag', 'text'], ['start', 'Beginn', 'datetime'],
      ['end', 'Ende', 'datetime'], ['minutes', 'Dauer (Min.)', 'number'],
      ['bodyweight', 'Körpergewicht (kg)', 'number'], ['note', 'Notiz', 'text'], ['id', 'Training-ID', 'text']
    ]
  },
  sets: {
    name: 'Sätze',
    columns: [
      ['date', 'Datum', 'date'], ['day', 'Trainingstag', 'text'], ['name', 'Übung', 'text'],
      ['muscle', 'Muskelgruppe', 'text'], ['set', 'Satz', 'number'], ['w', 'Gewicht (kg)', 'number'],
      ['r', 'Wdh', 'number'], ['id', 'Training-ID', 'text']
    ]
  },
  notes: {
    name: 'Übungsnotizen',
    columns: [
      ['date', 'Datum', 'date'], ['name', 'Übung', 'text'], ['note', 'Notiz', 'text'], ['id', 'Training-ID', 'text']
    ]
  }
};

/** Einmal ausführen: legt fehlende Tabellenblätter an und zeigt den Verbindungscode. */
function einrichten() {
  Object.keys(TABS).forEach(function (k) { tab_(k); });
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('TOKEN')) {
    props.setProperty('TOKEN', Utilities.getUuid().replace(/-/g, ''));
  }
  Logger.log('Dein Verbindungscode: ' + props.getProperty('TOKEN'));
}

/** Nur bei Bedarf: erzeugt einen neuen Code, der alte funktioniert danach nicht mehr. */
function neuerVerbindungscode() {
  PropertiesService.getScriptProperties().deleteProperty('TOKEN');
  einrichten();
}

function doPost(e) {
  var token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!token) return json_({ ok: false, error: 'setup' });
  var body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'format' });
  }
  if (body.token !== token) return json_({ ok: false, error: 'token' });
  if (body.action === 'ping') return json_({ ok: true });
  if (body.action !== 'sync') return json_({ ok: false, error: 'action' });

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json_({ ok: false, error: 'busy' });
  try {
    var sessions = body.sessions || [];
    var remove = (body.deleted || []).concat(sessions.map(function (s) { return s.id; }));
    if (remove.length) ['sets', 'notes', 'trainings'].forEach(function (k) { removeById_(k, remove); });
    if (sessions.length) addSessions_(sessions);
    if (body.plan) writePlan_(body.plan);
    SpreadsheetApp.flush();
    return json_({ ok: true, plan: readPlan_(), sessions: readSessions_() });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

// ---------- Lesen ----------

function readPlan_() {
  var days = [];
  var byName = {};
  read_('plan').forEach(function (r) {
    if (!r.day) return;
    if (!byName[r.day]) {
      byName[r.day] = { name: r.day, exercises: [] };
      days.push(byName[r.day]);
    }
    if (!r.name) return;
    var repMin = r.repMin || 8;
    byName[r.day].exercises.push({
      name: r.name, muscle: r.muscle, sets: r.sets || 3, repMin: repMin, repMax: Math.max(repMin, r.repMax || 0),
      rest: r.rest === null ? 90 : r.rest, step: r.step === null ? 2.5 : r.step, hint: r.hint
    });
  });
  return { days: days };
}

function readSessions_() {
  var byId = {};
  var list = [];
  read_('trainings').forEach(function (r) {
    if (!r.id || !r.date || byId[r.id]) return;
    byId[r.id] = {
      id: r.id, date: r.date, day: r.day, start: r.start || r.date, end: r.end, minutes: r.minutes,
      bodyweight: r.bodyweight, note: r.note, exercises: []
    };
    list.push(byId[r.id]);
  });
  var exercise = function (r) {
    var s = byId[r.id];
    if (!s || !r.name) return null;
    var found = s.exercises.filter(function (x) { return x.name === r.name; })[0];
    if (!found) {
      found = { name: r.name, muscle: r.muscle || '', note: '', sets: [] };
      s.exercises.push(found);
    }
    return found;
  };
  read_('sets').forEach(function (r) {
    if (!r.r) return;
    var x = exercise(r);
    if (x) x.sets.push({ w: r.w || 0, r: r.r });
  });
  read_('notes').forEach(function (r) {
    if (!r.note) return;
    var x = exercise(r);
    if (x) x.note = r.note;
  });
  return list;
}

// ---------- Schreiben ----------

function addSessions_(sessions) {
  var sets = [];
  var notes = [];
  sessions.forEach(function (s) {
    s.exercises.forEach(function (x) {
      x.sets.forEach(function (set, i) {
        sets.push({ date: s.date, day: s.day, name: x.name, muscle: x.muscle, set: i + 1, w: set.w, r: set.r, id: s.id });
      });
      if (x.note) notes.push({ date: s.date, name: x.name, note: x.note, id: s.id });
    });
  });
  append_('sets', sets);
  append_('notes', notes);
  append_('trainings', sessions);
}

function writePlan_(plan) {
  var rows = [];
  plan.days.forEach(function (d) {
    if (!d.exercises.length) rows.push({ day: d.name });
    d.exercises.forEach(function (x) {
      rows.push({
        day: d.name, name: x.name, muscle: x.muscle, sets: x.sets, repMin: x.repMin, repMax: x.repMax,
        rest: x.rest, step: x.step, hint: x.hint
      });
    });
  });
  var sheet = tab_('plan');
  var before = sheet.getLastRow() - 1;
  if (rows.length) writeRows_('plan', sheet, 2, rows);
  if (before > rows.length) {
    sheet.getRange(rows.length + 2, 1, before - rows.length, sheet.getLastColumn()).clearContent();
  }
}

// ---------- Hilfsfunktionen für Tabellenblätter ----------

function tab_(k) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var def = TABS[k];
  var sheet = ss.getSheetByName(def.name);
  if (!sheet) sheet = ss.insertSheet(def.name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, def.columns.length)
      .setValues([def.columns.map(function (c) { return c[1]; })])
      .setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/** Spalten werden über die Überschrift gefunden, ihre Reihenfolge darf sich ändern. */
function columnMap_(k, sheet) {
  var head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h).trim(); });
  return TABS[k].columns.map(function (c) {
    var i = head.indexOf(c[1]);
    if (i < 0) throw new Error('Spalte "' + c[1] + '" fehlt im Blatt "' + TABS[k].name + '"');
    return { field: c[0], type: c[2], index: i };
  });
}

function read_(k) {
  var sheet = tab_(k);
  var cols = columnMap_(k, sheet);
  var n = sheet.getLastRow() - 1;
  if (n < 1) return [];
  var tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  return sheet.getRange(2, 1, n, sheet.getLastColumn()).getValues().map(function (row) {
    var out = {};
    cols.forEach(function (c) { out[c.field] = fromCell_(row[c.index], c.type, tz); });
    return out;
  });
}

function fromCell_(v, type, tz) {
  var isDate = Object.prototype.toString.call(v) === '[object Date]';
  if (type === 'number') {
    if (v === '' || v === null || isDate) return null;
    var n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
    return isNaN(n) ? null : n;
  }
  if (type === 'text') return String(v === null ? '' : v).trim();
  var format = type === 'date' ? 'yyyy-MM-dd' : 'yyyy-MM-dd HH:mm';
  if (isDate) return Utilities.formatDate(v, tz, format);
  return /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? String(v) : '';
}

/** Das führende Hochkomma hält Text als Text, sonst würde "=..." zur Formel und "1-2" zum Datum. */
function toCell_(v, type) {
  if (v === null || v === undefined || v === '') return '';
  return type === 'text' ? "'" + v : v;
}

function writeRows_(k, sheet, startRow, rows) {
  var missing = startRow + rows.length - 1 - sheet.getMaxRows();
  if (missing > 0) sheet.insertRowsAfter(sheet.getMaxRows(), missing);
  columnMap_(k, sheet).forEach(function (c) {
    sheet.getRange(startRow, c.index + 1, rows.length, 1)
      .setValues(rows.map(function (r) { return [toCell_(r[c.field], c.type)]; }));
  });
}

function append_(k, rows) {
  if (!rows.length) return;
  var sheet = tab_(k);
  writeRows_(k, sheet, sheet.getLastRow() + 1, rows);
}

function removeById_(k, ids) {
  var wanted = {};
  ids.forEach(function (id) { wanted[id] = true; });
  var rows = read_(k);
  var sheet = tab_(k);
  for (var end = rows.length - 1; end >= 0; end--) {
    if (!wanted[rows[end].id]) continue;
    var start = end;
    while (start > 0 && wanted[rows[start - 1].id]) start--;
    // Google Sheets verweigert das Löschen der letzten nicht fixierten Zeile.
    if (end - start + 1 >= sheet.getMaxRows() - 1) sheet.insertRowAfter(sheet.getMaxRows());
    sheet.deleteRows(start + 2, end - start + 1);
    end = start;
  }
}

function json_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

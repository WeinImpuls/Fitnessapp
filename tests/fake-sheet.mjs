// Nachbau der benutzten Teile von Google Apps Script, damit Code.gs lokal testbar ist.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const pad = n => String(n).padStart(2, '0');

class Sheet {
  constructor(name) { this.name = name; this.rows = []; this.max = 1000; this.width = 26; this.frozen = 0; }
  getLastRow() {
    for (let i = this.rows.length; i > 0; i--) if (this.rows[i - 1].some(v => v !== '')) return i;
    return 0;
  }
  getLastColumn() { return Math.max(0, ...this.rows.map(r => r.reduce((n, v, i) => (v !== '' ? i + 1 : n), 0))); }
  getMaxRows() { return this.max; }
  insertRowsAfter(_, n) { this.max += n; }
  insertRowAfter() { this.max += 1; }
  setFrozenRows(n) { this.frozen = n; }
  deleteRows(start, n) {
    if (n >= this.max - this.frozen) throw new Error('Alle nicht fixierten Zeilen können nicht gelöscht werden');
    this.rows.splice(start - 1, n);
    this.max -= n;
  }
  cell(r, c) { return this.rows[r - 1]?.[c - 1] ?? ''; }
  getRange(r, c, n = 1, m = 1) {
    if (r + n - 1 > this.max) throw new Error('Bereich liegt außerhalb des Blatts');
    const range = {
      getValues: () => Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => this.cell(r + i, c + j))),
      setValues: values => {
        if (values.length !== n || values[0].length !== m) throw new Error('Größe passt nicht');
        values.forEach((row, i) => row.forEach((v, j) => {
          while (this.rows.length < r + i) this.rows.push([]);
          const target = this.rows[r + i - 1];
          while (target.length < c + j) target.push('');
          target[c + j - 1] = parse(v);
        }));
        return range;
      },
      setFontWeight: () => range,
      clearContent: () => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) if (this.rows[r + i - 1]) this.rows[r + i - 1][c + j - 1] = ''; }
    };
    return range;
  }
}

// Wie die Eingabe in Google Sheets: Hochkomma erzwingt Text, Datumstexte werden zu Datumswerten.
const parse = v => {
  if (typeof v !== 'string') return v;
  if (v.startsWith("'")) return v.slice(1);
  if (v.startsWith('=')) return '#ERROR!';
  const m = v.match(/^(\d{4})-(\d\d)-(\d\d)(?: (\d\d):(\d\d))?$/);
  return m ? new Date(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : v;
};

export const createBackend = () => {
  const sheets = {};
  const props = {};
  const logs = [];
  const ctx = vm.createContext({
    Date, Logger: { log: t => logs.push(t) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, tz, f) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
        (f.includes('HH') ? ` ${pad(d.getHours())}:${pad(d.getMinutes())}` : '')
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: {
      flush() {},
      getActiveSpreadsheet: () => ({
        getSpreadsheetTimeZone: () => 'Europe/Vienna',
        getSheetByName: n => sheets[n] || null,
        insertSheet: n => (sheets[n] = new Sheet(n))
      })
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ setMimeType: () => text }) }
  });
  vm.runInContext(readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8'), ctx);
  return {
    sheets, logs, run: fn => ctx[fn](),
    get token() { return props.TOKEN; },
    post: body => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }))
  };
};

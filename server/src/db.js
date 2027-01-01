import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { seal, unseal } from './crypto.js';

// Neue Fassungen nur anhängen und nur ergänzend (keine Spalten entfernen), damit ein Zurückrollen auf die alte Version möglich bleibt.
const MIGRATIONS = [`
CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE users (id TEXT PRIMARY KEY, user TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, pass TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user', status TEXT NOT NULL DEFAULT 'pending', can_create INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, seen INTEGER);
CREATE TABLE sessions (hash TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, device TEXT, created INTEGER NOT NULL, seen INTEGER NOT NULL);
CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, epoch TEXT NOT NULL, rev INTEGER NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, deleted INTEGER);
CREATE TABLE members (project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  areas TEXT NOT NULL, lead INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (project, user));
CREATE TABLE obj (project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, id TEXT NOT NULL, seq INTEGER NOT NULL, k TEXT NOT NULL, f TEXT, d TEXT NOT NULL,
  g TEXT NOT NULL, m TEXT, rev INTEGER NOT NULL, del INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (project, id)) WITHOUT ROWID;
CREATE INDEX obj_rev ON obj(project, rev);
CREATE TABLE conflicts (id INTEGER PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, at INTEGER NOT NULL, label TEXT NOT NULL, field TEXT NOT NULL,
  winner TEXT, loser TEXT, kept TEXT, lost TEXT);
CREATE TABLE log (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, who TEXT, text TEXT NOT NULL);
CREATE TABLE backups (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL, file TEXT, size INTEGER, ok INTEGER NOT NULL, results TEXT NOT NULL);
`, `
ALTER TABLE users ADD COLUMN otp TEXT;
ALTER TABLE users ADD COLUMN otp_new TEXT;
ALTER TABLE users ADD COLUMN otp_last INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN web INTEGER NOT NULL DEFAULT 0;
`, `
ALTER TABLE users ADD COLUMN must_change INTEGER NOT NULL DEFAULT 0;
`, `
CREATE TABLE photos (project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, id TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL, gone INTEGER, PRIMARY KEY (project, id)) WITHOUT ROWID;
`];
export const SCHEMA = MIGRATIONS.length;

export function openDb(path) {
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000');
  let dek = null; const cache = new Map(), st = sql => { let s = cache.get(sql); if (!s) cache.set(sql, (s = raw.prepare(sql))); return s; };
  const db = {
    raw, path,
    all: (sql, ...a) => st(sql).all(...a), get: (sql, ...a) => st(sql).get(...a), run: (sql, ...a) => st(sql).run(...a),
    tx(fn) { raw.exec('BEGIN IMMEDIATE'); try { const r = fn(); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; } },
    setting(k, def) { const r = db.get('SELECT v FROM settings WHERE k=?', k); return r ? JSON.parse(r.v) : def; },
    set(k, v) { db.run('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, JSON.stringify(v)); },
    log(who, text) { db.run('INSERT INTO log(at,who,text) VALUES(?,?,?)', Date.now(), who, db.enc(text)); },
    // Inhalte liegen verschlüsselt in der Datenbank. Der Datenschlüssel selbst ist mit dem Hauptschlüssel verschlossen, der außerhalb der Datenbank liegt.
    enc(s) { if (!dek) throw new Error('Datenbank ist verschlossen'); return 'e1:' + seal(dek, Buffer.from(String(s))).toString('base64'); },
    dec(s) { return typeof s === 'string' && s.startsWith('e1:') ? unseal(dek, Buffer.from(s.slice(3), 'base64')).toString() : s; },
    dek: () => dek,
    unlock(master, given) {
      const have = db.setting('dek');
      if (given) dek = given; else if (have) { try { dek = unseal(master, Buffer.from(have, 'base64')); } catch { throw new Error('Der Hauptschlüssel passt nicht zur Datenbank. Bitte die ursprüngliche Schlüsseldatei zurücklegen oder auf einem neuen Server ein Backup einspielen.'); } } else dek = randomBytes(32);
      if (!have || given) db.set('dek', seal(master, dek).toString('base64'));
      if (!have) { db.tx(() => { for (const [t, cols] of Object.entries({ obj: ['d'], projects: ['name'], conflicts: ['label', 'kept', 'lost'], log: ['text'] })) for (const c of cols) for (const r of db.all(`SELECT DISTINCT ${c} v FROM ${t} WHERE ${c} NOT LIKE 'e1:%'`)) db.run(`UPDATE ${t} SET ${c}=? WHERE ${c}=?`, db.enc(r.v), r.v); }); raw.exec('VACUUM'); }
    },
    version: () => raw.prepare('PRAGMA user_version').get().user_version,
    migrate() { for (let v = db.version(); v < MIGRATIONS.length; v++) db.tx(() => { raw.exec(MIGRATIONS[v]); raw.exec(`PRAGMA user_version=${v + 1}`); }); },
    close() { cache.clear(); raw.close(); }
  };
  return db;
}

import { DatabaseSync } from 'node:sqlite';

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
`];
export const SCHEMA = MIGRATIONS.length;

export function openDb(path) {
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
  const cache = new Map(), st = sql => { let s = cache.get(sql); if (!s) cache.set(sql, (s = raw.prepare(sql))); return s; };
  const db = {
    raw, path,
    all: (sql, ...a) => st(sql).all(...a), get: (sql, ...a) => st(sql).get(...a), run: (sql, ...a) => st(sql).run(...a),
    tx(fn) { raw.exec('BEGIN IMMEDIATE'); try { const r = fn(); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; } },
    setting(k, def) { const r = db.get('SELECT v FROM settings WHERE k=?', k); return r ? JSON.parse(r.v) : def; },
    set(k, v) { db.run('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, JSON.stringify(v)); },
    log(who, text) { db.run('INSERT INTO log(at,who,text) VALUES(?,?,?)', Date.now(), who, text); },
    version: () => raw.prepare('PRAGMA user_version').get().user_version,
    migrate() { for (let v = db.version(); v < MIGRATIONS.length; v++) db.tx(() => { raw.exec(MIGRATIONS[v]); raw.exec(`PRAGMA user_version=${v + 1}`); }); },
    close() { cache.clear(); raw.close(); }
  };
  return db;
}

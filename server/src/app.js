import http from 'node:http';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createBackup, hint, dueSlot } from './backup.js';
import { openDb } from './db.js';
import { rid, sha, hashPass, checkPass, newOtp, checkOtp } from './crypto.js';
import { runSync, toProject, cleanPerms, permKey } from './sync.js';
import { AREAS, API, fullPerms, toFlat, diff } from '../../web/src/abgleich.js';

const HTTP = Symbol(), fail = (status, error, message) => Object.assign(new Error(message), { [HTTP]: { status, error } });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const HOUR = 3600e3, DAY = 24 * HOUR, SESSION = 180 * DAY, WEB_IDLE = 12 * HOUR, WEB_MAX = 7 * DAY;
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

export function createApp({ data, backups, control, version = '0', trustProxy = false, adminDir, setupCode, keyFile, log = console.log }) {
  for (const d of [data, backups, control]) fs.mkdirSync(d, { recursive: true });
  const dbFile = path.join(data, 'raumader.sqlite'); keyFile ??= path.join(data, 'secret.key');
  if (!fs.existsSync(keyFile)) { if (fs.existsSync(dbFile)) throw new Error(`Der Hauptschlüssel fehlt: ${keyFile}`); fs.writeFileSync(keyFile, rid(32), { mode: 0o600 }); }
  const master = Buffer.from(fs.readFileSync(keyFile, 'utf8').trim(), 'hex'); if (master.length !== 32) throw new Error(`Der Hauptschlüssel in ${keyFile} ist ungültig.`);
  let db = openDb(dbFile); if (db.version() > 0 && db.setting('dek')) db.unlock(master);
  const backup = createBackup({ db: () => db, dir: backups, data, reopen });
  // Vor einer neuen Version den alten Stand sichern
  if (db.version() > 0 && db.setting('dek') && db.setting('version') !== version) { const s = backup.snapshot('update'); log(`Neue Version ${version}, Backup ${s.file} angelegt`); }
  db.migrate(); if (!db.dek()) db.unlock(master); backup.key(); if (db.setting('version') !== version) { const old = db.setting('version'); db.set('version', version); db.log('System', old ? `Server von ${old} auf ${version} aktualisiert` : `Server ${version} eingerichtet`); }
  function reopen(file, dek) {
    db.close(); for (const s of ['-wal', '-shm']) fs.rmSync(dbFile + s, { force: true }); fs.copyFileSync(file, dbFile); db = openDb(dbFile); db.migrate(); db.unlock(master, dek);
    for (const p of db.all('SELECT id FROM projects')) db.run('UPDATE projects SET epoch=? WHERE id=?', rid(6), p.id); // Geräte laden danach den ganzen Stand neu
    db.set('version', version); for (const p of [...waiters.keys()]) wake(p);
  }

  // ---- Wartende Geräte und wer gerade da ist ----
  const waiters = new Map(), online = new Map(); // Projekt -> Set(fn) / Projekt -> Map(Benutzer -> {name, until})
  const wake = p => { const w = waiters.get(p); waiters.delete(p); w?.forEach(f => f()); };
  const wakeAll = () => [...waiters.keys()].forEach(wake);
  const here = (p, u) => { let m = online.get(p); if (!m) online.set(p, (m = new Map())); m.set(u.id, { name: u.name, until: Date.now() + 40e3 }); };
  const names = (p, not) => [...(online.get(p) ?? [])].filter(([id, v]) => v.until > Date.now() && id !== not).map(([, v]) => v.name);

  // ---- Bremse gegen Durchprobieren ----
  const tries = new Map();
  const check = (key, max) => { const t = tries.get(key); if (t && t.until > Date.now() && t.n >= max) throw fail(429, 'wait', 'Zu viele Versuche. Bitte in ein paar Minuten noch einmal.'); };
  const miss = key => { const t = tries.get(key); if (t && t.until > Date.now()) t.n++; else tries.set(key, { n: 1, until: Date.now() + 15 * 60e3 }); };

  const text = (v, min, max, what) => { const s = typeof v === 'string' ? v.trim() : ''; if (s.length < min || s.length > max) throw fail(400, 'input', `${what}: ${min} bis ${max} Zeichen.`); return s; };
  const userName = v => { const s = text(v, 3, 40, 'Benutzername'); if (!/^[\p{L}\p{N}._@-]+$/u.test(s)) throw fail(400, 'input', 'Im Benutzernamen sind nur Buchstaben, Ziffern und . _ - @ erlaubt.'); return s; };
  const password = (v, name) => { if (typeof v !== 'string' || v.length < 10 || v.length > 200) throw fail(400, 'input', 'Das Passwort braucht mindestens 10 Zeichen.'); if (new Set(v).size < 5 || /^(passwor[dt]|raumader|qwert[yz]|1234567890|0123456789)/i.test(v) || (name && name.length > 3 && v.toLowerCase().includes(String(name).toLowerCase()))) throw fail(400, 'input', 'Dieses Passwort ist zu leicht zu erraten. Gut sind mehrere zufällige Wörter hintereinander.'); return v; };
  const pub = u => ({ id: u.id, user: u.user, name: u.name, role: u.role, canCreate: u.role === 'admin' || !!u.can_create, otp: !!u.otp });
  const cookie = (r, t, age) => r.setHeader('Set-Cookie', `rm=${t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${trustProxy ? '; Secure' : ''}`);

  function auth(c) {
    const h = c.req.headers.authorization, ck = /(?:^|;\s*)rm=([0-9a-f]+)/.exec(c.req.headers.cookie ?? '')?.[1], t = h?.startsWith('Bearer ') ? h.slice(7) : ck;
    if (!t) throw fail(401, 'auth', 'Bitte anmelden.');
    if (!h && c.req.method !== 'GET' && c.req.headers['x-raumader'] !== '1') throw fail(403, 'csrf', 'Anfrage abgelehnt.');
    const s = db.get('SELECT s.id sid, s.hash, s.seen sseen, s.created screated, s.web, u.* FROM sessions s JOIN users u ON u.id=s.user WHERE s.hash=?', sha(t)), now = Date.now();
    if (!s || s.sseen < now - (s.web ? WEB_IDLE : SESSION) || (s.web && s.screated < now - WEB_MAX)) throw fail(401, 'auth', 'Die Anmeldung ist abgelaufen. Bitte neu anmelden.');
    if (s.status !== 'active') throw fail(403, 'blocked', 'Dieses Konto ist gesperrt.');
    if (s.sseen < now - 60e3) { db.run('UPDATE sessions SET seen=? WHERE hash=?', now, s.hash); db.run('UPDATE users SET seen=? WHERE id=?', now, s.id); }
    c.user = s; return s;
  }
  const open1 = p => p && { ...p, name: db.dec(p.name) }, byName = (a, b) => a.name.localeCompare(b.name, 'de');
  function access(user, id) {
    const p = open1(db.get('SELECT * FROM projects WHERE id=? AND deleted IS NULL', id)), m = db.get('SELECT * FROM members WHERE project=? AND user=?', id, user.id);
    if (user.role !== 'admin' && !m) throw fail(p ? 403 : 404, p ? 'access' : 'gone', 'Du hast keinen Zugriff auf dieses Projekt.');
    if (!p) throw fail(404, 'gone', 'Dieses Projekt gibt es nicht mehr.');
    return user.role === 'admin' ? { p, perms: fullPerms(), lead: true } : { p, perms: m.lead ? fullPerms() : cleanPerms(JSON.parse(m.areas)), lead: !!m.lead };
  }
  const dropSessions = (id, except) => db.run('DELETE FROM sessions WHERE user=? AND id<>?', id, except ?? '');
  const needSetup = () => !db.get("SELECT 1 FROM users WHERE role='admin'");
  async function login(c, u, device) { const t = rid(32), now = Date.now(); db.run('INSERT INTO sessions(hash,id,user,device,created,seen,web) VALUES(?,?,?,?,?,?,?)', sha(t), rid(8), u.id, String(device ?? '').slice(0, 80), now, now, c.body.web ? 1 : 0); if (u.role === 'admin') db.log(u.name, `Angemeldet: ${String(device || 'unbekanntes Gerät').slice(0, 80)}`); db.run('UPDATE users SET seen=? WHERE id=?', now, u.id); if (c.body.web) cookie(c.res, t, WEB_MAX / 1000); return { ...(c.body.web ? {} : { token: t }), user: pub(u) }; }
  const dummy = hashPass('x'.repeat(12));

  const R = [];
  const on = (m, p, fn, need = 'user') => R.push({ m, re: new RegExp('^' + p.replace(/:\w+/g, '([\\w.-]{1,80})') + '$'), fn, need });

  // ---- Konto ----
  on('GET', '/info', () => ({ name: 'Raumader', version, api: API, registration: db.setting('registration', true), setup: needSetup() }), null);
  on('GET', '/health', () => { db.get('SELECT 1'); return { ok: true, version }; }, null);
  on('POST', '/setup', async c => {
    if (!needSetup()) throw fail(409, 'done', 'Die Ersteinrichtung ist schon erledigt.');
    check('setup', 20); if (sha(String(c.body.code ?? '').trim().toUpperCase()) !== sha(setupCode())) { miss('setup'); throw fail(403, 'code', 'Der Einrichtungscode stimmt nicht.'); }
    const u = { id: rid(), user: userName(c.body.user), name: text(c.body.name || c.body.user, 1, 60, 'Name') }, h = await hashPass(password(c.body.password, c.body.user));
    if (!needSetup()) throw fail(409, 'done', 'Die Ersteinrichtung ist schon erledigt.');
    db.run("INSERT INTO users(id,user,name,pass,role,status,created) VALUES(?,?,?,?,'admin','active',?)", u.id, u.user, u.name, h, Date.now()); db.log(u.name, 'Ersteinrichtung, erster Admin angelegt');
    return login(c, db.get('SELECT * FROM users WHERE id=?', u.id), c.body.device);
  }, null);
  on('POST', '/register', async c => {
    if (needSetup() || !db.setting('registration', true)) throw fail(403, 'closed', 'Neue Konten legt hier nur der Admin an.');
    check('reg' + c.ip, 10); miss('reg' + c.ip);
    const user = userName(c.body.user), name = text(c.body.name || user, 1, 60, 'Name'), pw = password(c.body.password, user);
    if (db.get("SELECT count(*) n FROM users WHERE status='pending'").n >= 200) throw fail(429, 'wait', 'Zurzeit warten zu viele Konten auf Freischaltung.');
    const h = await hashPass(pw); if (db.get('SELECT 1 FROM users WHERE user=?', user)) throw fail(409, 'taken', 'Dieser Benutzername ist schon vergeben.');
    db.run('INSERT INTO users(id,user,name,pass,can_create,created) VALUES(?,?,?,?,?,?)', rid(), user, name, h, db.setting('defaultCreate', true) ? 1 : 0, Date.now()); db.log(name, `Konto „${user}“ beantragt`);
    c.status = 201; return { status: 'pending' };
  }, null);
  on('POST', '/login', async c => {
    const name = String(c.body.user ?? '').trim().slice(0, 40), pw = String(c.body.password ?? '').slice(0, 200), k = 'l' + c.ip + '|' + name.toLowerCase();
    check(k, 8); check('l' + c.ip, 40); check('u' + name.toLowerCase(), 60); const u = db.get('SELECT * FROM users WHERE user=?', name), ok = await checkPass(pw, u?.pass ?? await dummy);
    const bad = () => { miss(k); miss('l' + c.ip); miss('u' + name.toLowerCase()); if (u && tries.get(k).n === 8) db.log('System', `Viele falsche Anmeldungen für „${u.user}“, vorübergehend gesperrt`); };
    if (!u || !ok) { bad(); throw fail(401, 'login', 'Benutzername oder Passwort stimmt nicht.'); }
    if (u.status === 'pending') throw fail(403, 'pending', 'Dein Konto wartet noch auf die Freischaltung durch einen Admin.');
    if (u.status !== 'active') throw fail(403, 'blocked', 'Dieses Konto ist gesperrt.');
    if (u.otp) { if (!c.body.otp) throw fail(403, 'otp', 'Bitte den sechsstelligen Code aus deiner Authenticator-App eingeben.'); const step = checkOtp(db.dec(u.otp), c.body.otp, u.otp_last); if (!step) { bad(); throw fail(403, 'otp_wrong', 'Der Code stimmt nicht oder ist abgelaufen.'); } db.run('UPDATE users SET otp_last=? WHERE id=?', step, u.id); }
    tries.delete(k); return login(c, u, c.body.device);
  }, null);
  on('POST', '/logout', c => { db.run('DELETE FROM sessions WHERE hash=?', c.user.hash); cookie(c.res, '', 0); return { ok: true }; });
  on('GET', '/me', c => ({ user: pub(c.user) }));
  on('POST', '/password', async c => { check('p' + c.user.id, 8); if (!(await checkPass(String(c.body.old ?? ''), c.user.pass))) { miss('p' + c.user.id); throw fail(403, 'login', 'Das bisherige Passwort stimmt nicht.'); } const h = await hashPass(password(c.body.password, c.user.user)); db.run('UPDATE users SET pass=? WHERE id=?', h, c.user.id); dropSessions(c.user.id, c.user.sid); db.log(c.user.name, 'Eigenes Passwort geändert'); return { ok: true }; });

  const confirm = async c => { check('p' + c.user.id, 8); if (!(await checkPass(String(c.body.password ?? '').slice(0, 200), c.user.pass))) { miss('p' + c.user.id); throw fail(403, 'login', 'Dein Passwort stimmt nicht.'); } };
  on('POST', '/otp/start', async c => { await confirm(c); if (c.user.otp) throw fail(409, 'done', 'Die Anmeldung in zwei Schritten ist schon eingeschaltet.'); const s = newOtp(); db.run('UPDATE users SET otp_new=? WHERE id=?', db.enc(s), c.user.id); return { secret: s, uri: `otpauth://totp/Raumader:${encodeURIComponent(c.user.user)}?secret=${s}&issuer=Raumader` }; });
  on('POST', '/otp/confirm', c => { check('p' + c.user.id, 8); const step = c.user.otp_new && checkOtp(db.dec(c.user.otp_new), c.body.code); if (!step) { miss('p' + c.user.id); throw fail(403, 'otp_wrong', 'Der Code stimmt nicht oder ist abgelaufen.'); } db.run('UPDATE users SET otp=otp_new, otp_new=NULL, otp_last=? WHERE id=?', step, c.user.id); dropSessions(c.user.id, c.user.sid); db.log(c.user.name, 'Anmeldung in zwei Schritten eingeschaltet'); return { ok: true }; });
  on('POST', '/otp/off', async c => { await confirm(c); db.run('UPDATE users SET otp=NULL, otp_new=NULL WHERE id=?', c.user.id); db.log(c.user.name, 'Anmeldung in zwei Schritten ausgeschaltet'); return { ok: true }; });

  // ---- Projekte ----
  on('GET', '/projects', c => {
    const rows = c.user.role === 'admin' ? db.all('SELECT * FROM projects WHERE deleted IS NULL ORDER BY updated DESC').map(open1) : db.all('SELECT p.* FROM projects p JOIN members m ON m.project=p.id WHERE m.user=? AND p.deleted IS NULL ORDER BY p.updated DESC', c.user.id).map(open1);
    return { projects: rows.map(p => { const a = access(c.user, p.id); return { id: p.id, name: p.name, rev: p.rev, epoch: p.epoch, updated: p.updated, perms: a.perms, lead: a.lead, members: db.get('SELECT count(*) n FROM members WHERE project=?', p.id).n, online: names(p.id, c.user.id) }; }) };
  });
  on('POST', '/projects', c => {
    if (!pub(c.user).canCreate) throw fail(403, 'create', 'Du darfst keine Online-Projekte anlegen. Bitte einen Admin fragen.');
    const src = c.body.project, now = Date.now(); let flat;
    if (typeof src?.id !== 'string' || !/^[\w-]{8,40}$/.test(src.id)) throw fail(400, 'input', 'Das Projekt ist ungültig.');
    try { flat = toFlat({ ...src, name: text(src.name, 1, 200, 'Projektname') }); } catch (e) { if (e[HTTP]) throw e; throw fail(400, 'input', 'Das Projekt ist ungültig.'); }
    if (db.get('SELECT 1 FROM projects WHERE id=?', src.id)) throw fail(409, 'exists', 'Dieses Projekt ist schon online.');
    db.tx(() => {
      db.run('INSERT INTO projects VALUES(?,?,?,0,?,?,NULL)', src.id, db.enc('Projekt'), rid(6), now, now); db.run('INSERT INTO members VALUES(?,?,?,1)', src.id, c.user.id, JSON.stringify(fullPerms()));
      const r = runSync(db, { user: c.user, session: c.user.sid, project: open1(db.get('SELECT * FROM projects WHERE id=?', src.id)), perms: fullPerms(), lead: true }, { ops: diff(new Map(), flat) }, now);
      if (r.results.some(x => x.k === 'meta')) throw fail(400, 'input', 'Das Projekt ist ungültig.'); c.skipped = r.results.length;
    });
    db.log(c.user.name, `Projekt „${src.name}“ online gestellt`); c.status = 201; return { id: src.id, skipped: c.skipped };
  });
  const trash = c => { const { p, lead } = access(c.user, c.a[0]); if (!lead) throw fail(403, 'access', 'Nur die Projektleitung oder ein Admin darf das Projekt löschen.'); db.run('UPDATE projects SET deleted=? WHERE id=?', Date.now(), p.id); db.log(c.user.name, `Projekt „${p.name}“ in den Papierkorb gelegt`); wake(p.id); return { ok: true }; };
  on('DELETE', '/projects/:id', trash);
  on('POST', '/projects/:id/sync', c => {
    if (c.body.api > API) throw fail(409, 'version', 'Der Server ist älter als die App. Bitte den Server aktualisieren.');
    const { p, perms, lead } = access(c.user, c.a[0]); here(p.id, c.user);
    const { changed, ...r } = db.tx(() => runSync(db, { user: c.user, session: c.user.sid, project: p, perms, lead }, c.body));
    if (changed) wake(p.id); return { ...r, online: names(p.id, c.user.id) };
  });
  on('GET', '/projects/:id/wait', c => new Promise((done, no) => {
    const q = c.query, look = end => { try { const u = auth(c), { p, perms, lead } = access(u, c.a[0]); here(p.id, u);
      const changed = q.get('epoch') !== p.epoch || Number(q.get('since')) !== p.rev || q.get('pv') !== permKey(perms, lead); if (changed || end) done({ changed, rev: p.rev, online: names(p.id, u.id) }); return changed || end; } catch (e) { no(e); return true; } };
    if (look(false)) return; const id = c.a[0], mine = online.get(id)?.get(c.user.id), set = waiters.get(id) ?? new Set(); waiters.set(id, set);
    const f = () => { clearTimeout(t); waiters.get(id)?.delete(f); look(true); }, t = setTimeout(f, 25e3); set.add(f); if (mine) mine.until = Date.now() + 40e3;
    c.res.on('close', () => { clearTimeout(t); waiters.get(id)?.delete(f); });
  }));

  // ---- Admin ----
  const admin = (m, p, fn) => on(m, '/admin' + p, fn, 'admin');
  const theUser = id => db.get('SELECT * FROM users WHERE id=?', id) ?? (() => { throw fail(404, 'gone', 'Diesen Benutzer gibt es nicht mehr.'); })();
  const lastAdmin = u => { if (u.role === 'admin' && u.status === 'active' && db.get("SELECT count(*) n FROM users WHERE role='admin' AND status='active'").n < 2) throw fail(409, 'last', 'Es muss mindestens ein aktiver Admin übrig bleiben.'); };
  const readControl = f => { try { return JSON.parse(fs.readFileSync(path.join(control, f), 'utf8')); } catch { return null; } };
  const writeControl = (f, v) => { const p = path.join(control, f); fs.writeFileSync(p + '.tmp', v); fs.renameSync(p + '.tmp', p); };
  const updates = () => { const s = readControl('status.json'); return { version, auto: db.setting('autoUpdate', true), updater: !!s && Date.now() - s.beat * 1000 < 5 * 60e3, status: s }; };
  writeControl('auto', db.setting('autoUpdate', true) ? '1' : '0');
  admin('GET', '/overview', () => {
    const n = (s, ...a) => db.get(s, ...a).n, last = db.get('SELECT * FROM backups ORDER BY id DESC LIMIT 1'), good = db.get('SELECT at FROM backups WHERE ok=1 ORDER BY id DESC LIMIT 1'), who = new Set(); for (const p of online.keys()) names(p).forEach(x => who.add(x));
    const c = backup.publicCfg(); let disk = null; try { const s = fs.statfsSync(backups); disk = { free: s.bavail * s.bsize, total: s.blocks * s.bsize }; } catch { /* egal */ }
    return { pending: n("SELECT count(*) n FROM users WHERE status='pending'"), users: n("SELECT count(*) n FROM users WHERE status='active'"), projects: n('SELECT count(*) n FROM projects WHERE deleted IS NULL'), conflicts: n('SELECT count(*) n FROM conflicts WHERE at>?', Date.now() - 7 * DAY), online: [...who],
      backup: { on: c.on, last: last && { at: last.at, ok: !!last.ok, results: JSON.parse(last.results) }, lastGood: good?.at ?? null, external: c.targets.some(t => t.on) || c.pull, saved: c.saved }, update: updates(), disk };
  });
  const memberRows = () => { const m = {}; for (const r of db.all('SELECT m.*, p.name pname FROM members m JOIN projects p ON p.id=m.project WHERE p.deleted IS NULL')) (m[r.user] ??= []).push({ project: r.project, name: db.dec(r.pname), lead: !!r.lead, areas: cleanPerms(JSON.parse(r.areas)) }); for (const l of Object.values(m)) l.sort(byName); return m; };
  admin('GET', '/users', () => { const m = memberRows(); return { users: db.all('SELECT * FROM users ORDER BY name COLLATE NOCASE').map(u => ({ ...pub(u), canCreate: !!u.can_create, status: u.status, created: u.created, seen: u.seen, projects: m[u.id] ?? [], devices: db.all('SELECT id, device, seen FROM sessions WHERE user=? ORDER BY seen DESC', u.id) })) }; });
  admin('POST', '/users', async c => { const user = userName(c.body.user), name = text(c.body.name || user, 1, 60, 'Name'), h = await hashPass(password(c.body.password, user)); if (db.get('SELECT 1 FROM users WHERE user=?', user)) throw fail(409, 'taken', 'Dieser Benutzername ist schon vergeben.');
    const id = rid(); db.run("INSERT INTO users(id,user,name,pass,role,status,can_create,created) VALUES(?,?,?,?,?,'active',?,?)", id, user, name, h, c.body.role === 'admin' ? 'admin' : 'user', c.body.canCreate === false ? 0 : 1, Date.now()); db.log(c.user.name, `Benutzer „${name}“ angelegt`); c.status = 201; return { id }; });
  admin('PATCH', '/users/:id', async c => {
    const u = theUser(c.a[0]), b = c.body, done = [], h = b.password !== undefined ? await hashPass(password(b.password, u.user)) : null;
    db.tx(() => {
      if (b.status !== undefined && b.status !== u.status) { if (!['active', 'blocked'].includes(b.status)) throw fail(400, 'input', 'Unbekannter Status.'); if (b.status === 'blocked') { lastAdmin(u); dropSessions(u.id); } db.run('UPDATE users SET status=? WHERE id=?', b.status, u.id); done.push(b.status === 'active' ? 'freigeschaltet' : 'gesperrt'); }
      if (b.role !== undefined && b.role !== u.role) { if (!['admin', 'user'].includes(b.role)) throw fail(400, 'input', 'Unbekannte Rolle.'); if (b.role === 'user') lastAdmin(u); db.run('UPDATE users SET role=? WHERE id=?', b.role, u.id); done.push(b.role === 'admin' ? 'zum Admin gemacht' : 'Adminrechte entzogen'); }
      if (b.name !== undefined) db.run('UPDATE users SET name=? WHERE id=?', text(b.name, 1, 60, 'Name'), u.id);
      if (b.canCreate !== undefined) db.run('UPDATE users SET can_create=? WHERE id=?', b.canCreate ? 1 : 0, u.id);
      if (b.otpOff === true && u.otp) { db.run('UPDATE users SET otp=NULL, otp_new=NULL WHERE id=?', u.id); done.push('Anmeldung in zwei Schritten zurückgesetzt'); }
      if (h) { db.run('UPDATE users SET pass=? WHERE id=?', h, u.id); dropSessions(u.id, u.id === c.user.id ? c.user.sid : null); done.push('neues Passwort gesetzt'); }
    });
    if (done.length) db.log(c.user.name, `„${u.name}“: ${done.join(', ')}`); wakeAll(); return { ok: true };
  });
  admin('DELETE', '/users/:id', c => { const u = theUser(c.a[0]); lastAdmin(u); db.run('DELETE FROM users WHERE id=?', u.id); db.log(c.user.name, `Benutzer „${u.name}“ gelöscht`); wakeAll(); return { ok: true }; });
  admin('DELETE', '/users/:id/devices/:sid', c => { db.run('DELETE FROM sessions WHERE user=? AND id=?', c.a[0], c.a[1]); db.log(c.user.name, `Gerät von „${theUser(c.a[0]).name}“ abgemeldet`); wakeAll(); return { ok: true }; });
  admin('GET', '/projects', () => ({ areas: AREAS, projects: db.all('SELECT * FROM projects').map(open1).sort(byName).map(p => ({ id: p.id, name: p.name, updated: p.updated, created: p.created, deleted: p.deleted, online: names(p.id), objects: db.get('SELECT count(*) n FROM obj WHERE project=? AND del=0', p.id).n,
    members: db.all('SELECT m.*, u.name uname FROM members m JOIN users u ON u.id=m.user WHERE m.project=? ORDER BY u.name COLLATE NOCASE', p.id).map(m => ({ id: m.user, name: m.uname, lead: !!m.lead, areas: cleanPerms(JSON.parse(m.areas)) })) })) }));
  const anyProject = id => open1(db.get('SELECT * FROM projects WHERE id=?', id)) ?? (() => { throw fail(404, 'gone', 'Dieses Projekt gibt es nicht mehr.'); })();
  admin('PUT', '/projects/:id/members/:uid', c => { const p = anyProject(c.a[0]), u = theUser(c.a[1]); db.run('INSERT INTO members VALUES(?,?,?,?) ON CONFLICT(project,user) DO UPDATE SET areas=excluded.areas, lead=excluded.lead', p.id, u.id, JSON.stringify(cleanPerms(c.body.areas)), c.body.lead ? 1 : 0); db.log(c.user.name, `Rechte von „${u.name}“ in „${p.name}“ festgelegt`); wake(p.id); return { ok: true }; });
  admin('DELETE', '/projects/:id/members/:uid', c => { const p = anyProject(c.a[0]), u = theUser(c.a[1]); db.run('DELETE FROM members WHERE project=? AND user=?', p.id, u.id); db.log(c.user.name, `„${u.name}“ aus „${p.name}“ entfernt`); wake(p.id); return { ok: true }; });
  admin('POST', '/projects/:id/restore', c => { const p = anyProject(c.a[0]); db.run('UPDATE projects SET deleted=NULL WHERE id=?', p.id); db.log(c.user.name, `Projekt „${p.name}“ wiederhergestellt`); return { ok: true }; });
  admin('DELETE', '/projects/:id/final', c => { const p = anyProject(c.a[0]); if (!p.deleted) throw fail(409, 'input', 'Das Projekt liegt nicht im Papierkorb.'); db.run('DELETE FROM projects WHERE id=?', p.id); db.log(c.user.name, `Projekt „${p.name}“ endgültig gelöscht`); return { ok: true }; });
  admin('GET', '/projects/:id/export', c => { const p = anyProject(c.a[0]); c.res.setHeader('Content-Disposition', `attachment; filename="projekt.raumstrom.json"; filename*=UTF-8''${encodeURIComponent(p.name)}.raumstrom.json`); return toProject(db, p); });
  admin('GET', '/backup', () => ({ ...backup.publicCfg(), files: backup.files(), runs: db.all('SELECT * FROM backups ORDER BY id DESC LIMIT 15').map(r => ({ ...r, ok: !!r.ok, results: JSON.parse(r.results) })), next: nextRun() }));
  const nextRun = () => { const c = backup.cfg(); if (!c.on) return null; const cur = dueSlot(c); for (let i = 1; i <= 8 * 24 * 4; i++) { const t = Math.ceil(Date.now() / 900e3) * 900e3 + i * 900e3, s = dueSlot(c, t); if (s !== cur) return s; } return null; };
  admin('PUT', '/backup/schedule', c => { backup.setSchedule(c.body); db.log(c.user.name, 'Backup-Zeitplan geändert'); return { ok: true }; });
  admin('PUT', '/backup/password', c => { const p = c.body.password; password(p); backup.save({ pass: backup.hide(p), own: true, saved: true }); db.log(c.user.name, 'Eigenen Wiederherstellungsschlüssel festgelegt'); return { ok: true }; });
  admin('POST', '/backup/key', async c => { await confirm(c); db.log(c.user.name, 'Wiederherstellungsschlüssel angezeigt'); return { key: backup.key() }; });
  admin('PUT', '/backup/key/saved', () => { backup.save({ saved: true }); return { ok: true }; });
  admin('POST', '/backup/targets', async c => { const list = backup.cfg().targets, old = list.find(t => t.id === c.body.id), t = backup.checkTarget(c.body, old); if (t.on) await backup.test(t); const now = backup.cfg().targets; backup.save({ targets: old ? now.map(x => (x.id === t.id ? t : x)) : [...now, t] }); db.log(c.user.name, `Backup-Ziel „${t.name}“ gespeichert`); return { id: t.id }; });
  admin('DELETE', '/backup/targets/:id', c => { const l = backup.cfg().targets; backup.save({ targets: l.filter(t => t.id !== c.a[0]) }); db.log(c.user.name, 'Backup-Ziel entfernt'); return { ok: true }; });
  admin('POST', '/backup/pull', c => { db.log(c.user.name, 'Abholschlüssel für Backups erzeugt'); return { key: backup.newPullKey() }; });
  admin('DELETE', '/backup/pull', c => { backup.save({ pull: '' }); db.log(c.user.name, 'Abholschlüssel gelöscht'); return { ok: true }; });
  admin('POST', '/backup/run', async () => { if (backup.publicCfg().running) throw hint('Es läuft bereits ein Backup.'); return backup.make('manuell'); });
  const sendFile = (c, f) => { const s = fs.statSync(f); c.res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': s.size, 'Content-Disposition': `attachment; filename="${path.basename(f)}"` }); return new Promise((ok, no) => fs.createReadStream(f).on('error', no).on('close', () => ok(undefined)).pipe(c.res)); };
  admin('GET', '/backup/files/:name', c => { const f = backup.file(c.a[0]); if (!f) throw fail(404, 'gone', 'Dieses Backup gibt es nicht mehr.'); db.log(c.user.name, `Backup ${c.a[0]} heruntergeladen`); return sendFile(c, f); });
  const restored = c => { db.log(c.user.name, 'Backup eingespielt'); return { ok: true }; };
  admin('POST', '/backup/restore', c => { const f = backup.file(String(c.body.name)); if (!f) throw fail(404, 'gone', 'Dieses Backup gibt es nicht mehr.'); backup.restore(fs.readFileSync(f), c.body.password); return restored(c); });
  admin('POST', '/backup/upload', c => { backup.restore(c.raw, decodeURIComponent(String(c.req.headers['x-backup-password'] ?? ''))); return restored(c); });
  on('GET', '/backup/latest', c => { check('pull' + c.ip, 20); const k = c.req.headers.authorization?.replace('Bearer ', '') ?? '', want = backup.cfg().pull; if (!want || sha(k) !== want) { miss('pull' + c.ip); throw fail(401, 'auth', 'Der Abholschlüssel stimmt nicht.'); } const f = backup.files().find(x => !/-(update|vorher)\./.test(x.name)); if (!f) throw fail(404, 'gone', 'Es gibt noch kein Backup.'); return sendFile(c, backup.file(f.name)); }, null);
  admin('GET', '/update', updates);
  admin('PUT', '/update', c => { db.set('autoUpdate', !!c.body.auto); writeControl('auto', c.body.auto ? '1' : '0'); db.log(c.user.name, `Automatische Updates ${c.body.auto ? 'ein' : 'aus'}geschaltet`); return { ok: true }; });
  admin('POST', '/update/now', c => { writeControl('request', (c.body.install ? 'install ' : 'check ') + Date.now()); return { ok: true }; });
  admin('GET', '/log', () => ({ log: db.all('SELECT * FROM log ORDER BY id DESC LIMIT 300').map(l => ({ ...l, text: db.dec(l.text) })), conflicts: db.all('SELECT c.*, p.name pname FROM conflicts c JOIN projects p ON p.id=c.project ORDER BY c.id DESC LIMIT 300').map(r => ({ ...r, pname: db.dec(r.pname), label: db.dec(r.label), kept: JSON.parse(db.dec(r.kept)), lost: JSON.parse(db.dec(r.lost)) })) }));
  admin('GET', '/settings', () => ({ registration: db.setting('registration', true), defaultCreate: db.setting('defaultCreate', true) }));
  admin('PUT', '/settings', c => { for (const k of ['registration', 'defaultCreate']) if (typeof c.body[k] === 'boolean') db.set(k, c.body[k]); db.log(c.user.name, 'Einstellungen geändert'); return { ok: true }; });

  // ---- HTTP ----
  const read = (req, max) => new Promise((ok, no) => { const parts = []; let n = 0; req.on('data', d => { n += d.length; if (n > max) { no(fail(413, 'size', 'Die Anfrage ist zu groß.')); req.resume(); parts.length = 0; } else parts.push(d); }); req.on('end', () => ok(Buffer.concat(parts))); req.on('error', no); });
  async function handle(req, res) {
    const url = new URL(req.url, 'http://x'), p = url.pathname;
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
    if (!p.startsWith('/api/')) return statics(p, req, res);
    res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE', 'Access-Control-Allow-Headers': 'authorization,content-type', 'Access-Control-Max-Age': '86400' }); return res.end(); }
    const c = { req, res, query: url.searchParams, body: {}, status: 200, ip: (trustProxy && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress };
    try {
      let hit; for (const r of R) { const m = r.m === req.method && r.re.exec(p.slice(4)); if (m) { hit = r; c.a = m.slice(1); break; } } if (!hit) throw fail(404, 'route', 'Diese Funktion gibt es nicht.');
      if (hit.need) auth(c); if (hit.need === 'admin' && c.user.role !== 'admin') throw fail(403, 'admin', 'Das dürfen nur Admins.');
      if (req.method !== 'GET') { const up = p === '/api/admin/backup/upload'; c.raw = await read(req, up ? 1e9 : hit.need ? 20e6 : 1e4); if (!up && c.raw.length) { try { c.body = JSON.parse(c.raw); } catch { throw fail(400, 'input', 'Ungültige Anfrage.'); } if (!c.body || typeof c.body !== 'object' || Array.isArray(c.body)) throw fail(400, 'input', 'Ungültige Anfrage.'); } }
      const out = await hit.fn(c); if (out === undefined || res.destroyed) return;
      res.writeHead(c.status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(out));
    } catch (e) {
      const h = e[HTTP] ?? (e.constructor === hint('').constructor ? { status: 400, error: 'input' } : { status: 500, error: 'server' }); if (h.status === 500) log(`Fehler bei ${req.method} ${p}:`, e);
      if (res.headersSent) return res.destroy(); res.writeHead(h.status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ error: h.error, message: h.status === 500 ? 'Auf dem Server ist ein Fehler aufgetreten.' : e.message }));
    }
  }
  function statics(p, req, res) {
    if (p === '/') { res.writeHead(302, { Location: '/admin/' }); return res.end(); }
    const rel = p === '/admin' || p === '/admin/' ? 'index.html' : p.startsWith('/admin/') ? p.slice(7) : null, f = rel && /^[\w-]+(\.[\w-]+)+$/.test(rel) ? path.join(adminDir, rel) : null;
    if (!f || !fs.existsSync(f) || req.method !== 'GET') { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Nicht gefunden'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', 'Content-Security-Policy': CSP }); fs.createReadStream(f).pipe(res);
  }
  const server = http.createServer((q, s) => handle(q, s).catch(e => { log('Fehler:', e); if (!s.headersSent) s.writeHead(500); s.end(); }));
  server.requestTimeout = 10 * 60e3;
  function clean() { const now = Date.now(); db.run('DELETE FROM sessions WHERE seen<?', now - SESSION); db.run('DELETE FROM projects WHERE deleted<?', now - 30 * DAY); db.run('DELETE FROM conflicts WHERE at<?', now - 180 * DAY); db.run('DELETE FROM log WHERE at<?', now - 365 * DAY); for (const [k, t] of tries) if (t.until < now) tries.delete(k); for (const m of online.values()) for (const [id, v] of m) if (v.until < now) m.delete(id); }
  const timers = [setInterval(() => { try { backup.tick(); } catch (e) { log('Backup:', e); } }, 60e3), setInterval(() => { try { clean(); } catch (e) { log('Aufräumen:', e); } }, HOUR)];
  return { server, backup, needSetup, get db() { return db; }, close() { timers.forEach(clearInterval); wakeAll(); server.closeAllConnections(); return new Promise(r => server.close(() => { db.close(); r(); })); } };
}

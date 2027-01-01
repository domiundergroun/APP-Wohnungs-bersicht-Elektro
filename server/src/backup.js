// Backup: ein vollständiger Abzug der Datenbank, immer verschlüsselt, lokal abgelegt und auf weitere Ziele kopiert (rclone).
import { spawn } from 'node:child_process';
import { gzipSync, gunzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { deriveKey, seal, unseal, rid, sha, niceKey } from './crypto.js';
import { SCHEMA } from './db.js';
import { openPacked } from './fotos.js';

const MAGIC = Buffer.from('RMB2');
export const NAME = /^raumader-\d{4}-\d\d-\d\d_\d{6}-(zeitplan|manuell|update|vorher)\.rmb$/;
export const TYPES = { smb: 'NAS (Windows-Freigabe / SMB)', sftp: 'Server (SFTP / SSH)', webdav: 'WebDAV (z. B. Nextcloud, NAS)' };
export const DEFAULT = { on: true, days: [1, 2, 3, 4, 5, 6, 7], time: '02:30', tz: 'Europe/Berlin', keep: 14, targets: [], pass: '', saved: false, own: false, pull: '' };
class Hint extends Error {}
export const hint = m => new Hint(m);

// Zeitpunkt aus dem Dateinamen, der gilt auch nach dem Kopieren noch
export const madeAt = n => { const [, d, h, m, s] = /^raumader-([\d-]{10})_(\d\d)(\d\d)(\d\d)/.exec(n); return Date.parse(`${d}T${h}:${m}:${s}Z`); };

// Letzter fälliger Termin als Text, z. B. 2027-01-04 02:30. So wird ein verpasster Lauf nach einem Ausfall nachgeholt.
export function dueSlot(cfg, now = Date.now()) {
  const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: cfg.tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const local = fmt.format(now), today = local.slice(0, 10), time = local.slice(11, 16);
  for (let i = 0; i < 8; i++) {
    const d = new Date(today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - i); const wd = d.getUTCDay() || 7;
    if (cfg.days.includes(wd) && (i > 0 || time >= cfg.time)) return `${d.toISOString().slice(0, 10)} ${cfg.time}`;
  }
  return null;
}
// Aufbau: Kennung, Salz, dann verschlüsselt (Datenschlüssel + Datenbank, gepackt)
export function encode(sqlite, dek, pass) { const salt = randomBytes(16); return Buffer.concat([MAGIC, salt, seal(deriveKey(pass, salt), gzipSync(Buffer.concat([dek, sqlite])))]); }
export function decode(buf, passes) {
  if (!buf.subarray(0, 4).equals(MAGIC) || buf.length < 60) throw hint('Das ist keine Raumader-Backupdatei.');
  for (const p of passes) { let gz; try { gz = unseal(deriveKey(p, buf.subarray(4, 20)), buf.subarray(20)); } catch { continue; } const all = gunzipSync(gz, { maxOutputLength: 4e9 }); return { dek: all.subarray(0, 32), sqlite: all.subarray(32) }; }
  throw hint('Der Wiederherstellungsschlüssel stimmt nicht oder die Datei ist beschädigt.');
}

export function createBackup(ctx) { // ctx: { db(), photos, dir, data, reopen(datei, datenschlüssel) }
  const cfg = () => ({ ...DEFAULT, ...ctx.db().setting('backup', {}) });
  const secret = s => { if (!s) return ''; try { return ctx.db().dec(s); } catch { return null; } };
  const hide = s => (s ? ctx.db().enc(s) : '');
  const knownHosts = path.join(ctx.data, 'known_hosts');
  let running = null, state = '';

  function rclone(args, t, input) {
    const env = { PATH: process.env.PATH, HOME: '/tmp', RCLONE_CONFIG: '/dev/null', RCLONE_CONFIG_Z_TYPE: t.type };
    const E = (k, v) => { if (v !== '' && v != null) env['RCLONE_CONFIG_Z_' + k] = String(v); };
    if (t.type === 'webdav') { E('URL', t.url); E('VENDOR', 'other'); E('USER', t.user); }
    else { E('HOST', t.host); E('USER', t.user); E('PORT', t.port); if (t.type === 'sftp') { E('KNOWN_HOSTS_FILE', knownHosts); E('SHELL_TYPE', 'none'); } }
    E('PASS', t.obscured);
    return run('rclone', ['--contimeout', '15s', '--timeout', '60s', '--retries', '2', '--low-level-retries', '2', ...args], env, input);
  }
  function run(cmd, args, env, input) {
    return new Promise((ok, no) => {
      const p = spawn(cmd, args, { env, stdio: ['pipe', 'pipe', 'pipe'] }); let out = '', err = '';
      const timer = setTimeout(() => p.kill('SIGKILL'), 30 * 60e3);
      p.stdout.on('data', d => (out += d)); p.stderr.on('data', d => (err += d)); p.stdin.on('error', () => {}); p.stdin.end(input ?? '');
      p.on('error', () => { clearTimeout(timer); no(hint(`Das Programm ${cmd} fehlt.`)); });
      p.on('close', c => { clearTimeout(timer); c === 0 ? ok(out) : no(hint(explain(err))); });
    });
  }
  const explain = e => /logon failure|attempted logon|LOGON_FAILURE|unable to authenticate|401|access.denied|permission denied/i.test(e) ? 'Anmeldung oder Schreibrecht abgelehnt. Bitte Benutzer, Passwort und Ordnerrechte prüfen.'
    : /knownhosts|key mismatch|key is unknown/i.test(e) ? 'Der Server hat einen anderen Schlüssel als beim Einrichten. Falls das gewollt ist, Ziel erneut speichern.'
    : /bad network name|not found|directory not found|404/i.test(e) ? 'Freigabe oder Ordner nicht gefunden.' : /timeout|refused|no route|no such host|unreachable|dial tcp/i.test(e) ? 'Das Ziel ist nicht erreichbar. Steht es hinter einem Router, nutze „NAS holt selbst ab“ oder ein VPN.'
    : 'Übertragung fehlgeschlagen: ' + (e.trim().split('\n').pop() || 'unbekannter Fehler').slice(0, 200);
  const remote = t => 'z:' + (t.type === 'smb' ? [t.share, t.path] : [t.path]).filter(Boolean).join('/').replace(/\/+$/, '');
  const join = (t, f) => { const r = remote(t); return r === 'z:' ? r + f : `${r}/${f}`; };
  async function open(t) { const p = secret(t.pass); if (p === null) throw hint('Das gespeicherte Passwort ist nicht lesbar. Bitte neu eingeben.'); return { ...t, obscured: p ? (await run('rclone', ['obscure', '-'], { PATH: process.env.PATH, HOME: '/tmp' }, p)).trim() : '' }; }
  async function learnHost(t) { // SSH-Schlüssel des Zielservers beim Einrichten merken
    const port = String(t.port || 22), tag = port === '22' ? t.host : `[${t.host}]:${port}`;
    const keys = await run('ssh-keyscan', ['-T', '10', '-p', port, '--', t.host], { PATH: process.env.PATH }).catch(() => ''); if (!keys.trim()) throw hint('Der Server antwortet nicht auf SSH. Bitte Adresse und Port prüfen.');
    const old = fs.existsSync(knownHosts) ? fs.readFileSync(knownHosts, 'utf8').split('\n').filter(l => l && l.split(' ')[0] !== tag) : [];
    fs.writeFileSync(knownHosts, [...old, ...keys.split('\n').filter(l => l && !l.startsWith('#'))].join('\n') + '\n', { mode: 0o600 });
  }
  async function test(t) {
    if (t.type === 'sftp') await learnHost(t);
    const o = await open(t), f = `raumader-test-${rid(4)}.txt`;
    await rclone(['rcat', join(t, f)], o, 'Raumader Verbindungstest'); await rclone(['deletefile', join(t, f)], o);
  }
  // Beim ersten Mal entsteht ein zufälliger Wiederherstellungsschlüssel, damit kein Backup unverschlüsselt bleibt
  const key = () => { const c = cfg(); if (!c.pass) { const k = niceKey(6); save({ pass: hide(k), saved: false, own: false }); return k; } return secret(c.pass); };
  const files = () => fs.readdirSync(ctx.dir).filter(f => NAME.test(f)).sort().reverse().map(f => { const s = fs.statSync(path.join(ctx.dir, f)); return { name: f, size: s.size, at: s.mtimeMs }; });
  const surplus = (names, keep) => { const n = names.filter(f => NAME.test(f)).sort().reverse(); return [...n.filter(f => !/-(update|vorher)\./.test(f)).slice(keep), ...n.filter(f => /-(update|vorher)\./.test(f)).slice(5)]; };

  function snapshot(kind) { // sofort und in einem Zug, damit der Stand in sich stimmt
    const c = cfg(), tmp = path.join(ctx.data, `snap-${rid(4)}.sqlite`), pass = key();
    try {
      ctx.db().raw.exec(`VACUUM INTO '${tmp.replaceAll("'", "''")}'`);
      const buf = encode(fs.readFileSync(tmp), ctx.db().dek(), pass);
      const n = `raumader-${new Date().toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '')}-${kind}.rmb`, dst = path.join(ctx.dir, n);
      fs.writeFileSync(dst + '.part', buf, { mode: 0o600 }); fs.renameSync(dst + '.part', dst); ctx.photos.keep(madeAt(n));
      return { file: n, size: buf.length };
    } finally { fs.rmSync(tmp, { force: true }); }
  }
  async function make(kind) {
    if (running) throw hint('Es läuft bereits ein Backup.');
    running = (async () => {
      const c = cfg(), results = []; let s = null, unused = [];
      try { state = 'Datenbank wird gesichert'; s = snapshot(kind); results.push({ name: 'Dieser Server', ok: true }); for (const f of surplus(fs.readdirSync(ctx.dir), c.keep)) fs.rmSync(path.join(ctx.dir, f), { force: true }); unused = ctx.photos.sweep(Math.min(...files().map(f => madeAt(f.name)))); }
      catch (e) { results.push({ name: 'Dieser Server', ok: false, error: e instanceof Hint ? e.message : 'Speichern nicht möglich: ' + e.message }); }
      if (s) for (const t of c.targets.filter(t => t.on !== false)) {
        state = `Wird nach „${t.name}“ kopiert`;
        try {
          const o = await open(t); if (ctx.photos.total().count) await rclone(['copy', '--size-only', '--include', '*.rmf', ctx.photos.store, join(t, 'fotos')], o); await rclone(['copyto', path.join(ctx.dir, s.file), join(t, s.file)], o);
          const list = JSON.parse(await rclone(['lsjson', '--files-only', remote(t)], o)); const there = list.find(f => f.Name === s.file); if (there?.Size !== s.size) throw hint('Die Kopie ist unvollständig angekommen.');
          for (const f of surplus(list.map(f => f.Name), c.keep)) await rclone(['deletefile', join(t, f)], o).catch(() => {});
          for (const f of unused) await rclone(['deletefile', join(t, 'fotos/' + f)], o).catch(() => {});
          results.push({ name: t.name, ok: true });
        } catch (e) { results.push({ name: t.name, ok: false, error: e instanceof Hint ? e.message : 'Übertragung fehlgeschlagen.' }); }
      }
      const ok = results.every(r => r.ok); const db = ctx.db();
      db.run('INSERT INTO backups(at,kind,file,size,ok,results) VALUES(?,?,?,?,?,?)', Date.now(), kind, s?.file ?? null, s?.size ?? null, ok ? 1 : 0, JSON.stringify(results));
      db.run('DELETE FROM backups WHERE id NOT IN (SELECT id FROM backups ORDER BY id DESC LIMIT 200)');
      return { ok, results };
    })();
    try { return await running; } finally { running = null; state = ''; }
  }
  // Fehlen nach dem Einspielen noch Fotos, liegen sie vielleicht auf einem der Ziele
  async function fetchPhotos() {
    for (const t of cfg().targets.filter(t => t.on !== false)) { try { await rclone(['copy', '--size-only', '--include', '*.rmf', join(t, 'fotos'), ctx.photos.store], await open(t)); } catch { continue; } if (!ctx.photos.fill()) return; }
  }
  function restore(file, pass) {
    let packed; try { packed = openPacked(file); } catch (e) { if (e instanceof RangeError) throw hint('Die Backupdatei ist unvollständig.'); throw e; }
    try { load(packed.main, pass); if (ctx.photos.fill(packed)) fetchPhotos().catch(() => {}); } finally { packed.close(); }
  }
  function load(buf, pass) {
    if (running) throw hint('Es läuft gerade ein Backup. Bitte kurz warten.');
    const p = String(pass ?? '').trim(), { dek, sqlite } = decode(buf, p ? [...new Set([p, p.toUpperCase()])] : [key()]), tmp = path.join(ctx.data, `restore-${rid(4)}.sqlite`);
    fs.writeFileSync(tmp, sqlite, { mode: 0o600 });
    try {
      const d = new DatabaseSync(tmp, { readOnly: true });
      try {
        const v = d.prepare('PRAGMA user_version').get().user_version; if (v < 1 || !d.prepare("SELECT 1 FROM sqlite_master WHERE name='projects'").get()) throw hint('Das ist kein Raumader-Backup.');
        if (v > SCHEMA) throw hint('Das Backup stammt von einer neueren Serverversion. Bitte zuerst den Server aktualisieren.');
        if (d.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw hint('Das Backup ist beschädigt.');
        if (!d.prepare("SELECT 1 FROM users WHERE role='admin' AND status='active'").get()) throw hint('In diesem Backup gibt es keinen Admin.');
      } finally { d.close(); }
      snapshot('vorher'); ctx.reopen(tmp, dek);
    } catch (e) { if (e instanceof Hint) throw e; if (/not a database|malformed/.test(e.message)) throw hint('Das ist kein Raumader-Backup.'); throw e; } finally { fs.rmSync(tmp, { force: true }); }
  }
  // Prüft jede Minute, ob ein Termin fällig ist
  function tick(now = Date.now()) {
    const c = cfg(); if (!c.on || running) return false; const slot = dueSlot(c, now), last = ctx.db().setting('backupSlot', '');
    if (!slot || slot === last || slot < last) return false; ctx.db().set('backupSlot', slot); make('zeitplan').catch(() => {}); return true;
  }
  const publicCfg = () => { const c = cfg(); return { on: c.on, days: c.days, time: c.time, tz: c.tz, keep: c.keep, saved: c.saved, own: c.own, pull: !!c.pull, targets: c.targets.map(({ pass, ...t }) => ({ ...t, hasPass: !!pass })), types: TYPES, running: !!running, state }; };

  function checkTarget(t, old) {
    const s = (v, n = 200) => (typeof v === 'string' ? v.trim().slice(0, n) : ''), o = { id: old?.id ?? rid(4), type: t.type, name: s(t.name, 60), on: t.on !== false, user: s(t.user), path: s(t.path).replace(/^\/+(?=.)/, t.type === 'sftp' ? '/' : '') };
    if (!Object.hasOwn(TYPES, t.type)) throw hint('Unbekannte Art von Ziel.');
    if (/(^|\/)\.\.(\/|$)|[\0-\x1f]/.test(o.path)) throw hint('Der Ordner ist ungültig.');
    if (t.type === 'webdav') { o.url = s(t.url, 500); if (!/^https:\/\/[^\s]+$/.test(o.url)) throw hint('Bitte die vollständige WebDAV-Adresse mit https:// eintragen.'); }
    else { o.host = s(t.host).replace(/^\\\\|^smb:\/\//, ''); if (!/^[\w.:-]+$/.test(o.host) || o.host.startsWith('-')) throw hint('Bitte eine gültige Adresse eintragen, z. B. 192.168.178.20 oder nas.example.de.'); o.port = t.port ? Number(t.port) : ''; if (o.port !== '' && !(Number.isInteger(o.port) && o.port > 0 && o.port < 65536)) throw hint('Der Port ist ungültig.'); }
    if (t.type === 'smb') { o.share = s(t.share).replace(/^[\\/]+|[\\/]+$/g, ''); if (!o.share) throw hint('Bitte den Namen der Freigabe eintragen.'); }
    o.name ||= o.host || new URL(o.url).host; o.pass = typeof t.pass === 'string' && t.pass ? hide(t.pass) : old?.pass ?? '';
    // Ein gespeichertes Passwort nie an eine andere Adresse schicken
    if (!t.pass && old && (old.host !== o.host || old.url !== o.url || old.type !== o.type)) o.pass = '';
    return o;
  }
  const save = patch => ctx.db().set('backup', { ...cfg(), ...patch });
  return {
    cfg, key, publicCfg, make, restore, tick, files, test, checkTarget, snapshot, save, hide,
    setSchedule(b) {
      const days = [...new Set(b.days)].filter(d => Number.isInteger(d) && d >= 1 && d <= 7).sort(), keep = Number(b.keep);
      if (b.on && !days.length) throw hint('Bitte mindestens einen Wochentag wählen.'); if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time)) throw hint('Bitte eine gültige Uhrzeit wählen.'); if (!(Number.isInteger(keep) && keep >= 1 && keep <= 365)) throw hint('Es können 1 bis 365 Backups aufbewahrt werden.');
      try { new Intl.DateTimeFormat('de', { timeZone: b.tz }); } catch { throw hint('Unbekannte Zeitzone.'); }
      const c = { ...cfg(), on: !!b.on, days, time: b.time, tz: b.tz, keep }; save(c); ctx.db().set('backupSlot', dueSlot(c) ?? ''); // der nächste Termin zählt, nicht ein schon vergangener
    },
    newPullKey() { const k = rid(24); save({ pull: sha(k) }); return k; },
    file(name) { if (!NAME.test(name)) return null; const f = path.join(ctx.dir, name); return fs.existsSync(f) ? f : null; },
    bundle: file => ctx.photos.bundle(file, madeAt(path.basename(file)))
  };
}

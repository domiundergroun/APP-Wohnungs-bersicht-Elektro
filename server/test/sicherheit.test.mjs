import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createApp } from '../src/app.js';
import https from 'node:https';
import { createHash } from 'node:crypto';
import { otpCode, checkOtp, proof } from '../src/crypto.js';

const START = 'Q7mK-w4Xz-R9pT-c2Vb', PW = 'lampe-kabel-dose-7';
async function boot({ dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-')), version = '1', tls = false } = {}) {
  const app = createApp({ data: dir + '/d', backups: dir + '/b', control: dir + '/c', keyFile: dir + '/schluessel', version, admin: { user: 'chef', password: START }, tls, log() {} });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}/api`;
  const call = async (m, p, body, t, h = {}) => { const r = await fetch(base + p, { method: m, headers: { ...(t ? { authorization: 'Bearer ' + t } : {}), ...h }, body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body) }), b = Buffer.from(await r.arrayBuffer()); let j; try { j = JSON.parse(b); } catch { j = b; } return { s: r.status, j, h: r.headers }; };
  return { app, dir, call, setup: async () => { const t = (await call('POST', '/login', { user: 'chef', password: START })).j.token; await call('POST', '/password', { old: START, password: PW }, t); return t; } };
}
const project = { id: 'projekt-eins', name: 'Geheimhaus Musterweg', created: 1798635317517, std: { dose: 30, schalter: 105, arbeit: 115, tuer: 15, ecke: 15 }, floors: [{ id: 'eg', name: 'Geheimetage', rooms: [{ id: 'bad', name: 'Tresorraum', pts: [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 300 }, { x: 0, y: 300 }], height: 250, floor: 'fliesen', color: '#F6F3EC' }], openings: [], devices: [], lines: [] }] };
const all = dir => fs.readdirSync(dir, { recursive: true }).map(f => path.join(dir, f)).filter(f => fs.statSync(f).isFile());

test('Einmalcodes entsprechen RFC 6238 und gelten nur einmal', () => {
  const s = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; assert.equal(otpCode(s, 1), '287082'); assert.equal(otpCode(s, Math.floor(1111111109 / 30)), '081804');
  const n = Date.now(), c = otpCode(s, Math.floor(n / 30e3)), u = checkOtp(s, c, 0, n); assert.ok(u); assert.equal(checkOtp(s, c, u, n), 0); assert.equal(checkOtp(s, '', 0, n), 0); assert.equal(checkOtp(s, c, 0, n + 5 * 60e3), 0);
});
test('Auf der Platte steht nichts Lesbares, ohne Hauptschlüssel startet nichts', async () => {
  const w = await boot(), a = await w.setup(); await w.call('POST', '/projects', { project }, a); await w.call('POST', '/admin/backup/run', {}, a); w.app.db.raw.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  for (const f of all(w.dir)) { const b = fs.readFileSync(f); for (const s of ['Geheimhaus', 'Geheimetage', 'Tresorraum', PW]) assert.ok(!b.includes(s), `${s} steht in ${f}`); }
  assert.equal((await w.call('GET', '/projects', undefined, a)).j.projects[0].name, project.name); await w.app.close();
  fs.renameSync(w.dir + '/schluessel', w.dir + '/weg'); await assert.rejects(() => boot({ dir: w.dir }), /Hauptschlüssel fehlt/); fs.writeFileSync(w.dir + '/schluessel', '00'.repeat(32)); await assert.rejects(() => boot({ dir: w.dir }), /passt nicht/);
  fs.renameSync(w.dir + '/weg', w.dir + '/schluessel'); const w2 = await boot({ dir: w.dir }); assert.equal((await w2.call('GET', '/projects', undefined, a)).j.projects[0].name, project.name); await w2.app.close();
});
test('Umzug: Backup lässt sich nur mit dem Wiederherstellungsschlüssel auf einem neuen Server einspielen', async () => {
  const w = await boot(), a = await w.setup(); await w.call('POST', '/projects', { project }, a);
  assert.equal((await w.call('POST', '/admin/backup/key', { password: 'falsch' }, a)).s, 403); const { key } = (await w.call('POST', '/admin/backup/key', { password: PW }, a)).j; assert.match(key, /^(\w{4}-){5}\w{4}$/);
  assert.ok(!JSON.stringify((await w.call('GET', '/admin/backup', undefined, a)).j).includes(key));
  await w.call('POST', '/admin/backup/run', {}, a); const f = (await w.call('GET', '/admin/backup', undefined, a)).j.files[0].name, buf = new Uint8Array(fs.readFileSync(`${w.dir}/b/${f}`));
  const n = await boot(), b = await n.setup(); assert.equal((await n.call('POST', '/admin/backup/upload', buf, b)).s, 400); assert.equal((await n.call('POST', '/admin/backup/upload', buf, b, { 'x-backup-password': key.toLowerCase() })).s, 200);
  const t = (await n.call('POST', '/login', { user: 'chef', password: PW })).j.token; assert.equal((await n.call('GET', '/projects', undefined, t)).j.projects[0].name, project.name);
  assert.equal((await n.call('POST', '/admin/backup/key', { password: PW }, t)).j.key, key); await n.app.close(); const n2 = await boot({ dir: n.dir }); assert.equal((await n2.call('GET', '/projects', undefined, t)).j.projects.length, 1); await n2.app.close(); await w.app.close();
});
test('Anmeldung in zwei Schritten', async () => {
  const w = await boot(), a = await w.setup(); assert.equal((await w.call('POST', '/otp/start', { password: 'x' }, a)).s, 403);
  const { secret } = (await w.call('POST', '/otp/start', { password: PW }, a)).j, now = () => Math.floor(Date.now() / 30e3); assert.ok(!all(w.dir + '/d').some(f => fs.readFileSync(f).includes(secret)));
  assert.equal((await w.call('POST', '/login', { user: 'chef', password: PW })).s, 200); assert.equal((await w.call('POST', '/otp/confirm', { code: '000000' }, a)).s, 403);
  assert.equal((await w.call('POST', '/otp/confirm', { code: otpCode(secret, now() - 1) }, a)).s, 200);
  assert.equal((await w.call('POST', '/login', { user: 'chef', password: 'falsches-passwort' })).j.error, 'login'); assert.equal((await w.call('POST', '/login', { user: 'chef', password: PW })).j.error, 'otp'); assert.equal((await w.call('POST', '/login', { user: 'chef', password: PW, otp: '12345' })).j.error, 'otp_wrong');
  const c = otpCode(secret, now()); assert.equal((await w.call('POST', '/login', { user: 'chef', password: PW, otp: c })).s, 200); assert.equal((await w.call('POST', '/login', { user: 'chef', password: PW, otp: c })).j.error, 'otp_wrong');
  assert.equal((await w.call('POST', '/otp/off', { password: PW }, a)).s, 200); assert.equal((await w.call('POST', '/login', { user: 'chef', password: PW })).s, 200); await w.app.close();
});
test('Start-Admin: Startpasswort muss geändert werden, bevor irgendetwas anderes geht', async () => {
  const w = await boot(), l = (await w.call('POST', '/login', { user: 'chef', password: START })).j; assert.equal(l.user.mustChange, true);
  for (const [m, p] of [['GET', '/projects'], ['GET', '/admin/users'], ['GET', '/admin/backup'], ['POST', '/admin/backup/run'], ['POST', '/otp/start'], ['POST', '/projects']]) assert.equal((await w.call(m, p, m === 'POST' ? {} : undefined, l.token)).j.error, 'change', p);
  assert.equal((await w.call('GET', '/me', undefined, l.token)).j.user.mustChange, true);
  for (const [password, s] of [[START, 400], ['kurz', 400], ['aaaaaaaaaaaa', 400], ['mein-chef-2026', 400], [PW, 200]]) assert.equal((await w.call('POST', '/password', { old: START, password }, l.token)).s, s, password);
  assert.equal((await w.call('GET', '/admin/users', undefined, l.token)).s, 200); assert.equal((await w.call('POST', '/login', { user: 'chef', password: START })).s, 401);
  // Vom Admin vergebene Passwörter gelten ebenfalls nur bis zur ersten Anmeldung
  assert.equal((await w.call('POST', '/admin/users', { user: 'eva', password: 'von-hand-vergeben' }, l.token)).s, 201); assert.equal((await w.call('POST', '/login', { user: 'eva', password: 'von-hand-vergeben' })).j.user.mustChange, true);
  await w.app.close(); const w2 = await boot({ dir: w.dir }); assert.equal((await w2.call('POST', '/login', { user: 'chef', password: START })).s, 401); await w2.app.close();
  for (const password of [undefined, '', 'HIER-EINTRAGEN', 'aaaaaaaaaaaaaaaaaaaaaaaa']) assert.throws(() => createApp({ data: fs.mkdtempSync(path.join(os.tmpdir(), 'rm-')), backups: w.dir + '/b', control: w.dir + '/c', admin: { user: 'admin', password }, log() {} }), /ADMIN_PASSWORT/);
});
test('Eigenes Zertifikat: bleibt gleich, beweist sich mit dem Startpasswort und zieht mit dem Backup um', async () => {
  const seen = (port, p) => new Promise((ok, no) => https.get({ port, host: '127.0.0.1', path: '/api' + p, rejectUnauthorized: false, agent: false }, r => { const pin = createHash('sha256').update(r.socket.getPeerX509Certificate().publicKey.export({ type: 'spki', format: 'der' })).digest('hex'); let b = ''; r.on('data', d => (b += d)).on('end', () => ok({ pin, j: JSON.parse(b) })); }).on('error', no));
  const n = 'ab'.repeat(16), w = await boot({ tls: true }), port = w.app.server.address().port, a = await seen(port, '/info?n=' + n);
  assert.equal(a.j.pin, a.pin); assert.equal(a.j.proof, proof(START, n, a.pin)); assert.equal((await seen(port, '/info')).j.proof, undefined); await w.app.close();
  const h = await boot({ dir: w.dir }), t = await h.setup(); assert.equal((await h.call('GET', '/info?n=' + n)).j.proof, undefined);
  const { key } = (await h.call('POST', '/admin/backup/key', { password: PW }, t)).j; await h.call('POST', '/admin/backup/run', {}, t); const buf = new Uint8Array(fs.readFileSync(`${h.dir}/b/${(await h.call('GET', '/admin/backup', undefined, t)).j.files[0].name}`)); await h.app.close();
  const again = await boot({ dir: w.dir, tls: true }); assert.equal((await seen(again.app.server.address().port, '/info')).pin, a.pin); await again.app.close();
  const neu = await boot(), t2 = await neu.setup(); assert.notEqual((await neu.call('GET', '/info')).j.pin, a.pin); assert.equal((await neu.call('POST', '/admin/backup/upload', buf, t2, { 'x-backup-password': key })).j.pin, a.pin); assert.equal((await neu.call('GET', '/info')).j.pin, a.pin); await neu.app.close();
});

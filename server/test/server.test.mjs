import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createApp } from '../src/app.js';
import { dueSlot, DEFAULT } from '../src/backup.js';
import { fullPerms } from '../../web/src/abgleich.js';

async function boot(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-')), version = '1') {
  const app = createApp({ data: dir + '/d', backups: dir + '/b', control: dir + '/c', version, adminDir: 'admin', setupCode: () => 'ABCD', log() {} });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}/api`;
  const call = async (m, p, body, t, extra = {}) => { const raw = body instanceof Uint8Array, r = await fetch(base + p, { method: m, headers: { ...(t ? { authorization: 'Bearer ' + t } : {}), ...extra }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) }); const b = Buffer.from(await r.arrayBuffer()); let j; try { j = JSON.parse(b); } catch { j = b; } return { s: r.status, j, h: r.headers }; };
  return { app, dir, call, base };
}
const PW = 'geheim-genug-1', project = { format: 'raumstrom', v: 1, id: 'projekt-eins', name: 'Haus', created: 1798635317517, std: { dose: 30, schalter: 105, arbeit: 115, tuer: 15, ecke: 15 }, floors: [{ id: 'eg', name: 'EG', rooms: [{ id: 'bad', name: 'Bad', pts: [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 300 }, { x: 0, y: 300 }], height: 250, floor: 'fliesen', color: '#F6F3EC' }], openings: [], devices: [{ id: 'l1', type: 'lampe', room: 'bad', x: 9, y: 9, rot: 0, z: 0 }], lines: [] }] };
async function ready(w) {
  assert.equal((await w.call('POST', '/setup', { code: 'nein', user: 'chef', password: PW })).s, 403);
  const a = (await w.call('POST', '/setup', { code: 'abcd', user: 'chef', name: 'Chef', password: PW })).j.token;
  assert.equal((await w.call('POST', '/setup', { code: 'abcd', user: 'zwei', password: PW })).s, 409);
  return a;
}
test('Freischaltung, Zuteilung, Rechte und Entzug', async () => {
  const w = await boot(), a = await ready(w);
  assert.equal((await w.call('POST', '/register', { user: 'eva', password: 'kurz' })).s, 400);
  assert.equal((await w.call('POST', '/register', { user: 'eva', name: 'Eva', password: PW })).s, 201);
  assert.equal((await w.call('POST', '/login', { user: 'eva', password: PW })).j.error, 'pending');
  const id = (await w.call('GET', '/admin/users', undefined, a)).j.users.find(u => u.user === 'eva').id;
  await w.call('PATCH', '/admin/users/' + id, { status: 'active', canCreate: false }, a);
  const e = (await w.call('POST', '/login', { user: 'EVA', password: PW, device: 'Fold' })).j.token; assert.ok(e);
  assert.equal((await w.call('GET', '/admin/users', undefined, e)).s, 403); assert.equal((await w.call('POST', '/projects', { project }, e)).j.error, 'create');
  assert.equal((await w.call('POST', '/projects', { project }, a)).s, 201); assert.equal((await w.call('POST', '/projects', { project }, a)).j.error, 'exists');
  assert.equal((await w.call('GET', '/projects', undefined, e)).j.projects.length, 0); assert.equal((await w.call('POST', '/projects/projekt-eins/sync', {}, e)).s, 403); assert.equal((await w.call('GET', '/projects/projekt-eins/wait', undefined, e)).s, 403);
  await w.call('PUT', `/admin/projects/projekt-eins/members/${id}`, { areas: { ...fullPerms(0), strom: 2 } }, a);
  const s = (await w.call('POST', '/projects/projekt-eins/sync', {}, e)).j; assert.equal(s.perms.raeume, 1); assert.ok(!s.changes.some(c => c.id === 'l1')); assert.ok(s.changes.some(c => c.id === 'bad'));
  // Warten: Rechteänderung und fremde Bearbeitung wecken das Gerät
  const q = `/projects/projekt-eins/wait?epoch=${s.epoch}&since=${s.rev}&pv=${s.pv}`; const t0 = Date.now(), p = w.call('GET', q, undefined, e); await new Promise(r => setTimeout(r, 80));
  await w.call('POST', '/projects/projekt-eins/sync', { epoch: s.epoch, since: s.rev, ops: [{ id: 'bad', k: 'room', g: ['name'], set: { name: 'Bad OG' } }] }, a); const r = (await p).j; assert.equal(r.changed, true); assert.deepEqual(r.online, ['Chef']); assert.ok(Date.now() - t0 < 5000);
  assert.equal((await w.call('DELETE', '/projects/projekt-eins', undefined, e)).s, 403);
  const p2 = w.call('GET', q.replace('since=' + s.rev, 'since=' + r.rev), undefined, e); await new Promise(r => setTimeout(r, 80)); await w.call('DELETE', `/admin/projects/projekt-eins/members/${id}`, undefined, a); assert.equal((await p2).s, 403);
  await w.call('PATCH', '/admin/users/' + id, { status: 'blocked' }, a); assert.equal((await w.call('GET', '/me', undefined, e)).s, 401);
  const chef = (await w.call('GET', '/me', undefined, a)).j.user.id; for (const x of [{ role: 'user' }, { status: 'blocked' }]) assert.equal((await w.call('PATCH', '/admin/users/' + chef, x, a)).s, 409); assert.equal((await w.call('DELETE', '/admin/users/' + chef, undefined, a)).s, 409);
  await w.app.close();
});
test('Durchprobieren wird gebremst, Cookie braucht den Zusatz-Kopf, fremde Pfade sind zu', async () => {
  const w = await boot(); await ready(w); let last; for (let i = 0; i < 9; i++) last = await w.call('POST', '/login', { user: 'chef', password: 'falsch-falsch' }); assert.equal(last.s, 429);
  const r = await w.call('POST', '/register', { user: 'web', password: PW }); assert.equal(r.s, 201); w.app.db.run("UPDATE users SET status='active', role='admin' WHERE user='web'");
  const l = await w.call('POST', '/login', { user: 'web', password: PW, web: 1 }), ck = l.h.get('set-cookie').split(';')[0]; assert.equal(l.j.token, undefined); assert.match(l.h.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  assert.equal((await w.call('GET', '/me', undefined, null, { cookie: ck })).s, 200); assert.equal((await w.call('PUT', '/admin/settings', {}, null, { cookie: ck })).s, 403); assert.equal((await w.call('PUT', '/admin/settings', {}, null, { cookie: ck, 'x-raumader': '1' })).s, 200);
  for (const p of ['/admin/../package.json', '/admin/..%2fpackage.json', '/../d/secret.key']) assert.equal((await fetch(w.base.replace('/api', '') + p)).status, 404);
  assert.equal((await w.call('GET', '/admin/backup/files/..%2Fsecret.key', undefined, null, { cookie: ck })).s, 404);
  await w.app.close();
});
test('Backup: verschlüsseln, einspielen, Abholschlüssel, Update-Sicherung', async () => {
  const w = await boot(), a = await ready(w); await w.call('POST', '/projects', { project }, a);
  assert.equal((await w.call('PUT', '/admin/backup/password', { password: PW }, a)).s, 200); const b = (await w.call('POST', '/admin/backup/run', {}, a)).j; assert.equal(b.ok, true);
  const f = (await w.call('GET', '/admin/backup', undefined, a)).j.files[0]; assert.match(f.name, /\.rmb$/); const buf = (await w.call('GET', '/admin/backup/files/' + f.name, undefined, a)).j; assert.ok(!buf.includes('SQLite'));
  assert.ok(!JSON.stringify((await w.call('GET', '/admin/backup', undefined, a)).j).includes(PW));
  const key = (await w.call('POST', '/admin/backup/pull', {}, a)).j.key; assert.equal((await w.call('GET', '/backup/latest', undefined, 'x')).s, 401); assert.deepEqual((await w.call('GET', '/backup/latest', undefined, key)).j, buf);
  const old = (await w.call('POST', '/projects/projekt-eins/sync', {}, a)).j; await w.call('DELETE', '/projects/projekt-eins', undefined, a); await w.call('PUT', '/admin/backup/password', { password: 'ein-anderer-Schluessel' }, a);
  assert.match((await w.call('POST', '/admin/backup/restore', { name: f.name }, a)).j.message, /stimmt nicht/); assert.match((await w.call('POST', '/admin/backup/restore', { name: f.name, password: 'falsch' }, a)).j.message, /stimmt nicht/);
  assert.equal((await w.call('POST', '/admin/backup/upload', new Uint8Array([1, 2, 3]), a)).s, 400);
  assert.equal((await w.call('POST', '/admin/backup/upload', new Uint8Array(buf), a, { 'x-backup-password': PW })).s, 200);
  const n = (await w.call('POST', '/projects/projekt-eins/sync', { epoch: old.epoch, since: old.rev, pv: old.pv }, a)).j; assert.equal(n.full, true); assert.notEqual(n.epoch, old.epoch);
  assert.ok((await w.call('GET', '/admin/backup', undefined, a)).j.files.some(x => /vorher/.test(x.name)));
  await w.app.close(); const w2 = await boot(w.dir, '2'); assert.ok((await w2.call('GET', '/admin/backup', undefined, a)).j.files.some(x => /-update/.test(x.name))); await w2.app.close();
});
test('Zeitplan: Wochentage, Zeitzone und nachgeholte Termine', () => {
  const c = { ...DEFAULT, days: [1, 4], time: '02:30' }; // Montag und Donnerstag
  assert.equal(dueSlot(c, Date.parse('2027-01-04T01:29:00Z')), '2026-12-31 02:30'); assert.equal(dueSlot(c, Date.parse('2027-01-04T01:30:00Z')), '2027-01-04 02:30');
  assert.equal(dueSlot(c, Date.parse('2027-07-05T00:30:00Z')), '2027-07-05 02:30'); assert.equal(dueSlot({ ...c, days: [] }), null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createApp } from '../src/app.js';
import { dueSlot, DEFAULT } from '../src/backup.js';
import { createPhotos } from '../src/fotos.js';
import { fullPerms, KINDS } from '../../web/src/abgleich.js';

async function boot(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-')), version = '1') {
  const app = createApp({ data: dir + '/d', backups: dir + '/b', control: dir + '/c', version, admin: { user: 'chef', password: START }, log() {} });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}/api`;
  const call = async (m, p, body, t, extra = {}) => { const raw = body instanceof Uint8Array, r = await fetch(base + p, { method: m, headers: { ...(t ? { authorization: 'Bearer ' + t } : {}), ...extra }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) }); const b = Buffer.from(await r.arrayBuffer()); let j; try { j = JSON.parse(b); } catch { j = b; } return { s: r.status, j, h: r.headers }; };
  return { app, dir, call, base };
}
const START = 'Q7mK-w4Xz-R9pT-c2Vb', PW = 'geheim-genug-1', project = { format: 'raumstrom', v: 1, id: 'projekt-eins', name: 'Haus', created: 1798635317517, std: { dose: 30, schalter: 105, arbeit: 115, tuer: 15, ecke: 15 }, floors: [{ id: 'eg', name: 'EG', rooms: [{ id: 'bad', name: 'Bad', pts: [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 300 }, { x: 0, y: 300 }], height: 250, floor: 'fliesen', color: '#F6F3EC' }], openings: [], devices: [{ id: 'l1', type: 'lampe', room: 'bad', x: 9, y: 9, rot: 0, z: 0 }], lines: [] }] };
async function ready(w) {
  const a = (await w.call('POST', '/login', { user: 'chef', password: START })).j.token; assert.equal((await w.call('POST', '/password', { old: START, password: PW }, a)).s, 200); w.app.db.run("UPDATE users SET name='Chef' WHERE user='chef'");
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
test('Projektliste: Admins sehen alle, mine nennt die eigenen; neue Bauteile gehören zu Strom', async () => {
  const w = await boot(), a = await ready(w), mine = async t => (await w.call('GET', '/projects', undefined, t)).j.projects.map(p => p.mine);
  const id = (await w.call('POST', '/admin/users', { user: 'eva', password: PW }, a)).j.id, e = (await w.call('POST', '/login', { user: 'eva', password: PW })).j.token; await w.call('POST', '/password', { old: PW, password: PW + 'x' }, e);
  await w.call('POST', '/projects', { project }, e); assert.deepEqual(await mine(e), [true]); assert.deepEqual(await mine(a), [false]);
  const chef = (await w.call('GET', '/me', undefined, a)).j.user.id; await w.call('PUT', `/admin/projects/projekt-eins/members/${chef}`, { areas: fullPerms(1) }, a); assert.deepEqual(await mine(a), [true]);
  await w.call('PUT', `/admin/projects/projekt-eins/members/${id}`, { areas: { ...fullPerms(0), strom: 2 } }, a);
  const ops = [...['cee16', 'cee32', 'wallbox'].map(t => ({ id: t, k: 'device', f: 'eg', neu: 1, g: ['type', 'pos'], set: { type: t, room: 'bad', edge: 0, off: 50 } })), { id: 'z', k: 'line', f: 'eg', neu: 1, g: ['type', 'pts'], set: { type: 'nym56', pts: [{ x: 1, y: 1 }, { x: 9, y: 1 }] } }];
  assert.deepEqual((await w.call('POST', '/projects/projekt-eins/sync', { kinds: KINDS, ops }, e)).j.results, []); await w.app.close();
});
test('Durchprobieren wird gebremst, fremde Pfade sind zu', async () => {
  const w = await boot(); await ready(w); let last; for (let i = 0; i < 9; i++) last = await w.call('POST', '/login', { user: 'chef', password: 'falsch-falsch' }); assert.equal(last.s, 429);
  const w2 = await boot(), a = await ready(w2);
  for (const p of ['/', '/admin/', '/admin/index.html', '/admin/../package.json', '/admin/..%2fpackage.json', '/../d/secret.key']) assert.equal((await fetch(w2.base.replace('/api', '') + p)).status, 404);
  assert.equal((await w2.call('GET', '/admin/backup/files/..%2Fsecret.key', undefined, a)).s, 404); assert.equal((await w2.call('POST', '/setup', { user: 'x' })).s, 404); await w2.app.close();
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
test('Fotos: hochladen, Rechte, Backup mit Fotos auf einem neuen Server, Aufräumen', async () => {
  const w = await boot(), a = await ready(w), P = '/projects/projekt-eins', pic = n => { const b = Buffer.alloc(3e5, n); b.writeUIntBE(0xffd8ff, 0, 3); return b; }, get = (x, id, t = a) => x.call('GET', `${P}/photos/${id}`, undefined, t), put = (id, b, t = a) => w.call('PUT', `${P}/photos/${id}`, b, t, { 'content-type': 'image/jpeg' });
  const ph = id => ({ id, room: 'bad', edge: 0, note: '', at: 1, w: 800, h: 600 }); await w.call('POST', '/projects', { project: { ...project, floors: [{ ...project.floors[0], photos: [ph('f1'), ph('f2')] }] } }, a);
  await w.call('POST', '/admin/users', { user: 'eva', password: PW }, a); const id = (await w.call('GET', '/admin/users', undefined, a)).j.users.find(u => u.user === 'eva').id; let e = (await w.call('POST', '/login', { user: 'eva', password: PW })).j.token; await w.call('POST', '/password', { old: PW, password: PW + 'x' }, e);
  assert.equal((await get(w, 'f1', e)).s, 403); await w.call('PUT', `/admin${P}/members/${id}`, { areas: fullPerms(1) }, a);
  assert.equal((await get(w, 'f1', e)).j.error, 'pending'); assert.equal((await get(w, 'nix')).j.error, 'gone'); assert.equal((await put('nix', pic(1))).j.error, 'gone'); assert.equal((await put('f1', pic(1), e)).j.error, 'access'); assert.equal((await put('f1', Buffer.alloc(500))).s, 400); assert.equal((await put('f1', Buffer.alloc(8e6 + 1))).s, 413);
  const s = (await w.call('POST', P + '/sync', { kinds: KINDS }, e)).j, wait = w.call('GET', `${P}/wait?epoch=${s.epoch}&since=${s.rev}&pv=${encodeURIComponent(s.pv)}`, undefined, e); await new Promise(r => setTimeout(r, 50));
  assert.deepEqual((await put('f1', pic(1))).j, { ok: true }); assert.equal((await wait).j.changed, true); assert.deepEqual((await w.call('POST', P + '/sync', { kinds: KINDS, epoch: s.epoch, since: s.rev, pv: s.pv }, e)).j.changes.map(c => c.id), ['f1']);
  assert.equal((await put('f1', pic(2))).s, 200); const r = await get(w, 'f1', e); assert.equal(r.h.get('content-type'), 'image/jpeg'); assert.ok(r.j.equals(pic(1))); assert.deepEqual((await w.call('GET', P + '/photos', undefined, e)).j, { ids: ['f1'] });
  for (const f of fs.readdirSync(w.dir + '/d/fotos')) assert.ok(!fs.readFileSync(`${w.dir}/d/fotos/${f}`).includes(Buffer.alloc(64, 1)));
  // Zwei Backups: das Foto liegt nur einmal daneben, die heruntergeladene Datei enthält es
  await w.call('PUT', '/admin/backup/password', { password: PW }, a); await w.call('POST', '/admin/backup/run', {}, a); await new Promise(r => setTimeout(r, 1100)); await w.call('POST', '/admin/backup/run', {}, a);
  const b = (await w.call('GET', '/admin/backup', undefined, a)).j; assert.equal(b.files.length, 2); assert.ok(b.files[0].size < 1e5); assert.equal(b.photos.count, 1);
  const full = (await w.call('GET', '/admin/backup/files/' + b.files[0].name, undefined, a)).j; assert.ok(full.length > 3e5); assert.ok(!full.includes(Buffer.alloc(64, 1)));
  const n = await boot(), na = await ready(n), up = x => n.call('POST', '/admin/backup/upload', new Uint8Array(x), na, { 'x-backup-password': PW }); assert.match((await up(full.subarray(0, -9))).j.message, /unvollständig/);
  assert.equal((await up(full)).s, 200); assert.ok((await get(n, 'f1')).j.equals(pic(1))); assert.ok(!fs.readdirSync(n.dir + '/d').some(f => /^(upload|restore|snap)/.test(f))); await n.app.close();
  // Gelöscht: Daten bleiben erst noch, danach verschwinden sie, und ein altes Backup bringt sie zurück
  await w.call('POST', P + '/sync', { kinds: KINDS, epoch: s.epoch, since: 99, ops: [{ id: 'f1', k: 'photo', f: 'eg', del: 1 }] }, a); assert.equal((await get(w, 'f1')).j.error, 'gone');
  const live = w.dir + '/d/fotos', store = w.dir + '/b/fotos', F = createPhotos({ db: () => w.app.db, data: w.dir + '/d', backups: w.dir + '/b' }), day = 864e5, now = Date.now();
  F.clean(now); assert.equal(fs.readdirSync(live).length, 1); F.clean(now + 59 * day); assert.equal(fs.readdirSync(live).length, 1); F.clean(now + 61 * day); assert.equal(fs.readdirSync(live).length, 0); assert.equal(fs.readdirSync(store).length, 1);
  await w.call('POST', '/admin/backup/restore', { name: b.files[0].name }, a); assert.ok((await get(w, 'f1')).j.equals(pic(1)));
  assert.equal(F.sweep(now - day).length, 0); assert.equal(F.sweep(now + day).length, 1); await w.app.close();
});
test('Zeitplan: Wochentage, Zeitzone und nachgeholte Termine', () => {
  const c = { ...DEFAULT, days: [1, 4], time: '02:30' }; // Montag und Donnerstag
  assert.equal(dueSlot(c, Date.parse('2027-01-04T01:29:00Z')), '2026-12-31 02:30'); assert.equal(dueSlot(c, Date.parse('2027-01-04T01:30:00Z')), '2027-01-04 02:30');
  assert.equal(dueSlot(c, Date.parse('2027-07-05T00:30:00Z')), '2027-07-05 02:30'); assert.equal(dueSlot({ ...c, days: [] }), null);
});

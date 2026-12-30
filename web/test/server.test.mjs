// App-Seite gegen den echten Server aus ../server: mehrere Geräte, Funklöcher, Rechte. Läuft nur, wenn der Server im Repository liegt.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import { Cloud, WRAP, applyOps } from '../src/cloud.js'; import * as A from '../src/abgleich.js'; import * as M from '../src/model.js'; import { demoProject } from '../src/demo.js';
const app = new URL('../../server/src/app.js', import.meta.url), skip = !fs.existsSync(app) && 'ohne Server', PW = 'geheim-genug-1', wait = ms => new Promise(r => setTimeout(r, ms));
const rnd = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296), log = process.env.RS_LOG ? console.log : () => {};

async function boot() {
  const { createApp } = await import(app), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-')), s = createApp({ data: dir + '/d', backups: dir + '/b', control: dir + '/c', version: '1', adminDir: 'admin', setupCode: () => 'ABCD', log() {} });
  await new Promise(r => s.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${s.server.address().port}`;
  const call = async (m, p, b, t) => { const r = await fetch(base + '/api' + p, { method: m, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: b && JSON.stringify(b) }), j = await r.json().catch(() => null); assert.ok(r.ok, `${m} ${p} ${r.status} ${JSON.stringify(j)}`); return j; };
  const chef = (await call('POST', '/setup', { code: 'ABCD', user: 'chef', name: 'Chef', password: PW })).token;
  const add = async user => { await call('POST', '/register', { user, name: user.toUpperCase(), password: PW }); const id = (await call('GET', '/admin/users', null, chef)).users.find(u => u.user === user).id; await call('PATCH', '/admin/users/' + id, { status: 'active', canCreate: true }, chef); return id; };
  return { base, call, chef, add, rights: (pid, uid, areas) => call('PUT', `/admin/projects/${pid}/members/${uid}`, { areas }, chef), close: () => s.close() };
}
/** Ein Handy; net.p: Wahrscheinlichkeit, dass eine Anfrage oder ihre Antwort verloren geht. */
function phone(S, net = { p: 0, r: Math.random }) {
  const disk = new Map(), P = { notes: [], ops: [], net }; let acc;
  const f = async (u, o) => { if (net.down || net.r() < net.p) throw new TypeError('weg'); const r = await fetch(u.replace('https://s.test', S.base), { ...o, cache: undefined, credentials: undefined }); if (net.r() < net.p) throw new TypeError('Antwort weg'); return r; };
  const mk = () => new Cloud({ save: (i, j) => (disk.set(i, j), true), remove: i => disk.delete(i), saveAccount: a => (acc = JSON.stringify(a)), fetch: f }, { change() {}, foreign: (r, o) => P.ops.push([r, o]), note: t => P.notes.push(t), idle: async () => {} });
  P.c = mk(); P.disk = disk; P.login = u => P.c.login('https://s.test', u, PW, 'Test'); P.restart = () => { P.c.stop(); P.c = mk(); P.c.restore(JSON.parse(acc), [...disk.values()].map(t => JSON.parse(t)).filter(w => w.format === WRAP)); }; return P;
}
const view = (p, perms) => [...A.toFlat(p).values()].filter(o => A.canSee(perms, o.k, o.d)).map(o => ({ ...o, d: o.k === 'line' ? { ...o.d, pts: o.d.pts.length } : o.d })).sort((a, b) => (a.id < b.id ? -1 : 1));

/** Eine zufällige Bearbeitung, wie die Oberfläche sie zulässt. */
function act(p, perms, R) {
  const f = p.floors[Math.floor(R() * p.floors.length)], pick = a => a[Math.floor(R() * a.length)], can = (k, d) => A.canEdit(perms, k, d); let o; const n = Math.floor(R() * 13), room = pick(f.rooms);
  if (n < 2 && (o = pick(f.devices.filter(d => can('device', d))))) { o.note = 'n' + Math.floor(R() * 99); return 'Notiz'; }
  if (n < 4 && room) { const types = ['steckdose', 'aus', 'lampe', 'lan', 'heizkoerper', 'kalt'].filter(t => can('device', { type: t })); if (types.length) { const e = room.pts[0]; M.addDevice(f, pick(types), { x: e.x + 20 + R() * 100, y: e.y + 20 + R() * 100 }, {}); return 'Bauteil neu'; } }
  if (n === 4 && (o = pick(f.devices.filter(d => can('device', d))))) { M.removeObj(f, 'devices', o); return 'Bauteil weg'; }
  if (n === 5 && (o = pick(f.devices.filter(d => d.edge != null && can('device', d))))) { o.off = M.fitOff(400, Math.round(R() * 300), 8); return 'Bauteil verschoben'; }
  if (!can('room') || !room) return null;
  if (n === 6) { M.moveRoom(f, room, Math.round(R() * 60 - 30), Math.round(R() * 60 - 30)); return 'Raum verschoben'; }
  if (n === 7) { M.rotateRoom(f, room); return 'Raum gedreht'; }
  if (n === 8) { M.setEdgeLength(f, room, 0, 250 + Math.round(R() * 200)); return 'Wandlänge'; }
  if (n === 9 && f.rooms.length > 2) { M.removeObj(f, 'rooms', room); return 'Raum weg'; }
  if (n === 10) { M.addRoom(f, { name: 'R' + Math.floor(R() * 99), pts: M.rect(900 + R() * 100, 0, 300, 250) }); return 'Raum neu'; }
  if (n === 11 && can('opening') && room) { const e = room.pts, m = { x: (e[0].x + e[1].x) / 2, y: (e[0].y + e[1].y) / 2 }; M.addOpening(f, 'fenster', m); return 'Fenster neu'; }
  room.name = 'N' + Math.floor(R() * 99); return 'Raumname';
}

test('Drei Geräte mit verschiedenen Rechten arbeiten durcheinander, Funk fällt ständig aus: am Ende sehen alle dasselbe', { skip, timeout: 120000 }, async () => {
  const S = await boot(), ids = [await S.add('anna'), await S.add('ben'), await S.add('cem')], runs = Number(process.env.RS_RUNS || 12), odd = new Map();
  const P = [phone(S), phone(S), phone(S)]; for (const [i, u] of ['anna', 'ben', 'cem'].entries()) await P[i].login(u);
  for (let run = 0; run < runs; run++) {
    const R = rnd(run * 7919 + 5), d = { ...demoProject(), id: M.uid() }; P.forEach(p => { p.net.p = 0; p.net.r = R; p.notes = []; });
    let rec = [await P[0].c.publish(d)]; await P[0].c.sync(rec[0]); const areas = [A.fullPerms(), { ...A.fullPerms(1), strom: 2, licht: 2 }, { ...A.fullPerms(2), heizung: 0, strom: 1, licht: 0 }]; for (const i of [1, 2]) { await S.rights(d.id, ids[i], areas[i]); await P[i].c.refresh(); rec[i] = await P[i].c.fetchProject(d.id, true); }
    for (let s = 0; s < 70; s++) {
      const i = Math.floor(R() * 3); P[i].net.p = 0.25; rec[i] = P[i].c.recs.get(d.id); const what = act(rec[i].project, rec[i].state.perms, R); P[i].c.store(rec[i]); log(run, s, i, what, rec[i].pending);
      if (R() < .12) { P[i].restart(); rec[i] = P[i].c.recs.get(d.id); } if (R() < .4) await P[i].c.sync(rec[i]).catch(e => assert.equal(e.code, 'offline', e.stack));
    }
    P.forEach(p => (p.net.p = 0)); for (let k = 0; k < 3; k++) for (const i of [0, 1, 2]) await P[i].c.sync(rec[i]);
    const srv = await S.call('GET', `/admin/projects/${d.id}/export`, null, S.chef);
    for (const i of [0, 1, 2]) { const perms = rec[i].state.perms, r = rec[i]; assert.equal(r.pending, 0, `Lauf ${run}, Gerät ${i}: ${r.pending} offen`); assert.deepEqual(view(P[i].c.full(r), perms), view(srv, perms), `Lauf ${run}, Gerät ${i}`); P[i].restart(); assert.equal(P[i].c.recs.get(d.id).pending, 0); }
    for (const [i, p] of P.entries()) for (const n of p.notes) odd.set(i + ' ' + n, (odd.get(i + ' ' + n) || 0) + 1);
    await S.call('DELETE', `/projects/${d.id}`, null, P[0].c.account.token); for (const p of P) { const r = p.c.recs.get(d.id); if (r) p.c.detach(r); p.disk.delete(d.id); }
  }
  if (process.env.RS_NOTES) console.log([...odd].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${n}x ${t}`).join('\n')); await S.close();
});

test('Live: Änderung erscheint beim anderen, Rückgängig lässt Fremdes stehen, Entzug beendet den Abgleich', { skip, timeout: 60000 }, async () => {
  const S = await boot(), ben = await S.add('ben'), a = phone(S), b = phone(S); await a.login('chef'); await b.login('ben'); const d = demoProject(), ra = await a.c.publish(d); await S.rights(d.id, ben, A.fullPerms()); await b.c.refresh(); const rb = await b.c.fetchProject(d.id, true);
  const until = async f => { for (let i = 0; i < 400; i++) { if (f()) return; await wait(20); } assert.fail('' + f); }; a.c.watch(ra); b.c.watch(rb); await until(() => ra.online?.length || rb.online?.length);
  const before = structuredClone(ra.project); ra.project.floors[0].rooms[0].name = 'Salon'; a.c.store(ra); a.c.edited(ra); await until(() => rb.project.floors[0].rooms[0].name === 'Salon');
  a.ops.length = 0; rb.project.floors[0].rooms[1].name = 'Von Ben'; b.c.store(rb); b.c.edited(rb); await until(() => ra.project.floors[0].rooms[1].name === 'Von Ben');
  const u = applyOps(before, a.ops.flatMap(x => x[1])); ra.project.floors = u.floors; a.c.store(ra); a.c.edited(ra); await until(() => rb.project.floors[0].rooms[0].name === before.floors[0].rooms[0].name); assert.equal(rb.project.floors[0].rooms[1].name, 'Von Ben');
  await S.rights(d.id, ben, { ...A.fullPerms(1), heizung: 0 }); await until(() => rb.state.perms.strom === 1); assert.ok(!rb.project.floors[0].devices.some(x => x.type === 'heizkoerper'));
  await S.call('DELETE', `/admin/projects/${d.id}/members/${ben}`, null, S.chef); await until(() => rb.dead); assert.ok(b.disk.has(d.id)); a.c.stop(); b.c.stop(); await S.close();
});

test('Anmeldung in zwei Schritten am echten Server: Passwort allein genügt nicht mehr, jeder Code gilt einmal', { skip, timeout: 60000 }, async () => {
  const { otpCode } = await import(new URL('../../server/src/crypto.js', import.meta.url)), S = await boot(), p = phone(S); await p.login('chef'); const t = p.c.account.token, step = Math.floor(Date.now() / 30000);
  const { secret } = await S.call('POST', '/otp/start', { password: PW }, t); await S.call('POST', '/otp/confirm', { code: otpCode(secret, step) }, t);
  const q = phone(S), go = otp => q.c.login('https://s.test', 'chef', PW, 'Test', otp); await assert.rejects(go(), e => e.code === 'otp' && e.message.length > 10); await assert.rejects(go('000000'), e => e.code === 'otp_wrong'); await assert.rejects(go(otpCode(secret, step)), e => e.code === 'otp_wrong');
  assert.ok(!q.c.loggedIn); await go(otpCode(secret, step + 1)); assert.ok(q.c.loggedIn); await S.close();
});

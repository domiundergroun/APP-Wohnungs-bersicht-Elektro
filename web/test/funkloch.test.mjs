// Schlechte und abreißende Verbindung, mehrere Personen gleichzeitig im selben Projekt, gegen den echten Server.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as A from '../src/abgleich.js'; import * as M from '../src/model.js'; import { demoProject } from '../src/demo.js'; import { skip, PW, wait, rnd, boot, phone, view } from './echterserver.mjs';

const until = async (f, ms = 4000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; ) { if (await f()) return; await wait(15); } assert.fail(`Nach ${ms} ms noch nicht: ${f}`); };
const srv = (S, id) => S.call('GET', `/admin/projects/${id}/export`, null, S.chef), change = (p, r, f) => { f(r.project.floors[0], r.project); p.c.store(r); p.c.edited(r); };
/** Server mit einem Projekt, das mehrere Handys offen haben. */
async function team(n, more) {
  const S = await boot(), d = demoProject(), P = [], R = [], id = [];
  for (let i = 0; i < n; i++) { P.push(phone(S, undefined, more)); if (i) id[i] = await S.add('per' + i); await P[i].login(i ? 'per' + i : 'chef'); }
  R[0] = await P[0].c.publish(d); await P[0].c.sync(R[0]); for (let i = 1; i < n; i++) { await S.rights(d.id, id[i], A.fullPerms()); await P[i].c.refresh(); R[i] = P[i].c.recs.get(d.id) ?? (await P[i].c.fetchProject(d.id, true)); }
  return { S, P, R, pid: d.id, end: async () => { P.forEach(p => p.c.stop()); await S.close(); } };
}

test('Tote Verbindung, die niemand meldet: Ist das Netz zurück, geht die Änderung sofort hinaus', { skip, timeout: 30000 }, async () => {
  const { S, P: [a, b], R: [ra, rb], pid, end } = await team(2); a.c.watch(ra); b.c.watch(rb); await until(() => ra.online?.length);
  a.net.hang = true; change(a, ra, f => (f.rooms[0].name = 'Im Keller')); await wait(1300); assert.ok(ra.busy, 'hängt'); a.net.hang = false; await wait(2200); change(a, ra, f => (f.rooms[1].name = 'Auch im Keller'));
  a.c.nudge(); await until(() => rb.project.floors[0].rooms[0].name === 'Im Keller' && rb.project.floors[0].rooms[1].name === 'Auch im Keller'); assert.equal(ra.pending, 0); await end();
});
test('Hängt eine Anfrage, versucht es die App bald neu und wartet nur bei langsamem Netz länger', { skip, timeout: 30000 }, async () => {
  const { S, P: [a], R: [ra], end } = await team(1, { patience: 300 }); a.net.hang = true; change(a, ra, f => (f.rooms[0].name = 'Nun')); let t = Date.now(); await assert.rejects(a.c.sync(ra), e => e.code === 'offline'); assert.ok(Date.now() - t < 900); assert.equal(ra.pending, 1);
  a.net.hang = false; a.net.lag = 650; a.net.r = () => 1 - 1e-9; a.net.p = 0; await a.c.sync(ra).catch(() => a.c.sync(ra)); assert.equal(ra.pending, 0, 'langsames Netz kommt durch'); assert.equal((await srv(S, ra.project.id)).floors[0].rooms[0].name, 'Nun'); await end();
});
test('App geht gleich nach einer Bearbeitung in den Hintergrund: Die Änderung ist trotzdem beim Server', { skip, timeout: 30000 }, async () => {
  const { S, P: [a], R: [ra], pid, end } = await team(1); a.c.watch(ra); await until(() => ra.stale === false); change(a, ra, f => (f.rooms[0].name = 'Schnell noch')); a.c.sleep(); const t = Date.now(); await until(async () => (await srv(S, pid)).floors[0].rooms[0].name === 'Schnell noch', 700); assert.ok(Date.now() - t < 700); await end();
});
test('Anmeldung endet am Server: Bearbeitungen bleiben, auch nach einem Neustart, und gehen nach neuer Anmeldung hinüber', { skip, timeout: 30000 }, async () => {
  const { S, P: [, b], R: [, rb], pid, end } = await team(2), neu = PW + 'x'; b.c.watch(rb); await until(() => rb.stale === false);
  const zweit = phone(S); await zweit.login('per1'); await zweit.c.password(PW, neu); b.c.nudge(); await until(() => b.c.net === 'login'); assert.ok(!b.c.loggedIn);
  change(b, rb, f => (f.rooms[0].name = 'Ohne Anmeldung')); assert.equal(rb.pending, 1); b.restart(); assert.equal(b.c.net, 'login', 'nach dem Neustart ist klar, dass die Anmeldung abgelaufen ist'); const r = b.c.recs.get(pid); assert.equal(r.pending, 1); assert.equal(r.project.floors[0].rooms[0].name, 'Ohne Anmeldung');
  await b.c.login('https://s.test', 'per1', neu, 'Test'); await until(async () => (await srv(S, pid)).floors[0].rooms[0].name === 'Ohne Anmeldung'); await b.c.logout(); assert.equal(b.c.net, 'aus'); b.restart(); assert.equal(b.c.net, 'aus'); await end();
});
test('Derselbe Server unter neuer Adresse: Offline-Kopien gehören weiter dazu', { skip, timeout: 30000 }, async () => {
  const { S, P: [a], R: [ra], pid, end } = await team(1); a.net.down = true; change(a, ra, f => (f.rooms[0].name = 'Umgezogen')); a.net.down = false; const f = a.c.env.fetch; a.c.env.fetch = (u, o) => f(u.replace('https://haus.test', 'https://s.test'), o);
  await a.c.login('https://haus.test', 'chef', PW, 'Test'); assert.ok(a.c.mine(ra)); await until(async () => (await srv(S, pid)).floors[0].rooms[0].name === 'Umgezogen'); await end();
});
test('Fest hinterlegter Server zieht um: Anmeldung und offene Änderungen ziehen nach einem Update der App mit', { skip, timeout: 30000 }, async () => {
  const { S, P: [a], R: [ra], pid, end } = await team(1), neu = 'https://neu.test', f = a.c.env.fetch, sent = []; a.net.down = true; change(a, ra, f => (f.rooms[0].name = 'Nach dem Umzug')); a.net.down = false; a.c.stop();
  const start = (acc, home) => { const c = new a.c.constructor({ ...a.c.env, saveAccount: x => (c.acc = x), fetch: (u, o) => { sent.push([u, o.headers.Authorization]); return f(u.replace(neu, 'https://s.test'), o); } }, a.c.on); c.restore(acc, [...a.disk.values()].map(t => JSON.parse(t)), home); return c; }, acc = { ...a.c.account, pin: 'ab'.repeat(32) };
  const same = start(acc, 'https://s.test'); assert.equal(same.account.server, 'https://s.test'); assert.equal(same.acc, undefined); assert.equal(start(acc, '').account.server, 'https://s.test', 'ohne hinterlegten Server bleibt alles');
  const los = start({ ...acc, pin: '' }, neu); assert.equal(los.net, 'login'); assert.ok(!los.loggedIn, 'ohne gemerkten Schlüssel geht die Anmeldung nicht an eine neue Adresse'); assert.equal(los.recs.get(pid).pending, 1); assert.equal(sent.length, 0);
  const c = start(acc, neu); assert.ok(c.loggedIn && c.mine(c.recs.get(pid))); assert.equal(c.acc.server, neu); await c.refresh(); assert.ok(sent.every(([u]) => u.startsWith(neu))); assert.equal((await srv(S, pid)).floors[0].rooms[0].name, 'Nach dem Umzug'); assert.equal(JSON.parse(a.disk.get(pid)).server, neu); c.stop(); await end();
});
test('Zugeteilte Projekte liegen nach der Anmeldung von selbst auf dem Handy, abgewählte nicht', { skip, timeout: 30000 }, async () => {
  const S = await boot(), a = phone(S), no = new Set(), ben = await S.add('ben'); await a.login('chef'); const ds = [1, 2, 3].map(i => ({ ...demoProject(), id: M.uid(), name: 'P' + i })); for (const d of ds) { await a.c.publish(d); await S.rights(d.id, ben, A.fullPerms()); }
  const b = phone(S, undefined, { wants: id => !no.has(id) }); no.add(ds[1].id); await b.login('ben'); await until(() => b.disk.size === 2 && !b.c.filling); assert.deepEqual([...b.disk.keys()].sort(), [ds[0].id, ds[2].id].sort()); b.net.down = true; b.restart(); assert.equal(b.c.recs.get(ds[2].id).project.name, 'P3'); assert.equal(b.c.recs.get(ds[2].id).project.floors[0].rooms.length, ds[2].floors[0].rooms.length);
  b.net.down = false; const [x, y] = await Promise.all([b.c.fetchProject(ds[1].id, false), b.c.fetchProject(ds[1].id, true)]); assert.equal(x, y, 'gleichzeitiges Öffnen und Laden ergibt einen Datensatz'); assert.ok(y.keep); a.c.stop(); b.c.stop(); await S.close();
});
for (const old of [false, true]) test(`Auf die Startseite kommen nur eigene und zugeteilte Projekte, auch bei Admins (${old ? 'Server vor' : 'Server ab'} 2.3)`, { skip, timeout: 30000 }, async () => {
  const S = await boot(), ben = await S.add('ben'), b = phone(S), a = phone(S, undefined, { wants: () => true }), f = a.c.env.fetch, cut = o => (o.projects?.forEach(p => delete p.mine), o);
  if (old) a.c.env.fetch = async (u, o) => { const r = await f(u, o); return /\/api\/projects$/.test(u) && o.method === 'GET' ? { ok: r.ok, status: r.status, json: async () => cut(await r.json()), text: async () => JSON.stringify(cut(await r.json())) } : r; };
  const chef = (await S.call('GET', '/me', null, S.chef)).user.id, [x, y, z] = ['Bens Haus', 'Chefs Haus', 'Entzogen'].map(name => ({ ...demoProject(), id: M.uid(), name })); await b.login('ben'); await b.c.publish(x); await a.login('chef'); const ry = await a.c.publish(y); await a.c.publish(z); await S.rights(z.id, ben, A.fullPerms());
  await a.c.refresh(); await until(() => !a.c.filling); assert.deepEqual(a.c.list.map(e => [e.name, e.mine]).sort(), [['Bens Haus', false], ['Chefs Haus', true], ['Entzogen', true]]); assert.ok(!a.c.recs.has(x.id), 'keine Kopie von selbst'); assert.ok(a.c.shows(ry));
  // Über die Verwaltung geöffnet: bearbeitbar. Eine Änderung ohne Netz bleibt sichtbar, bis sie übertragen ist, danach verschwindet die Kopie
  const rx = await a.c.fetchProject(x.id, true); assert.ok(!a.c.shows(rx)); a.net.down = true; change(a, rx, f => (f.rooms[0].name = 'Vom Chef')); assert.ok(a.c.shows(rx)); a.net.down = false; await a.c.refresh(); assert.ok(!a.c.recs.has(x.id) && !a.disk.has(x.id)); assert.equal((await srv(S, x.id)).floors[0].rooms[0].name, 'Vom Chef');
  // Zugeteilt: steht auf der Startseite und kommt von selbst aufs Handy
  await S.rights(x.id, chef, A.fullPerms()); await a.c.refresh(); await until(() => a.disk.has(x.id)); assert.ok(a.c.shows(a.c.recs.get(x.id)));
  // Entzogen: verschwindet von der Startseite, die Kopie bleibt liegen. Mit offenen Änderungen bleibt es sichtbar
  await b.c.refresh(); const rz = await b.c.fetchProject(z.id, true); assert.ok(b.c.shows(rz)); await S.call('DELETE', `/admin/projects/${z.id}/members/${ben}`, null, S.chef); await b.c.refresh(); assert.ok(rz.dead && !b.c.shows(rz) && b.disk.has(z.id)); rz.pending = 1; assert.ok(b.c.shows(rz)); b.c.store(rz);
  await S.rights(z.id, ben, A.fullPerms()); await b.c.refresh(); assert.ok(!rz.dead && b.c.shows(rz), 'wieder freigegeben');
  // Zwei Konten auf einem Handy, beide im selben Projekt: Die Kopie des anderen weicht erst, wenn alles übertragen ist
  b.net.down = true; change(b, rz, f => (f.rooms[0].name = 'Ben unterwegs')); await b.c.logout(); b.net.down = false; await b.login('chef'); assert.ok(b.c.shows(rz) && !b.c.mine(rz)); await b.c.logout(); await b.login('ben'); await b.c.refresh(); assert.equal((await srv(S, z.id)).floors[0].rooms[0].name, 'Ben unterwegs'); await b.c.logout(); await b.login('chef'); assert.ok(!b.c.recs.has(z.id)); assert.ok(b.c.entry(z.id).mine); a.c.stop(); b.c.stop(); await S.close();
});
test('Drei Personen arbeiten gleichzeitig, jede Verbindung reißt ständig ab: Nichts geht verloren, alle sehen am Ende dasselbe', { skip, timeout: 120000 }, async () => { // RS_SEEDS=1,2,3: andere Abläufe
  for (const seed of (process.env.RS_SEEDS ?? '3,11').split(',').map(Number)) {
    const { S, P, R, pid, end } = await team(3, { patience: 250 }), X = rnd(seed), mine = P.map(() => new Map()), n = R[0].project.floors[0].rooms.length; P.forEach((p, i) => { p.net.r = X; p.c.watch(R[i]); });
    for (let s = 0; s < 60; s++) {
      const i = s % 3, p = P[i], q = X(); p.net.hang = q < .25; p.net.down = q > .7; p.net.p = .15; p.net.lag = 60;
      change(p, R[i], f => { const room = f.rooms[Math.floor(X() * n)], k = X(); // jeder setzt eigene Bauteile, beschriftet sie und benennt Räume um
        if (k < .6) { const d = M.addDevice(f, ['steckdose', 'aus', 'lan'][i], { x: room.pts[0].x + 20 + X() * 90, y: room.pts[0].y + 20 + X() * 90 }, {}); mine[i].set(d.id, d.note = `${i}-${s}`); } else if (k < .8 && mine[i].size) { const id = [...mine[i].keys()][Math.floor(X() * mine[i].size)]; mine[i].set(id, M.byId(f.devices, id).note = `${i}-${s}b`); } else room.name = `R${i}-${s}`; });
      if (X() < .15) { p.c.stop(); p.restart(); R[i] = p.c.recs.get(pid); p.c.watch(R[i]); } else if (X() < .2) p.c.nudge(); await wait(40 + X() * 120);
    }
    for (const p of P) Object.assign(p.net, { hang: false, down: false, p: 0, lag: 0 }); for (const p of P) p.c.nudge(); await until(() => R.every(r => r.pending === 0), 8000); let rev; await until(async () => { const k = R.map(r => r.state.since).join(); if (rev === k && new Set(R.map(r => r.state.since)).size === 1) return true; rev = k; await wait(200); }, 8000);
    const end1 = await srv(S, pid); for (const [i, r] of R.entries()) assert.deepEqual(view(P[i].c.full(r), r.state.perms), view(end1, r.state.perms), `Lauf ${seed}, Handy ${i}`);
    for (const [i, m] of mine.entries()) for (const [id, note] of m) assert.equal(M.byId(end1.floors[0].devices, id)?.note, note, `Lauf ${seed}: Bauteil von Handy ${i}`); await end();
  }
});

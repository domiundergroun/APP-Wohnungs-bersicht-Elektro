import { test } from 'node:test'; import assert from 'node:assert/strict';
import { Cloud, serverUrl, applyOps, WRAP } from '../src/cloud.js'; import * as A from '../src/abgleich.js'; import * as M from '../src/model.js'; import { demoProject } from '../src/demo.js';

import { fakeServer } from './ersatzserver.mjs';

function phone(S) {
  const disk = new Map(), notes = [], foreign = []; let acc = null;
  const env = { save: (i, j) => (disk.set(i, j), true), remove: i => disk.delete(i), saveAccount: a => (acc = a && JSON.stringify(a)), fetch: S.fetch };
  const mk = () => new Cloud(env, { change() {}, foreign: (r, o) => foreign.push(o), note: t => notes.push(t), idle: async () => {} });
  const P = { disk, notes, foreign, c: mk(), restart() { P.c.stop(); P.c = mk(); P.c.restore(JSON.parse(acc), [...disk.values()].map(t => JSON.parse(t)).filter(w => w.format === WRAP)); return P.c; } }; return P;
}
const login = p => p.c.login('https://s.test', 'a', 'geheim-geheim', 'Test');
const until = async (f, ms = 3000) => { for (let t = 0; t < ms; t += 5) { if (f()) return; await new Promise(r => setTimeout(r, 5)); } assert.fail('Zeit abgelaufen: ' + f); };

test('Serveradresse: IP, Name, Port und Schreibweisen', () => {
  for (const [a, b] of [['192.0.2.7', 'https://192.0.2.7'], [' http://192.0.2.7/admin ', 'https://192.0.2.7'], ['Haus.example:8443', 'https://haus.example:8443'], ['2001:db8::1', 'https://[2001:db8::1]'], ['', null], ['a b', null], ['user@host', null]]) assert.equal(serverUrl(a), b, a);
});
test('Anmelden: falsches Passwort zeigt die Meldung des Servers, ohne Netz eine eigene', async () => {
  const S = fakeServer(), p = phone(S); await assert.rejects(p.c.login('https://s.test', 'a', 'x', ''), /stimmt nicht/); S.down = true; await assert.rejects(login(p), /Keine Verbindung/); assert.equal(p.c.loggedIn, false);
});
test('Online stellen, auf zweitem Gerät öffnen: gleicher Inhalt, keine offenen Änderungen', async () => {
  const S = fakeServer(), a = phone(S), b = phone(S), d = demoProject(); await login(a); await login(b); const ra = await a.c.publish(d); await a.c.sync(ra); assert.equal(ra.pending, 0);
  await b.c.refresh(); const rb = await b.c.fetchProject(d.id, true); assert.equal(rb.pending, 0); assert.ok(A.same([...A.toFlat(rb.project).values()].sort((x, y) => x.id < y.id ? -1 : 1), [...A.toFlat(d).values()].sort((x, y) => x.id < y.id ? -1 : 1)));
  const c2 = b.restart(); assert.equal(c2.recs.get(d.id).pending, 0, 'nach Neustart nichts offen');
});
test('Antwort beim Hochladen geht verloren: zweiter Versuch legt kein doppeltes Projekt an', async () => {
  const S = fakeServer(), a = phone(S), d = demoProject(); await login(a); S.lose = 1; await assert.rejects(a.c.publish(d)); d.floors[0].devices[0].note = 'neu'; const r = await a.c.publish(d); assert.equal(S.projects.size, 1); await a.c.sync(r);
  assert.equal(S.projects.get(d.id).flat.get(d.floors[0].devices[0].id).d.note, 'neu');
});
test('Zwei Geräte gleichzeitig, eines davon lange offline und neu gestartet: beide Änderungen bleiben', async () => {
  const S = fakeServer(), a = phone(S), b = phone(S), d = demoProject(); await login(a); await login(b); let ra = await a.c.publish(d); await a.c.sync(ra); const rb = await b.c.fetchProject(d.id, true);
  S.down = true; const dv = ra.project.floors[0].devices; dv[0].note = 'A offline'; dv.push({ ...structuredClone(dv[1]), id: 'neu1' }); a.c.store(ra); assert.equal(ra.pending, 2); await assert.rejects(a.c.sync(ra)); assert.equal(a.c.net, 'offline');
  const c = a.restart(); ra = c.recs.get(d.id); assert.equal(ra.pending, 2, 'Änderungen überleben den Neustart'); S.down = false;
  rb.project.floors[0].devices[0].circuit = 'F9'; rb.project.floors[0].rooms[0].name = 'Salon'; await b.c.sync(rb); await c.refresh(); await b.c.sync(rb);
  for (const r of [ra, rb]) { const f = r.project.floors[0]; assert.equal(f.devices[0].note, 'A offline'); assert.equal(f.devices[0].circuit, 'F9'); assert.equal(f.rooms[0].name, 'Salon'); assert.ok(M.byId(f.devices, 'neu1')); assert.equal(r.pending, 0); }
});
test('Antwort beim Senden verloren: erneutes Senden verdoppelt nichts', async () => {
  const S = fakeServer(), a = phone(S), d = demoProject(); await login(a); const r = await a.c.publish(d); await a.c.sync(r); r.project.floors[0].devices.push({ ...structuredClone(r.project.floors[0].devices[0]), id: 'x1' });
  S.lose = 1; await assert.rejects(a.c.sync(r)); await a.c.sync(r); assert.equal(r.project.floors[0].devices.filter(q => q.id === 'x1').length, 1); assert.equal(r.pending, 0);
});
test('Offenes Projekt bekommt fremde Änderungen von selbst und verbindet sich nach einer Funkpause wieder', async () => {
  const S = fakeServer(), a = phone(S), b = phone(S), d = demoProject(); await login(a); await login(b); const ra = await a.c.publish(d), rb = await b.c.fetchProject(d.id, true); a.c.watch(ra); await until(() => ra.online?.length);
  rb.project.name = 'Neuer Name'; await b.c.sync(rb); await until(() => ra.project.name === 'Neuer Name'); assert.ok(a.foreign.length);
  S.down = true; await until(() => a.c.net === 'offline'); ra.project.floors[0].name = 'EG'; a.c.store(ra); S.down = false; a.c.nudge(); await until(() => S.projects.get(d.id).flat.get(d.floors[0].id).d.name === 'EG'); a.c.stop();
});
test('Nur ansehen: abgelehnte Änderung wird zurückgenommen und erklärt', async () => {
  const S = fakeServer(), a = phone(S), d = demoProject(); await login(a); const r = await a.c.publish(d); await a.c.sync(r); S.perms = A.fullPerms(1); const id = r.project.floors[0].devices[0].id, z = r.project.floors[0].devices[0].z; r.project.floors[0].devices[0].z = 77; await a.c.sync(r);
  assert.equal(M.byId(r.project.floors[0].devices, id).z, z); assert.match(a.notes[0], /fehlt dir das Recht/); assert.equal(r.pending, 0); assert.equal(a.c.perms(r).strom, 1);
});
test('Projekt gelöscht oder Zugriff entzogen: Kopie mit offenen Änderungen bleibt liegen', async () => {
  const S = fakeServer(), a = phone(S), d = demoProject(); await login(a); const r = await a.c.publish(d); r.project.name = 'meins'; a.c.store(r); S.projects.clear(); await a.c.refresh(); assert.equal(r.dead, 'gone'); assert.ok(a.disk.has(d.id)); assert.equal(a.c.detach(r).name, 'meins');
});
test('Ohne Offline-Kopie bleibt nur liegen, was noch nicht übertragen ist', async () => {
  const S = fakeServer(), a = phone(S), b = phone(S), d = demoProject(); await login(a); await a.c.publish(d); await login(b); const r = await b.c.fetchProject(d.id, false); b.c.watch(r); assert.ok(!b.disk.has(d.id));
  S.down = true; r.project.name = 'offline geändert'; b.c.store(r); b.c.leave(); assert.ok(b.disk.has(d.id)); const c = b.restart(); S.down = false; await c.refresh(); assert.ok(!b.disk.has(d.id)); assert.equal(S.projects.get(d.id).flat.get('meta').d.name, 'offline geändert');
});
test('Nicht darstellbare Objekte werden beiseitegelegt und nicht für alle gelöscht', async () => {
  const S = fakeServer(), a = phone(S), d = demoProject(); await login(a); const r = await a.c.publish(d); const p = S.projects.get(d.id), o = [...p.flat.values()].find(x => x.k === 'opening'); o.d.edge = 99; o.rev = ++p.rev; await a.c.sync(r);
  assert.ok(!r.project.floors[0].openings.some(x => x.id === o.id)); assert.equal(r.pending, 0); const c = a.restart(), q = c.recs.get(d.id); assert.equal(q.pending, 0); q.project.name = 'z'; await c.sync(q); assert.ok(p.flat.has(o.id));
});
test('Rückgängig nimmt nur die eigene Änderung zurück', () => {
  const p = demoProject(), before = structuredClone(p); p.floors[0].devices[0].note = 'eigene'; const own = structuredClone(p); p.floors[0].devices[1].note = 'fremd'; p.floors[0].rooms[0].name = 'fremd';
  const ops = A.diff(A.toFlat(own), A.toFlat(p)), u = applyOps(before, ops); assert.ok(!u.floors[0].devices[0].note); assert.equal(u.floors[0].devices[1].note, 'fremd'); assert.equal(u.floors[0].rooms[0].name, 'fremd');
});

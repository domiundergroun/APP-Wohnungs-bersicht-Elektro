import { test } from 'node:test'; import assert from 'node:assert/strict';
import { Cloud, serverUrl, applyOps, WRAP } from '../src/cloud.js'; import * as A from '../src/abgleich.js'; import * as M from '../src/model.js'; import { demoProject } from '../src/demo.js';

import { fakeServer } from './ersatzserver.mjs';

function phone(S) {
  const disk = new Map(), notes = [], foreign = []; let acc = null;
  const env = { save: (i, j) => (disk.set(i, j), true), remove: i => disk.delete(i), saveAccount: a => (acc = a && JSON.stringify(a)), fetch: S.fetch, probe: S.probe };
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

// ---------- Den richtigen Server erkennen ----------
import { address, codeOf, invitation, inviteOf, fits, isPreset, startPassword } from '../src/vertrauen.js';
const PIN = 'a1b2c3d4'.repeat(8), OTHER = '0f'.repeat(32);
test('Adresse oder Einladung: Port, Prüfcode und Schreibweisen', () => {
  const S = 'https://192.0.2.7';
  assert.deepEqual(address('192.0.2.7'), { servers: [S + ':8443', S], code: '' }); assert.deepEqual(address('192.0.2.7:443'), { servers: [S], code: '' }); assert.deepEqual(address(' https://haus.example:9000/x '), { servers: ['https://haus.example:9000'], code: '' });
  assert.deepEqual(address('2001:db8::1').servers, ['https://[2001:db8::1]:8443', 'https://[2001:db8::1]']); assert.deepEqual(address('[2001:db8::1]:9000').servers, ['https://[2001:db8::1]:9000']);
  const inv = inviteOf(S + ':8443', PIN); assert.equal(inv, '192.0.2.7:8443#a1b2-c3d4-a1b2-c3d4-a1b2-c3d4-a1b2-c3d4'); assert.equal(codeOf(PIN).length, 39);
  const text = `Zugang zu Raumader Adresse: ${inv.toUpperCase()} Benutzername: anna Startpasswort: x`; assert.deepEqual(address(text), { servers: [S + ':8443'], code: PIN.slice(0, 32) });
  // Zum voreingestellten Server steht nur der Prüfcode in der Einladung, die App ergänzt die Adresse. Ältere Einladungen mit Adresse gelten weiter
  const kurz = `Zugang zu Raumader\n\nIn der App „Anmelden“ antippen.\n\nPrüfcode: ${codeOf(PIN)}\nBenutzername: anna\nStartpasswort: ab-cd\n\nBeim ersten Anmelden`; for (const home of ['192.0.2.7:8443', '192.0.2.7:8443#' + codeOf(OTHER)]) for (const t of [kurz, kurz.replaceAll('\n', ''), kurz.replaceAll('\n', ' ')]) assert.deepEqual(invitation(t, home), { server: inv, user: 'anna', password: 'ab-cd' });
  assert.deepEqual(invitation(kurz, ''), { server: '', user: 'anna', password: 'ab-cd' }); assert.ok(isPreset('https://192.0.2.7:8443', '192.0.2.7:8443') && isPreset('https://192.0.2.7:8443', inv) && !isPreset('https://192.0.2.8:8443', inv) && !isPreset('https://192.0.2.7:8443', '') && !isPreset('', ''));
  for (const t of [inv, '192.0.2.7', '192.0.2.7:8443', 'https://192.0.2.7:8443/']) assert.ok(fits(t, '192.0.2.7:8443'), t); for (const t of ['192.0.2.8:8443', '192.0.2.7:9000', 'boese.example#' + codeOf(PIN), 'Unsinn?']) assert.ok(!fits(t, '192.0.2.7:8443'), t); assert.ok(fits('192.0.2.8', ''));
  const brief = `Zugang zu Raumader\n\nAdresse: ${inv}\nBenutzername: anna\nStartpasswort: ab-cd\n\nBeim ersten Anmelden legst du ein eigenes Passwort fest.`, want = { server: inv, user: 'anna', password: 'ab-cd' }; for (const by of ['\n', ' ', '']) assert.deepEqual(invitation(brief.replaceAll('\n', by)), want); // ein Eingabefeld verschluckt Zeilenumbrüche
  assert.deepEqual(invitation(`Adresse: ${inv}\n\nDanach „Zugang beantragen“ antippen.`.replaceAll('\n', '')), { server: inv, user: '', password: '' }); for (const t of ['anna', '192.0.2.7', inv, '']) assert.equal(invitation(t), null);
  assert.deepEqual(address(`192.0.2.7:8443#${PIN}`), { servers: [S + ':8443'], code: PIN }); for (const t of ['', 'a b', '192.0.2.7#abcd', '192.0.2.7:8443#' + PIN + 'ff', '192.0.2.7#' + '-'.repeat(40)]) assert.equal(address(t), null, t);
  assert.match(startPassword(), /^([a-z2-9]{4}-){3}[a-z2-9]{4}$/); assert.notEqual(startPassword(), startPassword());
});
test('Erste Anmeldung mit Startpasswort: Server wird ohne Zutun erkannt, danach muss ein eigenes Passwort her', async () => {
  const S = fakeServer(), p = phone(S); Object.assign(S, { pin: PIN, start: 'geheim-geheim', mustChange: true, only: 'https://192.0.2.7:8443' });
  await assert.rejects(p.c.reach('192.0.2.7', 'falsch'), e => e.code === 'start' && /Compose/.test(e.message)); await assert.rejects(p.c.reach('192.0.2.7'), e => e.code === 'start'); assert.equal(S.calls.length, 0, 'bis hierhin nichts gesendet');
  const r = await p.c.reach('192.0.2.7', ' geheim-geheim '); assert.deepEqual([r.how, r.server, r.pin, r.password], ['proof', 'https://192.0.2.7:8443', PIN, 'geheim-geheim']);
  await p.c.login(r.server, 'admin', r.password, 'Test', '', r.pin); assert.ok(p.c.locked); assert.equal(p.c.net, 'change'); assert.ok(!S.calls.some(c => c[1] === '/projects'));
  const c = p.restart(); assert.ok(c.locked, 'gilt auch nach einem Neustart'); await assert.rejects(c.password('x', 'neu-neu-neu-1'), /bisherige/); assert.ok(c.locked); await c.password('geheim-geheim', 'neu-neu-neu-1'); assert.ok(!c.locked); assert.equal(c.net, 'online'); await c.refresh(); assert.ok(S.calls.some(x => x[1] === '/projects'));
});
test('Ein Server, der sich dazwischensetzt, bekommt weder Startpasswort noch Anmeldung', async () => {
  const S = fakeServer(), p = phone(S); Object.assign(S, { pin: OTHER, start: 'geheim-geheim' }); const real = S.probe;
  S.probe = p.c.env.probe = async u => { const n = new URL(u).searchParams.get('n'); S.pin = PIN; const r = await real(u); S.pin = OTHER; assert.equal(n.length, 32); return { ...r, pin: OTHER }; }; // reicht den Nachweis des echten Servers weiter
  await assert.rejects(p.c.reach('192.0.2.7', 'geheim-geheim'), e => e.code === 'start'); assert.equal(S.calls.length, 0);
});
test('Unbekannter Server: Prüfcode aus der Einladung entscheidet, sonst fragt die App nach; anerkanntes Zertifikat geht ohne', async () => {
  const S = fakeServer(), p = phone(S); S.pin = PIN; const r = await p.c.reach('192.0.2.7:8443', 'geheim-geheim'); assert.equal(r.how, 'ask'); assert.equal(r.changed, false);
  assert.equal((await p.c.reach(inviteOf('https://192.0.2.7:8443', PIN))).how, 'code'); await assert.rejects(p.c.reach(inviteOf('https://192.0.2.7:8443', OTHER)), e => e.code === 'pin' && /Einladung/.test(e.message));
  S.pin = ''; const q = await p.c.reach('haus.example'); assert.deepEqual([q.how, q.pin], ['public', '']); S.junk = '<html>'; await assert.rejects(p.c.reach('haus.example'), /kein Raumader-Server/); S.down = true; await assert.rejects(p.c.reach('haus.example'), /Keine Verbindung/);
});
test('Gemerkter Schlüssel passt plötzlich nicht mehr: nichts wird gesendet, Kopien bleiben, neu verbinden warnt', async () => {
  const S = fakeServer(), p = phone(S), d = demoProject(); S.pin = PIN; await p.c.login('https://192.0.2.7:8443', 'a', 'geheim-geheim', 'Test', '', PIN); await p.c.publish(d); assert.equal((await p.c.reach('192.0.2.7')).how, 'known');
  S.pin = OTHER; const n = S.calls.length; await assert.rejects(p.c.refresh(), e => e.code === 'pin' && /Prüfcode/.test(e.message)); assert.equal(p.c.net, 'pin'); assert.equal(S.calls.length, n); assert.ok(p.c.loggedIn && p.disk.has(d.id));
  const r = await p.c.reach('192.0.2.7:8443', 'geheim-geheim'); assert.deepEqual([r.how, r.changed, r.pin], ['ask', true, OTHER]); p.c.takePin('quatsch'); assert.equal(p.c.account.pin, PIN); p.c.takePin(OTHER); await p.c.refresh(); assert.equal(p.c.net, 'online');
});
test('Admin setzt ein neues Startpasswort: laufender Abgleich hält an und geht nach dem Wechsel weiter', async () => {
  const S = fakeServer(), p = phone(S), d = demoProject(); await login(p); const r = await p.c.publish(d); S.mustChange = true; await assert.rejects(p.c.sync(r), e => e.code === 'change'); assert.ok(p.c.locked && !p.c.mine(r)); r.project.floors[0].devices[0].note = 'offen'; p.c.store(r);
  await p.c.password('geheim-geheim', 'neu-neu-neu-1'); await p.c.refresh(); assert.equal(r.pending, 0); assert.equal(S.projects.get(d.id).flat.get(d.floors[0].devices[0].id).d.note, 'offen');
});
test('Backup laden und hochladen: Anmeldung und Prüfcode gehen mit, Abbruch ist kein Fehler', async () => {
  const S = fakeServer(), p = phone(S); S.pin = PIN; await p.c.login('https://192.0.2.7:8443', 'a', 'geheim-geheim', 'Test', '', PIN); const seen = [], E = p.c.env; E.download = async (...a) => (seen.push(a), { status: 200, body: '' }); E.upload = async (...a) => (seen.push(a), { status: 400, body: '{"error":"key","message":"Falscher Schlüssel."}' });
  assert.deepEqual(await p.c.file('/admin/backup/files/a.rmb', { name: 'a.rmb' }), {}); assert.equal(seen[0][0], 'https://192.0.2.7:8443/api/admin/backup/files/a.rmb'); assert.equal(seen[0][1].Authorization, 'Bearer T'); assert.equal(seen[0][2], PIN);
  await assert.rejects(p.c.file('/admin/backup/upload', { headers: { 'X-Backup-Password': 'x' } }), /Falscher Schlüssel/); assert.equal(seen[1][1]['X-Backup-Password'], 'x'); E.upload = async () => { throw Object.assign(new Error(), { code: 'cancel' }); }; assert.equal(await p.c.file('/x', {}), null);
});

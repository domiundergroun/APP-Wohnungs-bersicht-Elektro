// Dateien mit Passwort, Sicherung aller Projekte und Schutz vor präparierten Dateien
import test from 'node:test'; import assert from 'node:assert/strict';
import { lock, lockedFile, unlock } from '../src/geheim.js'; import * as M from '../src/model.js'; import { demoProject } from '../src/demo.js'; import { floorSvg } from '../src/plan2d.js'; import { report, csv } from '../src/export.js';
import { Cloud } from '../src/cloud.js'; import { fakeServer } from './ersatzserver.mjs';
const J = JSON.stringify, load = p => M.parseProject(J(p));

test('Datei mit Passwort: Inhalt unlesbar, richtiges Passwort öffnet, falsches und veränderte Dateien nicht', async () => {
  const p = J({ ...demoProject(), name: 'Haus Müller' }), t = await lock(p, 'Schlüssel 1'); assert.ok(!t.includes('Müller') && !t.includes('raumstrom'));
  const f = lockedFile(t); assert.equal(await unlock(f, 'Schlüssel 1'), p); assert.equal(await unlock(f, 'Schlüssel 1'.normalize('NFD')), p);
  await assert.rejects(unlock(f, 'schlüssel 1'), /Passwort stimmt nicht/);
  await assert.rejects(unlock({ ...f, n: f.n - 1 }, 'Schlüssel 1'), /Passwort stimmt nicht/); await assert.rejects(unlock({ ...f, daten: '???' }, 'Schlüssel 1'), /beschädigt/);
  const o = lockedFile(await lock(p, 'Schlüssel 1')); assert.ok(o.salt !== f.salt && o.iv !== f.iv && o.daten !== f.daten);
  assert.equal(lockedFile(p), null); assert.equal(lockedFile('kein json'), null);
  assert.throws(() => lockedFile(J({ ...f, n: 1e12 })), /beschädigt/); assert.throws(() => lockedFile(J({ ...f, v: 2 })), /neueren/);
});
test('Sicherung enthält alle Projekte unverändert', () => {
  const a = load(demoProject()), b = load(M.newProject('Zwei')), r = M.parseFile(M.backup([a, b])); assert.ok(r.backup); assert.deepEqual(r.projects, [a, b]);
  const s = M.parseFile(J(a)); assert.ok(!s.backup); assert.deepEqual(s.projects, [a]); assert.throws(() => M.parseFile('{"format":"raumader-sicherung","v":2}'), /neueren/); assert.throws(() => M.parseFile('{"format":"raumader-sicherung","v":1,"projects":[1]}'), /Projektdatei/);
});
const EVIL = '"><img src=x onerror=alert(1)><script>alert(2)</script>';
test('Präparierte Texte in Namen und Feldern landen nie als HTML in Plan oder Ausdruck', () => {
  const p = demoProject(); p.name = EVIL; for (const f of p.floors) { f.name = EVIL; for (const r of f.rooms) Object.assign(r, { name: EVIL, color: EVIL, floor: EVIL }); for (const d of f.devices) Object.assign(d, { circuit: EVIL, note: EVIL, w: EVIL, z: EVIL }); for (const l of f.lines) Object.assign(l, { note: EVIL, z: EVIL }); }
  const q = load(p), html = report(q) + floorSvg(q.floors[0], { dims: true }); assert.ok(!/<img|<script|onerror=alert\(1\)>/.test(html)); assert.ok(q.floors[0].rooms.every(r => /^#[0-9a-f]{6}$/i.test(r.color)));
  assert.ok(!/(^|;)"?[=+@]/m.test(csv({ ...q, floors: q.floors.map(f => ({ ...f, name: '=HYPERLINK("x")' })) })));
});
test('Werte vom Server mit falscher Art werden beiseitegelegt statt gezeichnet', () => {
  const p = load(demoProject()), f = p.floors[0], n = f.devices.length; f.devices[0].w = EVIL; f.devices[1].z = EVIL; f.rooms[0].color = EVIL; const inRoom = f.devices.filter(d => d.room === f.rooms[0].id).length, hid = M.takeHidden(p);
  assert.ok(hid.length >= 3 && f.devices.length <= n - 2 && inRoom >= 0); assert.ok(!floorSvg(f, {}).includes('<img')); assert.equal(M.withHidden(p, hid).floors[0].devices.length, n);
});
test('Kaputte Dateien: falsche Typen, riesige Zahlen, doppelte Kennungen, Übergröße', () => {
  const p = demoProject(), f = p.floors[0]; f.openings = { filter: 1 }; f.lines = 'x'; f.rooms.push({ ...structuredClone(f.rooms[0]) }); f.rooms.push({ id: 'riesig', pts: [{ x: 0, y: 0 }, { x: 1e300, y: 0 }, { x: 0, y: 5 }] }, null, 7); p.floors.push(null, 3);
  const q = load(p), g = q.floors[0], ids = [...g.rooms, ...g.devices].map(o => o.id); assert.equal(new Set(ids).size, ids.length); assert.ok(!g.rooms.some(r => r.id === 'riesig')); assert.equal(g.openings.length, 0); assert.equal(q.floors.length, demoProject().floors.length);
  assert.throws(() => M.parseProject(J({ ...M.newProject('x'), floors: Array(41000).fill({ rooms: [] }) })), /zu groß/); assert.equal({}.boese, undefined);
  assert.equal(load({ ...M.newProject('x'), id: '../../konto' }).id.length, 20); M.parseProject('{"format":"raumstrom","v":1,"__proto__":{"boese":1},"floors":[]}'); assert.equal({}.boese, undefined);
});
test('Anmeldung in zwei Schritten: erst nach dem Code gibt es ein Token', async () => {
  const S = fakeServer(); S.otp = '123456'; const c = new Cloud({ save: () => true, remove() {}, saveAccount() {}, fetch: S.fetch }, { change() {}, foreign() {}, note() {}, idle: async () => {} }), go = otp => c.login('https://s.test', 'a', 'geheim-geheim', 'T', otp);
  await assert.rejects(go(), e => e.code === 'otp'); assert.ok(!c.loggedIn); await assert.rejects(go('000000'), e => e.code === 'otp_wrong'); await go('123456'); assert.ok(c.loggedIn); assert.ok(!('otp' in S.calls[0][2]));
});

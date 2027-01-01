import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../src/model.js'; import * as B from '../src/umbau.js'; import { demoProject } from '../src/demo.js'; import { layPower, powered } from '../src/verlegen.js';
import { checkFloor } from '../src/pruefung.js'; import { materialList } from '../src/material.js'; import { connected, summary } from '../src/verbund.js'; import { drawFloor } from '../src/plan2d.js'; import { printPlans } from '../src/druck.js'; import { csv, report } from '../src/export.js'; import { area, edge } from '../src/geom.js';
import * as A from '../src/abgleich.js';

const house = () => { const p = M.newProject('Altbau'), f = p.floors[0], a = M.addRoom(f, { name: 'Stube', pts: M.rect(0, 0, 400, 400) }), b = M.addRoom(f, { name: 'Kammer', pts: M.rect(411.5, 0, 300, 400) }); return { p, f, a, b }; };
const holes = (f, r, i) => M.wallHoles(f)[`${r.id}:${i}`] ?? [];

test('Ansichten: Bestand zeigt alt und weg, Umbau zeigt alt und neu', () => {
  const { p, f } = house(), put = (x, bau) => Object.assign(M.addDevice(f, 'steckdose', { x, y: 1 }), bau && { bau }), a = put(60, 'alt'), w = put(160, 'weg'), n = put(260); assert.ok(B.isUmbau(p)); const ids = v => B.phaseFloor(f, v).devices.map(d => d.id);
  assert.deepEqual(ids('alt'), [a.id, w.id]); assert.deepEqual(ids('neu'), [a.id, n.id]); assert.equal(ids('alles').length, 3);
  f.lines.push({ id: 'l', type: 'nym315', note: '', bau: 'alt', pts: [{ x: 0, y: 0, dev: a.id }, { x: 9, y: 9, dev: w.id }] }); const l = B.phaseFloor(f, 'neu').lines[0]; assert.deepEqual(l.pts[1], { x: 160, y: 0 }); assert.equal(f.lines[0].pts[1].dev, w.id);
});
test('Wand entfernen: Lücke auf beiden Seiten, Altes daran kommt mit weg, Bestand zeigt die Wand noch', () => {
  const { f, a, b } = house(), s = Object.assign(M.addDevice(f, 'steckdose', { x: 412, y: 100 }), { bau: 'alt' }), n = M.addDevice(f, 'steckdose', { x: 399, y: 200 }), r = B.removeWall(f, a, 1, 200);
  assert.equal(r.nb, b); assert.equal(r.o.w, 400); assert.equal(r.n, 1); assert.equal(s.bau, 'weg'); assert.equal(holes(f, a, 1).length, 1); assert.equal(holes(f, b, 3).length, 1); assert.equal(holes(B.phaseFloor(f, 'alt'), a, 1).length, 0); assert.equal(holes(B.phaseFloor(f, 'neu'), b, 3)[0].z1, 250);
  assert.ok(checkFloor(f).some(q => q.dev === n && /Wand, die wegkommt/.test(q.text))); assert.equal(B.removeWall(f, a, 1, 200), null);
});
test('Leitung zu einer Wand, die wegkommt, endet im Umbau am letzten verbliebenen Bauteil', () => {
  const { f, a } = house(), put = (x, y) => Object.assign(M.addDevice(f, 'steckdose', { x, y }), { bau: 'alt' }), u = put(60, 1), v = put(200, 1), w = put(399, 200), q = d => ({ ...M.devPos(f, d), dev: d.id }), line = (id, ...pts) => f.lines.push({ id, type: 'nym315', note: '', bau: 'alt', pts });
  line('kette', q(u), { x: 100, y: 3 }, q(v), { x: 397, y: 3 }, q(w)); line('bleibt', q(u), q(v)); B.removeWall(f, a, 1, 200); assert.equal(w.bau, 'weg');
  const n = B.phaseFloor(f, 'neu').lines; assert.deepEqual(n.map(l => [l.id, l.pts.length]), [['kette', 3], ['bleibt', 2]]); assert.equal(B.phaseFloor(f, 'alt').lines[0].pts.length, 5); assert.equal(f.lines[0].pts.length, 5);
});
test('Lange Wand vor zwei Räumen: nur das Stück vor dem angetippten Raum kommt weg', () => {
  const p = M.newProject('x'), f = p.floors[0], flur = M.addRoom(f, { name: 'Flur', pts: M.rect(0, 0, 611.5, 150) }); M.addRoom(f, { name: 'A', pts: M.rect(0, 161.5, 300, 300) }); M.addRoom(f, { name: 'B', pts: M.rect(311.5, 161.5, 300, 300) });
  const s = B.wallSpan(f, flur, 2, 100); assert.equal(Math.round(s.b - s.a), 300); assert.equal(s.nb.name, 'B'); assert.equal(B.wallSpan(f, flur, 0, 100).nb, null);
});
test('Neue Wand: Raum wird geteilt, alles bleibt an seinem Platz', () => {
  const { f, a } = house(), ds = [[100, 1], [300, 1], [1, 200], [399, 300], [300, 399]].map(([x, y]) => M.addDevice(f, 'steckdose', { x, y })), l1 = M.addDevice(f, 'lampe', { x: 100, y: 200 }), l2 = M.addDevice(f, 'lampe', { x: 300, y: 200 }), win = M.addOpening(f, 'fenster', { x: 320, y: 1 }), at = ds.map(d => { const q = M.devPos(f, d); return [Math.round(q.x), Math.round(q.y)]; }), A0 = area(a.pts);
  const r = B.splitRoom(f, a, 0, { left: 180, thick: 11.5, name: 'Bad' }); assert.ok(!r.error, r.error); assert.deepEqual(ds.map(d => { const q = M.devPos(f, d); return [Math.round(q.x), Math.round(q.y)]; }), at);
  assert.equal(l1.room, a.id); assert.equal(l2.room, r.room.id); assert.equal(win.room, r.room.id); assert.ok(Math.abs(A0 - area(a.pts) - area(r.room.pts) - 400 * 11.5) < 1); assert.equal(f.rooms.length, 3);
  const w = r.wall; assert.equal(w.w, 400); assert.ok(M.neighbor(f, w)); assert.equal(holes(f, M.byId(f.rooms, w.room), w.edge).length, 0); assert.equal(holes(B.phaseFloor(f, 'alt'), M.byId(f.rooms, w.room), w.edge).length, 1);
  const before = JSON.stringify(f); assert.match(B.splitRoom(f, r.room, 0, { left: 100 }).error, /im Weg/); assert.equal(JSON.stringify(f), before); assert.ok(B.splitRoom(f, a, 0, { left: 5 }).error);
});
test('Neue Wand in L-Form und an jeder Wandseite', () => {
  for (const [i, left] of [[0, 120], [5, 80], [2, 100], [4, 120]]) { const p = M.newProject('L'), f = p.floors[0], r = M.addRoom(f, { name: 'L', pts: M.lshape(0, 0, 500, 400, 200, 150) }), A0 = area(r.pts), q = B.splitRoom(f, r, i, { left, thick: 10 }); assert.ok(!q.error, `${i}: ${q.error}`); const lost = A0 - area(r.pts) - area(q.room.pts); assert.ok(lost > 800 && lost < 5000, `${i}: ${lost}`); assert.ok(q.wall && M.neighbor(f, q.wall), `Wand ${i}`); }
});
test('Leitungen verlegen und Material: Bestand und Unbekanntes bleiben außen vor', () => {
  const p = demoProject(), f = p.floors[0]; B.allOld(p); p.umbau = 1; const n = f.lines.length, neu = M.addDevice(f, 'steckdose', { x: 200, y: 1 }), blind = Object.assign(M.addDevice(f, 'steckdose', { x: 300, y: 418 }), { blind: 1 });
  assert.ok(n); const r = layPower(f, f.rooms, { fresh: true }); assert.equal(f.lines.filter(l => l.bau === 'alt').length, n); assert.equal(r.lines, 1); assert.ok(powered(f).has(neu.id)); assert.ok(!powered(f).has(blind.id)); assert.ok(B.unknown(f).has(blind.id));
  const m = materialList(p), so = m.groups.find(g => g.name === 'Steckdosen und Auslässe').items; assert.deepEqual(so.map(i => i.qty), [2]); assert.ok(m.notes.some(t => /nur, was neu/.test(t)));
  assert.ok(!checkFloor(f).some(q => q.dev.bau === 'alt' && !q.bad)); for (const s of ['alles', 'alt', 'neu']) assert.match(printPlans(p, { stand: s }), /Maßstab/); assert.match(printPlans(p, {}), /Leitungsverlauf unbekannt/); assert.match(csv(p), /"Bestand"/); assert.match(report(p), /Leitungsverlauf unbekannt/);
});
test('Ohne Umbau ändert sich nichts an Plan und Liste', () => { const p = demoProject(), f = p.floors[0]; assert.ok(!B.isUmbau(p)); assert.equal(B.viewOf(p, f, 'alles'), f); assert.ok(!/#CF3329|#C99700/.test(drawFloor(f))); });
test('Neues bekommt den Stand der Ansicht', () => {
  const { f } = house(); let had = B.idsOf(f); const a = M.addDevice(f, 'aus', { x: 50, y: 1 }); B.tagNew(f, had, 'alt'); assert.equal(a.bau, 'alt'); assert.equal(a.blind, 1); had = B.idsOf(f); const c = { ...a, id: 'kopie' }; f.devices.push(c); B.tagNew(f, had, 'neu'); assert.ok(!c.bau && !c.blind); assert.equal(a.bau, 'alt');
});
test('Datei: Stand und Vermerk bleiben beim Import erhalten, Unsinn fällt weg', () => {
  const { p, f, a } = house(); p.umbau = 1; B.removeWall(f, a, 1, 200); Object.assign(M.addDevice(f, 'aus', { x: 50, y: 1 }), { bau: 'alt', blind: 1 }); M.addDevice(f, 'aus', { x: 90, y: 1 }).bau = 'quatsch'; const q = M.parseProject(JSON.stringify(p)), g = q.floors[0]; assert.equal(q.umbau, 1); assert.deepEqual(g.openings[0], f.openings[0]); assert.equal(g.devices[0].blind, 1); assert.ok(!('bau' in g.devices[1]));
});
test('Was zusammenhängt: Schalter, Steckdosen und Lampen eines Raums, aber nicht die ganze Wohnung', () => {
  const p = demoProject(), f = p.floors[0]; f.devices.forEach(d => (d.circuit = '')); const sw = f.devices.find(d => d.type === 'serie'), g = connected(f, { kind: 'devices', id: sw.id }), s = summary(f, g); assert.deepEqual(s.rooms, [M.byId(f.rooms, sw.room).name]); assert.equal(s.hub.type, 'verteiler'); assert.match(s.text, /Lampe/); assert.match(s.text, /Steckdose/); assert.ok(g.size < f.devices.length / 2);
  const box = f.devices.find(d => d.type === 'verteiler'); assert.equal(connected(f, { kind: 'devices', id: box.id }), null); const l = f.lines.find(l => g.has(l.id)); assert.deepEqual(connected(f, { kind: 'lines', id: l.id }), g);
  const x = house(), a = M.addDevice(x.f, 'steckdose', { x: 50, y: 1 }), b = M.addDevice(x.f, 'lampe', { x: 600, y: 200 }); assert.equal(connected(x.f, { kind: 'devices', id: a.id }).size, 1); a.circuit = 'f3'; b.circuit = 'F3'; assert.equal(connected(x.f, { kind: 'devices', id: a.id }).size, 2);
});
test('Abgleich: Wandstücke brauchen das Recht für Räume', () => { const t = { ...A.fullPerms(0), raeume: 1, oeffnungen: 2 }; assert.ok(!A.canEdit(t, 'opening', { type: 'wand' })); assert.ok(A.canEdit(t, 'opening', { type: 'tuer' })); assert.ok(A.canSee(t, 'opening', { type: 'wand' })); });

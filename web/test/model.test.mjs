import test from 'node:test'; import assert from 'node:assert/strict';
import * as G from '../src/geom.js'; import * as M from '../src/model.js'; import { demoProject } from '../src/demo.js';
import { DEV } from '../src/catalog.js';
const near = (a, b, t = 0.2) => assert.ok(Math.abs(a - b) <= t, `${a} ≉ ${b}`);
const F = () => M.newFloor('EG');
test('Raum: Fläche, Normale zeigt nach innen, auch bei falscher Drehrichtung', () => {
  const f = F(), r = M.addRoom(f, { name: 'Bad', pts: M.rect(0, 0, 400, 300).reverse() });
  near(G.area(r.pts), 120000); assert.equal(r.floor, 'fliesen');
  r.pts.forEach((_, i) => { const e = G.edge(r.pts, i); assert.ok(G.inside(G.onEdge(e, e.len / 2, 5), r.pts)); });
});
test('Versatz nach außen: Rechteck und L-Form', () => {
  const b = G.bbox(G.offsetPoly(M.rect(0, 0, 100, 50), 10)); near(b.x0, -10); near(b.w, 120); near(b.h, 70);
  const l = G.offsetPoly(M.lshape(0, 0, 400, 400, 200, 200), 10); near(l[3].x, 210); near(l[3].y, 210);
});
test('Wandlänge ändern hält L-Form rechtwinklig, Bauteile bleiben auf der Wand', () => {
  const f = F(), r = M.addRoom(f, { name: 'x', pts: M.lshape(0, 0, 400, 400, 150, 150) });
  const d = M.addDevice(f, 'steckdose', { x: 380, y: 1 });
  M.setEdgeLength(f, r, 0, 300);
  near(G.edge(r.pts, 0).len, 300); r.pts.forEach((_, i) => { const e = G.edge(r.pts, i); assert.ok(Math.abs(e.d.x * e.d.y) < 1e-6); });
  assert.equal(d.edge, 0); assert.ok(d.off <= 296);
});
test('Tür schneidet beide Wände, Außentür nur eine', () => {
  const f = F(); M.addRoom(f, { name: 'a', pts: M.rect(0, 0, 400, 300) }); const b = M.addRoom(f, { name: 'b', pts: M.rect(411.5, 0, 300, 300) });
  const o = M.addOpening(f, 'tuer', { x: 398, y: 150 }); near(M.neighbor(f, o).gap, 11.5);
  assert.equal(Object.keys(M.wallHoles(f)).length, 2);
  const h = M.wallHoles(f)[`${b.id}:3`][0]; near((h.x0 + h.x1) / 2, 150);
  assert.equal(M.neighbor(f, M.addOpening(f, 'fenster', { x: 200, y: 1 })), null);
});
test('Wand mit Löchern: Fläche stimmt', () => {
  const s = G.cutWall(400, 250, [{ x0: 50, x1: 140, z0: 0, z1: 200 }, { x0: 200, x1: 300, z0: 90, z1: 210 }]);
  near(s.reduce((a, q) => a + (q.x1 - q.x0) * (q.z1 - q.z0), 0), 400 * 250 - 90 * 200 - 100 * 120);
});
test('Wandfläche zweier Räume enthält keinen Innenraum', () => {
  const a = { pts: M.rect(0, 0, 400, 300) }, b = { pts: M.rect(411.5, 0, 300, 300) };
  const w = G.wallArea([a, b], 24).reduce((s, p) => s + Math.abs(G.area(p.outer)) - p.holes.reduce((t, h) => t + Math.abs(G.area(h)), 0), 0);
  near(w, (711.5 + 48) * 348 - 120000 - 90000, 1);
});
test('Raum rastet mit Wandstärke ein; Verschieben nimmt Deckenlampe mit', () => {
  const f = F(); M.addRoom(f, { name: 'a', pts: M.rect(0, 0, 400, 300) }); const b = M.addRoom(f, { name: 'b', pts: M.rect(418, 6, 300, 300) });
  const l = M.addDevice(f, 'lampe', { x: 500, y: 100 }); const s = M.snapRoom(f, b, 15); M.moveRoom(f, b, s.x, s.y);
  near(b.pts[0].x, 411.5); near(b.pts[0].y, 0); near(l.x, 493.5); near(l.y, 94);
});
test('Leitungslänge zählt senkrechte Stücke', () => {
  const f = F(); M.addRoom(f, { name: 'a', pts: M.rect(0, 0, 400, 300), height: 250 });
  const a = M.addDevice(f, 'aus', { x: 100, y: 1 }), b = M.addDevice(f, 'aus', { x: 300, y: 1 });
  const l = { id: 'l', type: 'nym325', pts: [{ x: 0, y: 0, dev: a.id }, { x: 0, y: 0, dev: b.id }] }; f.lines.push(l);
  near(M.lineLength(f, l), 115 + 200 + 115); // Schalter in 105 cm, obere Zone in 220 cm
  M.removeObj(f, 'devices', a); assert.equal(l.pts[0].dev, undefined); near(l.pts[0].x, 100);
});
test('Export → Import ergibt dasselbe Projekt; fremde und kaputte Dateien werden abgelehnt', () => {
  const p = demoProject(); assert.deepEqual(M.parseProject(JSON.stringify(p)), JSON.parse(JSON.stringify(p)));
  assert.throws(() => M.parseProject('{}')); assert.throws(() => M.parseProject('xx')); assert.throws(() => M.parseProject(JSON.stringify({ ...p, v: 99 })));
  const bad = structuredClone(p); bad.floors[0].rooms[0].id = '"><img>'; bad.floors[0].rooms[1].color = 'red"onload='; const q = M.parseProject(JSON.stringify(bad));
  assert.equal(q.floors[0].rooms.length, p.floors[0].rooms.length - 1); assert.equal(q.floors[0].rooms[0].color, '#F6F3EC');
});
for (const mirror of [false, true]) test('Scan: schief, verrauscht, Laufrichtung ' + (mirror ? 'links' : 'rechts'), () => {
  const w = 400, h = 300, a = 0.6, n = [3, -2, 2, -3, 1, 2, -2, 1];
  let ideal = M.rect(0, 0, w, h); if (mirror) ideal = [...ideal].reverse();
  const rot = p => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });
  const pts = ideal.map((p, i) => { const q = rot(p); return [q.x + n[i], q.y + n[i + 4]]; });
  // Steckdose nahe Ecke (0,0) auf der Wand y=0, Lampe bei (100,100)
  const i = ideal.findIndex((p, k) => p.y === 0 && ideal[(k + 1) % 4].y === 0), off = ideal[i].x === 0 ? 60 : w - 60, lp = rot({ x: 100, y: 100 });
  const f = F(), r = M.importScan(f, { pts, height: 251.4, openings: [{ edge: i, type: 'fenster', off, w: 90, h: 120, sill: 90 }], devices: [{ edge: i, type: 'steckdose', off, z: 31 }, { type: 'lampe', x: lp.x, y: lp.y }] }, 'Scan');
  near(G.area(r.pts), w * h, 3500); r.pts.forEach((_, k) => { const e = G.edge(r.pts, k); assert.ok(Math.abs(e.d.x * e.d.y) < 1e-3); });
  // Lagebeziehung bleibt: Dose zu Lampe
  const p = M.devPos(f, f.devices[0]), q = f.devices[1]; near(Math.hypot(p.x - q.x, p.y - q.y), Math.hypot(40, 100), 7);
});
test('Beispiel: alles liegt im passenden Raum', () => {
  const f = demoProject().floors[0]; f.devices.forEach(d => assert.ok(d.room, DEV[d.type].name)); assert.equal(f.openings.filter(o => M.neighbor(f, o)).length, 4);
});
test('Standardmaße: Höhe je Bauteil, Abstand zu Tür und Ecke, Nachbar rückt daneben', () => {
  const f = F(), r = M.addRoom(f, { name: 'Flur', pts: M.rect(0, 0, 400, 300) }); const o = M.addOpening(f, 'tuer', { x: 200, y: 1 }), L = o.off - o.w / 2, R = o.off + o.w / 2;
  const put = (type, off, i = 0) => { const q = M.stdPlace(f, r, i, off, type, M.STD[M.hzOf(type)]); return q && M.addDevice(f, type, G.onEdge(G.edge(r.pts, i), off), { off: q.off }); };
  const a = put('aus', R + 30); near(a.off, R + 15); assert.equal(a.z, 105); assert.equal(a.hz, 'schalter');
  const b = put('taster', R + 12); near(b.off, R + 15 + 7.1, .11); // zweiter Schalter im selben Rahmen
  const c = put('steckdose', R + 20); near(c.off, R + 15); assert.equal(c.z, 30); // darunter ist Platz
  near(put('steckdose3', L - 25).off, L - 15 - 7); near(M.openDist(f, f.devices.at(-1)).dist, 15);
  near(put('steckdose', 22).off, 15); near(put('steckdose2', 380).off, 400 - 15 - 3.5); assert.equal(M.stdPlace(f, r, 1, 150, 'steckdose', 30), null);
  assert.equal(M.hzOf('heizkoerper'), null); assert.equal(M.hzOf('lampe'), null);
  // Fenster: Dose unter der Brüstung rastet nicht am Fenster ein, Schalter schon
  const w = M.addOpening(f, 'fenster', { x: 399, y: 150 }); assert.equal(M.stdPlace(f, r, 1, w.off, 'steckdose', 30), null); near(M.stdPlace(f, r, 1, w.off + 70, 'aus', 105).off, w.off + w.w / 2 + 15);
});
test('Neue Standardhöhe zieht gesetzte Bauteile nach, eigene Maße bleiben', () => {
  const p = M.newProject('x'), f = p.floors[0]; M.addRoom(f, { name: 'a', pts: M.rect(0, 0, 400, 300) });
  const a = M.addDevice(f, 'aus', { x: 100, y: 1 }), b = M.addDevice(f, 'aus', { x: 200, y: 1 }, { hz: null, z: 97 }); assert.ok(!('hz' in b));
  M.applyStd(p, { ...M.STD, schalter: 85 }); assert.equal(a.z, 85); assert.equal(b.z, 97);
  const q = M.parseProject(JSON.stringify(p)); assert.equal(q.std.schalter, 85); assert.equal(q.floors[0].devices[0].hz, 'schalter');
  const alt = structuredClone(p); delete alt.std; delete a.hz; alt.floors[0].devices[0].z = 105; delete alt.floors[0].devices[0].hz; const v = M.parseProject(JSON.stringify(alt)); assert.deepEqual(v.std, M.STD); assert.equal(v.floors[0].devices[0].hz, 'schalter');
});
test('Scan: erkannte Balkontür und Standardhöhe kommen an, Art lässt sich ändern', () => {
  const f = F(); M.importScan(f, { pts: [[0, 0], [400, 0], [400, 300], [0, 300]], height: 250, openings: [{ edge: 0, type: 'balkon', off: 100, w: 88.4, h: 212, sill: 0 }, { edge: 0, type: 'fenster2', off: 220, w: 140, h: 120, sill: 92 }, { edge: 1, type: 'quatsch', off: 9, w: 9, h: 9, sill: 9 }], devices: [{ edge: 1, type: 'aus', off: 60, z: 105, hz: 'schalter' }, { edge: 1, type: 'steckdose', off: 90, z: 41 }] }, 'Scan');
  assert.deepEqual(f.openings.map(o => [o.type, o.w, o.sill]), [['balkon', 88, 0], ['fenster2', 140, 92]]); assert.equal(f.devices[0].hz, 'schalter'); assert.equal(f.devices[1].z, 41); assert.ok(!('hz' in f.devices[1]));
  const o = f.openings[0]; M.setOpening(o, 'fenster'); assert.deepEqual([o.sill, o.h], [90, 122]); M.setOpening(o, 'tuer'); assert.deepEqual([o.sill, o.h], [0, 212]);
});

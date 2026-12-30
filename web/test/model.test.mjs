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
  const a = M.addDevice(f, 'steckdose', { x: 100, y: 1 }), b = M.addDevice(f, 'steckdose', { x: 300, y: 1 });
  const l = { id: 'l', type: 'nym325', pts: [{ x: 0, y: 0, dev: a.id }, { x: 0, y: 0, dev: b.id }] }; f.lines.push(l);
  near(M.lineLength(f, l), 190 + 200 + 190);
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

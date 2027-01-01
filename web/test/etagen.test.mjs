import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../src/model.js'; import * as E from '../src/etagen.js'; import * as G from '../src/geom.js'; import { connected, summary } from '../src/verbund.js';
import { powered } from '../src/verlegen.js'; import { circuitLines } from '../src/leitungen.js'; import { addPart } from '../src/verteiler.js'; import { materialList } from '../src/material.js'; import { printPlans } from '../src/druck.js'; import { report, csv } from '../src/export.js'; import { drawFloor } from '../src/plan2d.js'; import { demoProject } from '../src/demo.js'; import * as A from '../src/abgleich.js'; import { wallData } from '../src/wand.js';

const bb = r => G.outerRings(r, 24).map(p => p.length), rooms = (...l) => l.map(a => ({ pts: M.rect(...a) })), near = (a, b, t = 1) => assert.ok(Math.abs(a - b) <= t, `${a} statt ${b}`);
/** Keller, Erdgeschoss mit Verteiler, Obergeschoss, alle mit demselben Grundriss. */
function house() {
  const p = M.newProject('Haus'), eg = p.floors[0]; M.addRoom(eg, { name: 'Flur', pts: M.rect(0, 0, 300, 400) }); M.addRoom(eg, { name: 'Zimmer', pts: M.rect(311.5, 0, 400, 400) }); M.addOpening(eg, 'tuer', { x: 299, y: 200 }); M.addOpening(eg, 'haustuer', { x: 150, y: 399 }); M.addOpening(eg, 'fenster', { x: 500, y: 1 });
  const box = M.addDevice(eg, 'verteiler', { x: 1, y: 200 }), og = E.addFloor(p, '1. Obergeschoss'), kg = E.addFloor(p, 'Keller', true); E.copyPlan(eg, og); E.copyPlan(eg, kg); return { p, eg, og, kg, box };
}
const put = (f, type, x, y, o) => M.addDevice(f, type, { x, y }, o);

test('Außenwand: kleine Absätze laufen außen gerade durch, große bleiben', () => {
  for (const [name, l, n] of [['bündig', [[0, 0, 400, 300], [411.5, 0, 300, 300]], 4], ['5 cm', [[0, 0, 400, 300], [411.5, 0, 300, 305]], 4], ['beidseitig', [[0, 8, 400, 300], [411.5, 0, 300, 320]], 4], ['Treppchen', [[0, 0, 300, 300], [311.5, 0, 300, 310], [623, 0, 300, 320]], 4], ['Nut', [[0, 0, 400, 300], [460, 0, 300, 300], [0, 311.5, 760, 200]], 4], ['80 cm', [[0, 0, 400, 300], [411.5, 0, 300, 380]], 6]]) assert.deepEqual(bb(rooms(...l)), [n], name);
  const R = rooms([0, 0, 400, 300], [411.5, 0, 300, 310]), a = Math.abs(G.area(G.outerRings(R, 24)[0])); near(a, 759.5 * 358, 2); assert.equal(G.outerDepth(R, G.edge(R[0].pts, 2), 200, 24), 34); assert.equal(G.outerDepth(R, G.edge(R[1].pts, 2), 100, 24), 24);
  const s = [[0, 0], [300, 0], [330, 300], [0, 310]].map(([x, y]) => ({ x, y })); assert.equal(G.straighten(s).length, 4); // schräge Wände bleiben schräg
  const dent = [[0, 0], [200, 0], [200, 20], [300, 20], [300, 0], [500, 0], [500, 400], [0, 400]].map(([x, y]) => ({ x, y })); assert.equal(G.straighten(dent).length, 4); // Nische im Raum
});
test('Fenster gehen durch die ganze Wand, auch wo sie dicker ist', () => {
  const p = M.newProject('x'), f = p.floors[0]; M.addRoom(f, { name: 'A', pts: M.rect(0, 10, 400, 300) }); M.addRoom(f, { name: 'B', pts: M.rect(411.5, 0, 300, 310) }); M.addOpening(f, 'fenster', { x: 200, y: 11 }); assert.match(drawFloor(f), /y="-34.6" width="100" height="35.2"/);
});
test('Reihenfolge: umsortieren, unten anlegen, über den Abgleich und als Datei erhalten', () => {
  const { p, kg, eg, og } = house(), names = q => q.floors.map(f => f.name); assert.deepEqual(names(p), ['Keller', 'Erdgeschoss', '1. Obergeschoss']); assert.ok(E.moveFloor(p, 2, -1)); assert.deepEqual(p.floors, [kg, og, eg]); assert.deepEqual(p.floors.map(f => f.ord), [0, 1, 2]); assert.equal(E.moveFloor(p, 0, -1), false);
  const flat = new Map([...A.toFlat(p)].reverse()), { floors, ...head } = p; assert.deepEqual(names(A.fromFlat(flat, head)), names(p)); assert.deepEqual(names(M.parseProject(JSON.stringify(p))), names(p)); assert.equal(E.floorName(p, false), '2. Obergeschoss'); assert.equal(E.floorName(p, true), 'Untergeschoss');
});
test('Grundriss übernehmen: alle Wände oder nur die Außenwände', () => {
  const { p, eg, og } = house(); assert.deepEqual(og.rooms.map(r => r.pts), eg.rooms.map(r => r.pts)); assert.notEqual(og.rooms[0].id, eg.rooms[0].id); assert.deepEqual(og.openings.map(o => o.type).sort(), ['fenster', 'tuer']); assert.equal(og.devices.length, 0);
  const dg = E.addFloor(p, 'Dach'); assert.equal(E.copyPlan(eg, dg, { walls: 'aussen' }), 1); const r = dg.rooms[0], b = G.bbox(r.pts); assert.deepEqual([b.x0, b.y0, b.x1, b.y1], [0, 0, 711.5, 400]); assert.deepEqual(dg.openings.map(o => o.type), ['fenster']); const w = dg.openings[0], c = G.onEdge(G.edge(r.pts, w.edge), w.off); near(c.x, 500); near(c.y, 0); assert.ok(M.parseProject(JSON.stringify(p)).floors[3].openings.length);
});
test('Leitung durch die Decke: Länge, Weiterführen, Zusammenhang und Löschen', () => {
  const { p, kg, eg, og } = house(), a = put(kg, 'lan', 100, 1), b = put(og, 'lan', 200, 1), q = (f, d) => ({ ...(({ x, y }) => ({ x, y }))(M.devPos(f, d)), dev: d.id });
  const r = E.crossLine(p, 0, 2, 'cat7', [q(kg, a), { x: 150, y: 2 }]); assert.equal(kg.lines.length, 1); assert.equal(eg.lines.length, 1); assert.equal(eg.devices.filter(E.isRiser).length, 2); og.lines.push({ id: 'o', type: 'cat7', note: '', kabel: r.kabel, pts: [r.start, q(og, b)] });
  near(M.lineLength(eg, eg.lines[0]), 280); const K = kg.lines[0], L = E.cableParts(p, K); assert.equal(L.length, 3); near(E.cableLength(p, K), 100 + 560 + 30 - 15 + 15 * 2 - 30 + 15, 40);
  for (const f of p.floors) for (const d of f.devices.filter(E.isRiser)) assert.ok(d.z === 0 || d.z === 280); const set = connected(og, { kind: 'devices', id: b.id }, [kg, eg]); assert.ok(set.has(a.id) && set.has(K.id)); assert.match(summary(og, set, [kg, eg]).text, /2 weitere Bauteile, 1 Leitung$/); assert.deepEqual(summary(og, set, [kg, eg]).rooms, ['Flur', 'Flur (Keller)']);
  // verschieben: alle Enden wandern mit
  let was = E.before(p); const top = og.devices.find(E.isRiser); top.x = 220; top.y = 2; E.follow(p, was, og); assert.ok(p.floors.every(f => f.devices.filter(E.isRiser).every(d => d.x === 220 && d.y === 2)));
  // Raumhöhe ändern
  kg.rooms.forEach(x => (x.height = 220)); E.levelRisers(p); assert.equal(kg.devices.find(E.isRiser).z, 250); assert.equal(eg.devices.filter(d => E.isRiser(d) && d.z > 0).length, 1);
  const file = M.parseProject(JSON.stringify(p)); assert.equal(E.cableParts(file, file.floors[0].lines[0]).length, 3); assert.ok(E.partner(file, file.floors[0].devices.find(E.isRiser))); const { floors, ...head } = p, back = A.fromFlat(A.toFlat(p), head); assert.equal(E.cableParts(back, back.floors[0].lines[0]).length, 3); assert.equal(back.floors.flatMap(f => f.devices).filter(d => d.steig).length, 4);
  assert.doesNotMatch(JSON.stringify(materialList(p)), /Deckendurchbruch/); assert.match(JSON.stringify(materialList(p)), /Netzwerk Cat 7/); assert.match(report(p), /Keller/); assert.ok(csv(p)); assert.match(printPlans(p, { walls: false }), /1\. Obergeschoss<\/text>/);
  was = E.before(p); og.lines = []; assert.equal(E.follow(p, was, og), 2); assert.equal(kg.lines.length + eg.lines.length, 0); was = E.before(p); p.floors.pop(); E.follow(p, was, eg); assert.equal(eg.devices.filter(E.isRiser).length, 1); assert.equal(kg.devices.filter(E.isRiser).length, 1);
});
test('Von Hand gezeichnet: das zweite Stück gehört zum selben Kabel, ein drittes nicht', () => {
  const { p, eg, og } = house(), [u, o] = E.addRisers(p, 1, 2, { x: 100, y: 2 }), mk = (f, d, type) => { const l = { id: M.uid(), type, note: '', pts: [{ x: 100, y: 2, dev: d.id }, { x: 200, y: 50 }] }; f.lines.push(l); E.joinCable(p, f, l); return l; };
  const a = mk(eg, u.d, 'cat7'), b = mk(og, o.d, 'cat7'), c = mk(og, o.d, 'cat7'), e = mk(og, o.d, 'nym315'); assert.equal(a.kabel, b.kabel); assert.notEqual(c.kabel, a.kabel); assert.notEqual(e.kabel, a.kabel); const s = connected(eg, { kind: 'lines', id: a.id }, [og]); assert.ok(s.has(b.id) && !s.has(c.id));
  assert.ok(E.riserWay(p, 1, u.d, 2)); assert.equal(E.riserWay(p, 1, u.d, 0), null); const was = E.before(p); a.type = 'koax'; E.follow(p, was, eg); assert.equal(b.type, 'koax'); assert.equal(c.type, 'cat7');
});
test('Strom im Obergeschoss vom Verteiler im Erdgeschoss, Länge und Spannungsfall zählen bis dorthin', () => {
  const { p, kg, eg, og, box } = house(), ds = [put(og, 'aus', 299, 270), put(og, 'steckdose', 600, 399), put(og, 'lampe', 500, 200), put(og, 'steckdose', 100, 1)]; put(eg, 'steckdose', 600, 399); for (const d of ds) d.circuit = 'F3'; assert.equal(E.powerFloor(p, 2), 1); assert.equal(E.powerFloor(p, 0), 1);
  const r = E.layAcross(p, 2, 1, og.rooms); assert.ok(!r.error, r.error); assert.deepEqual(r.lost, []); const on = powered(og); assert.ok(ds.every(d => on.has(d.id))); const feeds = og.lines.filter(l => l.kabel); assert.equal(feeds.length, 2); assert.equal(eg.lines.length, 2); for (const l of feeds) assert.equal(E.cableParts(p, l).length, 2);
  const part = addPart(eg, box, 'ls'); part.name = 'F3'; part.amp = 16; const v = circuitLines(p, eg, box).get(part.id); assert.equal(v.off, 0); const own = Math.max(...feeds.map(l => M.lineLength(og, l))) / 100; assert.ok(v.m > own + 1.5, `${v.m} ${own}`); assert.ok(v.u > 0);
  const s = connected(og, { kind: 'devices', id: ds[3].id }, [kg, eg]); assert.ok(s.has(box.id)); ds[3].circuit = ds[0].circuit = 'F4'; const t = connected(og, { kind: 'devices', id: ds[3].id }, [kg, eg]); assert.ok(t.has(box.id) && !t.has(ds[1].id), 'zwei Stromkreise im selben Durchbruch bleiben getrennt'); assert.equal(summary(og, t, [eg]).hubFloor, 'Erdgeschoss');
  const n = og.lines.length, again = E.layAcross(p, 2, 1, og.rooms, { fresh: true }); assert.ok(!again.error); assert.equal(og.lines.length, n); assert.equal(eg.lines.length, 2, 'alte Zuleitungen unten sind weg'); assert.equal(eg.devices.filter(E.isRiser).length, 1, 'vorhandener Durchbruch wird benutzt');
  const D = og.rooms.flatMap(q => q.pts.map((_, i) => wallData(og, q, i))).concat(eg.rooms.flatMap(q => q.pts.map((_, i) => wallData(eg, q, i)))); assert.ok(D.some(w => w.lines.length)); assert.ok(D.every(w => w.lines.every(l => l.pts.every(q => q.z <= w.H))));
  const two = M.newProject('y'); M.addRoom(two.floors[0], { name: 'a', pts: M.rect(0, 0, 300, 300) }); put(two.floors[0], 'verteiler', 1, 100); const far = E.addFloor(two, 'x'); M.addRoom(far, { name: 'b', pts: M.rect(2000, 0, 300, 300) }); put(far, 'steckdose', 2100, 1); assert.match(E.layAcross(two, 1, 0, far.rooms).error, /nicht übereinander/);
});
test('Zwei Stockwerke über dem Verteiler: Kabel laufen dazwischen senkrecht durch', () => {
  const { p, kg, eg, og } = house(); const d = put(og, 'steckdose', 600, 399); eg.devices = []; put(kg, 'verteiler', 1, 200); const r = E.layAcross(p, 2, 0, og.rooms); assert.ok(!r.error, r.error); assert.ok(powered(og).has(d.id)); assert.equal(eg.lines.length, 1); near(M.lineLength(eg, eg.lines[0]), 280); assert.ok(connected(og, { kind: 'devices', id: d.id }, [kg, eg]).has(kg.devices[0].id));
});
test('Die Beispielwohnung zeichnet ohne Fehler', () => { const p = demoProject(); assert.ok(drawFloor(p.floors[0]).length > 1000); });

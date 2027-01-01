import test from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../src/model.js'; import { demoProject } from '../src/demo.js'; import { checkFloor, applyFix, reach } from '../src/pruefung.js'; import { layPower } from '../src/verlegen.js';
const bath = () => { const f = M.newFloor('E'), r = M.addRoom(f, { name: 'Bad', pts: M.rect(0, 0, 400, 300), height: 250 }); return { f, r, dev: (t, x, y, m) => M.addDevice(f, t, { x, y }, m) }; }, texts = f => checkFloor(f).map(q => q.text);

test('Die Beispielwohnung hält alles ein', () => { const f = demoProject().floors[0]; assert.deepEqual(texts(f), []); const R = reach(f); for (const d of f.devices) if (d.type.startsWith('steckdose')) assert.ok(R.get(d.id).len < 1700, `${d.type} ${R.get(d.id).len}`); });
test('Steckdose zu nah an der Dusche', () => {
  const { f, dev } = bath(); dev('dusche', 45, 1); const a = dev('steckdose_fr', 120, 1); let q = checkFloor(f)[0]; assert.ok(q.bad); assert.equal(q.text, 'Feuchtraum-Steckdose nur 30 cm neben der Dusche'); a.off = 150.5; assert.deepEqual(texts(f), []);
  const b = dev('steckdose_fr', 1, 140); assert.match(texts(f)[0], /nur 50 cm/); b.z = 230; assert.ok(!checkFloor(f).some(q => q.bad)); dev('aus', 200, 1); assert.ok(!checkFloor(f).some(q => q.bad));
});
test('Schalter: Scharnierseite, Abstand und Höhe; Zurechtrücken nimmt die Leitung mit', () => {
  const { f, dev } = bath(); f.rooms[0].name = 'Büro'; dev('verteiler', 399, 200); const o = M.addOpening(f, 'tuer', { x: 200, y: 1 }), L = o.off - o.w / 2, R = o.off + o.w / 2, s = dev('aus', R + 45, 1); dev('lampe', 200, 150); layPower(f);
  let q = checkFloor(f); assert.match(q[0].text, /45,1 cm neben der Tür/); applyFix(f, q, M.shiftDevice); assert.ok(Math.abs(s.off - R - 15) < .1); assert.deepEqual(texts(f), []);
  const l = f.lines.find(l => l.pts.some(p => p.dev === s.id)), i = l.pts.findIndex(p => p.dev === s.id); assert.ok(Math.abs(l.pts[i - 1].x - s.off) < .2, 'Leitungspunkt ist mitgewandert');
  s.off = L - 20; q = checkFloor(f); assert.match(q[0].text, /Scharnierseite/); assert.ok(Math.abs(q[0].fix.off - R - 15) < .1); o.hinge = 1; assert.deepEqual(texts(f), []); s.z = 130; assert.match(texts(f)[0], /130 cm Höhe/);
});
test('Steckdosen: mittlere Zone nur über Arbeitsflächen', () => {
  const { f, r, dev } = bath(); r.name = 'Büro'; const a = dev('steckdose', 200, 1, { z: 115 }); assert.match(checkFloor(f)[0].why, /Arbeitsflächen/); r.name = 'Küche'; assert.deepEqual(texts(f), []); a.z = 70; const q = checkFloor(f); assert.equal(q[0].fix.z, 30); a.z = 90; assert.equal(checkFloor(f)[0].fix.z, 115);
});
test('Maße eines Bauteils: nächste Kante und beide Ecken, bis zur Mitte der äußeren Dose', () => {
  const { f, dev } = bath(), o = M.addOpening(f, 'tuer', { x: 200, y: 1 }), d = dev('steckdose2', 300, 1), m = M.measure(f, d); assert.deepEqual([m.left.by, m.left.dist], ['tuer', M.measure(f, d).a - o.off - o.w / 2].map(v => typeof v === 'number' ? Math.round(v * 10) / 10 : v)); assert.deepEqual([m.fromLeft, m.fromRight, m.right.by], [296.5, 96.5, 'ecke']);
});

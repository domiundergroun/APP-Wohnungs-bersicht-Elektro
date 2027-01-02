import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../src/model.js'; import * as T from '../src/treppe.js'; import * as E from '../src/etagen.js';
import { buildWorld, stand, walk, stairWay, floorOf, soilAt } from '../src/gehen.js';
import { dist } from '../src/geom.js';

function haus(art, { keller = false, h = 250 } = {}) {
  const p = M.newProject('Haus'); if (keller) p.floors[0].name = 'Keller'; p.floors.push(M.newFloor(keller ? 'Erdgeschoss' : '1. Obergeschoss'));
  for (const f of p.floors) M.addRoom(f, { name: 'Diele', pts: M.rect(0, 0, 700, 800), height: h });
  const d = T.place(p.floors[0], { x: 350, y: 400 }, art); d.x = 350; d.y = 400; return { p, d };
}
const world = p => buildWorld(p.floors, E.groundFloor(p), { z: () => -30 });
const start = (w, x, y, i = 0) => { const me = { x, y, z: w.floors[i].z }; me.on = stand(w, me, me.z); assert.ok(me.on, 'Startpunkt ist frei'); return me; };
/** Mit dem Steuerkreuz zum Ziel drücken. */
const to = (w, me, q, n = 400) => { for (let i = 0; i < n && dist(me, q) > 4; i++) { const d = dist(me, q), s = Math.min(3, d) / d; walk(w, me, (q.x - me.x) * s, (q.y - me.y) * s); } return dist(me, q) <= 4; };

for (const art of Object.keys(T.ARTEN)) test(`${T.ARTEN[art].name}: hinauf und wieder hinab, mit Steuerkreuz und von selbst`, () => {
  const { p, d } = haus(art), w = world(p), me = start(w, 30, 770), up = stairWay(w, me, d.id); assert.ok(!up.error, up.error); assert.equal(up.up, true);
  Object.assign(me, up.pts[0]); me.on = stand(w, me, 0); let last = 0; for (const q of up.pts) { assert.ok(to(w, me, q), `kommt an: ${JSON.stringify(q)} von ${JSON.stringify([me.x, me.y, me.z])}`); assert.ok(me.z >= last - .01); last = me.z; }
  assert.equal(floorOf(w, me), 1); assert.equal(me.z, 280); assert.equal(me.on.i, 1);
  const dn = stairWay(w, me, d.id); assert.equal(dn.up, false); for (const q of dn.pts) assert.ok(to(w, me, q)); assert.equal(me.z, 0); assert.equal(floorOf(w, me), 0);
});
test('Ins Treppenloch fällt man nicht, unter der Treppe stößt man an', () => {
  const { p, d } = haus('gerade'), w = world(p), hole = w.floors[1].hole[0], c = { x: 350, y: hole.reduce((s, q) => s + q.y, 0) / hole.length }, me = start(w, 200, c.y, 1);
  for (let i = 0; i < 200; i++) walk(w, me, 3, 0); assert.equal(me.z, 280, 'bleibt oben');
  const q = T.shape(d), low = start(w, 200, 400 - q.d / 2 + 120); let under = false; for (let i = 0; i < 100; i++) { walk(w, low, 3, 0); under ||= low.z !== 0; } assert.equal(under, false, 'steigt nicht seitlich auf hohe Stufen');
});
test('Durch die Haustür hinaus und wieder hinein, durch die Wand nicht; im Obergeschoss endet es an der Tür', () => {
  const { p } = haus('gerade'), f = p.floors[0]; M.addOpening(f, 'haustuer', { x: 100, y: 800 }); M.addOpening(f, 'terrasse', { x: 600, y: 0 }); M.addOpening(p.floors[1], 'balkon', { x: 100, y: 800 }); const w = world(p), g = f.openings[0];
  const at = w.doors.find(q => q.id === g.id).p, me = start(w, at.x, 700); assert.ok(to(w, me, { x: at.x, y: 950 })); assert.equal(me.z, -30); assert.ok(me.on.out);
  to(w, me, { x: at.x + 200, y: 950 }); assert.ok(!to(w, me, { x: at.x + 200, y: 700 }, 200), 'Fassade hält'); assert.ok(me.y > 824 + 21);
  to(w, me, { x: at.x, y: 950 }); assert.ok(to(w, me, { x: at.x, y: 700 })); assert.equal(me.z, 0);
  const t = w.doors.find(q => q.o.type === 'terrasse'), half = [-45, 45].map(k => { const a = start(w, t.p.x + k, 100); to(w, a, { x: t.p.x + k, y: -150 }, 150); return a.y < -100; }); assert.deepEqual(half, [true, true]);
  const up = start(w, at.x, 700, 1); to(w, up, { x: at.x, y: 950 }, 200); assert.equal(up.z, 280); assert.ok(up.y <= 825);
});
test('Mit Keller liegt das Erdgeschoss ebenerdig', () => {
  const { p } = haus('halb', { keller: true }), w = world(p); assert.equal(E.groundFloor(p), 1); assert.equal(soilAt(w, { x: -200, y: 0 }), 250); assert.equal(soilAt(w, { x: 300, y: 300 }), null);
});
test('Treppe ohne Platz oder Stockwerk darüber sagt, was fehlt', () => {
  const { p, d } = haus('gerade'); p.floors[1].rooms[0].pts = M.rect(0, 500, 700, 300); let w = world(p); assert.match(stairWay(w, start(w, 30, 770), d.id).error, /kein Platz/);
  p.floors.pop(); w = world(p); assert.match(stairWay(w, start(w, 30, 770), d.id).error, /noch kein Stockwerk/);
});

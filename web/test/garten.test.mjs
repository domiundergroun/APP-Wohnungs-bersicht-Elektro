import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../src/model.js'; import * as G from '../src/garten.js'; import * as A from '../src/abgleich.js'; import { DEV, LINES } from '../src/catalog.js';
import { buildWorld, walk, stand } from '../src/gehen.js'; import { printPlans } from '../src/druck.js'; import { dist } from '../src/geom.js';

function haus() { const p = M.newProject('x'), f = p.floors[0]; M.addRoom(f, { name: 'Wohnen', pts: M.rect(0, 0, 600, 500) }); M.addOpening(f, 'terrasse', { x: 300, y: 1 }); return { p, f }; }
const von = (f, t) => f.devices.find(d => d.type === t);

test('Garten anlegen: Rasen ums Haus, Sockel, Terrasse vor der Terrassentür', () => {
  const { f } = haus(), n = G.anlegen(f, 500); assert.deepEqual(n.map(d => d.type), ['rasen', 'sockel', 'terrasse_a']);
  const t = von(f, 'terrasse_a'); assert.ok(t.y < 0 && Math.abs(t.x - 300) < 1, 'mittig vor der Tür'); assert.ok(G.draussen(f, { x: 300, y: -60 })); assert.ok(!G.draussen(f, { x: 300, y: 100 }));
  assert.equal(G.bodenHoehe(f, { x: 300, y: 100 }), 0); assert.equal(G.bodenHoehe(f, { x: 300, y: -100 }), G.gelaende(f) + DEV.terrasse_a.h); assert.equal(G.anlegen(f).filter(d => d.type !== 'rasen').length, 0, 'nichts doppelt');
});
test('Sockelhöhe bestimmt das Gelände, Terrassen und Pflanzen folgen', () => {
  const { f } = haus(); G.anlegen(f); const s = von(f, 'sockel'), t = von(f, 'terrasse_a'); s.h = 60; t.h = 45; assert.equal(G.gelaende(f), -60); assert.equal(G.bodenHoehe(f, { x: 300, y: -100 }), -15);
  const k = G.setzen(f, 'kuebel', { x: 300, y: -150 }); assert.equal(G.standHoehe(f, k), -15); const b = G.setzen(f, 'laubbaum', { x: -300, y: 200 }); assert.ok(G.standHoehe(f, b) >= -60 && G.standHoehe(f, b) <= -55); assert.equal(G.setzen(f, 'sockel', { x: 0, y: 0 }), s, 'nur ein Sockel');
});
test('Außentreppe passt sich der Terrasse an, und man kommt hinauf', () => {
  const { p, f } = haus(); G.anlegen(f); von(f, 'sockel').h = 60; const t = von(f, 'terrasse_a'); t.h = 58; const front = t.y - t.d / 2, s = G.setzen(f, 'stufen', { x: 300, y: front - 30 });
  assert.ok(s.h > 40 && s.h < 60 && s.y < front, JSON.stringify(s)); assert.ok(G.stufenZahl(s) >= 3);
  const w = buildWorld(p.floors, 0, { z: q => G.bodenHoehe(f, q), segs: G.hindernisse(f) }), me = { x: 300, y: front - 200, z: G.bodenHoehe(f, { x: 300, y: front - 200 }) }; me.on = stand(w, me, me.z); assert.ok(me.on.out);
  for (let i = 0; i < 300 && me.y < 100; i++) walk(w, me, 0, 3); assert.ok(me.y >= 100, `steht bei ${JSON.stringify(me)}`); assert.equal(me.z, 0, 'über Treppe und Terrasse ins Haus');
});
test('Durch Hecke, Zaun und Pool läuft man nicht', () => {
  for (const type of ['hecke', 'zaun', 'mauer', 'pool', 'hochbeet']) { const { p, f } = haus(); G.anlegen(f, 1000); const d = G.setzen(f, type, { x: -500, y: 250 }); Object.assign(d, { x: -500, y: 250, rot: 90, w: 600 });
    const w = buildWorld(p.floors, 0, { z: q => G.bodenHoehe(f, q), segs: G.hindernisse(f) }), me = { x: -850, y: 250, z: G.gelaende(f) + 2 }; me.on = stand(w, me, me.z); for (let i = 0; i < 300; i++) walk(w, me, 3, 0); assert.ok(me.x < -500, `${type}: ${me.x}`); }
});
test('Form: Ecke einfügen, ziehen, als Rechteck zurück, Maße ändern', () => {
  const { f } = haus(), d = G.setzen(f, 'beet', { x: -500, y: 0 }); d.rot = 30; const vor = G.ecken(d); assert.ok(G.neueEcke(d, 0, { x: (vor[0].x + vor[1].x) / 2, y: (vor[0].y + vor[1].y) / 2 - 80 })); assert.equal(d.form.length, 5);
  const e = G.ecken(d); assert.ok(vor.every(v => e.some(q => dist(q, v) < .5)), 'die alten Ecken bleiben, wo sie sind'); const alt = d.form; G.setMass(d, 'w', d.w * 2); assert.notEqual(d.form, alt); const xs = d.form.map(q => q.x); assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - d.w) < 1);
  G.eckig(d); assert.equal(d.form, undefined); assert.equal(G.ecken(d).length, 4); const r = G.setzen(f, 'terrasse_a', { x: 1500, y: 0 }), a = G.ecken(r); assert.ok(!G.neueEcke(r, 0, { x: a[2].x + 50, y: a[2].y + 900 }), 'keine überkreuzte Form');
});
test('Alle Gartenteile und die Form überstehen Speichern, Prüfung und Abgleich', () => {
  const { p, f } = haus(); G.anlegen(f); for (const t of Object.values(DEV).filter(t => (t.garten || t.aussen) && t.id !== 'sockel')) { const d = G.setzen(f, t.id, { x: -400, y: 300 }); assert.ok(A.clean('device', d), t.id); }
  G.neueEcke(von(f, 'beet'), 0, { x: von(f, 'beet').x, y: von(f, 'beet').y - 300 }); const form = von(f, 'beet').form; assert.ok(form); assert.ok(A.CAN.includes('garten'));
  const q = A.fromFlat(A.toFlat(p), { format: p.format, v: p.v, id: p.id }); assert.equal(q.floors[0].devices.length, f.devices.length); assert.deepEqual(von(q.floors[0], 'beet').form, form); assert.equal(M.takeHidden(q).length, 0);
  const r = M.parseProject(JSON.stringify(p)); assert.equal(r.floors[0].devices.length, f.devices.length); assert.deepEqual(von(r.floors[0], 'beet').form, form); assert.equal(A.clean('device', { ...von(f, 'beet'), form: [{ x: 'a', y: 1 }] })?.form, undefined, 'kaputte Form kommt nicht durch');
});
test('Erdkabel liegen draußen 60 cm tief, im Haus nicht', () => {
  const { f } = haus(); G.anlegen(f); assert.ok(LINES.nyy315); const l = { type: 'nyy315' }; assert.equal(G.imErdreich(f, l, { x: -200, y: 200 }), G.gelaende(f) - 60); assert.equal(G.imErdreich(f, l, { x: 200, y: 200 }), null);
});
test('Der Garten bekommt beim Drucken ein eigenes Blatt', () => {
  const { p, f } = haus(), a = JSON.stringify(printPlans(p)); G.anlegen(f); const b = JSON.stringify(printPlans(p)); assert.ok(!/Außenbereich und Garten/.test(a)); assert.ok(/Außenbereich und Garten/.test(b));
});

test('Türen, Fenster und Räume sind nie Gartenteile, auch wenn ihre Art nicht im Gerätekatalog steht', () => {
  for (const o of [{ type: 'fenster' }, { type: 'terrasse' }, { name: 'Flur', pts: [] }]) for (const ist of [G.istFlaeche, G.istSockel, G.istReihe, G.istGarten]) assert.equal(ist(o), false);
});
test('Erdkabel bekommen weder Verlegeart noch Kabelschlitz', async () => {
  const { canLay, hasSlit } = await import('../src/verlegeart.js'); assert.equal(canLay({ type: 'nyy315' }), false); assert.equal(hasSlit({ type: 'nyy315', schlitz: 1 }), false); assert.equal(hasSlit({ type: 'nym315', schlitz: 1 }), true);
});

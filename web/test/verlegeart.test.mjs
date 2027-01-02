import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../src/model.js'; import * as L from '../src/verlegeart.js'; import * as B from '../src/umbau.js'; import * as A from '../src/abgleich.js';
import { demoProject } from '../src/demo.js'; import { layPower, powered } from '../src/verlegen.js'; import { materialList } from '../src/material.js'; import { drawFloor } from '../src/plan2d.js'; import { wallData, wallSvg } from '../src/wand.js'; import { printPlans } from '../src/druck.js'; import { report } from '../src/export.js';
const setup = () => { const p = M.newProject('x'), f = p.floors[0], r = M.addRoom(f, { name: 'Stube', pts: M.rect(0, 0, 400, 300) }), b = M.addRoom(f, { name: 'Flur', pts: M.rect(411.5, 0, 200, 300) }); return { p, f, r, b }; };
const line = (f, type, a, b, o = {}) => { const l = { id: M.uid(), type, note: '', pts: [a, b].map(q => ({ x: q.x, y: q.y, ...(q.dev ? { dev: q.dev } : {}) })), ...o }; f.lines.push(l); return l; };
const qty = (p, re) => materialList(p).groups.flatMap(g => g.items).filter(i => re.test(i.name)).reduce((s, i) => s + i.qty, 0), near = (a, b, t = .3) => assert.ok(Math.abs(a - b) <= t, `${a} statt ${b}`);

test('Verlegeart: unmögliche Kombinationen räumt setArt auf', () => {
  const l = { type: 'nym325', schlitz: 1, rohr: 1 }; L.setArt(l, { lage: 'kanal' }); assert.deepEqual(l, { type: 'nym325', lage: 'kanal' }); L.setArt(l, { lage: 'ap' }); L.setArt(l, { inhalt: 'rohr' }); assert.equal(L.artText(l), 'Aufputz, Kabel im Rohr');
  L.setArt(l, { inhalt: 'leer' }); assert.deepEqual(l, { type: 'rohr', lage: 'ap' }); L.setArt(l, { inhalt: 'kabel' }, 'nym325'); assert.equal(l.type, 'nym325'); L.setArt(l, { lage: 'up' }); L.setArt(l, { schlitz: true }); assert.deepEqual(l, { type: 'nym325', schlitz: 1 });
  const r = { type: 'rohr' }; L.setArt(r, { lage: 'kanal' }, 'cat7'); assert.deepEqual(r, { type: 'cat7', lage: 'kanal' }); assert.ok(!L.canLay({ type: 'kalt' })); assert.ok(!L.hasSlit({ type: 'kalt', schlitz: 1 }));
});
test('Schlitz: nebeneinander liegende Leitungen teilen sich einen, Türen bleiben frei', () => {
  const { f, r } = setup(), at = (x0, x1, z) => line(f, 'cat7', { x: x0, y: 3 }, { x: x1, y: 3 }, { z, schlitz: 1 }); at(20, 300, 15); let s = L.slits(f); assert.equal(s.length, 1); near(s[0].b - s[0].a, 280); assert.equal(s[0].w, 3); assert.equal(s[0].r, r);
  at(100, 200, 18); s = L.slits(f); near(L.slitLength(s).flat, 280); assert.equal(Math.max(...s.map(q => q.n)), 2); assert.ok(Math.max(...s.map(q => q.w)) > 3); at(50, 300, 200); near(L.slitLength(L.slits(f)).flat, 530);
  M.addOpening(f, 'tuer', { x: 150, y: 1 }); near(L.slitLength(L.slits(f)).flat, 280 - 88.5 + 250 - 88.5, 1);
});
test('Schlitz nur in der eigenen Wand, nicht im Nachbarraum und nicht bei Bestand, Aufputz oder ohne Häkchen', () => {
  const { f, r } = setup(), l = line(f, 'cat7', { x: 397, y: 50 }, { x: 397, y: 250 }, { schlitz: 1 }), s = L.slits(f); assert.deepEqual([...new Set(s.map(q => q.r.id + q.i))], [r.id + 1]);
  for (const o of [{ bau: 'alt' }, { bau: 'weg' }, { lage: 'ap' }, { lage: 'kanal' }, { schlitz: undefined }]) { f.lines = [{ ...l, ...o }]; assert.equal(L.slits(f).length, 0, JSON.stringify(o)); }
});
test('Hinweise: dünne Wand und Schlitz mitten in der Wand', () => {
  const { f } = setup(); line(f, 'cat7', { x: 397, y: 50 }, { x: 397, y: 250 }, { schlitz: 1, z: 120 }); const h = L.slitHints(f, L.slits(f)); assert.ok(h.some(t => /bis 40 cm/.test(t))); assert.ok(h.some(t => /11,5 cm dicken Mauer ohne Nachweis gar nicht/.test(t)));
  f.lines = []; line(f, 'cat7', { x: 20, y: 3 }, { x: 380, y: 3 }, { schlitz: 1 }); assert.deepEqual(L.slitHints(f, L.slits(f)), []); // Außenwand, Stärke unbekannt
  assert.deepEqual([L.maxDepth(11.5, true), L.maxDepth(17.5, true), L.maxDepth(24, false, 300), L.maxDepth(24, false, 100), L.maxDepth(17.5, false, 300)], [1, 3, 1.5, 2.5, 0]);
});
test('Umbau: neue Leitungen bekommen einen Schlitz, Bestand und Aufputz nicht', () => {
  const p = demoProject(), f = p.floors[0]; B.allOld(p); p.umbau = 1; assert.equal(L.slits(f).length, 0); const had = B.idsOf(f), a = line(f, 'nym315', { x: 50, y: 3 }, { x: 200, y: 3 }), b = line(f, 'nym315', { x: 50, y: 3 }, { x: 200, y: 3 }, { lage: 'ap' }), c = line(f, 'kalt', { x: 50, y: 3 }, { x: 200, y: 3 }); B.tagNew(f, had, 'neu');
  assert.deepEqual([a, b, c].map(l => l.schlitz), [1, undefined, undefined]); assert.ok(L.slits(B.viewOf(p, f, 'neu')).length); assert.equal(L.slits(B.viewOf(p, f, 'alt')).length, 0);
});
test('Neu verlegen behält die gemeinsame Verlegeart', () => {
  const p = demoProject(), f = p.floors[0]; for (const l of f.lines) if (l.type.startsWith('nym')) L.setArt(l, { lage: 'kanal' }); const r = layPower(f, f.rooms, { fresh: true }); assert.ok(r.lines > 5); assert.ok(f.lines.filter(l => l.type.startsWith('nym')).every(l => l.lage === 'kanal'));
  p.umbau = 1; for (const l of f.lines) L.setArt(l, { lage: 'up' }); const had = B.idsOf(f); layPower(f, f.rooms, { fresh: true }); B.tagNew(f, had, 'neu'); assert.ok(f.lines.every(l => !l.schlitz));
});
test('Material: Rohr, Kanal, Schellen und Schlitzlänge', () => {
  const { p, f } = setup(), seg = o => line(f, 'nym315', { x: 50, y: 3 }, { x: 350, y: 3 }, { z: 220, ...o }); seg({ rohr: 1 }); assert.equal(qty(p, /^Installationsrohr flexibel M20/), 4); assert.equal(qty(p, /^Nagelschelle/), 0);
  f.lines = []; seg({ rohr: 1, lage: 'ap' }); assert.equal(qty(p, /^Installationsrohr starr M20/), 4); assert.equal(qty(p, /^Rohrschelle M20/), 10); f.lines = []; seg({ lage: 'ap' }); assert.ok(qty(p, /^Nagelschelle/) > 0);
  f.lines = []; seg({ lage: 'kanal' }); line(f, 'nym315', { x: 50, y: 6 }, { x: 350, y: 6 }, { z: 220, lage: 'kanal' }); assert.equal(qty(p, /^Kabelkanal 30 × 30/), 4); assert.equal(qty(p, /^Kabelkanal/), 4); assert.equal(qty(p, /^Nagelschelle/), 0);
  f.lines = []; seg({ schlitz: 1 }); assert.ok(materialList(p).notes.some(t => /^Kabelschlitze: 3,0 m, davon 3,0 m waagerecht/.test(t)), materialList(p).notes.join()); f.lines = []; seg({ type: 'rohr', lage: 'ap' }); assert.equal(qty(p, /^Leerrohr M25/), 4); assert.equal(qty(p, /^Rohrschelle M25/), 10); assert.equal(powered(f).size, 0);
});
test('Zeichnung, Druck und Legende zeigen Verlegeart und Schlitze, ohne Angaben bleibt alles wie bisher', () => {
  const p = demoProject(), f = p.floors[0], r = f.rooms[0]; assert.ok(!/CF3329/.test(drawFloor(f))); assert.ok(!/Kabelschlitz|Aufputz|Kabelkanal/.test(printPlans(p))); const n = f.lines.filter(l => L.canLay(l)); n.forEach((l, i) => L.setArt(l, [{ schlitz: 1 }, { lage: 'ap' }, { lage: 'kanal' }, { inhalt: 'rohr', schlitz: 1 }][i % 4]));
  assert.match(drawFloor(f), /CF3329/); assert.ok(!/CF3329/.test(drawFloor(f, { layers: { schlitze: false } }))); assert.ok(r.pts.some((_, i) => wallData(f, r, i).slits.length && /CF3329/.test(wallSvg(wallData(f, r, i)).svg)));
  for (const t of [printPlans(p), report(p)]) for (const w of ['Aufputz', 'Im Kabelkanal', 'Kabel im Rohr', 'Kabelschlitz']) assert.ok(t.includes(`<span>${w}</span>`), w);
});
test('Datei und Abgleich: Felder bleiben, Unsinn fällt weg, ein älterer Server bekommt sie nicht', () => {
  const { p, f } = setup(); line(f, 'nym315', { x: 50, y: 3 }, { x: 200, y: 3 }, { rohr: 1, schlitz: 1 }); line(f, 'cat7', { x: 50, y: 3 }, { x: 200, y: 3 }, { lage: 'kanal' }); line(f, 'cat7', { x: 50, y: 3 }, { x: 200, y: 3 }, { lage: 'luft' });
  const q = M.parseProject(JSON.stringify(p)).floors[0].lines; assert.deepEqual([q[0].rohr, q[0].schlitz, q[1].lage, 'lage' in q[2]], [1, 1, 'kanal', false]); const c = A.clean('line', f.lines[0]); assert.deepEqual([c.rohr, c.schlitz], [1, 1]); assert.equal(A.clean('line', f.lines[2]), null); assert.ok(A.CAN.includes('verlegung'));
  const s = A.newState(), sets = () => A.prepare(s, p).body.ops.filter(o => o.k === 'line').map(o => o.set); assert.ok(sets().every(o => !o.lage && !o.rohr && !o.schlitz)); s.can = A.CAN; assert.ok(sets().some(o => o.rohr === 1 && o.schlitz === 1));
});

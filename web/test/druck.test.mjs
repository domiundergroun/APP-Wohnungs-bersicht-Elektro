import test from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../src/model.js'; import { demoProject } from '../src/demo.js'; import { wallData, wallSvg, fitWall, nearText, wallName } from '../src/wand.js'; import { printPlans, wallsOf } from '../src/druck.js';
const setup = () => { const p = M.newProject('Haus'), f = p.floors[0], r = M.addRoom(f, { name: 'Küche', pts: M.rect(0, 0, 400, 300), height: 250 }); return { p, f, r }; };

test('Wand von innen gesehen: links ist die linke Ecke, Maße gehen bis zur Mitte der äußeren Dose', () => {
  const { f, r } = setup(); Object.assign(M.addOpening(f, 'tuer', { x: 200, y: 1 }), { off: 200, w: 100 }); const d = M.addDevice(f, 'steckdose2', { x: 300, y: 1 }); d.off = 268.5; d.z = 30;
  const D = wallData(f, r, 0), q = D.items[0]; assert.deepEqual(q.at, [265, 272]); assert.equal(q.z, 30); assert.equal(D.holes[0].x0, 150); assert.equal(nearText(q), '15 rechts der Tür');
  const s = fitWall(D, 180, 120); assert.ok(s.w <= 180 && s.h <= 120); for (const t of ['>150<', '>100<', '>265<', '>7<', '>128<', '>400<', '>30<', '>250<']) assert.ok(s.svg.includes(t), t);
  assert.equal(wallData(f, r, 1).items.length, 0); assert.equal(wallName(0) + wallName(25) + wallName(26), 'AZAA');
});
test('Türen des Nachbarraums erscheinen auch auf dieser Wand, das Band spiegelbildlich', () => {
  const { f, r } = setup(), q = M.addRoom(f, { name: 'Flur', pts: M.rect(0, 311.5, 400, 200), height: 250 }); Object.assign(M.addOpening(f, 'tuer', { x: 100, y: 312 }), { room: q.id, edge: 0, off: 100, hinge: 0 });
  const a = wallData(f, q, 0).holes[0], b = wallData(f, r, 2).holes[0]; assert.ok(b.foreign); assert.ok(Math.abs(b.x0 - (400 - a.x1)) < .1);
  const tip = D => +wallSvg(D).svg.match(/<path d="M([\d.]+) [\d.]+L[\d.]+ [\d.]+L[\d.]+ [\d.]+" stroke-width/)[1]; assert.equal(tip(wallData(f, q, 0)), a.x1); assert.equal(tip(wallData(f, r, 2)), b.x0);
});
test('Leitungen: nur die Stücke an dieser Wand', () => {
  const { f, r } = setup(), a = M.addDevice(f, 'steckdose', { x: 100, y: 1 }), b = M.addDevice(f, 'steckdose', { x: 300, y: 1 }), c = M.addDevice(f, 'lampe', { x: 200, y: 150 }), P = d => ({ x: 0, y: 0, dev: d.id });
  f.lines.push({ id: 'l1', type: 'nym315', note: '', pts: [P(a), P(b)] }, { id: 'l2', type: 'nym315', note: '', pts: [P(b), P(c)] }); const D = wallData(f, r, 0);
  assert.ok(D.lines.some(l => l.l.id === 'l1')); for (const l of D.lines) for (const q of l.pts) assert.ok(q.off > 90 && q.off < 310 && q.z <= 250); assert.equal(wallData(f, r, 2).lines.length, 0); assert.equal(wallData(f, r, 0, { layers: { lines: false } }).lines.length, 0);
});
test('Ansicht am Bildschirm: Tippflächen, Auswahl und Zonen', () => {
  const { f, r } = setup(), d = M.addDevice(f, 'steckdose', { x: 100, y: 1 }), o = M.addOpening(f, 'fenster', { x: 250, y: 1 }), D = wallData(f, r, 0), s = wallSvg(D, { s: 1, sel: d.id, zones: true, colors: { wall: '#101010' } });
  assert.ok(s.svg.includes(`data-id="${d.id}"`) && s.svg.includes(`data-id="${o.id}"`) && s.svg.includes('#101010')); assert.match(s.svg, /width="40" height="40" fill="transparent"/); assert.ok(!/NaN|undefined/.test(s.svg + wallSvg(D, { s: 2, sel: o.id, chains: false, numbers: false }).svg)); assert.match(s.svg, /opacity="\.16"/);
});
test('Druckseiten: Auswahl, Ausrichtung, fremde Texte entschärft', () => {
  const p = demoProject(), f = p.floors[0]; f.rooms[0].name = '<b>x</b>'; f.devices[1].note = '<img src=x>'; p.name = '<i>p</i>';
  const n = h => (h.match(/Maßstab 1:/g) || []).length, all = printPlans(p); assert.equal(n(all), 1 + f.rooms.reduce((s, r) => s + r.pts.length, 0)); assert.ok(!/<b>x|<img|<i>p|NaN|undefined/.test(all)); assert.match(all, /size:A4;/);
  assert.match(printPlans(p, { per: 1, paper: 'A3' }), /size:A3 landscape;/); assert.equal(n(printPlans(p, { walls: false })), 1); assert.equal(n(printPlans(p, { plan: false, room: f.rooms[4].id })), 4);
  assert.ok(wallsOf(f, f.rooms, { skip: true }).every(D => D.items.length)); assert.ok(wallsOf(f, f.rooms, { trade: 'wasser' }).every(D => D.items.every(q => /wasser|heizung/.test(q.t.cat))));
});

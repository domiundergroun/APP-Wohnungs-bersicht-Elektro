import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { layout } from '../src/plan2d.js';
import * as V from '../src/verteiler.js'; import * as M from '../src/model.js'; import { readPanel, readToken } from '../src/verteilerfoto.js';
import { demoProject } from '../src/demo.js'; import { toFlat, fromFlat, clean } from '../src/abgleich.js';
const setup = () => { const p = M.newProject('x'), f = p.floors[0]; M.addRoom(f, { name: 'Flur', pts: M.rect(0, 0, 400, 300) }); const d = M.addDevice(f, 'verteiler', { x: 100, y: 1 }); d.rows = 2; d.te = 12; return { p, f, d }; };
const typical = () => { const s = setup(), a = (t, o) => V.addPart(s.f, s.d, t, o); a('haupt'); a('fi'); a('ls'); a('ls'); a('ls'); a('ls', { poles: '3' }); a('fils'); return s; };

test('Bauteile rücken auf, neue Reihe kommt von selbst, nichts überlappt', () => {
  const { f, d } = setup(); for (let i = 0; i < 30; i++) assert.ok(V.addPart(f, d, 'ls'));
  assert.equal(d.rows, 3); const ps = V.partsOf(f, d.id); assert.equal(new Set(ps.map(p => p.row + ':' + p.x)).size, 30); assert.equal(new Set(ps.map(p => p.name)).size, 30);
  assert.ok(!V.shift(f, d, ps[0], .5, 0) || ps[0].x >= 1); V.resize(f, d, 1, 4); assert.equal(d.rows, 3); assert.equal(d.te, 12);
  assert.equal(V.addPart(f, d, 'fi', { w: 13 }), null);
});
test('Automatische Verdrahtung: FI speist die folgenden Abgänge, Außenleiter wechseln, FI/LS hängt vor dem FI', () => {
  const { p, f, d } = typical(); assert.ok(V.autoWire(f, d) > 15); const F = V.feeds(f, d.id), ps = V.partsOf(f, d.id), fi = ps.find(q => q.type === 'fi'), ls = ps.filter(q => q.type === 'ls');
  assert.deepEqual(ls.slice(0, 3).map(q => V.feedOf(q, F).ph[0]), ['L1', 'L2', 'L3']); for (const q of ls) assert.equal(V.feedOf(q, F).fi, fi);
  assert.deepEqual(V.feedOf(ls[3], F).ph, ['L1', 'L2', 'L3']); const fl = ps.find(q => q.type === 'fils'); assert.equal(V.feedOf(fl, F).fi, null); assert.equal(V.feedOf(fl, F).rcd, fl);
  assert.ok(!V.check(p, f, d).some(c => /angeschlossen|Ohne FI/.test(c.text))); const n = f.wires.length; V.autoWire(f, d); assert.equal(f.wires.length, n);
  for (const w of f.wires) { assert.ok(clean('wire', w), JSON.stringify(w)); for (const e of [w.a, w.b]) assert.ok(e.p === '@' ? V.railsOf(f, d.id).includes(e.k) : V.pins(ps.find(q => q.id === e.p)).some(i => i.k === e.k), JSON.stringify(e)); }
});
test('Kein Außenleiter ist im Verteiler mit einem anderen oder mit N verbunden', () => {
  for (const poles of ['1', '3']) { const { f, d } = setup(), a = (t, o) => V.addPart(f, d, t, o); a('haupt', { poles }); a('uess', { poles: poles + 'N' }); a('fi', { poles: poles + 'N' }); for (let i = 0; i < 4; i++) a('ls'); a('fi', { poles: '1N' }); a('ls'); a('ls', { poles: '1N' }); if (poles === '3') a('ls', { poles: '3N' }); V.autoWire(f, d);
    const g = new Map(), root = x => { while (g.has(x)) x = g.get(x); return x; }, join = (x, y) => { x = root(x); y = root(y); if (x !== y) g.set(x, y); };
    for (const w of f.wires) join(w.a.p + w.a.k, w.b.p + w.b.k); for (const p of f.parts) if (p.type !== 'uess') for (const i of V.pins(p)) if (i.k[0] === 'o') join(p.id + i.k, p.id + 'u' + i.k.slice(1));
    assert.equal(new Set(['L1', 'L2', 'L3', 'N', 'PE'].map(k => root('@' + k))).size, 5); }
});
test('Prüfung meldet zu dünne Leitung, fehlenden FI, doppelte Namen und Lücken zum Plan', () => {
  const { p, f, d } = setup(), a = V.addPart(f, d, 'ls', { amp: 25, cable: 'NYM-J 3×1,5' }), b = V.addPart(f, d, 'ls'); b.name = a.name; V.autoWire(f, d); M.addDevice(f, 'steckdose', { x: 200, y: 1 }, { circuit: 'F9' });
  const t = V.check(p, f, d).map(c => c.text).join('\n'); for (const re of [/zu viel/, /Ohne FI/, /doppelt/, /F9/, /Überspannung/]) assert.match(t, re); assert.equal(V.loads(p, ' f9 ').length, 1);
});
test('Löschen, Duplizieren, Import und Abgleich nehmen den Inhalt mit', () => {
  const { p, f, d } = typical(); V.autoWire(f, d); const again = M.parseProject(JSON.stringify(p)); assert.deepEqual(again, JSON.parse(JSON.stringify(p)));
  const { floors, ...head } = p; assert.deepEqual(fromFlat(toFlat(p), head).floors[0].parts.length, floors[0].parts.length);
  const n = f.parts.length, w = f.wires.length; M.duplicateRoom(f, f.rooms[0]); assert.equal(f.parts.length, 2 * n); assert.equal(f.wires.length, 2 * w); assert.equal(new Set(f.wires.map(x => x.id)).size, 2 * w);
  V.removePart(f, V.partsOf(f, d.id).find(q => q.type === 'fi')); assert.equal(M.parseProject(JSON.stringify(p)).floors[0].wires.length, f.wires.length);
  M.removeObj(f, 'devices', d); assert.equal(f.parts.length, n); M.removeRoom(f, f.rooms[1]); assert.equal(f.parts.length, 0); assert.equal(f.wires.length, 0);
  const old = demoProject(); delete old.floors[0].parts; delete old.floors[0].wires; assert.deepEqual(M.parseProject(JSON.stringify(old)).floors[0].parts, []);
  const bad = structuredClone(p); bad.floors[0].parts = [{ id: 'a', panel: 'gibtsnicht', row: 0, x: 0, w: 1, type: 'ls' }, null, { id: '<x>' }]; bad.floors[0].wires = 'x'; assert.equal(M.parseProject(JSON.stringify(bad)).floors[0].parts.length, 0);
});
test('Unbekanntes Bauteil einer neueren App bleibt erhalten', () => {
  const { p, f, d } = setup(); f.parts.push({ id: 'n1', panel: d.id, row: 0, x: 0, w: 2, type: 'zukunft', name: '', text: '', cable: '', note: '' }); const q = M.parseProject(JSON.stringify(p)); assert.equal(q.floors[0].parts[0].type, 'zukunft');
  assert.ok(V.longName(q.floors[0].parts[0])); V.check(q, q.floors[0], q.floors[0].devices[0]); V.autoWire(q.floors[0], q.floors[0].devices[0]);
});
test('Artikelbezeichnung: Vorschlag und Lesen passen zusammen', () => {
  let n = 0; for (const brand of V.BRANDS) for (const [type, t] of Object.entries(V.PT)) for (const poles of t.poles ?? []) for (const char of t.char ?? [undefined]) for (const amp of t.amp ?? []) { const p = { type, poles, char, amp, ma: 30, rcd: 'A' }, a = V.artFor(brand, p); if (!a) continue; n++; const r = V.parseArt(a); assert.ok(r, a); for (const k of ['type', 'poles', 'amp']) assert.equal(r[k], p[k], a + ' ' + k); if (char) assert.equal(r.char, char, a); assert.equal(r.brand, brand); }
  assert.ok(n > 60); assert.equal(V.parseArt('MBN116').amp, 16); assert.equal(V.parseArt('5SL6 116-6').char, 'B'); assert.equal(V.parseArt('S203-C16').poles, '3'); assert.equal(V.parseArt('E82S C16').poles, '2'); assert.equal(V.parseArt('F204 A-40/0,03').ma, 30);
  for (const s of ['6000', 'IEC/EN 60898', 'Schlafzimmer', '230/400V~', 'OFF']) assert.equal(V.parseArt(s), null, s);
});
test('Aufdrucke lesen, auch mit typischen Lesefehlern', () => {
  assert.deepEqual(readToken('B16').v, { char: 'B', amp: 16 }); assert.equal(readToken('B4D').v.amp, 40); assert.equal(readToken('816').v.q, 1); assert.equal(readToken('B16 IΔn= 0,03 A').ma, 30); assert.equal(readToken('C 10').v.amp, 10);
  assert.equal(readToken(':hager').brand, 'Hager'); for (const s of ['230/400V~', '6000', 'CE', 'Bad', 'DS', 'IEC']) assert.ok(!readToken(s)?.v, s);
});
const foto = n => readPanel(JSON.parse(fs.readFileSync(new URL(`fotos/${n}.json`, import.meta.url))));
test('Echtes Foto: acht FI/LS von Hager in richtiger Folge, Hauptschalter als unsicher markiert', () => {
  const r = foto('hager-fils'), l = r.rows[0]; assert.equal(r.rows.length, 1); assert.deepEqual(l.slice(0, 8).map(p => p.type + p.char + p.amp), [6, 6, 6, 16, 16, 32, 32, 40].map(a => 'filsB' + a)); assert.deepEqual(l.map(p => p.x), [0, 1, 2, 3, 4, 5, 6, 7, 8]); assert.ok(l[8].q); assert.equal(l[3].brand, 'Hager');
});
test('Nachgestelltes Foto: zwei Reihen, vier Hersteller, Beschriftung', () => {
  const r = foto('gemischt'); assert.equal(r.te, 12); assert.deepEqual(r.rows.map(l => l.map(p => `${p.x} ${V.longName(p)} ${p.brand} ${p.text}`)), [
    ['0 FI-Schalter 4-polig 40 A / 30 mA Typ A Hager FI Wohnung', '4 LS-Schalter 1-polig B16 Hager Küche', '5 LS-Schalter 1-polig B16 Hager Wohnen', '6 LS-Schalter 1-polig B16 Hager Bad', '7 LS-Schalter 1-polig B10 Hager Licht', '8 LS-Schalter 1-polig B16 Hager Flur', '9 LS-Schalter 3-polig B16 Hager Herd'],
    ['0 FI-Schalter 4-polig 40 A / 30 mA Typ A Siemens FI Keller', '4 LS-Schalter 1-polig B16 Siemens Waschen', '5 LS-Schalter 1-polig B16 Siemens Trockner', '6 LS-Schalter 1-polig B10 Siemens Licht', '7 LS-Schalter 1-polig C16 ABB Pumpe', '9 FI/LS-Schalter 1-polig + N C16 30 mA Typ A AEG Garten']]);
  assert.deepEqual(readPanel([]).rows, []); assert.deepEqual(readPanel([{ t: 'Hallo', c: 1, q: [[0, 0], [50, 0], [50, 10], [0, 10]] }]).rows, []);
});
test('Hauptschalter rechts außen speist trotzdem alles; Kurzschluss von Hand wird gemeldet', () => {
  const { p, f, d } = setup(); for (let i = 0; i < 3; i++) V.addPart(f, d, 'fils'); const h = V.addPart(f, d, 'haupt'); V.autoWire(f, d); const F = V.feeds(f, d.id); for (const q of V.circuits(f, d.id)) assert.ok(F.get(q.id + ':u1').via.includes(h.id)); assert.deepEqual(V.shorts(f, d.id), []);
  const q = V.circuits(f, d.id)[1]; V.addWire(f, d.id, { p: '@', k: 'L1' }, { p: q.id, k: 'o1' }, { ader: 'L1' }); assert.deepEqual(V.shorts(f, d.id), [['L1', 'L2']]); assert.ok(V.check(p, f, d).some(c => /Kurzschluss/.test(c.text)));
  const s = V.addPart(f, d, 'fils', { brand: 'Siemens' }); assert.ok(V.suggest(s)); assert.equal(s.w, 1);
});
test('Zeichnung, Bericht und Materialliste enthalten den Verteiler', async () => {
  const { panelSvg } = await import('../src/verteilerbild.js'), { report, csv } = await import('../src/export.js'), { p, f, d } = typical(); f.parts[2].text = '<b>Küche</b>'; f.parts[2].brand = 'Hager'; V.suggest(f.parts[2]); V.autoWire(f, d);
  for (const o of [{}, { wires: true, tap: true, from: '@:L1' }]) assert.ok(!/NaN|undefined|<b>/.test(panelSvg(f, d, o))); const h = report(p); assert.match(h, /Stromkreise/); assert.ok(!h.includes('<b>Küche')); assert.match(csv(p), /LS-Schalter 1-polig B16, Hager, MBN116/);
});

const withBlock = () => { const s = setup(), a = (t, o, r = 0) => V.addPart(s.f, s.d, t, o, r); s.d.rows = 3; a('zuleit'); a('haupt', { poles: '3N' }); a('uess'); a('fi', {}, 1); for (let i = 0; i < 5; i++) a('ls', V.cableFor('ls'), 1); a('fi', {}, 2); a('ls', {}, 2); a('ls', { poles: '3' }, 2); V.autoWire(s.f, s.d); return s; };
test('Klemmblock speist den Verteiler, ohne Kurzschluss, und ersetzt die lose Zuleitung', () => {
  const { p, f, d } = withBlock(), F = V.feeds(f, d.id); for (const q of V.circuits(f, d.id)) assert.ok(V.feedOf(q, F)?.fi, q.name); assert.deepEqual(V.shorts(f, d.id), []); assert.ok(!V.shownRails(f, d.id).some(k => k[0] === 'L'));
  const n = f.wires.filter(w => w.ader === 'N'), g = new Map(), root = x => { while (g.has(x)) x = g.get(x); return x; }; for (const w of n) { const a = root(w.a.p + w.a.k), b = root(w.b.p + w.b.k); assert.notEqual(a, b, 'N-Ring'); g.set(a, b); }
  for (const w of f.wires) assert.ok(clean('wire', w)); for (const q of f.parts) assert.ok(clean('part', q)); assert.deepEqual(M.parseProject(JSON.stringify(p)), JSON.parse(JSON.stringify(p)));
  for (const poles of ['1N', '3N']) for (const h of ['1', '1N', '3', '3N']) { const s = setup(); V.addPart(s.f, s.d, 'zuleit', { poles }); V.addPart(s.f, s.d, 'haupt', { poles: h }); V.addPart(s.f, s.d, 'fi'); V.addPart(s.f, s.d, 'ls'); V.autoWire(s.f, s.d); assert.deepEqual(V.shorts(s.f, s.d.id), []); assert.ok(V.feedOf(V.circuits(s.f, s.d.id)[0], V.feeds(s.f, s.d.id)), poles + h); }
});
test('Je Reihe eine Phasenschiene, N-Klemmen richtig aufgeteilt', () => {
  const { f, d } = withBlock(), b = V.bars(f, d.id), ps = V.partsOf(f, d.id); for (const q of V.circuits(f, d.id)) assert.ok(b.some(x => x.row === q.row && x.pins.some(i => i.p === q)) || !b.some(x => x.row === q.row), q.name);
  assert.ok(f.wires.filter(w => w.kind === 'sch').every(w => V.isBar(f, w))); const l = V.railLoad(f, d.id); assert.equal(l.N1.length, 5); assert.equal(l.N2.length, 2); assert.deepEqual(l.N.slice(0, 2), ['Zul.', 'FA1']); assert.equal(l.PE.length, 2 + V.circuits(f, d.id).length); assert.ok(ps.length);
});
test('Neuer LS-Schalter neben einem FI kommt auf die Phasenschiene, mit wechselndem Außenleiter', () => {
  const { f, d } = setup(); V.addPart(f, d, 'fi'); const add = (t, o) => { const p = V.addPart(f, d, t, o); V.joinBar(f, d, p); return f.wires.filter(w => w.b.p === p.id && w.kind === 'sch').map(w => w.ader).join(); };
  assert.deepEqual([add('ls'), add('ls'), add('ls', { poles: '3' }), add('ls'), add('ls')], ['L1', 'L2', 'L1,L2,L3', 'L1', 'L2']); const b = V.bars(f, d.id); assert.equal(b.length, 1); assert.equal(b[0].pins.length, 10); assert.deepEqual(V.shorts(f, d.id), []); assert.equal(add('uess'), '');
});
test('Zuleitung: Vorsicherung, Querschnitt, Spannungsfall', () => {
  const s = o => V.supply({ kva: 14.5, m: 10, wohnung: true, ...o }); assert.deepEqual([s().amp, s().mm, s().iz, s().by], [35, 10, 63, 'wohnung']); assert.ok(Math.abs(s().ib - 20.93) < .01);
  assert.deepEqual([s({ kva: 34 }).amp, s({ kva: 34 }).mm], [50, 10]); assert.equal(s({ kva: 34, art: 'B2' }).mm, 16); assert.equal(s({ kva: 34, art: 'A2' }).mm, 25);
  assert.equal(s({ kva: 40, geraet: 'gG' }).amp, 63); assert.equal(s({ kva: 40, geraet: 'gG' }).mm, 16); assert.equal(s({ kva: 34, m: 40 }).by, 'drop'); assert.ok(Math.abs(s({ kva: 34, m: 40 }).u - Math.sqrt(3) * 40 * 50 / (56 * 16) / 4) < .01);
  assert.deepEqual([s({ kva: 7, poles: '1N', wohnung: false }).amp, s({ kva: 7, poles: '1N', wohnung: false }).cable], [35, 'NYM-J 3×6']); assert.ok(s({ kva: 69.9 }).error); assert.ok(s({ kva: 60, m: 200, drop: .5 }).error); for (const k of Object.keys(V.LAY)) assert.ok(V.izOf(16, k) > V.izOf(10, k));
  const t = V.writeSupply({ m: 200, kva: 68.9, geraet: 'SLS', drop: 1.5 }, 'NYM-J 5×35'); assert.ok(t.length <= 40); const r = V.readSupply({ cable: t, char: 'B2', poles: '3N' }); assert.deepEqual(r, { m: 200, kva: 68.9, drop: 1.5, geraet: 'SLS', art: 'B2', poles: '3N', mm: 35 });
});
test('Prüfung kennt die Zuleitung', () => {
  const { p, f, d } = withBlock(), z = V.blockOf(f, d.id), t = () => V.check(p, f, d).map(c => c.text).join('\n'); assert.match(t(), /noch nicht berechnet/); Object.assign(z, { amp: 80, char: 'C', cable: 'NYM-J 5×10, 12 m, 14,5 kVA, SLS, 1 %' }); assert.match(t(), /Zuleitung: 80 A/); assert.match(t(), /Q1 ist für 63 A/); assert.match(t(), /FI1, FI2/); z.amp = 35; assert.ok(!/Zuleitung|Vorsicherung/.test(t()));
  V.removePart(f, z); assert.match(t(), /Kein Klemmblock/); assert.deepEqual(V.cableFor('ls'), { cable: 'NYM-J 3×1,5' }); assert.deepEqual(V.cableFor('ls', { amp: 25 }), {}); assert.deepEqual(V.cableFor('fi'), {});
});
test('Zeichnung mit Klemmblock, Schienen und PDF', async () => {
  const { panelSvg } = await import('../src/verteilerbild.js'), { report, csv } = await import('../src/export.js'), { p, f, d } = withBlock(); Object.assign(V.blockOf(f, d.id), { amp: 50, cable: 'NYM-J 5×16, 12 m, 34 kVA, SLS, 1 %' });
  for (const o of [{}, { wires: true, tap: true }]) { const s = panelSvg(f, d, o); assert.ok(!/NaN|undefined/.test(s)); assert.ok(s.includes('>N1<') || s.includes('N-Schiene 1')); } assert.match(report(p), /Vorsicherung 50 A/); assert.match(csv(p), /Phasenschiene 3-polig/); assert.match(csv(p), /Klemmblock Zuleitung 5-polig/);
});
test('Leitungen: Länge aus dem Plan oder von Hand, Spannungsfall, Vorschlag für den Querschnitt', async () => {
  const L = await import('../src/leitungen.js'), P = await import('../src/verteilerplan.js'), { p, f, d } = withBlock(), [a, b] = V.circuits(f, d.id), s = M.addDevice(f, 'steckdose', { x: 300, y: 1 }, { circuit: a.name });
  let v = L.circuitLines(p, f, d); assert.equal(v.get(a.id).m, undefined); assert.equal(v.get(a.id).off, 1);
  f.lines.push({ id: 'l1', type: 'nym315', note: '', pts: [{ ...M.devPos(f, d), dev: d.id }, { ...M.devPos(f, s), dev: s.id }] }); v = L.circuitLines(p, f, d).get(a.id); assert.ok(Math.abs(v.m - M.lineLength(f, f.lines[0]) / 100) < 1e-6); assert.ok(Math.abs(v.u - 2 * v.m * 16 / (56 * 1.5) / 2.3) < 1e-6);
  b.cable = L.joinCable('NYM-J 3×1,5', 24.5); assert.equal(b.cable, 'NYM-J 3×1,5, 24,5 m'); assert.deepEqual([L.cableType(b.cable), L.cableLen(b.cable), L.cableLen('NYM-J 3×1,5')], ['NYM-J 3×1,5', 24.5, null]); assert.ok(clean('part', b));
  const w = L.circuitLines(p, f, d).get(b.id); assert.ok(w.hand && w.u > 4 && w.u < 4.2 && w.better === 2.5); const t = L.checkLines(p, f, d).map(c => c.text).join('\n'); assert.match(t, /F2: Spannungsfall 4,1 % bei 25 m/); assert.match(t, /Ohne Länge/);
  b.poles = '3'; b.amp = 25; a.amp = 20; const u = L.checkLines(p, f, d).map(c => c.text).join('\n'); assert.match(u, /zu wenige Adern/); assert.match(u, /20 A sind für die im Plan/);
  a.text = '<i>x</i>'; for (const h of [P.labelPages(f, d), P.listPage(p, f, d), P.schematicPages(p, f, d)]) { assert.ok(h.length > 500); assert.ok(!/NaN|undefined|<i>/.test(h), /.{60}(NaN|undefined|<i>)/.exec(h)?.[0]); } assert.match(P.schematicPages(p, f, d), /FI2/);
  f.wires = []; const before = JSON.stringify(p); assert.match(P.schematicPages(p, f, d), /noch nicht verdrahtet/); assert.equal(JSON.stringify(p), before);
});
test('Ziehen: Nachbarn rücken zur Seite, nichts überlappt, volle Reihe lehnt ab', () => {
  const { f, d } = setup(), ps = [0, 1, 2, 3, 4].map(() => V.addPart(f, d, 'ls')), order = () => V.partsOf(f, d.id).filter(p => p.row === 0).map(p => p.name + '@' + p.x).join(' ');
  assert.ok(V.moveTo(f, d, ps[0], 0, 3)); assert.equal(order(), 'F2@1 F3@2 F1@3 F4@4 F5@5'.replace('F1@3 F4@4', 'F1@3 F4@4')); assert.ok(V.moveTo(f, d, ps[4], 0, 0)); assert.equal(order(), 'F5@0 F2@1 F3@2 F1@3 F4@4');
  assert.ok(V.moveTo(f, d, ps[1], 1, 6)); assert.deepEqual([ps[1].row, ps[1].x], [1, 6]); let n = 7; const rnd = m => (n = (n * 1103515245 + 12345) % 2147483648) % m; for (let i = 0; i < 6; i++) V.addPart(f, d, i % 2 ? 'fi' : 'ls');
  for (let i = 0; i < 400; i++) { const l = V.partsOf(f, d.id), p = l[rnd(l.length)], row = rnd(V.rowsOf(d)), sum = l.filter(q => q !== p && q.row === row).reduce((s, q) => s + q.w, 0), ok = V.moveTo(f, d, p, row, rnd(24) / 2); assert.equal(ok, sum + p.w <= 12); for (const q of V.partsOf(f, d.id)) assert.ok(V.free(f, d, q.row, q.x, q.w, q), `${i} ${q.name}`); }
});
test('Ziehen nimmt die Verdrahtung mit: automatische wird neu vorgeschlagen, eigene Adern bleiben', () => {
  const { f, d } = withBlock(), c = V.circuits(f, d.id)[0], ids = new Set(f.wires.map(w => w.id)); assert.ok(V.isAuto(f, d)); assert.equal(V.feedOf(c, V.feeds(f, d.id)).fi.name, 'FI1'); assert.ok(V.moveTo(f, d, c, 2, 8)); assert.equal(V.feedOf(c, V.feeds(f, d.id)).fi.name, 'FI2'); assert.ok(V.isAuto(f, d)); assert.deepEqual(V.shorts(f, d.id), []); assert.ok(f.wires.filter(w => ids.has(w.id)).length > 15);
  const s = V.partsOf(f, d.id).find(p => p.type === 'uess'), q = V.addWire(f, d.id, { p: '@', k: 'L1' }, { p: s.id, k: 'o1' }); assert.ok(!V.isAuto(f, d)); const e = V.circuits(f, d.id).find(p => p.row === 1); V.moveTo(f, d, e, 1, 10); assert.ok(f.wires.includes(q)); assert.deepEqual(V.shorts(f, d.id), []);
  const t = setup(), fi = V.addPart(t.f, t.d, 'fi'), l = [0, 1].map(() => { const p = V.addPart(t.f, t.d, 'ls'); V.joinBar(t.f, t.d, p); return p; }); const f2 = V.addPart(t.f, t.d, 'fi', {}, 1); V.moveTo(t.f, t.d, l[1], 1, 4); const w = t.f.wires.filter(x => x.b.p === l[1].id); assert.equal(w.length, 1); assert.equal(w[0].a.p, f2.id); assert.ok(fi);
});
test('Wallbox und CEE: Schutzgerät, Leitung, Zuleitung', () => {
  const { p, f, d } = withBlock(), a = V.circuits(f, d.id)[0], dev = (type, circuit) => f.devices.push({ id: type + f.devices.length, type, x: 100, y: 100, rot: 0, z: 110, w: 20, d: 10, h: 20, circuit, note: '' }), t = () => V.checkBig(p, f, d).map(c => c.text).join('\n');
  assert.equal(t(), ''); dev('wallbox', a.name); dev('cee32', a.name); a.amp = 40; assert.match(t(), /40 A sind für eine CEE-Steckdose 32 A zu viel/); assert.match(t(), /3-poligen/); assert.match(t(), /eigenen Stromkreis/); assert.match(t(), /FI1 schützt noch andere/); assert.match(t(), /6 mA/);
  f.devices.splice(-2); const [n, o] = V.READY.cee32, q = V.addPart(f, d, 'fils', { poles: '3N', text: n, ...o }, 2); dev('cee32', q.name); V.autoWire(f, d); assert.equal(t(), ''); assert.ok(clean('part', q)); assert.ok(!V.check(p, f, d).some(c => c.id === q.id && c.lv === 'warn'));
  assert.deepEqual(V.splitDemand(25.5), { kind: 'ohne', extra: 11 }); assert.deepEqual(V.splitDemand(67), { kind: 'mit', extra: 33 }); assert.deepEqual(V.splitDemand(9), { kind: 'eigen', extra: 0 }); assert.equal(V.supply({ kva: 45, m: 10, wohnung: true }).amp, 80); assert.equal(V.supply({ kva: 67, m: 10, wohnung: true }).mm, 25);
});
test('Vom Klemmblock geht keine Phasenschiene ab, alte Verteiler werden umgestellt', () => {
  const { f, d } = setup(), zu = V.addPart(f, d, 'zuleit'), ls = [0, 1, 2, 3, 4].map(() => V.addPart(f, d, 'ls')), ph = () => ls.map(p => V.feedOf(p, V.feeds(f, d.id)).ph[0]).join(), fromZ = () => V.wiresOf(f, d.id).filter(w => w.a.p === zu.id && w.ader[0] === 'L'); V.autoWire(f, d);
  assert.equal(ph(), 'L1,L2,L3,L1,L2'); assert.ok(fromZ().every(w => !w.kind && !V.isBar(f, w))); assert.equal(fromZ().length, 3); assert.equal(V.bars(f, d.id).length, 1); assert.ok(V.bars(f, d.id)[0].pins.every(q => q.p.type === 'ls')); assert.ok(!V.freeBlock(f, d.id, true));
  // So sah es vorher aus: alle Abgänge per Schiene am Klemmblock
  for (const w of V.wiresOf(f, d.id)) if (w.ader[0] === 'L') { w.a = { p: zu.id, k: 'u' + w.ader[1] }; w.kind = 'sch'; } assert.equal(V.bars(f, d.id).length, 0); const n = f.wires.length, was = ph();
  assert.ok(V.freeBlock(f, d.id, true)); assert.ok(V.freeBlock(f, d.id)); assert.equal(f.wires.length, n); assert.equal(ph(), was); assert.equal(fromZ().length, 3); assert.ok(V.isAuto(f, d)); assert.deepEqual(V.shorts(f, d.id), []); assert.ok(f.wires.every(w => clean('wire', w))); assert.ok(!V.freeBlock(f, d.id));
});
test('Unterputz: nur der Rahmen steht vor der Wand, der Abgleich kennt es ohne neues Feld', () => {
  const { f, d } = setup(); d.edge ??= 0; assert.ok(!V.isFlush(d)); V.setFlush(d, true); assert.ok(V.isFlush(d)); assert.ok(clean('device', { ...d, room: f.rooms[0]?.id ?? 'r1' })); const it = layout(f, 30, {}).find(i => i.d === d); assert.ok(it, 'im Plan gezeichnet'); const n = it.p.n; assert.ok((it.x - it.p.x) * n.x + (it.y - it.p.y) * n.y < 0);
  V.setFlush(d, false); assert.ok(!('d' in d)); d.d = 12; V.setFlush(d, false); assert.equal(d.d, 12); assert.ok(!V.isFlush({ type: 'wallbox', edge: 0, d: 1 }));
});

import test from 'node:test'; import assert from 'node:assert/strict';
import * as V from '../src/verteiler.js'; import * as M from '../src/model.js'; import * as P from '../src/pruefprotokoll.js';
import { clean } from '../src/abgleich.js';
// Verteiler mit FI, zwei Abgängen dahinter und einem FI/LS
const setup = () => {
  const p = M.newProject('Haus'), f = p.floors[0]; M.addRoom(f, { name: 'Flur', pts: M.rect(0, 0, 400, 300) }); const d = M.addDevice(f, 'verteiler', { x: 100, y: 1 }); d.rows = 2; d.te = 12;
  const a = (t, o) => V.addPart(f, d, t, o); a('haupt'); const fi = a('fi'), k1 = a('ls', { text: 'Küche', cable: 'NYM-J 3×2,5' }), k2 = a('ls', { text: 'Bad' }), fl = a('fils', { text: 'Garten' }); V.autoWire(f, d); return { p, f, d, fi, k1, k2, fl };
};
const put = (s, part, o) => { for (const k in o) P.put(s.f, s.d, part, k, o[k]); };
const of = (s, part) => P.rows(s.f, s.d).find(r => r.p === part);
const text = r => r.msgs.map(m => m.text).join('\n');

test('Eingaben: Komma, „größer als“, leer und Unsinn', () => {
  assert.deepEqual(P.parse('iso', '>999'), { iso: 999, isoUp: 1 }); assert.deepEqual(P.parse('iso', '> 500 MΩ'), { iso: 500, isoUp: 1 }); assert.deepEqual(P.parse('iso', '12,5'), { iso: 12.5, isoUp: undefined });
  assert.deepEqual(P.parse('zs', '0,45 Ω'), { zs: 0.45 }); assert.deepEqual(P.parse('zs', '0.45'), { zs: 0.45 }); assert.deepEqual(P.parse('ta', ''), { ta: undefined });
  for (const [k, v] of [['zs', 'abc'], ['zs', '>2'], ['zs', '-1'], ['ta', '1,2,3'], ['iso', '>'], ['zs', '2000000']]) assert.equal(P.parse(k, v), null, v);
  assert.equal(P.show('iso', { iso: 999, isoUp: 1 }), '> 999'); assert.equal(P.show('zs', { zs: 0.45 }), '0,45'); assert.equal(P.show('zs', {}), '');
});
test('Gespeicherte Werte überstehen Import und Abgleich, Kopien eines Verteilers beginnen ohne Messwerte', () => {
  const s = setup(); put(s, s.k1, { iso: '>999', rpe: '0,3', note: 'x' }); put(s, '@', { kind: 'erst', b1: 'ok', date: '2027-01-01' });
  for (const t of s.f.tests) assert.ok(clean('test', t), JSON.stringify(t)); const q = M.parseProject(JSON.stringify(s.p)); assert.deepEqual(q.floors[0].tests, JSON.parse(JSON.stringify(s.f.tests)));
  for (const k of P.ALL_KEYS) assert.ok(clean('test', { panel: 'a', part: '@', [k]: P.TEXTS.includes(k) ? 'x' : P.FLAGS.includes(k) ? 1 : P.CHECKS.some(c => c.k === k) ? 'ok' : 1 })?.[k], k);
  const n = s.f.tests.length; M.duplicateRoom(s.f, s.f.rooms[0]); assert.equal(s.f.tests.length, n); V.removePart(s.f, s.k1); assert.equal(s.f.tests.length, n - 1); M.removeObj(s.f, 'devices', s.d); assert.equal(s.f.tests.length, 0);
  const bad = structuredClone(s.p); bad.floors[0].tests = [null, { id: 'a', panel: 'nix', part: '@' }]; assert.deepEqual(M.parseProject(JSON.stringify(bad)).floors[0].tests, []); delete bad.floors[0].tests; assert.deepEqual(M.parseProject(JSON.stringify(bad)).floors[0].tests, []);
});
test('Zeilen: FI und Abgänge in der Reihenfolge des Verteilers, ohne Hauptschalter', () => {
  const s = setup(); assert.deepEqual(P.rows(s.f, s.d).map(r => r.p), [s.fi, s.k1, s.k2, s.fl]); assert.equal(of(s, s.k1).rcd, s.fi); assert.equal(of(s, s.fl).rcd, s.fl);
  assert.ok(P.rows(s.f, s.d).every(r => r.lv === 'open')); assert.deepEqual(P.fieldsFor(s.fi), ['ia', 'ta', 'ub']); assert.deepEqual(P.fieldsFor(s.k1), ['rpe', 'iso', 'zs', 'ik']); assert.deepEqual(P.fieldsFor(s.fl), ['rpe', 'iso', 'zs', 'ik', 'ia', 'ta', 'ub']);
});
test('Isolationswiderstand: 1 MΩ bei der Erstprüfung, bei der Wiederholung 1000 oder 300 Ohm je Volt', () => {
  const s = setup(); put(s, s.k1, { rpe: '0,3', iso: '0,99' }); assert.equal(of(s, s.k1).lv, 'bad'); assert.match(text(of(s, s.k1)), /1 MΩ/); put(s, s.k1, { iso: '1' }); assert.equal(of(s, s.k1).lv, 'ok');
  put(s, '@', { kind: 'wdh' }); put(s, s.k1, { iso: '0,3' }); assert.equal(of(s, s.k1).lv, 'ok'); put(s, s.k1, { iso: '0,2' }); assert.equal(of(s, s.k1).lv, 'bad'); put(s, '@', { last: 1 }); assert.equal(of(s, s.k1).lv, 'ok'); put(s, s.k1, { iso: '0,06' }); assert.equal(of(s, s.k1).lv, 'bad');
});
test('Schleifenimpedanz: B16 höchstens 2,88 Ω, ab zwei Dritteln ein Hinweis; ohne FI ist Überschreiten ein Mangel', () => {
  const s = setup(); assert.equal(P.zsMax(s.k1).toFixed(3), '2.875'); assert.equal(P.zsMax({ ...s.k1, char: 'C' }).toFixed(2), '1.44'); assert.equal(P.zsMax({ ...s.k1, amp: undefined }), null);
  s.f.wires = []; put(s, s.k1, { rpe: '0,3', iso: '500', zs: '1,8' }); assert.equal(of(s, s.k1).lv, 'ok'); assert.equal(of(s, s.k1).msgs.length, 0);
  put(s, s.k1, { zs: '2,5' }); assert.equal(of(s, s.k1).lv, 'ok'); assert.match(text(of(s, s.k1)), /zwei Drittel/); put(s, s.k1, { zs: '3' }); assert.equal(of(s, s.k1).lv, 'bad');
  put(s, s.k1, { zs: '', ik: '70' }); assert.equal(of(s, s.k1).lv, 'bad'); put(s, s.k1, { ik: '200' }); assert.equal(of(s, s.k1).lv, 'ok'); put(s, s.k1, { zs: '0,5', ik: '70' }); assert.equal(of(s, s.k1).lv, 'bad');
});
test('Mit geprüftem FI davor übernimmt er die Abschaltung', () => {
  const s = setup(); put(s, s.k1, { rpe: '0,3', iso: '500', zs: '3' }); assert.equal(of(s, s.k1).lv, 'ok'); assert.match(text(of(s, s.k1)), /FI/);
  put(s, s.k1, { zs: '' }); assert.equal(of(s, s.k1).lv, 'ok'); s.f.wires = []; assert.equal(of(s, s.k1).lv, 'open'); assert.match(of(s, s.k1).missing.join(), /Schleifenimpedanz/);
  put(s, '@', { netz: 'TT' }); put(s, s.k1, { zs: '40' }); assert.equal(of(s, s.k1).lv, 'bad'); assert.match(text(of(s, s.k1)), /TT/);
});
test('FI: Auslösestrom, Auslösezeit und Berührungsspannung', () => {
  const s = setup(), t = o => { s.f.tests = []; put(s, s.fi, o); return of(s, s.fi); };
  assert.equal(t({ ia: '22', ta: '28', ub: '0,5' }).lv, 'ok'); assert.equal(t({ ta: '28' }).lv, 'ok'); assert.equal(t({ ub: '1' }).lv, 'open'); assert.equal(t({ ia: '31' }).lv, 'bad'); assert.equal(t({ ta: '301' }).lv, 'bad'); assert.equal(t({ ta: '20', ub: '51' }).lv, 'bad');
  const low = t({ ia: '9' }); assert.equal(low.lv, 'ok'); assert.match(text(low), /Ableitstr/);
});
test('Mangel von Hand, nicht geprüfte Stromkreise und Zusammenfassung', () => {
  const s = setup(); let r = P.summary(s.f, s.d); assert.deepEqual([r.all, r.done, r.bad, r.verdict], [4, 0, 0, 'open']);
  for (const k of [s.k1, s.fl]) put(s, k, { rpe: '0,3', iso: '>999', zs: '0,5', ta: '20' }); put(s, s.fi, { ta: '25' }); put(s, s.k2, { skip: 1 }); assert.equal(of(s, s.k2).lv, 'skip');
  r = P.summary(s.f, s.d); assert.equal(r.verdict, 'open', 'ohne Sichtprüfung und Angaben nicht fertig'); assert.ok(r.todo.length);
  put(s, '@', { kind: 'erst', date: '2027-01-01', pruefer: 'A', geraet: 'B', netz: 'TN-C-S' }); for (const c of P.CHECKS) put(s, '@', { [c.k]: 'ok' });
  r = P.summary(s.f, s.d); assert.deepEqual([r.verdict, r.done, r.skip, r.todo], ['ok', 3, 1, []]);
  put(s, '@', { b2: 'nein' }); assert.equal(P.summary(s.f, s.d).verdict, 'bad'); put(s, '@', { b2: 'entf' }); assert.equal(P.summary(s.f, s.d).verdict, 'ok'); put(s, s.k1, { bad: 1 }); assert.equal(P.summary(s.f, s.d).verdict, 'bad');
});
test('Neue Prüfung: Messwerte und Sichtprüfung sind leer, Anlage und Messgerät bleiben', () => {
  const s = setup(); put(s, s.k1, { rpe: '0,3' }); put(s, '@', { kunde: 'M', geraet: 'G', date: '2027-01-01', b1: 'ok', ra: '5' }); P.restart(s.f, s.d); assert.equal(s.f.tests.length, 1); const h = P.head(s.f, s.d); assert.equal(h.kunde, 'M'); assert.equal(h.geraet, 'G'); for (const k of ['date', 'b1', 'ra']) assert.equal(h[k], undefined);
});
test('PDF: Messwerte, Lücken und Mängel stehen darin, fremder Text bleibt Text', () => {
  const s = setup(); put(s, s.k1, { rpe: '0,3', iso: '0,2', zs: '0,5', note: '<b>lose</b>' }); put(s, s.fi, { ta: '25' }); put(s, '@', { kunde: '<i>Kunde</i>', b1: 'nein' }); const h = P.protocol(s.p, s.f, s.d);
  for (const re of [/Prüfprotokoll/, /0,2/, /Küche/, /NYM-J 3×2,5/, /B16/, /460/, /Mängel/, /nicht vollständig/i, /Unterschrift/, /&#60;b&#62;lose/]) assert.match(h, re); assert.doesNotMatch(h, /<b>lose|<i>Kunde|undefined|NaN|null/); assert.doesNotMatch(h, /Keine Mängel/);
});

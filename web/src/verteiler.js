// Verteiler (Sicherungskasten): Bauteile, Klemmen, Verdrahtung, Prüfung. Reine Rechenlogik ohne Oberfläche.
// Der Inhalt liegt in floor.parts und floor.wires und zeigt mit panel auf das Bauteil im Plan (verteiler oder zaehler).
// Raster: row = Reihe ab 0, x = Lage in Teilungseinheiten (1 TE = 17,5 mm) ab 0.
export const uid = () => globalThis.crypto.randomUUID().replaceAll('-', '').slice(0, 20);
export const PANELS = ['verteiler', 'zaehler'];
export const isPanel = d => PANELS.includes(d?.type);
export const BRANDS = ['Hager', 'Siemens', 'ABB', 'AEG'];
export const rowsOf = d => d.rows ?? 2, teOf = d => d.te ?? 12;

// ---- Bauteile -----------------------------------------------------------------
const L = { 1: 1, '1N': 2, 2: 2, 3: 3, '3N': 4 };
const A_LS = [2, 4, 6, 10, 13, 16, 20, 25, 32, 40, 50, 63];
export const PT = {
  ls:      { name: 'LS-Schalter', cat: 'schutz', tag: 'F', w: L, poles: ['1', '1N', '2', '3', '3N'], char: ['B', 'C', 'D', 'K', 'Z'], amp: A_LS, out: 1, def: { poles: '1', char: 'B', amp: 16 } },
  fi:      { name: 'FI-Schalter', cat: 'schutz', tag: 'FI', w: L, poles: ['1N', '3N'], amp: [16, 25, 40, 63, 80, 100], ma: [10, 30, 100, 300, 500], rcd: ['A', 'F', 'B', 'AC'], def: { poles: '3N', amp: 40, ma: 30, rcd: 'A' } },
  fils:    { name: 'FI/LS-Schalter', cat: 'schutz', tag: 'F', w: L, poles: ['1N', '3N'], char: ['B', 'C'], amp: A_LS.slice(2, 10), ma: [10, 30, 100, 300], rcd: ['A', 'F', 'B', 'AC'], out: 1, def: { poles: '1N', char: 'B', amp: 16, ma: 30, rcd: 'A' } },
  afdd:    { name: 'Brandschutzschalter (AFDD/LS)', short: 'AFDD', cat: 'schutz', tag: 'F', w: L, poles: ['1N'], char: ['B', 'C'], amp: [6, 10, 13, 16, 20, 25, 32, 40], out: 1, def: { poles: '1N', char: 'B', amp: 16 } },
  uess:    { name: 'Überspannungsschutz', cat: 'schutz', tag: 'FA', w: L, poles: ['1N', '3N'], char: ['T1+2', 'T2', 'T3'], pe: 1, def: { poles: '3N', char: 'T2' } },
  sls:     { name: 'SLS-Schalter (Zählervorsicherung)', short: 'SLS', cat: 'ein', tag: 'F', w: { 1: 1.5, 3: 4.5 }, poles: ['1', '3'], char: ['E', 'Cs'], amp: [25, 35, 40, 50, 63, 80, 100], def: { poles: '3', char: 'E', amp: 50 } },
  haupt:   { name: 'Hauptschalter', cat: 'ein', tag: 'Q', w: L, poles: ['1', '1N', '2', '3', '3N'], amp: [25, 32, 40, 63, 80, 100, 125], def: { poles: '3', amp: 63 } },
  neozed:  { name: 'Lasttrennschalter D02 (Neozed)', short: 'D02', cat: 'ein', tag: 'F', w: { 1: 1.5, 3: 4.5 }, poles: ['1', '3'], amp: [16, 20, 25, 35, 50, 63], def: { poles: '3', amp: 35 } },
  zaehler: { name: 'Energiezähler', short: 'kWh', cat: 'ein', tag: 'P', w: { '1N': 2, '3N': 4 }, poles: ['1N', '3N'], def: { poles: '3N' } },
  schuetz: { name: 'Installationsschütz', cat: 'schalt', tag: 'K', w: { 2: 1, 3: 2, 4: 2 }, poles: ['2', '3', '4'], amp: [20, 25, 40, 63], coil: 1, def: { poles: '4', amp: 25 } },
  stoss:   { name: 'Stromstoßschalter', cat: 'schalt', tag: 'K', w: { 1: 1, 2: 1 }, poles: ['1', '2'], amp: [16], coil: 1, def: { poles: '1', amp: 16 } },
  treppe:  { name: 'Treppenlicht-Zeitschalter', short: 'Treppe', cat: 'schalt', tag: 'K', w: { 1: 1 }, poles: ['1'], coil: 1, def: { poles: '1' } },
  uhr:     { name: 'Zeitschaltuhr', cat: 'schalt', tag: 'K', w: { 1: 2, 2: 2 }, poles: ['1', '2'], coil: 1, def: { poles: '1' } },
  dimmer:  { name: 'Dimmer (Hutschiene)', short: 'Dimmer', cat: 'schalt', tag: 'K', w: { 1: 1 }, poles: ['1'], coil: 1, def: { poles: '1' } },
  aktor:   { name: 'Schaltaktor / KNX-Gerät', short: 'Aktor', cat: 'schalt', tag: 'K', w: { 4: 4, 8: 8 }, poles: ['4', '8'], def: { poles: '4' } },
  trafo:   { name: 'Klingeltrafo', cat: 'sonst', tag: 'T', w: { '1N': 2 }, poles: ['1N'], def: { poles: '1N' } },
  netz:    { name: 'Netzteil', cat: 'sonst', tag: 'T', w: { '1N': 4 }, poles: ['1N'], def: { poles: '1N' } },
  steck:   { name: 'Steckdose (Hutschiene)', short: 'Steckdose', cat: 'sonst', tag: 'X', w: { '1N': 2.5 }, poles: ['1N'], pe: 1, def: { poles: '1N' } },
  klemme:  { name: 'Reihenklemme', cat: 'sonst', tag: 'X', w: { 1: 0.5, '1N': 1, 3: 1.5, '3N': 2 }, poles: ['1', '1N', '3', '3N'], def: { poles: '1' } },
  blind:   { name: 'Blindabdeckung', cat: 'sonst', tag: '', w: 1, def: {} },
  sonst:   { name: 'Sonstiges Gerät', cat: 'sonst', tag: 'A', w: 1, def: {} }
};
export const PCATS = { schutz: 'Schutzgeräte', ein: 'Einspeisung und Zähler', schalt: 'Schalten und Steuern', sonst: 'Weiteres' };
const UNKNOWN = { name: 'Gerät einer neueren App-Version', cat: 'sonst', tag: '', w: 1, def: {} };
export const ptype = p => (Object.hasOwn(PT, p.type) ? PT[p.type] : UNKNOWN);
export const stdWidth = (type, poles) => { const w = PT[type]?.w ?? 1; return typeof w === 'number' ? w : w[poles] ?? 1; };
export const CABLES = ['NYM-J 3×1,5', 'NYM-J 5×1,5', 'NYM-J 3×2,5', 'NYM-J 5×2,5', 'NYM-J 5×4', 'NYM-J 5×6', 'NYM-J 5×10', 'NYM-J 5×16'];
export const POLES = { 1: '1-polig', '1N': '1-polig + N', 2: '2-polig', 3: '3-polig', '3N': '3-polig + N', 4: '4-polig', 8: '8 Kanäle' };
const FI_P = { '1N': '2-polig', '3N': '4-polig' }; // FI-Schalter heißen im Handel nach allen geschalteten Polen
export const poleName = p => (p.type === 'fi' ? FI_P[p.poles] : p.type === 'aktor' && p.poles === '4' ? '4 Kanäle' : POLES[p.poles]) ?? '';
/** Kurz, was auf dem Gerät steht: „B16“, „40 A / 30 mA“. */
export function rating(p) {
  const a = p.amp ? `${p.amp}` : '';
  if (p.type === 'fi') return [a && `${a} A`, p.ma && `${p.ma} mA`].filter(Boolean).join(' / ');
  if (p.type === 'uess') return p.char ? `Typ ${p.char.slice(1)}` : '';
  if (p.char && a) return p.char + a; return a ? `${a} A` : '';
}
/** Ausgeschrieben: „LS-Schalter 1-polig B16“. */
export const longName = p => [ptype(p).name, poleName(p), rating(p), p.type === 'fils' && p.ma ? `${p.ma} mA` : '', p.rcd ? `Typ ${p.rcd}` : ''].filter(Boolean).join(' ');
export const cableMm = c => { const m = /[×x]\s*(\d+(?:[.,]\d+)?)/.exec(c || ''); return m ? parseFloat(m[1].replace(',', '.')) : null; };

// ---- Artikelbezeichnungen der Hersteller ------------------------------------------
// Nur Baureihen, deren Aufbau in den Unterlagen der Hersteller nachgesehen wurde. Alles andere trägt man von Hand ein.
const two = n => String(n).padStart(2, '0'), HP = { 1: '1', '1N': '5', 3: '3', '3N': '6' };
export function artFor(brand, p) {
  const { type: t, poles: q, char: c, amp: a, ma, rcd } = p;
  if (t === 'ls' && HP[q] && [6, 10, 13, 16, 20, 25, 32].includes(a) && 'BC'.includes(c)) {
    if (brand === 'Hager') return `M${c}N${HP[q]}${two(a)}`;
    if (brand === 'Siemens') return `5SL6${HP[q]}${two(a)}-${c === 'B' ? 6 : 7}`;
    if (brand === 'ABB') return `S20${q[0]}-${c}${a}${q.endsWith('N') ? 'NA' : ''}`;
  }
  if (t === 'fi' && rcd === 'A' && ma === 30) {
    if (brand === 'Hager' && ((q === '1N' && [25, 40].includes(a)) || (q === '3N' && [25, 40].includes(a)))) return `CDA${q === '1N' ? 2 : 4}${a}D`;
    if (brand === 'Siemens' && q === '3N' && { 25: 1, 40: 1, 63: 1, 80: 1 }[a]) return `5SV334${{ 25: 2, 40: 4, 63: 6, 80: 7 }[a]}-6`;
    if (brand === 'ABB' && [25, 40, 63].includes(a)) return `F20${q === '1N' ? 2 : 4}A-${a}/0,03`;
  }
  if (t === 'fils' && q === '1N' && rcd === 'A' && ma === 30 && 'BC'.includes(c)) {
    if (brand === 'Hager' && (p.w ?? 2) >= 2 && [6, 10, 13, 16, 20, 25, 32].includes(a)) return `ADS${c === 'B' ? `9${two(a)}` : 950 + a}D`;
    if (brand === 'Siemens' && [6, 10, 13, 16].includes(a)) return `5SV1316-${c === 'B' ? 6 : 7}KK${two(a)}`;
    if (brand === 'ABB' && (p.w ?? 2) >= 2 && [6, 10, 13, 16, 20, 25, 32].includes(a)) return `DS201 ${c}${a} A30`;
  }
  return '';
}
/** Artikelnummer eintragen, sofern bekannt. Kompakte Baureihen sind schmaler, dann schrumpft das Bauteil mit. */
export function suggest(p) { const a = artFor(p.brand, p); if (!a) return false; p.art = a; const w = parseArt(a)?.w; if (w && w < p.w) p.w = w; return true; }
const PH = { 1: '1', 2: '2', 3: '3', 4: '3N', 5: '1N', 6: '3N' }, BC = { 6: 'B', 7: 'C', 8: 'D' };
/** Artikelbezeichnung lesen, wie sie auf dem Gerät steht. Liefert Werte des Bauteils oder null. Verträgt übliche Lesefehler (O statt 0, I statt 1). */
export function parseArt(text) {
  const s = text.toUpperCase().replace(/[\s.]/g, ''), z = s.replace(/O/g, '0').replace(/[IL|]/g, '1'); let m;
  const ok = a => A_LS.includes(a);
  if ((m = /[MN]([BCD])[NSF]([1-6])(\d\d)/.exec(s.replace(/O/g, '0'))) && ok(+m[3])) return { type: 'ls', brand: 'Hager', poles: PH[m[2]], char: m[1], amp: +m[3], art: m[0] };
  if ((m = /CD[ASBN]([2456])(\d\d)([CDFGHJ])/.exec(s))) { const a = +m[2] === 84 ? 100 : +m[2]; if ([16, 25, 40, 63, 80, 100].includes(a)) return { type: 'fi', brand: 'Hager', poles: '25'.includes(m[1]) ? '1N' : '3N', amp: a, ma: { C: 10, D: 30, F: 300 }[m[3]], rcd: 'A', art: m[0] }; }
  if ((m = /AD([ASG])[59](\d\d)[DG]/.exec(s.replace(/O/g, '0')))) { const n = +m[2], c = n > 50 ? 'C' : 'B', a = n > 50 ? n - 50 : n; if (ok(a)) return { type: 'fils', brand: 'Hager', poles: '1N', char: c, amp: a, ma: 30, art: m[0] }; }
  if ((m = /ADN1(\d\d)/.exec(s.replace(/O/g, '0'))) && ok(+m[1])) return { type: 'fils', brand: 'Hager', poles: '1N', char: 'B', amp: +m[1], ma: 30, w: 1, art: m[0] };
  if ((m = /5S[1LY]([3-8])([1-6])(\d\d)-?([678])/.exec(z)) && ok(+m[3])) return { type: 'ls', brand: 'Siemens', poles: PH[m[2]], char: BC[m[4]], amp: +m[3], art: `5S${s.includes('5SY') ? 'Y' : 'L'}${m[1]}${m[2]}${m[3]}-${m[4]}` };
  if ((m = /5SV3([1346])([14])([24567])-?(\d)/.exec(z))) return { type: 'fi', brand: 'Siemens', poles: m[2] === '1' ? '1N' : '3N', amp: { 2: 25, 4: 40, 5: 50, 6: 63, 7: 80 }[m[3]], ma: { 1: 10, 3: 30, 4: 100, 6: 300 }[m[1]], rcd: { 6: 'A', 3: 'F', 4: 'B' }[m[4]] ?? 'A', art: `5SV3${m[1]}${m[2]}${m[3]}-${m[4]}` };
  if ((m = /5S(V1|U1|V6)(\d{3})-?([1-7])KK(\d\d)/.exec(z)) && ok(+m[4])) return { type: m[1] === 'V6' ? 'afdd' : 'fils', brand: 'Siemens', poles: '1N', char: '147'.includes(m[3]) ? 'C' : 'B', amp: +m[4], ...(m[1] === 'V6' ? {} : { ma: 30 }), ...(m[1] === 'U1' ? {} : { w: 1 }), art: `5S${m[1]}${m[2]}-${m[3]}KK${m[4]}` };
  if ((m = /DS20[1-3][A-Z]*-?([BC])(\d\d?)(?:A(\d+))?/.exec(s)) && ok(+m[2])) return { type: 'fils', brand: 'ABB', poles: '1N', char: m[1], amp: +m[2], ma: +m[3] || 30, art: `DS201 ${m[1]}${m[2]}${m[3] ? ` A${m[3]}` : ''}` };
  if ((m = /(?:^|[^D])S20([1-4])[MPL]?-?([BCDKZ])(\d\d?)(NA)?/.exec(s)) && ok(+m[3])) return { type: 'ls', brand: 'ABB', poles: m[4] ? (m[1] === '3' ? '3N' : '1N') : PH[m[1]], char: m[2], amp: +m[3], art: `S20${m[1]}-${m[2]}${m[3]}${m[4] ?? ''}` };
  if ((m = /F20([24])(AC|A|B)?-?(\d\d)\/0,?(\d+)/.exec(s))) return { type: 'fi', brand: 'ABB', poles: m[1] === '2' ? '1N' : '3N', amp: +m[3], ma: Math.round(+`0.${m[4]}` * 1000), rcd: m[2] ?? 'A', art: `F20${m[1]}${m[2] ?? ''}-${m[3]}/0,${m[4]}` };
  if ((m = /E(?:P?[689])([1-4])S?([BCD])(\d\d?)/.exec(s)) && ok(+m[3])) return { type: 'ls', brand: 'AEG', poles: PH[m[1]], char: m[2], amp: +m[3], art: m[0] };
  return null;
}

// ---- Zugriff -----------------------------------------------------------------------
export const partsOf = (f, id) => (f.parts ?? []).filter(p => p.panel === id).sort((a, b) => a.row - b.row || a.x - b.x);
export const wiresOf = (f, id) => (f.wires ?? []).filter(w => w.panel === id);
export const panelName = d => d.note?.trim() || (d.type === 'zaehler' ? 'Zählerschrank' : 'Verteiler');
const hit = (a, x, w) => a.x < x + w - 1e-6 && x < a.x + a.w - 1e-6;
/** Ist die Stelle frei? self wird übergangen. */
export const free = (f, d, row, x, w, self) => row >= 0 && row < rowsOf(d) && x >= 0 && x + w <= teOf(d) && !partsOf(f, d.id).some(p => p !== self && p.row === row && hit(p, x, w));
/** Nächste freie Stelle ab der gewünschten, erst in derselben Reihe, dann in den folgenden. */
export function findSpot(f, d, w, row = 0, x = 0) {
  const R = rowsOf(d); for (let k = 0; k < R; k++) { const r = (row + k) % R; for (let q = k ? 0 : x; q + w <= teOf(d); q += .5) if (free(f, d, r, q, w)) return { row: r, x: q }; }
  for (let q = 0; q < x; q += .5) if (free(f, d, row, q, w)) return { row, x: q }; return null;
}
export function nextName(f, panel, type) {
  const tag = PT[type]?.tag; if (!tag) return ''; const used = new Set(partsOf(f, panel).map(p => p.name)); let n = 1; while (used.has(tag + n)) n++; return tag + n;
}
/** Bauteil einsetzen. Ist kein Platz, kommt eine Reihe dazu. */
export function addPart(f, d, type, o = {}, row = 0, x = 0) {
  const v = { ...PT[type].def, ...o }, w = v.w ?? stdWidth(type, v.poles); if (w > teOf(d)) return null;
  let s = findSpot(f, d, w, row, x); if (!s) { if (rowsOf(d) >= 20) return null; d.rows = rowsOf(d) + 1; s = { row: d.rows - 1, x: 0 }; }
  const p = { id: uid(), panel: d.id, type, name: nextName(f, d.id, type), text: '', cable: '', note: '', ...v, w, ...s };
  (f.parts ??= []).push(p); return p;
}
export function removePart(f, p) { f.parts = f.parts.filter(q => q !== p); f.tests = (f.tests ?? []).filter(t => t.part !== p.id); f.wires = (f.wires ?? []).filter(w => w.a.p !== p.id && w.b.p !== p.id); }
export function removePanel(f, id) { f.parts = (f.parts ?? []).filter(p => p.panel !== id); f.tests = (f.tests ?? []).filter(t => t.panel !== id); f.wires = (f.wires ?? []).filter(w => w.panel !== id); }
/** Inhalt eines Verteilers mit neuen Kennungen in einen anderen übernehmen (Bauteil oder Raum dupliziert). */
export function copyPanel(from, id, to, nid) {
  const map = new Map(), ps = partsOf(from, id).map(p => { const q = { ...p, id: uid(), panel: nid }; map.set(p.id, q.id); return q; }), e = q => ({ ...q, p: map.get(q.p) ?? q.p });
  const ws = wiresOf(from, id).map(w => ({ ...w, id: uid(), panel: nid, a: e(w.a), b: e(w.b) })); (to.parts ??= []).push(...ps); (to.wires ??= []).push(...ws);
}
/** Größe des Verteilers: nie kleiner als der Inhalt. */
export function resize(f, d, rows, te) {
  const ps = partsOf(f, d.id); d.rows = Math.min(20, Math.max(1, rows, ...ps.map(p => p.row + 1))); d.te = Math.min(60, Math.max(4, te, ...ps.map(p => Math.ceil(p.x + p.w))));
}
/** Verschieben um eine halbe TE oder in eine andere Reihe; belegte Stellen werden übersprungen. */
export function shift(f, d, p, dx, dr) {
  if (dr) { const s = free(f, d, p.row + dr, p.x, p.w) ? { row: p.row + dr, x: p.x } : p.row + dr >= 0 && p.row + dr < rowsOf(d) ? findSpot(f, d, p.w, p.row + dr, 0) : null; if (!s || s.row !== p.row + dr) return false; Object.assign(p, s); return true; }
  for (let x = p.x + dx; x >= 0 && x + p.w <= teOf(d); x += dx) if (free(f, d, p.row, x, p.w, p)) { p.x = x; return true; } return false;
}

// ---- Klemmen -------------------------------------------------------------------------
// k: „o“ oben, „u“ unten, dazu der Pol; A1/A2 Spule, PE Schutzleiter. ph: 1–3 Außenleiter in der Reihenfolge der Pole, N, PE oder S (Steuerung)
export function pins(p) {
  const t = ptype(p), out = [], put = (k, side, fx, ph, label) => out.push({ k, side, fx, ph, label });
  if (!t.poles || !p.poles) return out;
  const n = parseInt(p.poles, 10) || 1, N = p.poles.endsWith('N'), s = [...Array(n).keys()].map(i => i + 1), all = N ? [...s, 'N'] : s;
  const top = all.map(i => ['o' + i, i, i === 'N' ? 'N' : String(2 * i - 1)]), bot = all.map(i => ['u' + i, i, i === 'N' ? 'N' : String(2 * i)]);
  if (p.type === 'uess') bot.splice(0, 9, ['PE', 'PE', 'PE']); if (p.type === 'steck') { top.push(['PE', 'PE', 'PE']); bot.length = 0; }
  if (t.coil) { top.push(['A1', 'S', 'A1']); bot.push(['A2', 'N', 'A2']); }
  for (const [side, l] of [['o', top], ['u', bot]]) l.forEach(([k, ph, lb], i) => put(k, side, (i + .5) / l.length, ph, lb));
  return out;
}
/** Innere Verbindung: Klemme gegenüber desselben Pols. */
const through = k => (/^[ou]/.test(k) ? (k[0] === 'o' ? 'u' : 'o') + k.slice(1) : null);
/** Klemmen des Verteilers selbst: Zuleitung, Schutzleiterschiene und je FI eine eigene N-Schiene. */
export const railsOf = (f, id) => ['L1', 'L2', 'L3', 'N', 'PE', ...partsOf(f, id).filter(p => p.type === 'fi').map((_, i) => 'N' + (i + 1))];
export const ADER = { L1: ['Außenleiter L1', '#7A4A21'], L2: ['Außenleiter L2', '#1B1B1B'], L3: ['Außenleiter L3', '#7E8890'], N: ['Neutralleiter N', '#1F78D1'], PE: ['Schutzleiter PE', '#3E9B3A'], S: ['Geschaltet / Steuerung', '#8C3FB0'] };
export const WIRE_MM = [1.5, 2.5, 4, 6, 10, 16, 25];
export const mmFor = a => (a <= 16 ? 2.5 : a <= 20 ? 4 : a <= 32 ? 6 : a <= 40 ? 10 : a <= 63 ? 16 : 25);

export function addWire(f, id, a, b, o = {}) {
  const same = (x, y) => x.p === y.p && x.k === y.k; if (same(a, b)) return null;
  const old = wiresOf(f, id).find(w => (same(w.a, a) && same(w.b, b)) || (same(w.a, b) && same(w.b, a))); if (old) return old;
  const w = { id: uid(), panel: id, a, b, ader: o.ader ?? guessAder(f, id, a, b), mm: o.mm ?? 2.5, ...(o.kind ? { kind: o.kind } : {}) }; (f.wires ??= []).push(w); return w;
}
function guessAder(f, id, a, b) {
  const F = feeds(f, id); for (const e of [a, b]) { if (e.p === '@') return e.k[0] === 'N' ? 'N' : e.k; const q = f.parts.find(p => p.id === e.p), i = q && pins(q).find(x => x.k === e.k); if (i?.ph === 'N' || i?.ph === 'PE') return i.ph; }
  for (const e of [a, b]) { const v = F.get(`${e.p}:${e.k}`); if (v) return v.ph; } return [a, b].some(e => /^A/.test(e.k)) ? 'S' : 'L1';
}
/** Verfolgt den Strom von der Zuleitung aus: Klemme → { ph: Außenleiter, fi: letzter FI davor, via: Bauteile davor }. */
export function feeds(f, id) {
  const ps = new Map(partsOf(f, id).map(p => [p.id, p])), adj = new Map(), add = (a, b) => { (adj.get(a) ?? adj.set(a, []).get(a)).push(b); };
  for (const w of wiresOf(f, id)) { const a = `${w.a.p}:${w.a.k}`, b = `${w.b.p}:${w.b.k}`; add(a, b); add(b, a); }
  const seen = new Map(), q = ['L1', 'L2', 'L3'].map(k => { seen.set('@:' + k, { ph: k, fi: null, via: [] }); return '@:' + k; });
  while (q.length) {
    const c = q.shift(), v = seen.get(c), i = c.indexOf(':'), p = ps.get(c.slice(0, i)), go = (n, x) => { if (!seen.has(n)) { seen.set(n, x); q.push(n); } };
    for (const n of adj.get(c) ?? []) go(n, v);
    const t = p && through(c.slice(i + 1)); if (t && t !== 'uN' && t !== 'oN' && !['blind', 'uess'].includes(p.type)) go(`${p.id}:${t}`, { ph: v.ph, fi: p.type === 'fi' ? p : v.fi, via: [...v.via, p.id] });
  }
  return seen;
}
/** Speisung eines Abgangs: Außenleiter und FI davor, oder null, wenn er noch nicht angeschlossen ist. */
export function feedOf(p, F) {
  const got = pins(p).filter(i => typeof i.ph === 'number').map(i => F.get(`${p.id}:${i.k}`)).filter(Boolean); if (!got.length) return null;
  return { ph: [...new Set(got.map(v => v.ph))].sort(), fi: got[0].fi, rcd: p.type === 'fils' ? p : got[0].fi };
}

/** Leiter, die im Verteiler fälschlich miteinander verbunden sind, z. B. [['L1','L2']]. Bezugspunkte sind die Klemmen der Zuleitung. */
export function shorts(f, id) {
  const g = new Map(), root = x => { while (g.has(x)) x = g.get(x); return x; }, join = (a, b) => { a = root(a); b = root(b); if (a !== b) g.set(a, b); };
  for (const w of wiresOf(f, id)) join(`${w.a.p}:${w.a.k}`, `${w.b.p}:${w.b.k}`);
  for (const p of partsOf(f, id)) if (p.type !== 'uess') for (const i of pins(p)) if (i.side === 'o' && through(i.k)) join(`${p.id}:${i.k}`, `${p.id}:${through(i.k)}`);
  const by = new Map(); for (const k of ['L1', 'L2', 'L3', 'N', 'PE']) { const x = root('@:' + k); by.set(x, [...(by.get(x) ?? []), k]); } return [...by.values()].filter(l => l.length > 1);
}

/** Verdrahtung nach üblichem Aufbau vorschlagen: Zuleitung → Hauptschalter → FI → Phasenschiene → LS-Schalter. Jeder FI speist, was bis zum nächsten FI folgt. */
export function autoWire(f, d) {
  const id = d.id, ps = partsOf(f, id); f.wires = (f.wires ?? []).filter(w => w.panel !== id);
  const at = k => ({ p: '@', k }), pin = (p, k) => ({ p: p.id, k }), nP = p => parseInt(p.poles, 10) || 1, hasN = p => p.poles?.endsWith('N');
  let sup = { 1: at('L1'), 2: at('L2'), 3: at('L3'), N: at('N') }, amp = 63, group = null, fi = 0, turn = 0, seen = false;
  const link = (a, b, ader, mm, kind) => addWire(f, id, a, b, { ader, mm, kind });
  // Mehrpolig: L1 bis L3 der Reihe nach; einpolig: nächster Außenleiter, damit sich die Last verteilt
  const pick = (p, src) => { const n = nP(p), have = [1, 2, 3].filter(i => src[i]); if (n >= 3) return [1, 2, 3].slice(0, n); const r = []; for (let i = 0; i < n; i++) r.push(have[turn++ % have.length]); return r; };
  // Zuerst die Einspeisung. Manche Verteiler haben den Hauptschalter rechts, dann zählt der erste, wo immer er sitzt
  const IN = ['sls', 'haupt', 'neozed', 'zaehler'], cut = ps.findIndex(p => ['fi', 'ls', 'fils', 'afdd'].includes(p.type)), late = cut >= 0 && !ps.slice(0, cut).some(p => IN.includes(p.type)) && ps.slice(cut).find(p => p.type === 'haupt' || p.type === 'sls'), order = late ? [late, ...ps.filter(p => p !== late)] : ps;
  for (const p of order) {
    if (IN.includes(p.type) && !seen) {
      const old = sup, l = nP(p) >= 3 ? [1, 2, 3] : [1, 2, 3].slice(0, nP(p)), mm = mmFor(p.amp ?? amp); amp = p.amp ?? amp;
      l.forEach((k, i) => link(old[k], pin(p, 'o' + (i + 1)), 'L' + k, mm)); if (hasN(p)) link(old.N, pin(p, 'oN'), 'N', mm);
      sup = l.length < 3 ? { N: old.N } : { ...old }; l.forEach((k, i) => (sup[k] = pin(p, 'u' + (i + 1)))); if (hasN(p)) sup.N = pin(p, 'uN');
    } else if (p.type === 'uess') {
      const l = nP(p) >= 3 ? [1, 2, 3] : [1]; l.forEach((k, i) => sup[k] && link(sup[k], pin(p, 'o' + (i + 1)), 'L' + k, 6)); if (hasN(p)) link(sup.N, pin(p, 'oN'), 'N', 6); link(pin(p, 'PE'), at('PE'), 'PE', 16);
    } else if (p.type === 'fi') {
      seen = true; fi++; const l = pick(p, sup), mm = mmFor(p.amp ?? 40); turn = nP(p) >= 3 ? 0 : turn; group = { N: at('N' + fi), from: p, amp: p.amp ?? 40 };
      l.forEach((k, i) => { link(sup[k], pin(p, 'o' + (i + 1)), 'L' + k, mm); group[k] = pin(p, 'u' + (i + 1)); }); link(sup.N, pin(p, 'oN'), 'N', mm); link(pin(p, 'uN'), group.N, 'N', mm);
    } else if (['ls', 'fils', 'afdd'].includes(p.type)) {
      seen = true; const g = p.type === 'fils' || !group ? { ...sup, amp } : group, l = pick(p, g), mm = mmFor(g.amp);
      l.forEach((k, i) => g[k] && link(g[k], pin(p, 'u' + (i + 1)), 'L' + k, mm, 'sch')); if (hasN(p)) link(g.N, pin(p, 'uN'), 'N', mm);
    }
  }
  return wiresOf(f, id).length;
}

// ---- Stromkreise ------------------------------------------------------------------------
export const key = s => (s ?? '').trim().toUpperCase().replace(/\s+/g, '');
/** Alle Abgänge eines Verteilers. */
export const circuits = (f, id) => partsOf(f, id).filter(p => ptype(p).out);
/** Bauteile aus dem Plan, die zu diesem Abgang gehören: gleiche Bezeichnung im Feld Stromkreis, auf allen Etagen. */
export function loads(project, name) { const k = key(name), out = []; if (k) for (const f of project.floors) for (const d of f.devices) if (key(d.circuit) === k) out.push({ f, d }); return out; }

// ---- Prüfung -----------------------------------------------------------------------------
const LIMIT = [[1.5, 16], [2.5, 20], [4, 25], [6, 35], [10, 50], [16, 63]]; // Übliche Obergrenzen, die Verlegeart kann weniger verlangen
export function check(project, f, d) {
  const out = [], ps = partsOf(f, d.id), F = feeds(f, d.id), say = (lv, text, p) => out.push({ lv, text, id: p?.id }), used = ps.reduce((s, p) => s + p.w, 0), all = rowsOf(d) * teOf(d);
  if (!ps.length) return out; const n = p => p.name || ptype(p).name;
  for (const p of ps) { if (p.x + p.w > teOf(d) || p.row >= rowsOf(d)) say('warn', `${n(p)} passt nicht in die Reihe.`, p); if (ps.some(q => q !== p && q.row === p.row && q.x <= p.x && hit(q, p.x, p.w) && (q.x < p.x || q.id < p.id))) say('warn', `${n(p)} überdeckt ein anderes Bauteil.`, p); }
  const names = new Map(); for (const p of ps) if (p.name) { const k = key(p.name); if (names.has(k)) say('warn', `Die Bezeichnung ${p.name} ist doppelt vergeben.`, p); names.set(k, p); }
  const wired = wiresOf(f, d.id).length > 0, open = [], bare = [];
  for (const p of circuits(f, d.id)) {
    const mm = cableMm(p.cable), max = mm && LIMIT.find(l => mm <= l[0])?.[1]; if (max && p.amp > max) say('warn', `${n(p)}: ${p.amp} A sind für ${String(mm).replace('.', ',')} mm² zu viel. Üblich sind höchstens ${max} A.`, p);
    if (!wired) continue; const v = feedOf(p, F); if (!v) open.push(p); else if (p.amp <= 32 && !(v.rcd && v.rcd.ma <= 30)) bare.push(p);
  }
  if (!wired) say('info', 'Noch nichts verdrahtet. Unter „Verdrahtung“ schlägt die App einen Anschluss vor.');
  for (const l of shorts(f, d.id)) say('warn', `Kurzschluss in der Verdrahtung: ${l.join(' und ')} sind miteinander verbunden.`);
  if (open.length) say('warn', `Noch nicht angeschlossen: ${open.map(n).join(', ')}.`, open[0]);
  if (bare.length) say('warn', `Ohne FI mit 30 mA davor: ${bare.map(n).join(', ')}. In neuen Anlagen ist er für Steckdosen bis 32 A und für Licht in Wohnungen vorgeschrieben (DIN VDE 0100-410).`, bare[0]);
  if (!ps.some(p => p.type === 'uess')) say('info', 'Kein Überspannungsschutz eingetragen. In neuen Anlagen ist er vorgesehen (DIN VDE 0100-443), er kann auch im Zählerschrank sitzen.');
  if (used > all * .8) say('info', `Nur noch ${Math.max(0, Math.round((1 - used / all) * 100))} % Platzreserve. Üblich sind etwa 20 %.`);
  if (d.type === 'verteiler' || ps.length) { const here = new Set(), miss = new Map(); for (const g of project.floors) for (const p of g.parts ?? []) here.add(key(p.name)); for (const g of project.floors) for (const q of g.devices) if (key(q.circuit) && !here.has(key(q.circuit))) miss.set(key(q.circuit), q.circuit.trim()); if (miss.size) say('info', `Im Plan eingetragen, aber in keinem Verteiler: ${[...miss.values()].slice(0, 12).join(', ')}.`); }
  return out;
}
/** Wie viele Abgänge hängen an welchem Außenleiter? */
export function balance(f, d) { const F = feeds(f, d.id), s = { L1: 0, L2: 0, L3: 0 }; for (const p of circuits(f, d.id)) for (const k of feedOf(p, F)?.ph ?? []) s[k]++; return s; }

// ---- Import und Kopien ----------------------------------------------------------------------
/** Räumt eine Etage auf: nur Inhalt behalten, dessen Verteiler und Bauteile es gibt. check prüft die einzelnen Werte (clean aus abgleich.js). */
export function sane(f, clean, once = x => x) {
  const panels = new Set(f.devices.filter(isPanel).map(d => d.id)), arr = v => (Array.isArray(v) ? v : []), str = { name: '', text: '', cable: '', note: '' };
  const okId = o => o && typeof o.id === 'string' && /^[\w-]{1,40}$/.test(o.id), part = arr(f.parts).filter(okId).map(p => ({ p, c: clean('part', p) })).filter(({ c }) => c && panels.has(c.panel));
  const map = new Map(), parts = part.map(({ p, c }) => { const id = once(p.id); if (!map.has(p.id)) map.set(p.id, { id, panel: c.panel }); return { id, ...str, ...c }; });
  const end = (e, w) => e.p === '@' || map.get(e.p)?.panel === w.panel, wires = arr(f.wires).filter(okId).map(w => ({ w, c: clean('wire', w) })).filter(({ c }) => c && panels.has(c.panel) && end(c.a, c) && end(c.b, c)).map(({ w, c }) => ({ id: once(w.id), ...c }));
  const tests = arr(f.tests).filter(okId).map(t => ({ t, c: clean('test', t) })).filter(({ c }) => c && panels.has(c.panel) && end({ p: c.part }, c)).map(({ t, c }) => ({ id: once(t.id), ...c, part: c.part === '@' ? '@' : map.get(c.part).id }));
  return { parts, wires, tests };
}

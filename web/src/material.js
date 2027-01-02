// Materialliste: leitet aus Plan und Verteilern ab, was einzukaufen ist. Reine Rechenlogik ohne Oberfläche.
// Ergebnis ist eine Liste von Gruppen: [{ name, items: [{ name, qty, unit, hint }] }]. Mengen mit Reserve nennen das im Hinweis.
import { DEV, CATS, LINES } from './catalog.js';
import { materials, linePath3, lineLength, byId } from './model.js';
import { fmt } from './util.js';
import { isPanel, isFlush, partsOf, wiresOf, pins, longName, rowsOf, teOf, circuits, feeds, feedOf, autoWire, panelName, blockOf, readSupply } from './verteiler.js';
import { wantsPower, powered } from './verlegen.js';
import { hasSlit, slits, slitLength, wallRuns, lageOf, inhaltOf, pipeOf } from './verlegeart.js'; import { cableType } from './leitungen.js';

const DEEP = 'Schalterdose unterputz, 60 mm, tief', FLAT = 'Schalterdose unterputz, 60 mm, flach';
const SO = 'Steckdoseneinsatz Schutzkontakt mit Abdeckung', ROCK = 'Wippe 1-fach';
// gangs: Plätze im Rahmen (0 = eigenes Gehäuse, kein Rahmen), box: Dose je Platz, parts: Einsätze je Bauteil. Was hier fehlt, steht als fertiges Bauteil in der Liste.
const sock = n => ({ gangs: n, box: FLAT, parts: { [SO]: n } }), sw = (...names) => ({ gangs: 1, box: DEEP, parts: Object.fromEntries(names.map(n => [n, 1])) });
const USE = {
  steckdose: sock(1), steckdose2: sock(2), steckdose3: sock(3), steckdose4: sock(4),
  steckdose_usb: { gangs: 1, box: DEEP, parts: { 'Steckdoseneinsatz mit USB und Abdeckung': 1 } },
  steckdose_fr: { gangs: 0, parts: { 'Feuchtraum-Steckdose IP44, aufputz': 1 } },
  bodendose: { gangs: 0, parts: { 'Bodensteckdose mit Einbaudose': 1 } },
  herd400: { gangs: 0, box: DEEP, parts: { 'Herdanschlussdose unterputz, 5-polig': 1 } },
  festanschluss: sw('Leitungsauslass mit Abdeckung und Zugentlastung'),
  aus: sw('Schaltereinsatz Ausschalter', ROCK), wechsel: sw('Schaltereinsatz Wechselschalter', ROCK), kreuz: sw('Schaltereinsatz Kreuzschalter', ROCK),
  serie: sw('Schaltereinsatz Serienschalter', 'Wippe 2-fach'), taster: sw('Tastereinsatz', ROCK), dimmer: sw('Dimmereinsatz', 'Abdeckung für Dimmer'),
  jalousie: sw('Schaltereinsatz Rollladen', 'Wippe Rollladen, 2-fach'), schluessel: sw('Schlüsselschalter mit Abdeckung'),
  thermostat: sw('Raumthermostat unterputz mit Abdeckung'), sprech: { gangs: 0, box: DEEP, parts: { 'Türsprechanlage Innenstation': 1 } },
  dose: { gangs: 0, parts: { 'Abzweigdose unterputz mit Deckel': 1 } }, wandauslass: { gangs: 0, parts: { 'Wandauslassdose mit Deckel': 1 } },
  ap_up: sw('WLAN-Accesspoint unterputz (PoE) mit Abdeckung'), lan: sw('Netzwerkdose 1-fach, Einsatz', 'Abdeckung Netzwerkdose 1-fach'), lan2: sw('Netzwerkdose 2-fach, Einsatz', 'Abdeckung Netzwerkdose 2-fach'),
  tae: sw('TAE-Dose, Einsatz', 'Abdeckung TAE-Dose'), sat: sw('Antennendose TV/SAT, Einsatz', 'Abdeckung Antennendose'), lautsprecher: sw('Lautsprecherdose, Einsatz', 'Abdeckung Lautsprecherdose')
};
const SOCKETS = ['steckdose', 'steckdose2', 'steckdose3', 'steckdose4', 'steckdose_usb', 'steckdose_fr', 'bodendose', 'herd400', 'festanschluss'];
const SWITCHES = ['aus', 'wechsel', 'serie', 'kreuz', 'taster', 'dimmer', 'jalousie', 'schluessel', 'thermostat'];
// Nur Installationsmaterial: keine Geräte, Lampen, Wallboxen, Möbel, Sanitärobjekte, Heizkörper, Türen und Fenster. Fest angeschlossene Teile aus diesen Bereichen stehen hier als Ausnahme.
const KEEP = ['sonstiges', 'netzschrank', 'hkv', 'lampenauslass'], DROP = ['router', 'wallbox', 'ap_stecker', 'steig', 'steigw'], isCee = t => /^cee/.test(t);
export const isMaterial = t => KEEP.includes(t) || (!DEV[t].real && !['geraet', 'licht'].includes(DEV[t].cat) && !DROP.includes(t));
const RASTER = 7.1, MAX = 5; // Abstand der Dosen unter einem gemeinsamen Rahmen in cm (71 mm), größter üblicher Rahmen

const spare = n => Math.ceil(n * 1.1), ten = n => Math.ceil(spare(n) / 10 - 1e-9) * 10, mm2 = v => String(v).replace('.', ',') + ' mm²';
const add = (m, k, n = 1) => m.set(k, (m.get(k) ?? 0) + n), join = (...w) => w.filter(Boolean).join(', ');

/** Rahmen: Was auf gleicher Höhe im Dosenraster nebeneinander sitzt, teilt sich einen. Ergebnis: Anzahl je Größe. */
export function frames(f) {
  const out = new Map(), by = new Map();
  for (const d of f.devices) { const n = USE[d.type]?.gangs; if (!n || d.bau) continue; if (d.edge == null) { add(out, n); continue; } const k = d.room + ':' + d.edge; (by.get(k) ?? by.set(k, []).get(k)).push({ d, n }); }
  for (const l of by.values()) {
    l.sort((a, b) => a.d.z - b.d.z || a.d.off - b.d.off);
    for (const row of l.reduce((r, q) => { const c = r.at(-1); if (c && Math.abs(c[0].d.z - q.d.z) < 1) c.push(q); else r.push([q]); return r; }, [])) {
      row.sort((a, b) => a.d.off - b.d.off); let size = 0, last = null;
      for (const q of row) { const near = last && Math.abs(q.d.off - last.d.off - (q.n + last.n) / 2 * RASTER) < 1; if (near && size + q.n <= MAX) size += q.n; else { if (size) add(out, size); size = q.n; } last = q; }
      add(out, size);
    }
  }
  return out;
}

/** Befestigungspunkte einer Leitung: waagerecht alle 30 cm, senkrecht alle 40 cm (Richtwerte nach VdS 2025). */
export function clips(f, l) {
  const p = linePath3(f, l); let n = 0;
  for (let i = 1; i < p.length; i++) { const h = Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y), v = Math.abs(p[i].z - p[i - 1].z); n += v > h ? v / 40 : h / 30; }
  return Math.ceil(n);
}

const clampSize = n => (n <= 2 ? 2 : n <= 3 ? 3 : 5);
/** Verbindungsklemmen: je Schalterdose, Abzweigdose und Leuchte eine für L, N und PE. So viele Adern, wie Leitungen ankommen, bei L und an Leuchten eine mehr. */
function clamps(f, out) {
  const n = new Map(); for (const l of f.lines) if (/^ny[my]/.test(l.type) && !l.bau) l.pts.forEach((p, i) => { if (p.dev) add(n, p.dev, i && i < l.pts.length - 1 ? 2 : 1); });
  for (const d of f.devices) {
    if (d.bau) continue; const lamp = DEV[d.type].cat === 'licht', sw = !!DEV[d.type].sw || d.type === 'jalousie', c = Math.max(n.get(d.id) ?? 0, sw ? 2 : 1); if (!lamp && !sw && d.type !== 'dose') continue;
    for (const size of lamp ? [c + 1, c + 1, c + 1] : sw ? [c + 1, c, c] : [c, c, c]) add(out, size > 5 ? 8 : clampSize(size));
  }
}

const COLOR = { L1: 'braun', L2: 'schwarz', L3: 'grau', N: 'blau', PE: 'grün-gelb', S: 'violett' };
/** Länge einer Ader in cm, geschätzt aus der Lage der Bauteile: 17,5 mm je TE, 12,5 cm je Reihe, dazu 15 cm für Bögen und Anschluss. Schienen liegen über der obersten Reihe. */
function wireLength(ps, d, w) {
  const at = e => { const p = ps.find(q => q.id === e.p); if (!p) return { x: teOf(d) * .875, y: -12.5 }; const i = pins(p).find(q => q.k === e.k); return { x: (p.x + (i?.fx ?? .5) * p.w) * 1.75, y: p.row * 12.5 + (i?.side === 'u' ? 4 : -4) }; };
  const a = at(w.a), b = at(w.b); return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + 15;
}
/** Draht, Hülsen und Phasenschienen eines Verteilers. Ohne eingetragene Verdrahtung gilt der Vorschlag der App. */
export function panelWiring(f, d) {
  const ps = partsOf(f, d.id), own = wiresOf(f, d.id).length > 0, g = own ? f : { ...f, wires: [] }; if (!own) autoWire(g, d);
  const wire = new Map(), ends = new Map(), ferrules = new Map(), twin = new Map(), seg = new Map(), rails = [];
  for (const w of wiresOf(g, d.id)) {
    const a = ps.find(p => p.id === w.a.p), b = ps.find(p => p.id === w.b.p), mm = w.mm ?? 2.5;
    // Nur Verbindungen unten in derselben Reihe sind Phasenschiene, alles andere ist Draht
    if (w.kind === 'sch' && a && b && a.row === b.row && w.a.k[0] === 'u' && w.b.k[0] === 'u') { (seg.get(a.row) ?? seg.set(a.row, []).get(a.row)).push({ x0: Math.min(a.x, b.x), x1: Math.max(a.x + a.w, b.x + b.w), mm, ph: w.ader }); continue; }
    add(wire, `${mm}|${COLOR[w.ader] ?? 'schwarz'}`, wireLength(ps, d, w));
    for (const e of [w.a, w.b]) add(ends, e.p === '@' ? `@${w.id}|${mm}` : `${e.p}:${e.k}|${mm}`); // auf den Schienen hat jede Ader ihre eigene Klemme
  }
  // Zwei gleich dicke Adern unter einer Klemme bekommen eine gemeinsame Zwillingshülse
  for (const [k, n] of ends) { const mm = +k.split('|')[1], t = mm <= 16 ? Math.floor(n / 2) : 0; if (t) add(twin, mm, t); if (n - 2 * t) add(ferrules, mm, n - 2 * t); }
  for (const l of seg.values()) { let c; for (const s of l.sort((a, b) => a.x0 - b.x0)) { if (!c || s.x0 >= c.x1 - 1e-6) rails.push((c = { x0: s.x0, x1: s.x1, mm: s.mm, ph: new Set() })); c.x1 = Math.max(c.x1, s.x1); c.mm = Math.max(c.mm, s.mm); c.ph.add(s.ph); } }
  const F = feeds(g, d.id), open = circuits(f, d.id).filter(p => !feedOf(p, F));
  return { own, wire, ferrules, twin, rails: rails.map(r => ({ te: Math.ceil(r.x1 - r.x0), ph: r.ph.size, mm: r.mm })), open };
}

/** Kabelkanal nach Zahl der Leitungen darin, übliche Größen. */
const ductName = n => `Kabelkanal ${n <= 1 ? '15 × 15' : n <= 4 ? '30 × 30' : '40 × 60'} mm`;
/** Rohre und Kanäle in cm. Liegen mehrere Leitungen nebeneinander in einem Kanal, zählt er einmal. Leere Rohre stehen schon bei den Leitungen. */
function laying(f, tube, duct) {
  const inDuct = l => !l.bau && lageOf(l) === 'kanal';
  for (const l of f.lines) { if (l.bau || inhaltOf(l) === 'kabel') continue; const ap = lageOf(l) === 'ap', m = lineLength(f, l), size = `M${pipeOf(l)}`; if (l.type !== 'rohr') add(tube, `r ${ap ? 'Installationsrohr starr' : 'Installationsrohr flexibel'} ${size}`, m); if (ap) add(tube, `s Rohrschelle ${size}`, m); }
  if (!f.lines.some(inDuct)) return; const on = wallRuns(f, inDuct); for (const q of on) add(duct, ductName(q.n), q.b - q.a);
  // Was nicht an einer Wand liegt, zum Beispiel quer unter der Decke, zählt je Leitung
  for (const l of f.lines.filter(inDuct)) { const free = lineLength(f, l) - wallRuns(f, x => x === l).reduce((s, q) => s + q.b - q.a, 0); if (free > 20) add(duct, ductName(1), free); }
}
export function materialList(p) {
  const m = materials(p), box = new Map(), group = { s: new Map(), w: new Map(), d: new Map(), l: new Map() }, frame = new Map(), clip = new Map(), klem = new Map(), notes = [], out = [];
  const put = (name, items) => items.length && out.push({ name, items }), pcs = (map, hint) => [...map].map(([name, qty]) => ({ name, qty, unit: 'Stück', hint: hint?.(name) ?? '' }));
  for (const [t, n] of Object.entries(m.dev)) {
    const u = USE[t]; if (!u) continue; const g = SOCKETS.includes(t) ? group.s : SWITCHES.includes(t) ? group.w : DEV[t].cat === 'daten' ? group.d : group.l;
    for (const [k, q] of Object.entries(u.parts)) add(g, k, q * n); if (u.box) add(box, u.box, n * (u.gangs || 1));
  }
  for (const [t, n] of Object.entries(m.dev)) if (isCee(t)) add(group.s, DEV[t].name, n);
  let bare = 0, old = 0; const cut = { up: 0, flat: 0 }, tube = new Map(), duct = new Map();
  for (const f of p.floors) {
    for (const [k, n] of frames(f)) add(frame, k, n); clamps(f, klem); const on = powered(f); bare += f.devices.filter(d => wantsPower(d) && !on.has(d.id)).length; old += f.devices.filter(d => d.bau).length;
    for (const l of f.lines) if (!l.bau && !LINES[l.type].erde && inhaltOf(l) === 'kabel' && lageOf(l) !== 'kanal' && ['strom', 'daten'].includes(LINES[l.type].cat)) add(clip, l.type, clips(f, l));
    const c = slitLength(slits(f)); cut.up += c.up; cut.flat += c.flat; laying(f, tube, duct);
  }
  put('Unterputzdosen', pcs(box, n => (n === DEEP ? 'bei Trockenbau als Hohlwanddose' : 'bei Trockenbau als Hohlwanddose, tief geht auch')));
  put('Steckdosen und Auslässe', pcs(group.s)); put('Schalter und Regler', pcs(group.w)); put('Netzwerk- und Antennendosen', pcs(group.d));
  put('Rahmen', [...frame].sort((a, b) => a[0] - b[0]).map(([k, qty]) => ({ name: `Abdeckrahmen ${k}-fach`, qty, unit: 'Stück', hint: '' })));
  // Alles ohne eigene Zutaten bleibt als fertiges Bauteil stehen
  const rest = new Map(), size = new Map(); for (const [t, n] of Object.entries(m.dev)) if (!USE[t] && !isCee(t) && !isPanel({ type: t }) && isMaterial(t)) { const c = DEV[t].cat === 'geraet' ? 'strom' : DEV[t].cat; (rest.get(c) ?? rest.set(c, new Map()).get(c)).set(DEV[t].name, n); }
  const el = new Map([...group.l, ...(rest.get('strom') ?? [])]); rest.delete('strom');
  put('Weitere Elektrobauteile', pcs(el)); for (const c of ['licht', 'daten']) { if (rest.has(c)) put(c === 'daten' ? 'Netzwerkgeräte' : CATS[c].name, pcs(rest.get(c))); rest.delete(c); }
  const line = cats => Object.entries(m.line).filter(([t]) => cats.includes(LINES[t].cat)).map(([t, n]) => ({ name: LINES[t].name, qty: spare(n), unit: 'm', hint: `gezeichnet ${fmt(n, 1)} m, plus 10 %` }));
  // Die berechnete Zuleitung ist nicht gezeichnet, ihre Länge steht am Klemmblock
  const sup = new Map(); for (const f of p.floors) for (const d of f.devices) { const z = d.type === 'verteiler' && !d.bau && blockOf(f, d.id), len = z && readSupply(z).m; if (len > 0) add(sup, cableType(z.cable), len); }
  put('Leitungen', [...line(['strom', 'daten']), ...[...sup].map(([name, n]) => ({ name: `Zuleitung ${name}`, qty: spare(n), unit: 'm', hint: `berechnet für ${fmt(n, 1)} m, plus 10 %` }))]);
  put('Rohre und Kanäle', [...[...tube].filter(([k]) => k[0] !== 's').map(([k, n]) => ({ name: k.slice(2), qty: spare(n / 100), unit: 'm', hint: `gezeichnet ${fmt(n / 100, 1)} m, plus 10 %` })), ...[...duct].map(([name, n]) => ({ name, qty: spare(n / 100), unit: 'm', hint: `gezeichnet ${fmt(n / 100, 1)} m, plus 10 %` }))]);
  put('Befestigung und Verbindung', [...[...tube].filter(([k]) => k[0] === 's').map(([k, n]) => ({ name: k.slice(2), qty: ten(n / 50), unit: 'Stück', hint: 'alle 50 cm, Schätzung, plus 10 %' })), ...[...clip].map(([t, n]) => ({ name: `Nagelschelle für ${LINES[t].name.replace(/^(Strom|Netzwerk|Telefon) /, '')}`, qty: ten(n), unit: 'Stück', hint: 'alle 30 cm, senkrecht alle 40 cm, plus 10 %' })),
    ...[...klem].sort((a, b) => a[0] - b[0]).map(([k, n]) => ({ name: `Verbindungsklemme, ${k} Leiter`, qty: ten(n), unit: 'Stück', hint: 'Schätzung, plus 10 %' }))]);

  const parts = new Map(), wire = new Map(), fer = new Map(), twin = new Map(), rail = new Map(); let blank = 0, caps = 0, nRail = 0; const guess = [], gap = [], kept = [];
  for (const f of p.floors) for (const d of f.devices.filter(isPanel)) {
    const ps = partsOf(f, d.id); if (d.bau) { if (d.bau === 'alt' && ps.length) kept.push(panelName(d)); continue; } add(size, `${DEV[d.type].name}${isFlush(d) ? ' unterputz' : ''}${d.type === 'verteiler' || ps.length ? `, ${rowsOf(d)} ${rowsOf(d) === 1 ? 'Reihe' : 'Reihen'} mit je ${teOf(d)} TE` : ''}`); if (!ps.length) continue;
    for (const q of ps) add(parts, join(longName(q), q.brand, q.art)); blank += Math.max(0, rowsOf(d) * teOf(d) - ps.reduce((s, q) => s + q.w, 0)); nRail += ps.filter(q => q.type === 'fi').length;
    const w = panelWiring(f, d); if (!w.own && w.wire.size) guess.push(panelName(d)); if (w.own && w.open.length) gap.push(`${panelName(d)}: ${w.open.map(q => q.name || longName(q)).join(', ')}`);
    for (const [k, n] of w.wire) add(wire, k, n); for (const [k, n] of w.ferrules) add(fer, k, n); for (const [k, n] of w.twin) add(twin, k, n); for (const r of w.rails) { add(rail, `Phasenschiene ${r.ph}-polig, ${mm2(r.mm)}, ${r.te} TE`); caps += 2; }
  }
  put('Verteiler', [...pcs(size), ...pcs(new Map([...parts].sort((a, b) => a[0].localeCompare(b[0], 'de')))), ...pcs(rail, () => 'auf Länge schneiden'), ...(caps ? [{ name: 'Endkappe für Phasenschiene', qty: caps, unit: 'Stück', hint: '' }] : []),
    ...(nRail ? [{ name: 'N-Klemmschiene', qty: nRail, unit: 'Stück', hint: 'je FI-Schalter eine' }] : []), ...(blank >= 1 ? [{ name: 'Blindabdeckstreifen', qty: Math.ceil(blank), unit: 'TE', hint: 'für freie Plätze' }] : [])]);
  const num = l => [...l].sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]) || String(a[0]).localeCompare(b[0], 'de'));
  put('Verdrahtung im Verteiler', [...num(wire).map(([k, n]) => { const [mm, c] = k.split('|'); return { name: `Verdrahtungsdraht H07V-K ${mm2(mm)}, ${c}`, qty: Math.ceil(n * 1.2 / 100), unit: 'm', hint: 'geschätzt, plus 20 %' }; }),
    ...num(fer).map(([mm, n]) => ({ name: `Aderendhülse ${mm2(mm)}, isoliert`, qty: ten(n), unit: 'Stück', hint: `${n} Aderenden, plus 10 %` })),
    ...num(twin).map(([mm, n]) => ({ name: `Zwillings-Aderendhülse 2 × ${mm2(mm)}`, qty: ten(n), unit: 'Stück', hint: `${n} Klemmen mit zwei Adern, plus 10 %` }))]);
  put('Wasser- und Heizungsleitungen', line(['wasser', 'heizung']));
  for (const [c, l] of rest) put(CATS[c].name, pcs(l));
  if (cut.up + cut.flat > 1) notes.push(`Kabelschlitze: ${fmt((cut.up + cut.flat) / 100, 1)} m, davon ${fmt(cut.flat / 100, 1)} m waagerecht.`);
  if (old) notes.push('Gezählt ist nur, was neu dazukommt. Bestand und was wegkommt stehen nicht in der Liste.');
  if (kept.length) notes.push(`${kept.join(', ')}: gehört zum Bestand. Neue Bauteile darin stehen nicht in der Liste.`);
  if (bare) notes.push(`${bare} ${bare === 1 ? 'Bauteil hat' : 'Bauteile haben'} noch keine Stromleitung. Leitungen, Nagelschellen und Klemmen dafür fehlen in der Liste.`);
  if (guess.length) notes.push(`${guess.join(', ')}: noch nicht verdrahtet. Draht, Hülsen und Phasenschienen sind nach dem üblichen Aufbau gerechnet.`);
  if (gap.length) notes.push(`Noch nicht angeschlossen, Draht dafür fehlt in der Liste: ${gap.join('; ')}.`);
  return { groups: out, notes };
}

// Was zusammenhängt: alle Bauteile und Leitungen, die mit einem angetippten Teil verbunden sind. Ohne Oberfläche.
import { DEV, LINES, circuitOf } from './catalog.js';
import { byId } from './model.js';
import { key } from './verteiler.js';
import { isRiser, crossing } from './etagen.js';

/** Farbe zusammenhängender Teile im Ansichtsmodus. */
export const GLOW = '#E0119D';
// Hier endet die Suche, sonst hinge die ganze Wohnung zusammen
const HUB = ['verteiler', 'zaehler', 'router', 'netzschrank'], NET = { licht: 'strom', geraet: 'strom' }, net = c => NET[c] ?? c;
export const isHub = d => HUB.includes(d.type);
/** sel: { kind: 'devices' | 'lines', id }. others: die übrigen Stockwerke. Ergebnis: Menge der Kennungen samt Verteiler und Leitung dorthin, oder null. Gleicher Stromkreis zählt auch ohne gezeichnete Leitung dazu. */
export function connected(f, sel, others = []) {
  const start = sel && (sel.kind === 'devices' || sel.kind === 'lines') && byId(f[sel.kind], sel.id); if (!start || (sel.kind === 'devices' && isHub(start))) return null;
  const all = [f, ...others], on = new Map(), dev = new Map(); for (const g of all) for (const d of g.devices) { on.set(d.id, g); dev.set(d.id, d); }
  const cat = net(sel.kind === 'lines' ? LINES[start.type].cat : DEV[start.type].cat), through = isRiser(start), fits = l => through || net(LINES[l.type].cat) === cat, at = new Map(), out = new Set(), todo = [], cross = crossing(all), boxed = g => g.devices.some(d => d.type === 'verteiler');
  for (const g of all) for (const l of g.lines) if (fits(l)) for (const q of l.pts) if (q.dev) (at.get(q.dev) ?? at.set(q.dev, []).get(q.dev)).push(l);
  // An einem Deckendurchbruch geht es nur mit demselben Kabel weiter, nicht mit allen, die dort hindurchlaufen
  const add = id => { const d = dev.get(id); if (!d || out.has(id)) return; out.add(id); if (!isHub(d) && !isRiser(d)) todo.push(d); }, line = l => { if (out.has(l.id)) return; out.add(l.id); for (const q of l.pts) if (q.dev) { add(q.dev); const d = dev.get(q.dev); if (isRiser(d)) for (const o of cross(l, d)) { out.add(o.d.id); line(o.l); } } };
  if (sel.kind === 'lines') line(start); else { add(start.id); if (through) for (const l of at.get(start.id) ?? []) line(l); } const same = new Set();
  while (todo.length) { const d = todo.pop(), g = on.get(d.id), k = cat === 'strom' ? key(circuitOf(d)) : '', s = `${k}|${g.id}`; for (const l of at.get(d.id) ?? []) line(l);
    if (k && !same.has(s)) { same.add(s); for (const h of all) if (h === g || !boxed(h) || !boxed(g)) for (const q of h.devices) if (key(circuitOf(q)) === k && net(DEV[q.type].cat) === cat) add(q.id); } } // zwei Verteiler können beide einen Kreis F3 haben
  return out;
}
/** Zusammenfassung für die Anzeige. */
export function summary(f, set, others = []) {
  const ds = f.devices.filter(d => set.has(d.id)), far = others.flatMap(g => g.devices.filter(d => set.has(d.id)).map(d => ({ g, d }))), list = [...ds, ...far.map(q => q.d)], n = t => list.filter(t).length, many = (c, a, b) => c && `${c} ${c === 1 ? a : b}`, sock = d => d.type.startsWith('steckdose') || d.type === 'bodendose' || d.type.startsWith('cee'), sw = d => !!DEV[d.type].sw || d.type === 'jalousie', lamp = d => DEV[d.type].cat === 'licht', own = ds.find(isHub), hub = own ?? far.find(q => isHub(q.d))?.d;
  const cables = new Set([f, ...others].flatMap(g => g.lines.filter(l => set.has(l.id)).map(l => l.kabel ?? l.id))).size;
  return { text: [many(n(sw), 'Schalter', 'Schalter'), many(n(sock), 'Steckdose', 'Steckdosen'), many(n(lamp), 'Lampe', 'Lampen'), many(n(d => !sw(d) && !sock(d) && !lamp(d) && !isHub(d) && !isRiser(d)), 'weiteres Bauteil', 'weitere Bauteile'), many(cables, 'Leitung', 'Leitungen')].filter(Boolean).join(', '), hub, hubFloor: hub && !own ? far.find(q => q.d === hub).g.name : '', circuits: [...new Set(list.map(d => circuitOf(d).trim()).filter(Boolean))],
    rooms: [...new Set([...ds.filter(d => !isHub(d) && !isRiser(d)).map(d => byId(f.rooms, d.room)?.name), ...far.filter(q => !isHub(q.d) && !isRiser(q.d)).map(({ g, d }) => { const r = byId(g.rooms, d.room)?.name; return r && `${r} (${g.name})`; })].filter(Boolean))], size: set.size };
}

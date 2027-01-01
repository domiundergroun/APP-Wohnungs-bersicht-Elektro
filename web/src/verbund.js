// Was zusammenhängt: alle Bauteile und Leitungen, die mit einem angetippten Teil verbunden sind. Ohne Oberfläche.
import { DEV, LINES, circuitOf } from './catalog.js';
import { byId } from './model.js';
import { key } from './verteiler.js';

/** Farbe zusammenhängender Teile im Ansichtsmodus. */
export const GLOW = '#E0119D';
// Hier endet die Suche, sonst hinge die ganze Wohnung zusammen
const HUB = ['verteiler', 'zaehler', 'router', 'netzschrank'], NET = { licht: 'strom', geraet: 'strom' }, net = c => NET[c] ?? c;
export const isHub = d => HUB.includes(d.type);
/** sel: { kind: 'devices' | 'lines', id }. Ergebnis: Menge der Kennungen samt Verteiler und Leitung dorthin, oder null. Gleicher Stromkreis zählt auch ohne gezeichnete Leitung dazu. */
export function connected(f, sel) {
  const start = sel && (sel.kind === 'devices' || sel.kind === 'lines') && byId(f[sel.kind], sel.id); if (!start || (sel.kind === 'devices' && isHub(start))) return null;
  const cat = net(sel.kind === 'lines' ? LINES[start.type].cat : DEV[start.type].cat), lines = f.lines.filter(l => net(LINES[l.type].cat) === cat), at = new Map(), out = new Set(), todo = [];
  for (const l of lines) for (const q of l.pts) if (q.dev) (at.get(q.dev) ?? at.set(q.dev, []).get(q.dev)).push(l);
  const dev = id => { const d = byId(f.devices, id); if (!d || out.has(id)) return; out.add(id); if (!isHub(d)) todo.push(d); }, line = l => { if (out.has(l.id)) return; out.add(l.id); for (const q of l.pts) if (q.dev) dev(q.dev); };
  sel.kind === 'lines' ? line(start) : dev(start.id); const same = new Set();
  while (todo.length) { const d = todo.pop(), k = cat === 'strom' ? key(circuitOf(d)) : ''; for (const l of at.get(d.id) ?? []) line(l); if (k && !same.has(k)) { same.add(k); for (const q of f.devices) if (key(circuitOf(q)) === k && net(DEV[q.type].cat) === cat) dev(q.id); } }
  return out;
}
/** Zusammenfassung für die Anzeige. */
export function summary(f, set) {
  const ds = f.devices.filter(d => set.has(d.id)), n = t => ds.filter(t).length, many = (c, a, b) => c && `${c} ${c === 1 ? a : b}`, sock = d => d.type.startsWith('steckdose') || d.type === 'bodendose' || d.type.startsWith('cee'), sw = d => !!DEV[d.type].sw || d.type === 'jalousie', lamp = d => DEV[d.type].cat === 'licht', hub = ds.find(isHub);
  return { text: [many(n(sw), 'Schalter', 'Schalter'), many(n(sock), 'Steckdose', 'Steckdosen'), many(n(lamp), 'Lampe', 'Lampen'), many(n(d => !sw(d) && !sock(d) && !lamp(d) && !isHub(d)), 'weiteres Bauteil', 'weitere Bauteile'), many(f.lines.filter(l => set.has(l.id)).length, 'Leitung', 'Leitungen')].filter(Boolean).join(', '), hub, circuits: [...new Set(ds.map(d => circuitOf(d).trim()).filter(Boolean))], rooms: [...new Set(ds.filter(d => !isHub(d)).map(d => byId(f.rooms, d.room)?.name).filter(Boolean))], size: set.size };
}

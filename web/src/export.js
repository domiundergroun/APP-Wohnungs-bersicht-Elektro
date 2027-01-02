import { DEV, CATS, LINES, BAU, circuitOf } from './catalog.js';
import { area, edge } from './geom.js';
import { materials, byId, lineLength } from './model.js';
import { materialList } from './material.js';
import { floorSvg, symbolSvg, CSS } from './plan2d.js';
import { viewOf, isUmbau, unknown } from './umbau.js';
import { artLegend } from './verlegeart.js'; import { riserNames } from './etagen.js';
import { esc, fmt, m2 } from './util.js';
import { isPanel, partsOf, wiresOf, longName, rating, circuits, feeds, feedOf, panelName, loads, blockOf } from './verteiler.js';
import { panelSvg } from './verteilerbild.js';
import { circuitLines, lineText, cableType } from './leitungen.js';
import { schematicPages, PLAN_CSS } from './verteilerplan.js';
export const fileName = s => (s.normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '') || 'Projekt').slice(0, 60);

export async function planPng(f, to, W = 2400) {
  const svg = floorSvg(f, { w: W / 2, dims: true, to });
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
  const k = Math.min(2, 4096 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const b = await new Promise(r => c.toBlob(r, 'image/png')); return new Uint8Array(await b.arrayBuffer());
}
/** Alle Verteiler mit Inhalt. */
const panels = p => p.floors.flatMap(f => f.devices.filter(d => isPanel(d) && partsOf(f, d.id).length).map(d => ({ f, d })));
function panelPages(p) {
  const td = (...c) => `<tr>${c.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`;
  return panels(p).map(({ f, d }) => { const F = feeds(f, d.id), room = byId(f.rooms, d.room)?.name, zu = blockOf(f, d.id), C = circuitLines(p, f, d);
    const list = circuits(f, d.id).map(q => { const v = feedOf(q, F), l = loads(p, q.name); return td(q.name, q.text, [rating(q), q.poles?.startsWith('3') ? '3-polig' : ''].filter(Boolean).join(', '), cableType(q.cable), lineText(C.get(q.id)), v?.ph.join(' ') ?? '', v?.rcd ? (v.rcd === q ? 'eingebaut' : v.rcd.name) : '', l.length ? String(l.length) : ''); }).join('');
    return `<section class="pg"><h1>${esc(panelName(d))} <small>${esc([f.name, room].filter(Boolean).join(', '))}</small></h1><div class="vert">${panelSvg(f, d)}</div>${zu?.amp ? `<p>Zuleitung: ${esc(zu.cable)}, Vorsicherung ${zu.amp} A</p>` : ''}${list ? `<h2>Stromkreise</h2><table><tr><th>Nr.</th><th>Beschriftung</th><th>Absicherung</th><th>Leitung</th><th>Länge, Spannungsfall</th><th>Außenleiter</th><th>FI</th><th>Im Plan</th></tr>${list}</table>` : ''}</section>${wiresOf(f, d.id).length ? `<section class="pg"><h1>${esc(panelName(d))} <small>Verdrahtung</small></h1><div class="vert">${panelSvg(f, d, { wires: true })}</div></section>` : ''}${schematicPages(p, f, d)}`; }).join('');
}
export function csv(p) {
  const m = materialList(p), q = s => { s = String(s ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replaceAll('"', '""')}"`; }, L = [['Art', 'Bezeichnung', 'Menge', 'Einheit', 'Hinweis']];
  for (const g of m.groups) for (const i of g.items) L.push([g.name, i.name, i.qty, i.unit, i.hint]);
  for (const n of m.notes) L.push(['Hinweis', n]);
  for (const { f, d } of panels(p)) { L.push([], [panelName(d), 'Reihe', 'Platz', 'Bauteil', 'Beschriftung', 'Hersteller', 'Artikelnummer', 'Leitung', 'Notiz']); for (const q of partsOf(f, d.id)) L.push([q.name, q.row + 1, q.x + 1, longName(q), q.text, q.brand, q.art, q.cable, q.note]); }
  const um = isUmbau(p); L.push([], ['Etage', 'Raum', 'Bauteil', 'Höhe cm', 'Abstand linke Ecke cm', 'Stromkreis', 'Notiz', ...(um ? ['Stand'] : []), 'Leitungsverlauf']);
  for (const f of p.floors) { const dark = unknown(f); for (const d of f.devices) L.push([f.name, byId(f.rooms, d.room)?.name ?? '', DEV[d.type].name, DEV[d.type].mount === 'wall' ? d.z : '', d.edge != null ? Math.round(d.off) : '', circuitOf(d), d.note, ...(um ? [BAU[d.bau ?? 'neu'].name] : []), dark.has(d.id) ? 'unbekannt' : '']); }
  return '\ufeff' + L.map(r => r.map(q).join(';')).join('\r\n');
}
/** Materialliste als Tabelle, für PDF und Anzeige in der App. */
export function materialHtml(p) {
  const { groups, notes } = materialList(p); if (!groups.length) return '<p>Noch kein Material im Plan.</p>';
  return `<h2>Materialliste</h2>${notes.map(n => `<p>${esc(n)}</p>`).join('')}<table class="mat">${groups.map(g => `<tbody><tr><th colspan="2">${esc(g.name)}</th></tr>${g.items.map(i => `<tr><td>${esc(i.name)}${i.hint ? ` <small>${esc(i.hint)}</small>` : ''}</td><td>${i.qty} ${i.unit}</td></tr>`).join('')}</tbody>`).join('')}</table>`;
}
export function report(p) {
  const um = isUmbau(p), m = materials(p, true), used = new Set(Object.keys(m.dev)), date = new Date().toLocaleDateString('de-DE');
  const row = (...c) => `<tr>${c.map(x => `<td>${x}</td>`).join('')}</tr>`;
  const plans = p.floors.filter(f => f.rooms.length).map(f => `<section class="pg"><h1>${esc(p.name)} <small>${esc(f.name)}</small></h1><div class="plan">${floorSvg(viewOf(p, f, 'alles'), { w: 1000, h: 1180, dims: true, to: riserNames(p) })}</div>${um ? '<p><small>Grau: Bestand. Gelb: kommt weg. Rot und farbig: neu. Ein Fragezeichen heißt: Leitungsverlauf unbekannt.</small></p>' : ''}</section>`).join('');
  const legend = [...used].map(t => `<li>${symbolSvg(t, CATS[DEV[t].cat].color, 34)}<span>${DEV[t].name}</span></li>`).join('') + Object.keys(m.line).map(t => `<li><svg width="34" height="34"><path d="M2 17H32" stroke="${LINES[t].color}" stroke-width="3" stroke-dasharray="${LINES[t].dash || ''}"/></svg><span>${LINES[t].name}</span></li>`).join('') + artLegend(null, p.floors.flatMap(f => f.lines)).map(([i, t]) => `<li>${i}<span>${t}</span></li>`).join('');
  const rooms = p.floors.map(f => f.rooms.map(r => { const ds = f.devices.filter(d => d.room === r.id), dark = unknown(f), info = d => [um && BAU[d.bau ?? 'neu'].name, dark.has(d.id) && 'Leitungsverlauf unbekannt', d.note].filter(Boolean).join(', '); return `<h3>${esc(r.name)} <small>${esc(f.name)}, ${fmt(area(r.pts) / 1e4, 1)} m², Höhe ${m2(r.height)} m, Umfang ${m2(r.pts.reduce((s, _, i) => s + edge(r.pts, i).len, 0))} m</small></h3>` + (ds.length ? `<table><tr><th>Bauteil</th><th>Höhe</th><th>von linker Ecke</th><th>Stromkreis</th><th>Notiz</th></tr>${ds.map(d => row(DEV[d.type].name, DEV[d.type].mount === 'wall' ? fmt(d.z) + ' cm' : DEV[d.type].mount === 'ceiling' ? 'Decke' : 'Boden', d.edge != null ? fmt(d.off) + ' cm' : '', esc(circuitOf(d)), esc(info(d)))).join('')}</table>` : '<p>Keine Bauteile.</p>'); }).join('')).join('');
  return `<!doctype html><html lang="de"><meta charset="utf-8"><title>${esc(p.name)}</title><style>${CSS}@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font:11pt/1.4 sans-serif;color:#1E2F38;margin:0}h1{font-size:18pt;margin:0 0 4mm}h2{font-size:14pt;margin:8mm 0 3mm}h3{font-size:11pt;margin:6mm 0 1mm}small{font-weight:400;color:#5B6B73;font-size:.75em}.pg{page-break-after:always}.plan svg{width:100%;height:auto;max-height:245mm}ul{list-style:none;padding:0;columns:3;font-size:9pt}li{display:flex;align-items:center;gap:2mm;break-inside:avoid}table{width:100%;border-collapse:collapse;font-size:9pt}td,th{text-align:left;border-bottom:1px solid #cfd8d8;padding:1.2mm 2mm 1.2mm 0;vertical-align:top}tr{break-inside:avoid}.mat th{padding-top:4mm;break-after:avoid}.mat td:last-child{text-align:right;white-space:nowrap}h3{break-after:avoid}.vert svg{width:100%;height:auto;max-height:150mm}.pg:has(h2) .vert svg{max-height:110mm}${PLAN_CSS}</style>${plans}${panelPages(p)}<h1>Legende und Material <small>${date}</small></h1><ul>${legend}</ul>${materialHtml(p)}<h2>Räume</h2>${rooms}<p><small>Planungshilfe. Arbeiten an der elektrischen Anlage, an Gas- und Trinkwasserleitungen dürfen nur eingetragene Fachbetriebe ausführen.</small></p></html>`;
}
export const lineInfo = (f, l) => m2(lineLength(f, l));

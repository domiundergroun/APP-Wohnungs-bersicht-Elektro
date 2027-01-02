// Übersichtspläne zum Drucken: je Etage die Draufsicht, danach jede Wand einzeln mit Maßen und Liste.
import { DEV, CATS, LINES, BAU, circuitOf } from './catalog.js';
import { bbox, edge, onEdge } from './geom.js';
import { byId, OUTER, wallHoles } from './model.js';
import { drawFloor, layout, symbolSvg, visible, CSS } from './plan2d.js';
import { wallData, fitWall, wallKey, wallName, nearText, cm } from './wand.js';
import { viewOf, unknown, VIEWS } from './umbau.js';
import { isFlush } from './verteiler.js';
import { artLegend } from './verlegeart.js'; import { riserNames } from './etagen.js';
import { esc, m2 } from './util.js'; import { alles, umfeld } from './garten.js';

export const TRADES = { alles: { name: 'Alles' }, elektro: { name: 'Nur Elektro, Licht und Netzwerk', cats: ['strom', 'licht', 'daten'] }, wasser: { name: 'Nur Wasser und Heizung', cats: ['wasser', 'heizung'] } };
const SCALES = [20, 25, 50, 75, 100, 150, 200, 250, 500], PAPER = { A4: [186, 273], A3: [273, 396] }; // bedruckbare Fläche in mm bei 12 mm Rand
const layersOf = o => ({ lines: o.lines !== false, ...Object.fromEntries(Object.keys(CATS).map(c => [c, !TRADES[o.trade]?.cats || TRADES[o.trade].cats.includes(c)])) });

/** Wandbuchstabe und Länge an jede Wand, dort wo gerade am wenigsten im Weg ist. */
function wallMarks(f, rooms, k, layers) {
  const S = Math.max(4 * k, 26), items = layout(f, S, layers), r = 1.9 * k, fs = 2.3 * k, done = [];
  return rooms.flatMap(room => room.pts.map((_, i) => {
    const e = edge(room.pts, i), t = m2(e.len), tw = t.length * .52 * fs, W = 2 * r + .6 * k + tw; if (e.len < 2 * r) return '';
    let deg = Math.atan2(e.d.y, e.d.x) * 180 / Math.PI, flip = deg > 90.1 || deg <= -90; if (flip) deg += 180; let best, bs = 1e9;
    for (const inset of [2.6, 7.5, 12]) for (let n = 0; n <= 12; n++) for (const s of n ? [-1, 1] : [1]) {
      const off = e.len / 2 + s * n / 12 * Math.max(0, e.len - W) / 2, c = onEdge(e, off, inset * k), pts = [-.5, -.25, 0, .25, .5].map(v => onEdge(e, off + v * W, inset * k)); let v = n * .3 + (inset > 3 ? 1.5 : 0);
      for (const it of items) if (pts.some(p => Math.abs(p.x - it.x) < r * .8 + it.w / 2 && Math.abs(p.y - it.y) < r * .8 + it.h / 2)) v += it.t.real ? 3 : 8;
      for (const q of done) if (pts.some(p => q.some(a => Math.hypot(a.x - p.x, a.y - p.y) < 2.2 * r))) v += 9;
      if (v < bs) { bs = v; best = { c, pts }; }
    }
    done.push(best.pts); const { c } = best;
    return `<g transform="translate(${c.x} ${c.y}) rotate(${deg})"><rect x="${-W / 2}" y="${-r}" width="${W}" height="${2 * r}" rx="${r}" fill="#fff" opacity=".85"/><circle cx="${-W / 2 + r}" r="${r}" fill="#1E2F38"/><text x="${-W / 2 + r}" font-size="${fs}" font-weight="600" fill="#fff">${wallName(i)}</text><text x="${W / 2 - tw / 2}" font-size="${fs}" fill="#1E2F38">${t}</text></g>`;
  })).join('');
}
function planSvg(f, rooms, layers, W, H, to, garten) {
  const b = bbox(garten ? alles(f) : rooms.flatMap(r => r.pts)), pad = OUTER + 12, w = b.w + 2 * pad, h = b.h + 2 * pad, s = SCALES.find(s => w / s * 10 <= W && h / s * 10 <= H) ?? Math.ceil(Math.max(w / W, h / H) / 10) * 100, k = s / 10;
  return { s, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x0 - pad} ${b.y0 - pad} ${w} ${h}" style="width:${(w / k).toFixed(2)}mm;height:${(h / k).toFixed(2)}mm">${drawFloor(f, { s: 1, layers, print: true, mm: k, to })}${garten ? '' : wallMarks(f, rooms, k, layers)}</svg>` };
}
/** Maßstabsleiste zum Nachmessen auf dem Ausdruck. */
const ruler = s => { const m = s <= 30 ? 50 : s <= 50 ? 100 : s <= 100 ? 200 : 500, w = m / s * 10; return `<span class="ru"><i style="width:${w.toFixed(2)}mm"></i>${m / 100 === .5 ? '50 cm' : m / 100 + ' m'}</span>`; };
const head = (p, f, title, s, key = '') => `<header>${key}<div><h1>${title}</h1><p>${esc(p.name)}, ${esc(f.name)}${f.phase ? `, ${f.phase === 'alles' ? 'Bestand und Umbau' : VIEWS[f.phase]}` : ''}</p></div><div class="ms"><b>Maßstab 1:${s}</b>${ruler(s)}</div></header>`;
function legend(f, rooms, layers, draus) {
  const ids = new Set(rooms.map(r => r.id)), dev = [...new Set(f.devices.filter(d => (ids.has(d.room) || (!d.room && rooms.length === f.rooms.length)) && (draus || DEV[d.type].cat !== 'garten') && visible(layers, DEV[d.type].cat)).map(d => d.type))].sort((a, b) => Object.keys(DEV).indexOf(a) - Object.keys(DEV).indexOf(b));
  const lin = layers.lines ? [...new Set(f.lines.filter(l => visible(layers, LINES[l.type].cat)).map(l => l.type))] : [];
  const key = (c, t) => `<li><svg width="22" height="22"><rect x="3" y="5" width="16" height="12" rx="2" fill="${c}"/></svg><span>${t}</span></li>`, dark = unknown(f);
  const marks = [...(f.phase === 'alles' ? Object.values(BAU).map(b => key(b.color, b === BAU.neu ? 'Neu, Türen und Wände rot' : b.name)) : []), ...(f.devices.some(d => dark.has(d.id) && (ids.has(d.room) || !d.room) && visible(layers, DEV[d.type].cat)) ? ['<li><svg width="22" height="22"><circle cx="11" cy="11" r="8" fill="#17424D"/><text x="11" y="11" font-size="12" fill="#fff">?</text></svg><span>Leitungsverlauf unbekannt</span></li>'] : [])];
  return [...marks, ...dev.map(t => `<li>${symbolSvg(t, CATS[DEV[t].cat].color, 22)}<span>${DEV[t].name}</span></li>`), ...lin.map(t => `<li><svg width="22" height="22"><path d="M1 11H21" stroke="${LINES[t].color}" stroke-width="2.5" stroke-dasharray="${LINES[t].dash || ''}"/></svg><span>${LINES[t].name}</span></li>`), ...(lin.length ? artLegend(f, f.lines.filter(l => visible(layers, LINES[l.type].cat))).map(([i, t]) => `<li>${i}<span>${t}</span></li>`) : [])];
}
function table(D, two) {
  if (!D.items.length) return '<p class="no">An dieser Wand sind keine Bauteile eingezeichnet.</p>';
  const info = q => [isFlush(q.d) && 'unterputz', q.bau && BAU[q.bau].name, q.dark && 'Leitungsverlauf unbekannt', q.d.note].filter(Boolean).join(', '), notes = D.items.some(info), circ = D.items.some(q => circuitOf(q.d)), near = D.items.some(nearText);
  const row = q => `<tr><td><b style="background:${CATS[q.t.cat].color}">${q.no}</b></td><td>${q.t.name}</td><td>${q.t.real ? (q.z > .5 ? `${cm(q.z)} (Unterkante)` : 'Boden') : cm(q.z)}</td><td>${cm(q.at[0])}</td><td>${cm(D.len - q.at.at(-1))}</td>${near ? `<td>${nearText(q)}</td>` : ''}${circ ? `<td>${esc(circuitOf(q.d))}</td>` : ''}${notes ? `<td>${esc(info(q))}</td>` : ''}</tr>`;
  const part = a => `<table><tr><th>Nr.</th><th>Bauteil</th><th>Höhe</th><th>von links</th><th>von rechts</th>${near ? '<th>Tür, Fenster</th>' : ''}${circ ? '<th>Kreis</th>' : ''}${notes ? '<th>Notiz</th>' : ''}</tr>${a.map(row).join('')}</table>`;
  const n = two && !notes && D.items.length > 5 ? Math.ceil(D.items.length / 2) : 0; return n ? `<div class="two">${part(D.items.slice(0, n))}${part(D.items.slice(n))}</div>` : part(D.items);
}
/** Wände, die gedruckt werden. */
export function wallsOf(f, rooms, o = {}) { const layers = layersOf(o), holes = wallHoles(f); return rooms.flatMap(r => r.pts.map((_, i) => wallData(f, r, i, { layers, holes }))).filter(D => D.len >= 5 && (!o.skip || D.items.length)); }

/** o: { plan, walls, floor, room, trade, lines, per: 1|2 Wände je Seite, paper: A4|A3, skip: leere Wände weglassen, stand: alles|alt|neu beim Umbau } */
export function printPlans(p, o = {}) {
  o = { plan: true, walls: true, per: 2, paper: 'A4', trade: 'alles', lines: true, stand: 'alles', ...o }; const views = new Map(p.floors.map(f => [f, viewOf(p, f, o.stand)]));
  const base = layersOf(o), jobs = p.floors.filter(f => f.rooms.length && (!o.floor || f.id === o.floor)).map(f => views.get(f)).map(f => ({ f, rooms: o.room ? [byId(f.rooms, o.room)].filter(Boolean) : f.rooms })).filter(j => j.rooms.length);
  // Ein Dokument hat eine Ausrichtung: große Wände quer, zwei je Seite hoch, nur die Draufsicht so, wie sie größer wird
  const wide = o.walls ? o.per === 1 : jobs.reduce((s, { rooms }) => { const b = bbox(rooms.flatMap(r => r.pts)); return s + b.w - b.h; }, 0) > 0, [a, b] = PAPER[o.paper], W = wide ? b : a, H = wide ? a : b;
  const out = [], names = riserNames(p);
  for (const { f, rooms } of jobs) {
    if (o.plan) {
      if (!o.room && umfeld(f).length) { // eigenes Blatt mit allem, was draußen liegt, damit das Haus auf dem anderen groß bleibt
        const all = { ...base, garten: true }, L = legend(f, rooms, all, true), cols = Math.floor(W / 45), g = planSvg(f, rooms, all, W - 2, H - 32 - Math.ceil(L.length / cols) * 6.5, names, true); out.push(`<section class="pg">${head(p, f, 'Außenbereich und Garten', g.s)}<div class="ct">${g.svg}</div><ul style="columns:${cols}">${L.join('')}</ul></section>`); }
      const layers = { ...base, garten: false }, L = legend(f, rooms, layers), cols = Math.floor(W / 45), lh = Math.ceil(L.length / cols) * 6.5 + 10, full = H - 22, a = planSvg(f, rooms, layers, W - 2, full, names), b = planSvg(f, rooms, layers, W - 2, full - lh, names); // Legende nur dann auf ein eigenes Blatt, wenn der Plan sonst kleiner würde
      const split = b.s > a.s, leg = L.length ? `<ul style="columns:${cols}">${L.join('')}</ul>` : '';
      const title = o.room ? `${esc(rooms[0].name || 'Raum')}, Draufsicht` : 'Draufsicht';
      out.push(`<section class="pg">${head(p, f, title, (split ? a : b).s)}<div class="ct">${(split ? a : b).svg}</div>${split ? '' : leg}</section>`);
      if (split && leg) { out.push(`<section class="pg"><header><div><h1>Legende</h1><p>${esc(p.name)}, ${esc(f.name)}</p></div></header>${leg}</section>`); }
    }
    if (o.walls) { const list = wallsOf(f, rooms, o); list.forEach((D, n) => {
      const two = W > 240, rows = two && D.items.length > 5 && !D.items.some(q => q.d.note) ? Math.ceil(D.items.length / 2) : D.items.length, room = o.per === 1 ? H : H / 2, S = fitWall(D, W - 2, Math.max(o.per === 1 ? 80 : 98, room - 32 - (rows + 1) * 5.4));
      out.push(`<section class="wa${o.per === 1 || n === list.length - 1 ? ' pg' : ''}">${head(p, f, `${esc(D.room.name || 'Raum')}, Wand ${wallName(D.i)}`, S.scale, wallKey(D.room, D.i))}<div class="ct">${S.svg}</div>${table(D, two)}</section>`);
    }); }
  }
  const date = new Date().toLocaleDateString('de-DE');
  return `<!doctype html><html lang="de"><meta charset="utf-8"><title>${esc(p.name)} Übersichtspläne</title><style>@page{size:${o.paper}${wide ? ' landscape' : ''};margin:12mm}${CSS}*{box-sizing:border-box}body{font:9pt/1.3 sans-serif;color:#1E2F38;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}text{font-family:sans-serif}section{break-inside:avoid}.pg{break-after:page}.pg:last-of-type{break-after:auto}.wa{padding-bottom:7mm}header{display:flex;align-items:center;gap:3mm;border-bottom:.4mm solid #1E2F38;padding-bottom:1.5mm;margin-bottom:2mm}header>div:not(.ms){flex:1}h1{font-size:14pt;line-height:1.15;margin:0}p{margin:0;color:#5B6B73}.ms{text-align:right}.ru{display:flex;align-items:center;justify-content:flex-end;gap:1.5mm;color:#5B6B73}.ru i{height:1.6mm;border:.3mm solid #1E2F38;border-top:0}.ct{text-align:center}.ct svg{display:inline-block;vertical-align:top}ul{list-style:none;padding:0;margin:4mm 0 0;font-size:8pt}li{display:flex;align-items:center;gap:1.5mm;height:6.3mm;break-inside:avoid}table{width:100%;border-collapse:collapse;font-size:8pt;margin-top:1mm}td,th{text-align:left;border-bottom:.2mm solid #cfd8d8;padding:.5mm 2mm .5mm 0;height:4.8mm}th{color:#5B6B73;font-weight:600}td b{display:inline-block;min-width:3.8mm;line-height:3.8mm;border-radius:2mm;text-align:center;color:#fff;font-size:7pt}tr{break-inside:avoid}.two{display:flex;gap:6mm;align-items:flex-start}.no{margin-top:1mm}.ft{font-size:7.5pt;margin-top:3mm}</style>${out.join('')}<p class="ft">Alle Maße in cm ab fertigem Fußboden, Wandlängen in der Draufsicht in m. Bei Mehrfachdosen zählt jeweils die Mitte der äußeren Dose. Der Maßstab stimmt beim Drucken in Originalgröße, zum Prüfen die Leiste oben rechts nachmessen. Planungshilfe, Stand ${date}.</p></html>`;
}

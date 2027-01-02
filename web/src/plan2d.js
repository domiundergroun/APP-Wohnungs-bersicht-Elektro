import { edge, onEdge, dist, bbox, segDist, inside, labelPoint, area, project, clamp, centroid, wallArea, outerDepth } from './geom.js';
import { DEV, OPEN, LINES, CATS, BAU, circuitOf } from './catalog.js';
import { wallPhotos, devPos, neighbor, linePts, byId, OUTER } from './model.js';
import { unknown, isWand, viewOf } from './umbau.js';
import { GLOW } from './verbund.js';
import { isFlush } from './verteiler.js';
import { esc, fmt, m2 } from './util.js';
import { riserNames } from './etagen.js';
import { lineArt, slits, slitPlan } from './verlegeart.js'; import { allDims, pickedDims } from './masse.js'; import { planSym, planFarbe } from './moebel.js';
import * as Ga from './garten.js';
import { shape, stairSvg, onStair, wells } from './treppe.js';

const INK = '#1E2F38', PAPER = '#FBFCFA';
const TINT = { parkett: '#F6EBDA', dielen: '#FAF3E6', fliesen: '#E9F0F2', fliesen2: '#DDE3E6', teppich: '#EEEAF0', beton: '#ECECEA' };
const P = pts => pts.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join('');
export const CSS = `text{font-family:'Barlow Semi Condensed',Barlow,sans-serif;text-anchor:middle;dominant-baseline:central;stroke:none}
.sy path,.sy circle,.sy rect,.sy ellipse,.op path,.op rect,.w,.ln{vector-effect:non-scaling-stroke}.sy{fill:none;stroke-linecap:round;stroke-linejoin:round}.sy text{font-weight:600}`;

export const devW = d => d.type === 'treppe' ? shape(d).w : d.w ?? DEV[d.type].w;
const NICHE = 9; // gezeichnete Tiefe eines Kastens in der Wand, cm
export const devD = d => d.type === 'treppe' ? shape(d).d : d.d ?? DEV[d.type].d;
export function symbolSvg(type, color, size = 40) { // für Auswahlkacheln und Legende
  const t = DEV[type], asp = t.real ? Math.min(1, t.d / t.w) : 1, tall = t.real ? Math.min(1, t.w / t.d) : 1;
  return `<svg class="sy" viewBox="-58 -58 116 116" width="${size}" height="${size}" stroke="${color}" color="${color}" stroke-width="1.6">${sym(t.satz ? { ...t, sym: planSym({ type }) } : t, 0, [Math.max(tall, .45), Math.max(asp, .34)], t.farbe && planFarbe({ type }))}</svg>`;
}
function sym(t, deg, [sx, sy], fill = '#fff') {
  const k = Math.min(sx, sy) * (t.real ? 1.15 : 1);
  const texts = [];
  const body = t.sym.replace(/<text x="(-?[\d.]+)" y="(-?[\d.]+)" font-size="(\d+)"[^>]*>(.*?)<\/text>/g, (_, x, y, s, c) => {
    texts.push(`<text x="${x * sx}" y="${y * sy}" font-size="${s * k}" fill="currentColor" transform="rotate(${-deg} ${x * sx} ${y * sy})">${c}</text>`); return '';
  }).replaceAll('class="f"', 'fill="currentColor"').replaceAll('class="m"', `fill="${fill}"`);
  return `<g transform="scale(${sx} ${sy})">${body}</g>${texts.join('')}`;
}

export const visible = (layers, cat) => layers[cat] !== false;

// Position der Symbole; übereinander montierte Bauteile werden in den Raum hinein gestaffelt
export function layout(f, S, layers) {
  const out = [], byWall = {};
  for (const d of f.devices) {
    const t = DEV[d.type]; if (!visible(layers, t.cat) || Ga.istFlaeche(d) || Ga.istSockel(d)) continue;
    const p = devPos(f, d), it = { d, t, p, deg: (p.rot * 180) / Math.PI };
    if (t.real) {
      const w = devW(d), flush = isFlush(d), dd = flush ? NICHE : devD(d), k = t.mount === 'wall' ? (flush ? -dd / 2 : dd / 2) : 0; // unterputz liegt der Kasten in der Wand
      Object.assign(it, { x: p.x + p.n.x * k, y: p.y + p.n.y * k, w, h: dd });
    } else if (t.mount === 'wall') {
      const l = (byWall[d.room + ':' + d.edge] ??= []); l.push(it);
    } else Object.assign(it, { x: p.x, y: p.y, w: S, h: S });
    out.push(it);
  }
  // Zwei Durchbrüche an einer Stelle, einer nach oben und einer nach unten, stehen nebeneinander
  for (const it of out) if (it.t.riser) { if (!(it.d.z > 0)) it.deg = 180; const k = out.find(q => q !== it && q.t.riser && dist(q.p, it.p) < 2); if (k) it.x += S * .42 * (it.d.z > k.d.z || (it.d.z === k.d.z && it.d.id > k.d.id) ? 1 : -1); }
  for (const l of Object.values(byWall)) {
    l.sort((a, b) => a.d.z - b.d.z);
    const put = [];
    for (const it of l) {
      let row = 0; while (put.some(q => q.row === row && Math.abs(q.d.off - it.d.off) < S * 0.72)) row++;
      it.row = row; put.push(it);
      const k = S * (0.5 + row * 0.86);
      Object.assign(it, { x: it.p.x + it.p.n.x * k, y: it.p.y + it.p.n.y * k, w: S, h: S });
    }
  }
  const rank = t => (t.over ? 1 : t.under ? -1 : 0); return out.sort((a, b) => rank(a.t) - rank(b.t)); // Teppich unten, Hängeschrank oben
}

function freeLabel(r, items, segs, hw, hh) {
  const c0 = labelPoint(r.pts), b = bbox(r.pts); let best = c0, bs = -1e9;
  const cs = [c0]; for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) cs.push({ x: b.x0 + (b.w * i) / 10, y: b.y0 + (b.h * j) / 10 });
  for (const c of cs) {
    const pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh], [0, -hh], [0, hh], [-hw, 0], [hw, 0], [0, 0]].map(([x, y]) => ({ x: c.x + x, y: c.y + y }));
    let v = -Math.hypot(c.x - c0.x, c.y - c0.y) / Math.max(b.w, b.h) * 1.5; v -= pts.filter(p => !inside(p, r.pts)).length * 3;
    for (const it of items) { const rad = Math.min(it.w, it.h) / 2, dx = Math.max(Math.abs(it.x - c.x) - hw, 0), dy = Math.max(Math.abs(it.y - c.y) - hh, 0); if (!it.t.under && Math.hypot(dx, dy) < rad) v -= 4; }
    for (const [p, q] of segs) if (pts.some((a, i) => i < 4 && cross(a, pts[(i + 1) % 4], p, q)) || pts.some(a => segDist(a, p, q) < 3)) v -= 1.2;
    if (v > bs) { bs = v; best = c; }
  }
  return best;
}
const side = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
const cross = (a, b, c, d) => side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);

/** Fragezeichen am Bauteil: Leitungsverlauf unbekannt. */
const question = (x, y, r, turn = 0) => `<g transform="translate(${x} ${y}) rotate(${turn})"><circle r="${r}" fill="#17424D" stroke="#fff" stroke-width="1"/><text font-size="${r * 1.6}" fill="#fff">?</text></g>`;
/** Wandstück: in den Ansichten Bestand und Umbau eine Lücke, sonst gelb (kommt weg) oder rot (neu) im Mauerwerk. */
function wandPiece(q, D, mark, on, floor) {
  const w = q.w, rect = (x, fill, more = '') => `<rect x="${-w / 2}" y="${-D - x}" width="${w}" height="${D + 2 * x}" fill="${fill}" ${more}/>`; if (!mark) return rect(.8, floor, 'stroke="none"') + (on ? rect(0, '#E2661F', 'opacity=".35"') : '');
  const c = BAU[q.bau ?? 'neu'].color; let h = rect(0, q.bau ? '#FBE38A' : c, `stroke="${on ? '#E2661F' : c}" stroke-width="${on ? 4 : 1.4}"`);
  if (q.bau) { let d = ''; for (let x = -w / 2; x < w / 2; x += Math.max(12, D)) { const b = Math.min(x + D, w / 2); d += `M${x} 0L${b} ${-(b - x)}`; } h += `<path d="${d}" stroke="${c}" stroke-width="1.2" fill="none"/>`; } return h;
}
export function drawFloor(f, { s = 1, layers = {}, sel = null, dims = false, print = false, masse = false, pick = null, mm = 0, glow = null, to = null, wells = [] } = {}) { // wells: Treppenlöcher im Boden, von der Etage darunter
  // mm: so viele cm sind 1 mm auf dem Blatt, damit Symbole und Schrift im Druck lesbar bleiben
  const S = Math.max(4 * mm, clamp(30 / s, 26, print ? 26 : 60)), px = 1 / s, o = [];
  const rooms = f.rooms, mark = f.phase === 'alles', dark = unknown(f); // mark: Bestand grau, was wegkommt gelb, neue Türen, Fenster und Wände rot
  if (visible(layers, 'garten')) o.push(Ga.flaechenSvg(f, { sel, s, glow, mm, farben: mark && (d => BAU[d.bau ?? 'neu'].color) }));
  o.push(`<path class="w" d="${wallArea(rooms, OUTER).flatMap(a => [a.outer, ...a.holes]).map(r => P(r) + 'Z').join('')}" fill="${INK}" fill-rule="evenodd" stroke="none"/>`);
  for (const r of rooms) o.push(`<path d="${P(r.pts)}Z" fill="${TINT[r.floor] || '#F4F4F0'}"${sel === r.id ? ` stroke="#E2661F" stroke-width="${3 * px}"` : ''}/>`);
  // Öffnungen
  for (const q of [...f.openings].sort((a, b) => isWand(b) - isWand(a))) {
    const r = byId(rooms, q.room); if (!r || (isWand(q) && !f.phase)) continue;
    const e = edge(r.pts, q.edge), c = onEdge(e, q.off), nb = neighbor(f, q), D = nb ? nb.gap : outerDepth(rooms, e, q.off, OUTER);
    const deg = (Math.atan2(e.d.y, e.d.x) * 180) / Math.PI, w = q.w, T = OPEN[q.type], on = sel === q.id, col = on ? '#E2661F' : mark && q.bau !== 'alt' ? BAU[q.bau ?? 'neu'].color : INK;
    if (isWand(q)) { o.push(`<g class="op" transform="translate(${c.x} ${c.y}) rotate(${deg})">${wandPiece(q, D, mark, on, TINT[r.floor] || '#F4F4F0')}</g>`); continue; }
    let g = `<rect x="${-w / 2}" y="${-D - 0.6}" width="${w}" height="${D + 1.2}" fill="${PAPER}" stroke="none"/>`;
    // Türblatt mit Schwenkbogen; Balkontüren öffnen nach innen
    const y0 = q.side && T.kind === 'door' ? -D : 0, k = y0 ? -1 : 1;
    const leaf = (hx, dir, L) => `<path d="M${hx} ${y0}V${y0 + k * L}" stroke-width="2.4"/><path d="M${hx} ${y0 + k * L}A${L} ${L} 0 0 ${(dir > 0) === (k > 0) ? 0 : 1} ${hx + dir * L} ${y0}" stroke-width="1" opacity=".65"/>`;
    const swing = () => (q.hinge ? leaf(w / 2, -1, w) : leaf(-w / 2, 1, w));
    if (T.kind === 'window') g += `<rect x="${-w / 2}" y="${-D}" width="${w}" height="${D}" fill="${on ? '#FCE6D8' : '#D6E9F2'}"/><path d="M${-w / 2} ${-D / 2}H${w / 2}${q.type === 'fenster2' || q.type === 'terrasse' ? `M0 ${-D}V0` : ''}"/>${q.type === 'balkon' ? swing() : ''}`;
    else if (q.type === 'schiebe') g += `<path d="M${-w / 2} ${-D / 2}H${w / 2}" stroke-dasharray="4 3"/><rect x="${q.hinge ? -w / 2 : 0}" y="${2}" width="${w / 2}" height="5" fill="${PAPER}"/>`;
    else if (q.type === 'durchgang') g += `<path d="M${-w / 2} 0H${w / 2}M${-w / 2} ${-D}H${w / 2}" stroke-dasharray="5 4"/>`;
    else g += q.type === 'tuer2' ? leaf(-w / 2, 1, w / 2) + leaf(w / 2, -1, w / 2) : swing();
    if (mark && q.bau === 'weg') g += `<path d="M${-w / 2} ${-D}L${w / 2} 0M${-w / 2} 0L${w / 2} ${-D}" stroke-width="2"/>`;
    if (on) g += `<rect x="${-w / 2}" y="${-D}" width="${w}" height="${D}" fill="#E2661F" opacity=".35" stroke="none"/>`;
    o.push(`<g class="op" transform="translate(${c.x} ${c.y}) rotate(${deg})" fill="none" stroke="${col}" stroke-width="1.4">${g}</g>`);
  }
  for (const w of wells) { const b = bbox(w), c = labelPoint(w), deg = b.h > b.w * 1.5 ? -90 : 0; o.push(`<g fill="none" stroke="#4A5568" stroke-width="1.3" class="op"><path d="${P(w)}Z" fill="#fff" fill-opacity=".7" stroke-dasharray="7 4"/><text x="${c.x}" y="${c.y}" font-size="${clamp(12 / s, 9, 20)}" fill="#4A5568" transform="rotate(${deg} ${c.x} ${c.y})">Treppe von unten</text></g>`); }
  if (visible(layers, 'lines') && layers.schlitze !== false) o.push(slitPlan(slits({ ...f, lines: f.lines.filter(l => visible(layers, LINES[l.type].cat)) })));
  const items = layout(f, S, layers);
  // Raumnamen dorthin, wo möglichst nichts anderes gezeichnet ist
  const segs = visible(layers, 'lines') ? f.lines.filter(l => visible(layers, LINES[l.type].cat)).flatMap(l => { const q = linePts(f, l); return q.slice(1).map((p, i) => [q[i], p]); }) : [];
  const swings = f.openings.filter(q => /^(tuer|haus)/.test(q.type) && !q.side && byId(rooms, q.room)).map(q => { const p = onEdge(edge(byId(rooms, q.room).pts, q.edge), q.off, q.w * .4); return { ...p, w: q.w * .8, h: q.w * .8, t: {} }; });
  const tags = mm ? items.filter(i => circuitOf(i.d)).map(i => ({ x: i.x + i.p.n.x * S * .75, y: i.y + i.p.n.y * S * .75, w: 5 * mm, h: 3 * mm, t: {} })) : [];
  for (const r of rooms) {
    const b = bbox(r.pts), fs = Math.max(2.4 * mm, clamp(14 / s, 9, Math.min(34, Math.max(12, b.w / 6)))), hw = r.name.length * fs * 0.25 + 4, c = freeLabel(r, [...items, ...swings, ...tags], segs, hw, fs * 1.15);
    if (r.name) o.push(`<text x="${c.x}" y="${c.y - fs * 0.55}" font-size="${fs}" font-weight="600" fill="${INK}">${esc(r.name)}</text><text x="${c.x}" y="${c.y + fs * 0.55}" font-size="${fs * 0.82}" fill="#5B6B73">${fmt(area(r.pts) / 1e4, 1)} m²</text>`);
  }
  const draw = it => {
    const { d, t } = it, neu = mark && !d.bau && !t.riser, col = mark && (d.bau || !t.riser) ? BAU[d.bau ?? 'neu'].color : CATS[t.cat].color, on = sel === d.id, k = S * .42;
    const tag = (glow?.has(d.id) ? '' : mark && d.bau === 'weg' ? `<path d="M${-k} ${-k}L${k} ${k}M${-k} ${k}L${k} ${-k}" stroke="${BAU.weg.color}" stroke-width="2.4"/>` : '') + (dark.has(d.id) ? question(k * .95, k * .75, S * .2, -it.deg) : '');
    const S2 = t.satz ? { ...t, sym: planSym(d) } : t, fill = on ? '#FDE9DC' : planFarbe(d);
    const sc = t.real ? [it.w / 100, it.h / 100] : [S / 100, S / 100];
    const stair = t.id === 'treppe' && stairSvg(d, { deg: it.deg, fill: on ? '#FDE9DC' : '#fff', fs: clamp(12 / s, 11, 20) });
    const bg = t.real ? (t.id === 'fbh' || t.moebel || stair ? '' : `<rect x="${-it.w / 2}" y="${-it.h / 2}" width="${it.w}" height="${it.h}" fill="${on ? '#FDE9DC' : '#fff'}" opacity=".88" stroke="none"/>`)
      : on ? `<circle r="${S * 0.62}" fill="#FDD9C2" stroke="#E2661F" stroke-width="2"/>` : `<circle r="${S * 0.42}" fill="${PAPER}" opacity=".75" stroke="none"/>${neu ? `<circle r="${S * .52}" fill="${BAU.neu.color}" opacity=".18" stroke="none"/>` : ''}`;
    if (glow) { const lit = glow.has(d.id), c = lit ? GLOW : col, R = S * (t.light ? 1 : .7); return `<g class="sy" transform="translate(${it.x} ${it.y}) rotate(${it.deg})" stroke="${c}" color="${c}" stroke-width="${lit ? 2.4 : 1.5}"${lit ? '' : ' opacity=".25"'}>${lit && !t.real ? `<circle r="${R}" fill="${t.light ? '#FFD23F' : GLOW}" opacity="${t.light ? .55 : .2}" stroke="none"/><circle r="${S * .46}" fill="#fff" opacity=".85" stroke="none"/>` : bg}${stair || sym(S2, it.deg, sc, fill)}${tag}</g>`; }
    return `<g class="sy" transform="translate(${it.x} ${it.y}) rotate(${it.deg})" stroke="${on ? '#C24A0E' : col}" color="${on ? '#C24A0E' : col}" stroke-width="${t.real ? 1.2 : 1.5}">${bg}${stair || sym(S2, it.deg, sc, fill)}${tag}</g>`;
  };
  o.push(...items.filter(i => i.t.real).map(draw));
  const art = [[], [], []]; // Kanäle und Rohre unter alle Kabel
  if (visible(layers, 'lines')) for (const l of glow ? [...f.lines].sort((a, b) => glow.has(a.id) - glow.has(b.id)) : f.lines) {
    const t = LINES[l.type]; if (!visible(layers, t.cat)) continue;
    const d = P(linePts(f, l));
    if (glow) { const lit = glow.has(l.id); if (lit) o.push(`<path class="ln" d="${d}" fill="none" stroke="${GLOW}" stroke-width="12" opacity=".22" stroke-linejoin="round" stroke-linecap="round"/>`); o.push(`<path class="ln" d="${d}" fill="none" stroke="${lit ? GLOW : t.color}" stroke-width="${lit ? 3.4 : 2}" stroke-linejoin="round"${lit ? '' : ' opacity=".18"'}/>`); continue; }
    if (sel === l.id) o.push(`<path class="ln" d="${d}" fill="none" stroke="#FFC9A6" stroke-width="10" stroke-linejoin="round" stroke-linecap="round"/>`);
    const wet = t.cat === 'wasser' || t.cat === 'heizung', c = mark && (l.bau || !wet) ? BAU[l.bau ?? 'neu'].color : t.color; // kalt, warm und Heizung bleiben unterscheidbar
    if (mark && !l.bau) art[0].push(`<path class="ln" d="${d}" fill="none" stroke="${BAU.neu.color}" stroke-width="11" opacity=".18" stroke-linejoin="round" stroke-linecap="round"/>`); if (mark && l.bau === 'weg') { art[2].push(`<path class="ln" d="${d}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" stroke-dasharray="3 5"/>`); continue; }
    lineArt(d, l, { c, w: t.r > 1 ? 3 : 2, dash: t.dash, attr: 'class="ln"' }).forEach((h, i) => art[i].push(h));
  }
  o.push(...art.flat());
  o.push(...items.filter(i => !i.t.real).map(draw));
  if (print) for (const it of items) if (circuitOf(it.d)) o.push(`<text x="${it.x + it.p.n.x * S * .75}" y="${it.y + it.p.n.y * S * .75}" font-size="${Math.max(9, 1.9 * mm)}" font-weight="600" fill="${INK}">${esc(circuitOf(it.d))}</text>`);
  // Deckendurchbrüche: wohin sie führen
  if (to) for (const it of items) if (it.t.riser) { const fs = Math.max(2 * mm, 11.5 * (print ? 1 : px)); o.push(`<text x="${it.x}" y="${it.y + (S * .5 + fs * .7) * (it.d.z > 0 ? -1 : 1)}" font-size="${fs}" font-weight="600" fill="${CATS[it.t.cat].color}" stroke-width="${fs * .28}" paint-order="stroke" style="stroke:#fff">${esc(to.get(it.d.id) ?? '?')}</text>`); }
  // Maße
  for (const r of rooms) if (dims || sel === r.id) r.pts.forEach((_, i) => {
    const e = edge(r.pts, i); if (e.len < 20) return;
    const chip = sel === r.id && !print, c = onEdge(e, e.len / 2, chip ? 0 : 11 * Math.max(px, 0.9));
    const w = 46 * px, h = 24 * px, t = m2(e.len);
    let deg = (Math.atan2(e.d.y, e.d.x) * 180) / Math.PI; if (deg > 90.1 || deg <= -90) deg += 180;
    o.push(chip ? `<g transform="translate(${c.x} ${c.y})"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="#E2661F"/><text font-size="${14 * px}" font-weight="600" fill="#fff">${t}</text></g>`
      : `<text x="${c.x}" y="${c.y}" transform="rotate(${deg} ${c.x} ${c.y})" font-size="${print ? 11 : 11 * Math.max(px, 0.9)}" fill="#41545E">${t}</text>`);
  });
  if (masse) o.push(allDims(f, items.filter(i => i.d.id !== sel), s, print ? { near: 0 } : {})); if (pick) o.push(pickedDims(f, pick, items, s));
  return o.join('');
}

export function floorSvg(f, { w = 1000, h, layers = {}, dims = false, masse = false, print = true, pad = 45, bg = '#fff', to = null } = {}) {
  const pts = Ga.alles(f, layers.garten !== false); if (!pts.length) return '';
  const b = bbox(pts), W = b.w + pad * 2, H = b.h + pad * 2;
  const s = h ? Math.min(w / W, h / H) : w / W; h ??= H * s;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><style>${CSS}</style><rect width="100%" height="100%" fill="${bg}"/><g transform="translate(${w / 2 - (b.x0 + b.w / 2) * s} ${h / 2 - (b.y0 + b.h / 2) * s}) scale(${s})">${drawFloor(f, { s, layers, dims, masse, print, to })}</g></svg>`;
}

export class Plan {
  constructor(host, app) {
    this.host = host; this.app = app; this.v = { x: 0, y: 0, s: 1 }; this.ptr = new Map();
    host.innerHTML = `<svg id="plan"><style>${CSS}</style><defs><pattern id="gr" patternUnits="userSpaceOnUse"><path fill="none" stroke="#DCE5E3" stroke-width="1"/></pattern><pattern id="gR" patternUnits="userSpaceOnUse"><path fill="none" stroke="#C6D3D1" stroke-width="1"/></pattern></defs><rect id="g1" width="100%" height="100%" fill="url(#gr)"/><rect id="g2" width="100%" height="100%" fill="url(#gR)"/><g id="world"></g></svg>`;
    this.svg = host.firstChild; this.world = this.svg.querySelector('#world');
    const on = (t, fn) => host.addEventListener(t, fn, { passive: false });
    on('pointerdown', e => this.down(e)); on('pointermove', e => this.move(e));
    on('pointerup', e => this.up(e)); on('pointercancel', e => this.up(e, true));
    on('wheel', e => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY); });
  }
  toWorld(x, y) { return { x: (x - this.v.x) / this.v.s, y: (y - this.v.y) / this.v.s }; }
  zoom(k, cx, cy) {
    const s = clamp(this.v.s * k, 0.12, 8), f = s / this.v.s; this.fitted = false; this.back = null;
    this.v = { s, x: cx - (cx - this.v.x) * f, y: cy - (cy - this.v.y) * f }; this.render();
  }
  /** Neue Fenstergröße (Fold auf- oder zugeklappt, gedreht): Gesamtansicht neu einpassen, sonst die Bildmitte halten. Panels ändern den Maßstab nie. */
  resized() {
    const W = this.host.clientWidth, H = this.host.clientHeight; if (!W || !H) return;
    const o = this.size, win = innerWidth !== this.win, kb = this.typing(), was = this.kb; this.kb = kb; this.size = [W, H]; this.win = innerWidth; if (!o) return this.render();
    if (this.fitted && (win || (was && !kb && this.small))) return this.fit(this.nurHaus);
    if (kb && !was) this.back = { ...this.v }; else if (!kb && was && this.back) { this.v = this.back; this.back = null; } // Tastatur wieder zu: Ausschnitt wie vor dem Tippen
    if (win) { this.v.x += (W - o[0]) / 2; this.v.y += (H - o[1]) / 2; } this.reveal(); this.render();
  }
  /** Ist die Bildschirmtastatur offen? Dann fehlt bei gleicher Breite Höhe. */
  typing() { if (innerWidth !== this.win || !(innerHeight <= this.full)) this.full = innerHeight; return innerHeight < this.full - 100; }
  /** Schiebt den Plan gerade so weit, dass das ausgewählte Teil neben oder über dem Eigenschaftenfeld sichtbar bleibt. */
  reveal() {
    const { app, v } = this, f = app.floor, k = app.sel?.kind, o = k && byId(f[k], app.sel.id); if (!o) return; const [W, H] = this.size;
    const p = k === 'rooms' ? centroid(o.pts) : k === 'lines' ? linePts(f, o)[0] : k === 'openings' ? onEdge(edge(byId(f.rooms, o.room).pts, o.edge), o.off, 40 / v.s) : o.edge != null ? onEdge(edge(byId(f.rooms, o.room).pts, o.edge), o.off, 45 / v.s) : devPos(f, o); // mit den Maßlinien davor
    const x = v.x + p.x * v.s, y = v.y + p.y * v.s; v.x += clamp(x, 48, Math.max(48, W - 48)) - x; v.y += clamp(y, 84, Math.max(84, H - 72)) - y;
  }
  /** Ganze Ansicht einpassen. haus: ohne Garten, damit die Räume groß bleiben. */
  fit(haus = false) {
    const f = this.app.floor, W = this.host.clientWidth, H = this.host.clientHeight; if (!W) return;
    const ga = !haus && this.app.layers.garten !== false && Ga.umfeld(f).length > 0, all = Ga.alles(f, ga), b = all.length ? bbox(all) : { x0: 0, y0: 0, w: 600, h: 600 };
    const s = clamp(Math.min((W - 40 - (ga ? 60 : 0)) / (b.w + 60), (H - 84 - (ga ? 40 : 0)) / (b.h + 60)), 0.12, 3);
    this.v = { s, x: W / 2 - (b.x0 + b.w / 2) * s, y: H / 2 + 26 - (b.y0 + b.h / 2) * s }; this.fitted = true; this.nurHaus = haus; this.small = this.typing(); this.back = null; this.size = [W, H]; this.win = innerWidth; this.render();
  }
  /** Der Knopf „Einpassen“: erst alles, beim nächsten Tippen nur das Haus. */
  fitNext() { this.fit(!!this.fitted && !this.nurHaus && this.app.floor.rooms.length > 0 && Ga.umfeld(this.app.floor).length > 0); }
  render() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); }); }
  draw() {
    const { app, v } = this, f = app.vis; if (!f) return;
    for (const [id, st] of [['gr', 50], ['gR', 100]]) {
      const p = this.svg.querySelector('#' + id), g = st * v.s;
      for (const [k, x] of [['width', g], ['height', g], ['x', v.x], ['y', v.y]]) p.setAttribute(k, x);
      p.firstChild.setAttribute('d', `M0 0H${g}M0 0V${g}`);
    }
    this.svg.querySelector('#g1').style.display = v.s > 0.3 ? '' : 'none';
    this.world.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.s})`);
    let h = drawFloor(f, { s: v.s, layers: app.layers, sel: app.sel?.id, dims: app.layers.dims === true, masse: app.layers.masse === true, pick: app.tool || app.glow ? null : app.sel, glow: app.glow, to: riserNames(app.project), wells: app.layers.geraet !== false && app.fi > 0 ? wells(viewOf(app.project, app.project.floors[app.fi - 1], app.stand === 'alt' ? 'alt' : 'neu')) : [] });
    const px = 1 / v.s, r = app.sel?.kind === 'rooms' && byId(f.rooms, app.sel.id);
    if (r && app.may(app.sel)) h += r.pts.map(p => `<circle cx="${p.x}" cy="${p.y}" r="${9 * px}" fill="#fff" stroke="#E2661F" stroke-width="${3 * px}"/>`).join('');
    const ga = app.sel?.kind === 'devices' && !app.tool && app.may(app.sel) && byId(f.devices, app.sel.id); if (ga && visible(app.layers, 'garten')) h += Ga.griffeSvg(ga, v.s);
    const l = app.sel?.kind === 'lines' && byId(f.lines, app.sel.id);
    if (l && !app.look) h += linePts(f, l).map(p => `<circle cx="${p.x}" cy="${p.y}" r="${8 * px}" fill="${p.dev ? LINES[l.type].color : '#fff'}" stroke="${LINES[l.type].color}" stroke-width="${3 * px}"/>`).join('');
    for (const { c, n } of this.photoSpots()) h += `<g transform="translate(${c.x} ${c.y}) scale(${px})"><circle r="12" fill="#17424D" stroke="#fff" stroke-width="2"/><path d="M-6-3h2.5l1.5-2h4l1.5 2H6v7.5H-6z" fill="none" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/><circle cy=".6" r="2" fill="none" stroke="#fff" stroke-width="1.5"/>${n > 1 ? `<circle cx="10" cy="-10" r="7.5" fill="#E2661F"/><text x="10" y="-10" font-size="10.5" font-weight="600" fill="#fff">${n > 99 ? '99' : n}</text>` : ''}</g>`;
    const t = app.tool;
    if (t?.pts?.length) {
      const c = t.mode === 'line' ? LINES[t.type].color : '#E2661F';
      const q = t.mode === 'line' ? linePts(f, t) : t.pts;
      h += `<path class="ln" d="${P(q)}" fill="none" stroke="${c}" stroke-width="4" stroke-linejoin="round"/>` + q.map((p, i) => `<circle cx="${p.x}" cy="${p.y}" r="${(i ? 6 : 10) * px}" fill="${i ? c : '#fff'}" stroke="${c}" stroke-width="${3 * px}"/>`).join('');
      if (t.mode === 'room') for (let i = 1; i < q.length; i++) { const x = (q[i].x + q[i - 1].x) / 2, y = (q[i].y + q[i - 1].y) / 2; h += `<text x="${x}" y="${y - 12 * px}" font-size="${14 * px}" font-weight="600" fill="#B84A10">${m2(dist(q[i], q[i - 1]))}</text>`; }
    }
    this.world.innerHTML = h;
  }
  /** Kamerazeichen an Wänden mit Fotos, im Mauerwerk bei einem Viertel der Wand, damit Maße und Fenster frei bleiben. */
  photoSpots() {
    const { app } = this, f = app.floor; if (app.tool || app.layers.fotos === false || !f.photos?.length) return [];
    return f.rooms.flatMap(r => r.pts.map((_, i) => ({ r, i, n: wallPhotos(f, r.id, i).length })).filter(w => w.n).map(w => { const e = edge(r.pts, w.i); return { ...w, c: onEdge(e, e.len / 4, -OUTER / 2) }; }));
  }
  hit(p) {
    const { app, v } = this, f = app.vis, tol = 14 / v.s, S = clamp(30 / v.s, 26, 60);
    const items = layout(f, S, app.layers);
    let best = null;
    for (const it of items) if (!it.t.real) { const d = dist(p, it); if (d < Math.max(S * 0.55, tol) && (!best || d < best.d)) best = { d, kind: 'devices', id: it.d.id }; }
    if (best) return best;
    if (visible(app.layers, 'lines')) for (const l of f.lines) if (visible(app.layers, LINES[l.type].cat)) {
      const q = linePts(f, l); for (let i = 1; i < q.length; i++) { const d = segDist(p, q[i - 1], q[i]); if (d < tol * 0.7 && (!best || d < best.d)) best = { d, kind: 'lines', id: l.id }; }
    }
    if (best) return best;
    for (const o of f.openings) {
      const r = byId(f.rooms, o.room), e = edge(r.pts, o.edge), q = project(p, e);
      if (Math.abs(q.off - o.off) < o.w / 2 && q.dn < tol && q.dn > -OUTER - tol * 0.5) return { kind: 'openings', id: o.id };
    }
    for (const it of [...items].reverse()) if (it.t.real) {
      const a = (-it.deg * Math.PI) / 180, dx = p.x - it.x, dy = p.y - it.y;
      if (Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) < Math.max(it.w / 2, tol) && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) < Math.max(it.h / 2, tol) && (it.t.id !== 'treppe' || onStair(it.d, { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) }))) return { kind: 'devices', id: it.d.id };
    }
    const r = f.rooms.findLast(r => inside(p, r.pts)); if (r) return { kind: 'rooms', id: r.id };
    const ga = visible(app.layers, 'garten') && Ga.treffer(f, p, tol); return ga ? { kind: 'devices', id: ga.id } : null;
  }
  pos(e) { const b = this.host.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }
  down(e) {
    e.preventDefault(); document.activeElement?.blur?.();
    try { this.host.setPointerCapture(e.pointerId); } catch { /* synthetisch */ }
    const q = this.pos(e); this.ptr.set(e.pointerId, q);
    if (this.ptr.size > 1) { if (this.g?.drag) this.app.dragCancel(); this.g = { pinch: this.pinch() }; return; }
    const p = this.toWorld(q.x, q.y), { app } = this, tol = 18 / this.v.s, f = app.floor;
    this.g = { q0: q, q, p0: p, moved: false };
    if (app.tool || !app.sel || !app.may(app.sel)) return;
    const o = app.selected();
    if (app.sel.kind === 'rooms') {
      const i = o.pts.findIndex(a => dist(a, p) < tol); if (i >= 0) { this.g.drag = { corner: i }; return; }
      const m = o.pts.findIndex((_, i) => { const ed = edge(o.pts, i); return ed.len > 20 && dist(onEdge(ed, ed.len / 2), p) < tol * 1.1; });
      if (m >= 0) { this.g.dim = m; return; }
      if (inside(p, o.pts) && this.hit(p)?.id === o.id) this.g.drag = {};
    } else if (app.sel.kind === 'lines') { const i = linePts(f, o).findIndex(a => dist(a, p) < tol); if (i >= 0) this.g.drag = { point: i }; }
    else {
      const g = Ga.griffe(o), near = (a, k) => (a ?? []).findIndex(q => dist(q, p) < tol * k); let i; // Griffe von Flächen, Mauern, Zäunen und Hecken
      if (g && (i = near(g.enden, 1.1)) >= 0) this.g.drag = { ende: i }; else if (g && (i = near(g.ecken, 1)) >= 0) this.g.drag = { gecke: i }; else if (g && (i = near(g.mitten, .9)) >= 0 && g.mitten[i].len * this.v.s > 70) this.g.drag = { mitte: i };
      else if (this.hit(p)?.id === o.id && !Ga.istSockel(o)) this.g.drag = {};
    }
  }
  pinch() { const [a, b] = [...this.ptr.values()]; return { d: dist(a, b) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  move(e) {
    if (!this.ptr.has(e.pointerId) || !this.g) return;
    const q = this.pos(e); this.ptr.set(e.pointerId, q); const g = this.g;
    if (g.pinch) {
      if (this.ptr.size < 2) return;
      const n = this.pinch(); this.v.x += n.x - g.pinch.x; this.v.y += n.y - g.pinch.y; this.zoom(n.d / g.pinch.d, n.x, n.y); g.pinch = n; return;
    }
    if (!g.q0) return;
    if (!g.moved && dist(q, g.q0) < 8) return;
    if (!g.moved) { g.moved = true; if (g.drag) this.app.dragStart(); }
    if (g.drag) this.app.dragMove(g.drag, g.p0, this.toWorld(q.x, q.y), 14 / this.v.s);
    else { this.fitted = false; this.back = null; this.v.x += q.x - g.q.x; this.v.y += q.y - g.q.y; this.render(); }
    g.q = q;
  }
  up(e, cancel) {
    if (!this.ptr.delete(e.pointerId)) return; const g = this.g;
    if (g?.pinch) { if (!this.ptr.size) this.g = null; return; }
    this.g = null; if (!g) return;
    if (g.moved) { if (g.drag) cancel ? this.app.dragCancel() : this.app.dragEnd(); return; }
    if (cancel) return;
    if (g.dim != null) return this.app.editEdge(g.dim);
    const ph = this.photoSpots().map(w => ({ ...w, d: dist(w.c, g.p0) })).sort((a, b) => a.d - b.d)[0]; if (ph?.d < 17 / this.v.s) return this.app.openPhotos(ph.r.id, ph.i);
    this.app.tap(g.p0, this.app.tool ? null : this.hit(g.p0));
  }
}

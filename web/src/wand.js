// Ansicht einer einzelnen Wand, von innen gesehen: links liegt die linke Ecke (off = 0), unten der fertige Fußboden.
// Reine Funktionen ohne Oberfläche, für Druckpläne und jede andere Wandansicht. Alle Maße in cm.
import { edge, project } from './geom.js';
import { DEV, OPEN, LINES, CATS, BAU } from './catalog.js';
import { wallHoles, halfGang, measure, devZ, linePath3 } from './model.js';
import { NORM, bands, workRoom } from './norm.js';
import { unknown } from './umbau.js';
import { slits, lineArt, SLIT } from './verlegeart.js'; import { GLOW } from './verbund.js';
import { isFlush } from './verteiler.js'; import { frontSvg } from './moebel.js';
import { esc, fmt } from './util.js';

/** Farben der Zeichnung; opts.colors überschreibt einzelne davon (dunkles Thema). */
export const COLORS = { ink: '#1E2F38', mut: '#5B6B73', wall: '#FCFCFA', win: '#E6F1F6', door: '#F3EFE8', dev: '#FFFFFF', zone: '#F2B705', sel: '#E2661F', num: '#FFFFFF' };
const NEAR = 20, SCALES = [10, 20, 25, 30, 40, 50, 75, 100, 150, 200];
/** Maß in cm, mit Nachkommastelle nur wenn nötig. */
export const cm = v => fmt(v, Math.abs(v - Math.round(v)) < .05 ? 0 : 1);
/** Buchstabe der Wand, im Uhrzeigersinn: A, B … Z, AA. */
export const wallName = i => (i >= 26 ? wallName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

/** Alles, was an Wand i eines Raums sitzt. items sind von links nach rechts nummeriert. */
export function wallData(f, room, i, { layers = {}, holes = wallHoles(f), glow = null } = {}) {
  const e = edge(room.pts, i), on = c => layers[c] !== false, dark = unknown(f), mark = f.phase === 'alles';
  const items = f.devices.filter(d => d.room === room.id && d.edge != null && d.edge % room.pts.length === i && on(DEV[d.type].cat)).map(d => {
    const t = DEV[d.type], w = d.w ?? t.w, h = d.h ?? t.h, mid = devZ(f, d), half = halfGang(d.type);
    // Mehrfachdosen: Mitte der ersten und der letzten Dose, sonst die Mitte des Bauteils
    return { d, t, w, h, x: d.off, x0: d.off - w / 2, x1: d.off + w / 2, z0: mid - h / 2, z1: mid + h / 2, z: t.real ? d.z : mid, at: half ? [d.off - half, d.off + half] : [d.off], m: measure(f, d, holes), dark: dark.has(d.id), bau: mark ? d.bau : undefined, lit: glow?.has(d.id) };
  }).sort((a, b) => a.at[0] - b.at[0] || a.z - b.z).map((q, n) => ({ ...q, no: n + 1 }));
  const lines = []; // Leitungsstücke, die in oder direkt vor dieser Wand verlaufen
  if (on('lines')) for (const l of f.lines) { const t = LINES[l.type]; if (!on(t.cat)) continue; let cur = null; const path = linePath3(f, l).map(p => ({ ...project(p, e), z: Math.min(p.z, room.height) }));
    path.forEach((p, k) => { const q = path[k - 1], ok = p => p.dn > -8 && p.dn < NEAR && p.off > -8 && p.off < e.len + 8; if (!q || !ok(p) || !ok(q)) return void (cur = null);
      if (Math.hypot(p.off - q.off, p.z - q.z) < 1) return; if (!cur) lines.push(cur = { l, t, bau: mark ? l.bau : undefined, lit: glow?.has(l.id), pts: [q] }); cur.pts.push(p); }); }
  const long = l => l.pts.some(p => Math.hypot(p.off - l.pts[0].off, p.z - l.pts[0].z) > 6); // Stummel von Leitungen der Nachbarwand weglassen
  return { room, i, e, len: e.len, H: room.height, items, work: workRoom(room, f.devices), holes: [...holes[`${room.id}:${i}`] ?? []].sort((a, b) => a.x0 - b.x0), lines: lines.filter(long), slits: on('lines') && layers.schlitze !== false ? slits({ ...f, lines: f.lines.filter(l => on(LINES[l.type].cat)) }, holes).filter(q => q.r.id === room.id && q.i === i) : [] };
}
const uniq = a => [...new Set(a.map(v => Math.round(v * 10) / 10))].sort((a, b) => a - b);
const inner = (a, L) => uniq(a.filter(v => v > .5 && v < L - .5));

/** Waagerechte Maßkette. Zahlen, die nicht zwischen die Striche passen, stehen gestaffelt darunter. Ergebnis: Zeichnung und Höhe nach unten. */
function chain(xs, y, u, color) {
  const fs = 2.3 * u, o = [`<path d="M${xs[0]} ${y}H${xs.at(-1)}"/>`], rows = []; let deep = 0;
  for (const x of xs) o.push(`<path d="M${x - .8 * u} ${y + .8 * u}L${x + .8 * u} ${y - .8 * u}"/>`);
  const txt = []; for (let k = 1; k < xs.length; k++) {
    const t = cm(xs[k] - xs[k - 1]), w = (t.length * .52 + .4) * fs, c = (xs[k] + xs[k - 1]) / 2; let ty = y - 1.5 * u;
    if (w > xs[k] - xs[k - 1]) { let r = 0; while (rows[r]?.some(q => Math.abs(q.c - c) < (q.w + w) / 2)) r++; (rows[r] ??= []).push({ c, w }); deep = Math.max(deep, r + 1); ty = y + (2.3 + r * 2.5) * u; if (r) o.push(`<path d="M${c} ${y}V${ty - 1.2 * u}" stroke-dasharray="${.5 * u} ${.5 * u}" opacity=".6"/>`); }
    txt.push(`<text x="${c}" y="${ty}" font-size="${fs}">${t}</text>`);
  }
  return { svg: `<g fill="none" stroke="${color}" stroke-width="${.15 * u}">${o.join('')}</g><g fill="${color}">${txt.join('')}</g>`, h: (deep ? 1.2 + deep * 2.5 : .8) * u };
}
/** Höhenangaben am Rand, auseinandergerückt, damit sich keine überdecken. */
function levels(zs, H, x, dir, u, C) {
  const gap = 2.7 * u, p = zs.map(z => ({ z, y: H - z })).sort((a, b) => a.y - b.y); for (let n = 0; n < 60; n++) for (let k = 1; k < p.length; k++) { const s = gap - (p[k].y - p[k - 1].y); if (s > .01) { p[k].y += s / 2; p[k - 1].y -= s / 2; } }
  return p.map(q => `<path d="M${x} ${H - q.z}h${dir * 1.5 * u}L${x + dir * 3 * u} ${q.y}" fill="none" stroke="${C.mut}" stroke-width="${.15 * u}"/><text x="${x + dir * 3.5 * u}" y="${q.y}" font-size="${2.3 * u}" fill="${C.ink}" style="text-anchor:${dir < 0 ? 'end' : 'start'}">${cm(q.z)}</text>`).join('');
}
function opening(h, H, u, C) {
  const { o } = h, T = OPEN[o.type], x = h.x0, y = H - h.z1, w = h.x1 - h.x0, t = h.z1 - h.z0, win = T.kind === 'window', wand = T.kind === 'wall', g = [`<rect x="${x}" y="${y}" width="${w}" height="${t}" fill="${win ? C.win : C.door}" stroke-width="${.3 * u}"${o.type === 'durchgang' || wand ? ` stroke-dasharray="${1.5 * u} ${u}"` : ''}/>`];
  const two = o.type === 'fenster2' || o.type === 'terrasse' || o.type === 'tuer2', left = !!o.hinge === !!h.foreign; // vom Nachbarraum aus liegt das Band auf der anderen Seite
  const fr = Math.min(6, w / 8); if (win) g.push(`<rect x="${x + fr}" y="${y + fr}" width="${w - 2 * fr}" height="${t - 2 * fr}" stroke-width="${.15 * u}"/>`); if (two) g.push(`<path d="M${x + w / 2} ${y}v${t}" stroke-width="${.2 * u}"/>`);
  // gestrichelter Pfeil zeigt zum Band, wie in Bauzeichnungen
  const sash = (a, b) => g.push(`<path d="M${a} ${y}L${b} ${y + t / 2}L${a} ${y + t}" stroke-width="${.12 * u}" stroke-dasharray="${1.2 * u} ${.8 * u}" opacity=".6"/>`);
  if (two) { sash(x + w / 2, x); sash(x + w / 2, x + w); } else if (o.type !== 'durchgang' && o.type !== 'schiebe' && !wand) left ? sash(x + w, x) : sash(x, x + w);
  const L = wand ? [o.bau ? 'Wand kommt weg' : 'Hier ist noch keine Wand', `${cm(o.w)} breit`] : [T.name, `${cm(o.w)} × ${cm(o.h)}`, ...(h.z0 > 1 ? [`Brüstung ${cm(h.z0)}`] : [])], fs = Math.min(2.3 * u, ...L.map(s => w * .94 / (s.length * .52))), cy = y + Math.min(t / 2, fs * 3.2);
  return `<g fill="none" stroke="${C.ink}">${g.join('')}</g>` + L.map((s, k) => `<text x="${x + w / 2}" y="${cy + (k - (L.length - 1) / 2) * fs * 1.2}" font-size="${fs}" fill="${C.ink}"${k ? '' : ' font-weight="600"'} style="stroke:${win ? C.win : C.door};stroke-width:${fs * .35};paint-order:stroke">${s}</text>`).join('');
}
function device(q, H, u, C) {
  const { t } = q, c = q.lit ? GLOW : q.bau ? BAU[q.bau].color : CATS[t.cat].color, y = H - q.z1, n = Math.max(1, Math.round((q.w - 1) / 7)), g = [`<rect x="${q.x0}" y="${y}" width="${q.w}" height="${q.h}" rx="${Math.min(q.w, q.h) * (t.real ? .04 : .12)}" fill="${C.dev}" fill-opacity="${t.real ? .8 : 1}"/>`];
  if (t.satz) g.push(`<g stroke-width="${.14 * u}">${frontSvg(q.d, q.x0, y, c)}</g>`);
  if (!t.real) for (let k = 0; k < (halfGang(t.id) ? n : 1); k++) {
    const x = q.at[0] + k * 7, z = y + q.h / 2;
    if (/^steckdose/.test(t.id)) g.push(`<circle cx="${x}" cy="${z}" r="2.7"/><circle cx="${x - 1}" cy="${z}" r=".45" fill="${c}"/><circle cx="${x + 1}" cy="${z}" r=".45" fill="${c}"/>`);
    else if (/^cee/.test(t.id)) g.push(`<circle cx="${x}" cy="${z + 1}" r="${q.w * .4}"/>` + [0, 72, 144, 216, 288].map(a => `<circle cx="${x + Math.sin(a * Math.PI / 180) * q.w * .22}" cy="${z + 1 - Math.cos(a * Math.PI / 180) * q.w * .22}" r=".55" fill="${c}"/>`).join(''));
    else if (t.id === 'wallbox') g.push(`<path d="M${x + 2.5} ${z - 9}l-6 9.5h4.5l-3 8.5l7.5 -11h-4.5z" fill="${c}" fill-opacity=".35"/>`);
    else if (t.sw || t.id === 'jalousie') g.push(`<rect x="${x - 2.7}" y="${z - 2.7}" width="5.4" height="5.4"/>${t.n === 2 ? `<path d="M${x} ${z - 2.7}v5.4"/>` : ''}`);
    else if (t.cat === 'daten') g.push(`<rect x="${x - 2.2}" y="${z - 1.4}" width="4.4" height="2.8" fill="${c}" fill-opacity=".35"/>`);
    else if (t.cat === 'wasser') g.push(`<circle cx="${x}" cy="${z}" r="${Math.min(q.w, q.h) * .3}" fill="${t.tint ?? c}" fill-opacity=".5"/>`);
    else if (t.cat === 'licht') g.push(`<path d="M${x - 2.4} ${z - 2.4}l4.8 4.8m0 -4.8l-4.8 4.8"/>`);
    else g.push(`<circle cx="${x}" cy="${z}" r="1.1" fill="${c}"/>`);
  }
  if (isFlush(q.d)) g.push(`<rect x="${q.x0 + .6 * u}" y="${y + .6 * u}" width="${Math.max(1, q.w - 1.2 * u)}" height="${Math.max(1, q.h - 1.2 * u)}" stroke-dasharray="${.9 * u} ${.6 * u}"/>`); // Kasten in der Wand
  if (q.bau === 'weg') g.push(`<path d="M${q.x0} ${y}l${q.w} ${q.h}m0 ${-q.h}l${-q.w} ${q.h}" stroke-width="${.4 * u}"/>`);
  const r = 1.3 * u, ask = q.dark ? `<circle cx="${q.x1}" cy="${H - q.z0}" r="${r}" fill="#17424D"/><text x="${q.x1}" y="${H - q.z0}" font-size="${r * 1.6}" font-weight="600" fill="#fff">?</text>` : '';
  const fs = 2.1 * u, fit = t.real && !t.satz && t.name.length * .52 * fs < q.w * .94 && q.h > fs * 1.6;
  return `<g fill="none" stroke="${c}" stroke-width="${.22 * u}">${g.join('')}</g>${fit ? `<text x="${(q.x0 + q.x1) / 2}" y="${y + q.h / 2}" font-size="${fs}" fill="${c}">${t.name}</text>` : ''}${ask}`;
}
/** Nummern neben die Bauteile setzen, möglichst ohne etwas zu verdecken. */
function numbers(D, u, C) {
  const r = 1.75 * u, put = [], hit = (x, y, b, s = .1 * u) => x + r > b.x0 - s && x - r < b.x1 + s && y + r > D.H - b.z1 - s && y - r < D.H - b.z0 + s;
  return D.items.map(q => {
    const cx = (q.x0 + q.x1) / 2, t = D.H - q.z1, b = D.H - q.z0, m = (t + b) / 2, k = r + .5 * u, small = D.items.filter(p => !p.t.real); let best, bs = 1e9;
    const at = q.t.real ? [[q.x0 + k, t + k], [q.x1 - k, t + k], [q.x0 + k, b - k], [q.x1 - k, b - k]] : [];
    for (const g of [1, 2.1, 3.2]) at.push([cx, t - k * g], [cx, b + k * g], [q.x1 + k * g, m], [q.x0 - k * g, m], [q.x1 + k * g * .8, t - k * g * .8], [q.x0 - k * g * .8, t - k * g * .8]);
    at.forEach(([x, y], n) => { let s = n * .1; for (const p of put) { const d = Math.hypot(p.x - x, p.y - y); if (d < 2 * r) s += 20 * (2 - d / r); } for (const p of small) if (hit(x, y, p)) s += 12; if (x < r || x > D.len - r || y < r || y > D.H - r) s += 15; if (s < bs) { bs = s; best = { x, y }; } });
    put.push(best); const c = CATS[q.t.cat].color, far = Math.hypot(Math.max(q.x0 - best.x, best.x - q.x1, 0), Math.max(t - best.y, best.y - b, 0)) > r * 1.5;
    return `${far ? `<path d="M${best.x} ${best.y}L${cx} ${m}" stroke="${c}" stroke-width="${.15 * u}"/>` : ''}<circle cx="${best.x}" cy="${best.y}" r="${r}" fill="${c}"/><text x="${best.x}" y="${best.y}" font-size="${(q.no > 9 ? 2 : 2.3) * u}" font-weight="600" fill="${C.num}">${q.no}</text>`;
  }).join('');
}
/** Einzelnes Maß zwischen zwei Punkten, waagerecht oder senkrecht, mit Zahl auf hellem Grund. */
function dimension(x0, y0, x1, y1, u, C, out = 0, lift = 0) { // out: Zahl schräg über das Maß setzen, wenn sie nicht hineinpasst (-1 links, 1 rechts), lift: halbe Höhe des Bauteils
  const t = cm(Math.hypot(x1 - x0, y1 - y0)), fs = 2.5 * u, w = (t.length * .54 + .5) * fs, up = Math.abs(x1 - x0) < .1, k = .9 * u, tick = (x, y) => (up ? `M${x - k} ${y}h${2 * k}` : `M${x} ${y - k}v${2 * k}`), c = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }; if (out && Math.abs(x1 - x0) < w * 1.05) c.x = (out < 0 ? Math.min(x0, x1) : Math.max(x0, x1)) + out * (w / 2 - 2 * u), c.y -= lift + fs * .9;
  return t === '0' ? '' : `<path d="M${x0} ${y0}L${x1} ${y1}${tick(x0, y0)}${tick(x1, y1)}" fill="none" stroke="${C.sel}" stroke-width="${.3 * u}"/><rect x="${c.x - w / 2}" y="${c.y - fs * .62}" width="${w}" height="${fs * 1.24}" rx="${fs * .3}" fill="${C.sel}"/><text x="${c.x}" y="${c.y}" font-size="${fs}" font-weight="600" fill="#fff">${t}</text>`;
}
/** Maße des ausgewählten Bauteils oder der ausgewählten Öffnung. */
function selected(D, id, u, C) {
  const { H } = D, q = D.items.find(q => q.d.id === id), h = D.holes.find(h => h.o.id === id), box = b => `<rect x="${b.x0 - .6 * u}" y="${H - b.z1 - .6 * u}" width="${b.x1 - b.x0 + 1.2 * u}" height="${b.z1 - b.z0 + 1.2 * u}" rx="${.8 * u}" fill="none" stroke="${C.sel}" stroke-width="${.5 * u}"/>`;
  if (h) { const y = H - h.z0 - (h.z1 - h.z0) * .25; return box(h) + dimension(h.x0, y, h.x1, y, u, C) + dimension(h.x1 - (h.x1 - h.x0) / 5, H - h.z0, h.x1 - (h.x1 - h.x0) / 5, H - h.z1, u, C) + (h.z0 > 1 ? dimension((h.x0 + h.x1) / 2, H, (h.x0 + h.x1) / 2, H - h.z0, u, C) : '') + dimension(0, H - 3 * u, h.x0, H - 3 * u, u, C, -1) + dimension(h.x1, H - 3 * u, D.len, H - 3 * u, u, C, 1); }
  if (!q) return ''; const y = H - (q.z0 + q.z1) / 2, { left, right, a, b } = q.m;
  return box(q) + (left ? dimension(left.at, y, a, y, u, C, -1, q.h / 2) : '') + (right ? dimension(b, y, right.at, y, u, C, 1, q.h / 2) : '') + (q.z > .5 ? dimension((q.x0 + q.x1) / 2, H, (q.x0 + q.x1) / 2, H - q.z, u, C) : '');
}
function zoneArea(D, C) {
  const { len: L, H } = D, r = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`, [u0, u1] = NORM.unten, [o0, o1] = NORM.oben, [m0, m1] = NORM.mitte;
  return `<g fill="${C.zone}" opacity=".16">${r(0, H - u1, L, u1 - u0)}${r(0, o0, L, o1 - o0)}${D.work ? r(0, H - m1, L, m1 - m0) : ''}${bands(L, D.holes).map(z => r(z.a, 0, z.b - z.a, H)).join('')}</g>`;
}
/**
 * Zeichnung einer Wand aus wallData. Für Papier: scale (1:scale), w und h sind dann mm. Für den Bildschirm: s (Pixel je cm), w und h sind Pixel,
 * Schrift und Striche bleiben bei jedem s gleich groß, jedes Teil bekommt eine Tippfläche von mindestens 40 px.
 * sel: Kennung des ausgewählten Teils, zones: Installationszonen zeigen, chains: Maßketten, numbers: Nummern. pad: Abstand von der Zeichnung zur Wand in cm (links, oben).
 */
export function wallSvg(D, { scale = 25, s = 0, sel = null, zones = false, chains = true, numbers: nos = true, colors } = {}) {
  const C = { ...COLORS, ...colors }, u = s ? 5.2 / s : scale / 10, { len: L, H } = D, o = [], side = 13 * u, top = 3 * u; // u: so viele cm der Wand sind auf dem Blatt 1 mm
  const g = (id, b, body) => { const t = s ? 40 / s : 0, w = Math.max(t, b.x1 - b.x0), h = Math.max(t, b.z1 - b.z0); return `<g data-id="${esc(id)}">${t ? `<rect x="${(b.x0 + b.x1 - w) / 2}" y="${H - (b.z0 + b.z1 + h) / 2}" width="${w}" height="${h}" fill="transparent" stroke="none"/>` : ''}${body}</g>`; };
  o.push(`<rect width="${L}" height="${H}" fill="${C.wall}"/>`, zones ? zoneArea(D, C) : '');
  for (const h of D.holes) o.push(g(h.o.id, h, opening(h, H, u, C)));
  const real = D.items.filter(q => q.t.real), small = D.items.filter(q => !q.t.real), dim = D.items.filter(q => q.t.cat !== 'geraet' || !q.t.real), lev = uniq(dim.filter(q => q.z > .5).map(q => q.z));
  const lead = lev.map(z => `<path d="M0 ${H - z}H${Math.max(...dim.filter(q => Math.abs(q.z - z) < .06).map(q => q.at[0]))}"/>`).join('');
  o.push(...real.map(q => g(q.d.id, q, device(q, H, u, C))), chains ? `<g stroke="${C.mut}" stroke-width="${.1 * u}" stroke-dasharray="${.8 * u} ${.8 * u}" opacity=".7">${lead}</g>` : '');
  // Schlitze mindestens so breit zeichnen, dass sie neben der Leitung zu sehen sind, sonst maßstäblich
  if (D.slits.length) o.push(`<g fill="#F9CFC9" stroke="${SLIT}" stroke-width="${.18 * u}" stroke-dasharray="${.9 * u} ${.5 * u}" pointer-events="none">${[...D.slits].sort((a, b) => a.up - b.up).map(q => { const w = Math.max(q.w, 1.9 * u), m = (q.c0 + q.c1) / 2; return q.up ? `<rect x="${m - w / 2}" y="${H - q.b}" width="${w}" height="${q.b - q.a}"/>` : `<rect x="${q.a}" y="${H - m - w / 2}" width="${q.b - q.a}" height="${w}"/>`; }).join('')}</g>`);
  const art = [[], [], []]; for (const l of D.lines) lineArt(l.pts.map((p, k) => `${k ? 'L' : 'M'}${p.off.toFixed(1)} ${(H - p.z).toFixed(1)}`).join(''), l.bau === 'weg' ? { type: 'nym315' } : l.l, { c: l.lit ? GLOW : l.bau ? BAU[l.bau].color : l.t.color, w: (l.lit ? .8 : l.t.r > 1 ? .5 : .35) * u, k: .2 * u, dash: l.t.dash ? l.t.dash.split(' ').map(v => (v * .15 * u).toFixed(2)).join(' ') : '', attr: 'pointer-events="none"' }).forEach((h, n) => art[n].push(h));
  o.push(...art.flat());
  o.push(...small.map(q => g(q.d.id, q, device(q, H, u, C))), `<path d="M0 ${H}V0H${L}V${H}" fill="none" stroke="${C.ink}" stroke-width="${.35 * u}"/><path d="M${-2 * u} ${H}H${L + 2 * u}" stroke="${C.ink}" stroke-width="${.7 * u}"/>`);
  o.push(`<g pointer-events="none">${nos ? numbers(D, u, C) : ''}${sel ? selected(D, sel, u, C) : ''}</g>`);
  let y = H + 5 * u;
  if (chains) { // Höhen am Rand, darunter Maßketten von innen nach außen: Bauteile, Öffnungen, ganze Wand
    o.push(levels(lev, H, 0, -1, u, C), levels(uniq([...D.holes.flatMap(h => [h.z0, h.z1]).filter(z => z > .5 && z < H - .5), H]), H, L, 1, u, C));
    for (const xs of [inner(dim.flatMap(q => q.at), L), inner(D.holes.flatMap(h => [h.x0, h.x1]), L), null]) { if (xs && !xs.length) continue; const c = chain([0, ...xs ?? [], L], y, u, C.ink); o.push(c.svg); y += c.h + 4.2 * u; }
  }
  const W = L + 2 * side, Q = y - 3.5 * u + top, k = s || 1 / u, unit = s ? 'px' : 'mm';
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" class="wd" viewBox="${-side} ${-top} ${W} ${Q}" style="width:${(W * k).toFixed(2)}${unit};height:${(Q * k).toFixed(2)}${unit}">${o.join('')}</svg>`, w: W * k, h: Q * k, scale, pad: { x: side, y: top } };
}
/** Größter üblicher Maßstab, bei dem die Wand auf w × h mm passt. */
export function fitWall(D, w, h) { let r; for (const s of SCALES) { r = wallSvg(D, { scale: s }); if (r.w <= w && r.h <= h) break; } return r; }
/** Umriss des Raums mit hervorgehobener Wand: zeigt, wohin man schaut. */
export function wallKey(room, i, size = 15) {
  const xs = room.pts.map(p => p.x), ys = room.pts.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y, m = Math.max(w, h), e = edge(room.pts, i), b = m * .1;
  return `<svg class="key" viewBox="${x - b - (m - w) / 2} ${y - b - (m - h) / 2} ${m + 2 * b} ${m + 2 * b}" style="width:${size}mm;height:${size}mm"><path d="M${room.pts.map(p => `${p.x} ${p.y}`).join('L')}Z" fill="#F1F4F2" stroke="#9AA8AC" stroke-width="${m * .025}"/><path d="M${e.a.x} ${e.a.y}L${e.b.x} ${e.b.y}" stroke="#E2661F" stroke-width="${m * .09}"/></svg>`;
}
/** Abstände zu Tür und Fenster in Worten; Ecken stehen schon in den anderen Maßen. */
export const nearText = q => [[q.m?.left, 'rechts'], [q.m?.right, 'links']].filter(([r]) => r && r.by !== 'ecke').map(([r, s]) => `${cm(r.dist)} ${s} ${r.by === 'tuer' ? 'der Tür' : 'vom Fenster'}`).join(', ');

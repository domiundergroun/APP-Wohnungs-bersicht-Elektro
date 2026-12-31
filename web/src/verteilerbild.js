// Zeichnet einen Verteiler als SVG: Aufbau mit Beschriftungsstreifen oder Verdrahtung mit Klemmen und Leitungswegen.
import { ptype, partsOf, wiresOf, rowsOf, teOf, pins, railsOf, rating, poleName, ADER } from './verteiler.js';
import { esc } from './util.js';

const U = 40, H = 150, STRIP = 78, PAD = 14, LANE = 7, BAR = 54; // Breite je TE, Gerätehöhe, Streifen, Rand, Abstand der Adern, Klemmenleiste
const FILL = { schutz: '#FFFFFF', ein: '#F1F4F6', schalt: '#F4F1FA', sonst: '#F6F6F1' };
const TOG = { ls: '#17424D', fils: '#1B6B43', afdd: '#1B6B43', fi: '#1769B5', sls: '#17424D', haupt: '#B3263A', neozed: '#7E8890' };
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const T = (x, y, s, t, o = '') => `<text x="${x}" y="${y}" font-size="${s}" ${o}>${esc(t)}</text>`;

function device(p, x, y, on, mark) {
  const t = ptype(p), w = p.w * U, n = Math.max(1, Math.round(p.w)), cx = x + w / 2, r = rating(p), slim = p.w < 1.4, out = [];
  out.push(`<rect x="${x + 1}" y="${y}" width="${w - 2}" height="${H}" rx="4" fill="${mark ? '#FFF1E6' : FILL[t.cat]}" stroke="${on ? '#E2661F' : mark ? '#E2661F' : '#9FB0B2'}" stroke-width="${on ? 3.5 : 1.4}"/>`);
  if (p.type === 'blind') out.push(`<path d="M${x + 8} ${y + 30}V${y + H - 30}M${x + w - 8} ${y + 30}V${y + H - 30}" stroke="#C6D1D0" stroke-width="1.5"/>`);
  else {
    for (let i = 1; i < n && ['ls', 'sls', 'haupt'].includes(p.type); i++) out.push(`<path d="M${x + (w * i) / n} ${y + 24}V${y + H - 24}" stroke="#D6DEDD" stroke-width="1"/>`);
    if (p.brand) out.push(T(cx, y + 32, slim ? 8.5 : 11, cut(p.brand, slim ? 8 : 18), 'fill="#566870"'));
    if (r) { const long = slim && r.length > 4; out.push(T(cx, y + 53, long ? 10 : slim ? 15 : p.w < 2.5 && r.length > 8 ? 10.5 : 17, r, 'font-weight="600"')); }
    else out.push(p.w < 1 ? '' : T(cx, y + 53, slim ? 9 : 13, cut(t.short ?? (p.type === 'sonst' ? 'Gerät' : t.name), slim ? 8 : Math.round(p.w * 6)), 'font-weight="600"'));
    const c = TOG[p.type], tw = Math.min(26, w - 12);
    if (c) out.push(`<rect x="${cx - tw / 2 - (p.type === 'fi' ? w * .16 : 0)}" y="${y + 68}" width="${tw}" height="26" rx="3" fill="${c}"/><rect x="${cx - tw / 2 - (p.type === 'fi' ? w * .16 : 0)}" y="${y + 68}" width="${tw}" height="8" rx="3" fill="#fff" opacity=".35"/>`);
    if (['fi', 'fils', 'afdd'].includes(p.type)) { const q = p.type === 'fi' ? cx + w * .22 : p.w < 1.4 ? null : cx + 27; if (q) out.push(`<circle cx="${q}" cy="${y + 81}" r="8" fill="#F2B632"/>${T(q, y + 81, 9, 'T', 'font-weight="600"')}`); }
    if (p.type === 'uess') for (let i = 0; i < n; i++) out.push(`<rect x="${x + i * U + 13}" y="${y + 70}" width="14" height="9" fill="#3E9B3A"/>`);
    if (p.type === 'zaehler') out.push(`<rect x="${cx - w * .3}" y="${y + 66}" width="${w * .6}" height="22" fill="#DCE8D8" stroke="#9FB0B2"/>${T(cx, y + 77, 11, '0 0 0 0')}`);
    if (!slim && p.poles && p.type !== 'klemme') out.push(T(cx, y + 104, 9.5, p.w < 2.5 ? cut(poleName(p), 13) : poleName(p), 'fill="#566870"'));
  }
  if (p.name) out.push(T(cx, y + H - 28, p.name.length > 4 && slim ? 10 : 14, cut(p.name, Math.max(3, Math.round(p.w * 6))), 'font-weight="600" fill="#B84A10"'));
  if (mark) out.push(`<circle cx="${x + w - 9}" cy="${y + 9}" r="9" fill="#E2661F"/>${T(x + w - 9, y + 9.5, 13, '?', 'fill="#fff" font-weight="600"')}`);
  return out.join('');
}
function strip(p, x, y) {
  const w = p.w * U, s = p.text || ''; if (!s) return ''; const cx = x + w / 2;
  if (p.w >= 2.5) return T(cx, y + 16, 13, cut(s, Math.round(p.w * 6)));
  const max = 15, lines = []; let l = ''; for (const wd of s.split(/\s+/)) { if (l && (l + ' ' + wd).length > max) { lines.push(l); l = wd; } else l = l ? l + ' ' + wd : wd; } lines.push(l);
  const k = Math.min(lines.length, p.w < 1.4 ? 2 : 4), use = lines.slice(0, k); if (lines.length > k) use[k - 1] = cut(use[k - 1] + ' ' + lines[k], max);
  return use.map((t, i) => { const X = cx + (i - (k - 1) / 2) * 13; return `<text x="${X}" y="${y + 38}" font-size="${t.length > 11 ? 10.4 : 12}" transform="rotate(-90 ${X} ${y + 38})">${esc(cut(t, max))}</text>`; }).join('');
}

/** opt: wires (Verdrahtung), sel (Bauteil), wsel (Ader), from („teil:klemme“), marks (Set), tap (Einsetzfelder), w (Anzeigebreite) */
export function panelSvg(f, d, opt = {}) {
  const ps = partsOf(f, d.id), R = Math.max(rowsOf(d), ...ps.map(p => p.row + 1)), te = teOf(d), wide = Math.max(te, ...ps.map(p => p.x + p.w)), by = new Map(ps.map(p => [p.id, p])), ws = opt.wires ? wiresOf(f, d.id) : [], rails = railsOf(f, d.id);
  // Jede Ausgangsklemme bekommt je Kanal eine eigene Spur, damit nichts übereinander liegt
  const lanes = Array.from({ length: R + 1 }, () => new Map()), gut = new Map(), lane = (c, k) => { const m = lanes[c]; if (!m.has(k)) m.set(k, m.size); return m.get(k); };
  const spot = e => { if (e.p === '@') { const i = rails.indexOf(e.k); return i < 0 ? null : { bar: i, ch: 0 }; } const p = by.get(e.p), i = p && pins(p).find(q => q.k === e.k); return i ? { p, i, ch: i.side === 'o' ? p.row : p.row + 1 } : null; };
  const routes = []; for (const w of ws) { const a = spot(w.a), b = spot(w.b); if (!a || !b) continue; const k = `${w.a.p}:${w.a.k}`; const r = { w, a, b, la: lane(a.ch, k), lb: lane(b.ch, k) }; if (a.ch !== b.ch) { if (!gut.has(k)) gut.set(k, gut.size); r.g = gut.get(k); } routes.push(r); }
  const G = opt.wires ? 12 + gut.size * LANE : 0, X0 = PAD + G, W = X0 + wide * U + PAD, chH = i => (opt.wires ? 26 + lanes[i].size * LANE : 12), chY = [], rowY = [];
  let y = opt.wires ? BAR : 0; for (let i = 0; i <= R; i++) { chY[i] = y; y += chH(i); if (i < R) { rowY[i] = y; y += H + (opt.wires ? 0 : STRIP); } } const h = y + 4;
  const pin = s => (s.p ? { x: X0 + (s.p.x + s.i.fx * s.p.w) * U, y: rowY[s.p.row] + (s.i.side === 'o' ? 0 : H) } : { x: X0 + ((s.bar + .5) * wide * U) / rails.length, y: BAR - 12 }), LY = (c, l) => chY[c] + 14 + l * LANE;
  const o = []; o.push(`<rect x="2" y="2" width="${W - 4}" height="${h - 4}" rx="10" fill="#E9EFED" stroke="#B9C8C6" stroke-width="2"/>`);
  for (let i = 0; i < R; i++) {
    o.push(`<rect x="${X0}" y="${rowY[i] + H / 2 - 16}" width="${te * U}" height="32" fill="#C9D3D2"/><path d="M${X0} ${rowY[i] + H / 2 - 9}H${X0 + te * U}M${X0} ${rowY[i] + H / 2 + 9}H${X0 + te * U}" stroke="#A9B8B7"/>`);
    if (!opt.wires) o.push(`<rect x="${X0}" y="${rowY[i] + H + 2}" width="${te * U}" height="${STRIP - 6}" fill="#fff" stroke="#D3DDDB"/>`);
    if (opt.tap) for (let q = 0; q < te; q++) if (!ps.some(p => p.row === i && p.x < q + 1 && p.x + p.w > q)) o.push(`<g data-slot="${i}:${q}"><rect x="${X0 + q * U + 1}" y="${rowY[i]}" width="${U - 2}" height="${H}" rx="4" fill="${opt.slot === `${i}:${q}` ? '#FBE8DD' : '#fff'}" fill-opacity="${opt.slot === `${i}:${q}` ? 1 : .35}" stroke="${opt.slot === `${i}:${q}` ? '#E2661F' : '#A9B8B7'}" stroke-dasharray="4 4"/><path d="M${X0 + (q + .5) * U - 6} ${rowY[i] + H / 2}h12m-6 -6v12" stroke="#7E9294" stroke-width="2"/></g>`);
  }
  for (const p of ps) { const x = X0 + p.x * U; o.push(`<g data-part="${p.id}">${device(p, x, rowY[p.row], opt.sel === p.id, opt.marks?.has(p.id))}${opt.wires ? '' : strip(p, x, rowY[p.row] + H)}</g>`); }
  if (opt.wires) {
    rails.forEach((k, i) => { const s = pin({ bar: i }), c = ADER[k[0] === 'N' ? 'N' : k][1]; o.push(`<rect x="${s.x - 17}" y="8" width="34" height="22" rx="5" fill="${c}"/>${T(s.x, 19.5, 12, k, 'fill="#fff" font-weight="600"')}<path d="M${s.x} 30V${s.y}" stroke="${c}" stroke-width="3"/>`); });
    for (const r of routes) {
      const a = pin(r.a), b = pin(r.b), ya = LY(r.a.ch, r.la), yb = LY(r.b.ch, r.lb), gx = PAD + (r.g ?? 0) * LANE, path = r.g == null ? `M${a.x} ${a.y}V${ya}H${b.x}V${b.y}` : `M${a.x} ${a.y}V${ya}H${gx}V${yb}H${b.x}V${b.y}`, c = ADER[r.w.ader]?.[1] ?? '#555', on = opt.wsel === r.w.id, th = r.w.kind === 'sch' ? 4 : 2.4;
      o.push(`<g data-wire="${r.w.id}" fill="none" stroke-linejoin="round">${on ? `<path d="${path}" stroke="#F0A273" stroke-width="10"/>` : ''}<path d="${path}" stroke="${c}" stroke-width="${th}"/>${r.w.ader === 'PE' ? `<path d="${path}" stroke="#F2D22E" stroke-width="${th}" stroke-dasharray="7 7"/>` : ''}<path d="${path}" stroke="#000" stroke-opacity="0" stroke-width="9"/></g>`);
    }
    const dot = (id, s, lb) => { const q = pin(s), on = opt.from === id; return `<g data-pin="${id}"><circle cx="${q.x}" cy="${q.y}" r="17" fill="#000" fill-opacity="0"/><circle cx="${q.x}" cy="${q.y}" r="${on ? 9 : 6}" fill="${on ? '#E2661F' : '#fff'}" stroke="#1E2F38" stroke-width="1.6"/>${lb ? T(q.x, q.y + (s.i.side === 'o' ? 15 : -14), 9, lb, 'fill="#566870"') : ''}</g>`; };
    for (const p of ps) for (const i of pins(p)) o.push(dot(`${p.id}:${i.k}`, { p, i }, i.label)); rails.forEach((k, i) => o.push(dot(`@:${k}`, { bar: i })));
  }
  return `<svg class="vsvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h}" ${opt.w ? `width="${Math.round(opt.w)}" height="${Math.round((opt.w * h) / W)}"` : ''} data-w="${W}" font-family="'Barlow Semi Condensed',Barlow,sans-serif" text-anchor="middle" dominant-baseline="central" fill="#1E2F38">${o.join('')}</svg>`;
}

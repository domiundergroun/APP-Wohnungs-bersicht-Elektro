// Zeichnet einen Verteiler als SVG: Aufbau mit Phasenschienen, Beschriftungsstreifen, N- und PE-Schiene oder Verdrahtung mit Klemmen und Leitungswegen.
import { ptype, partsOf, wiresOf, rowsOf, teOf, pins, shownRails, railLoad, blockOf, bars, isBar, readSupply, rating, poleName, ADER } from './verteiler.js';
import { esc } from './util.js';

const U = 40, H = 150, STRIP = 74, PAD = 16, LANE = 7, BAR = 54, SCH = 24; // Breite je TE, Gerätehöhe, Streifen, Rand, Abstand der Adern, Klemmenleiste oben, Höhe der Phasenschiene
const TOG = { ls: '#1E2F38', fils: '#1B6B43', afdd: '#1B6B43', fi: '#1769B5', sls: '#1E2F38', haupt: '#C22F45', neozed: '#7E8890' };
const ACC = { schalt: '#7A5BB0', sonst: '#8A8F6A' };
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const T = (x, y, s, t, o = '') => `<text x="${x}" y="${y}" font-size="${s}" ${o}>${esc(t)}</text>`;
const DEFS = `<defs><linearGradient id="vg" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#E9EDEC"/></linearGradient><linearGradient id="vr" x2="0" y2="1"><stop offset="0" stop-color="#EEF2F2"/><stop offset=".5" stop-color="#B4C0C1"/><stop offset="1" stop-color="#D9E0E0"/></linearGradient><linearGradient id="vb" x2="0" y2="1"><stop offset="0" stop-color="#EBCF82"/><stop offset="1" stop-color="#C0953A"/></linearGradient></defs>`;
const screw = (x, y, r = 5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#C7D0D1" stroke="#8E9C9E"/><path d="M${x - r * .6} ${y}h${r * 1.2}" stroke="#66777A" stroke-width="1.4"/>`;
const col = a => ADER[a]?.[1] ?? '#555';

/** Klemmblock: helles Gehäuse, je Leiter eine Kammer mit Messingklemme oben und unten und farbigem Feld dazwischen. Die Zuleitung (fan: Höhe des Mantels) fächert in die oberen Klemmen auf. */
function block(p, x, y, on, wires, fan) {
  const l = pins(p), W = p.w * U, w = W / l.length, c = x + W / 2, o = [`<rect x="${x + 1}" y="${y}" width="${W - 2}" height="${H}" rx="6" fill="url(#vg)" stroke="${on ? '#E2661F' : '#8E9C9E'}" stroke-width="${on ? 3.5 : 1.2}"/>`], name = i => (typeof i.ph === 'number' ? 'L' + i.ph : i.ph);
  const clamp = (X, Y, s) => `<rect x="${X - w * .36}" y="${Y}" width="${w * .72}" height="24" rx="3" fill="url(#vb)" stroke="#9A742A" stroke-width=".8"/>${s ? screw(X, Y + 12, Math.min(6, w * .25)) : ''}`;
  l.forEach((i, n) => { const k = name(i), X = x + (n + .5) * w, a = X - w * .36, b = w * .72;
    if (n) o.push(`<path d="M${x + n * w} ${y + 6}V${y + 100}M${x + n * w} ${y + 118}V${y + H - 6}" stroke="#C3CDCD" stroke-width="1.2"/>`);
    o.push(clamp(X, y + 8, true), `<rect x="${a}" y="${y + 38}" width="${b}" height="58" rx="4" fill="${col(k)}"/><rect x="${a + 2}" y="${y + 40}" width="${b - 4}" height="5" rx="2.5" fill="#fff" opacity=".28"/>`, k === 'PE' ? `<path d="M${a} ${y + 82}h${b}M${a} ${y + 90}h${b}" stroke="#F2D22E" stroke-width="4"/>` : '', T(X, y + 64, Math.min(13, w * .5), k, 'fill="#fff" font-weight="600"'), clamp(X, y + 120, !wires)); });
  if (p.name) o.push(T(c, y + 109, 13, cut(p.name, 12), 'font-weight="600" fill="#B84A10"'));
  const [t, s] = fan, e = y + 11, m = (s + e) / 2; o.push(`<g fill="none" pointer-events="none">${l.map((i, n) => { const X = x + (n + .5) * w, k = name(i), q = `M${c + (n - (l.length - 1) / 2) * 2.6} ${s - 3}C${c + (n - (l.length - 1) / 2) * 2.6} ${m} ${X} ${m - 4} ${X} ${e}`; return `<path d="${q}" stroke="${col(k)}" stroke-width="4"/>${k === 'PE' ? `<path d="${q}" stroke="#F2D22E" stroke-width="4" stroke-dasharray="5 5"/>` : ''}`; }).join('')}<path d="M${c} ${t}V${s}" stroke="#76848A" stroke-width="17"/><path d="M${c - 4} ${t}V${s}" stroke="#A9B5B8" stroke-width="3.5"/></g>`);
  return o.join('');
}
function device(p, x, y, on, mark, wires, fan) {
  const t = ptype(p), w = p.w * U, n = Math.max(1, Math.round(p.w)), cx = x + w / 2, r = rating(p), slim = p.w < 1.4, out = []; if (p.type === 'zuleit') return block(p, x, y, on, wires, fan);
  out.push(`<rect x="${x + 1}" y="${y}" width="${w - 2}" height="${H}" rx="4" fill="${mark ? '#FFF1E6' : 'url(#vg)'}" stroke="${on || mark ? '#E2661F' : '#8E9C9E'}" stroke-width="${on ? 3.5 : 1.2}"/>`);
  if (p.type === 'blind') return out.join('') + `<path d="M${x + 8} ${y + 24}V${y + H - 24}M${x + w - 8} ${y + 24}V${y + H - 24}" stroke="#C6D1D0" stroke-width="1.5"/>`;
  // Klemmen oben und unten zurückgesetzt, die Front dazwischen steht vor
  if (w > 24) { out.push(`<path d="M${x + 1.8} ${y + 27}H${x + w - 1.8}M${x + 1.8} ${y + H - 24}H${x + w - 1.8}" stroke="#C3CDCD" stroke-width="1.2"/>`); if (!wires) for (const i of pins(p)) out.push(screw(x + i.fx * w, y + (i.side === 'o' ? 13 : H - 12), Math.min(5.5, w / 8))); }
  if (ACC[t.cat]) out.push(`<rect x="${x + 2}" y="${y + 27}" width="${w - 4}" height="4" fill="${ACC[t.cat]}"/>`);
  for (let i = 1; i < n && ['ls', 'sls', 'haupt'].includes(p.type); i++) out.push(`<path d="M${x + (w * i) / n} ${y + 1}V${y + 27}M${x + (w * i) / n} ${y + 64}V${y + 96}M${x + (w * i) / n} ${y + H - 24}V${y + H - 1}" stroke="#C3CDCD" stroke-width="1.2"/>`);
  if (p.brand) out.push(T(cx, y + 36, slim ? 8 : 10.5, cut(p.brand, slim ? 8 : 18), 'fill="#566870"'));
  if (r) { const long = slim && r.length > 4; out.push(T(cx, y + 52, long ? 10 : slim ? 16 : p.w < 2.5 && r.length > 8 ? 11 : 18, r, 'font-weight="600"')); }
  else out.push(p.w < 1 ? '' : T(cx, y + 52, slim ? 9 : 13, cut(t.short ?? (p.type === 'sonst' ? 'Gerät' : t.name), slim ? 8 : Math.round(p.w * 6)), 'font-weight="600"'));
  // Schalthebel in einer dunklen Mulde, mehrpolige Geräte haben eine durchgehende Stange
  const c = TOG[p.type], fi = p.type === 'fi', poles = ['ls', 'sls', 'haupt'].includes(p.type) ? Math.min(n, parseInt(p.poles, 10) || 1) : 1, bw = poles > 1 ? (poles - 1) * (w / n) + 24 : Math.min(26, w - 12), bx = cx - bw / 2 - (fi ? w * .16 : 0);
  if (c) out.push(`<rect x="${bx - 2}" y="${y + 65}" width="${bw + 4}" height="32" rx="4" fill="#CBD5D5"/><rect x="${bx}" y="${y + 67}" width="${bw}" height="17" rx="3" fill="${c}"/><rect x="${bx}" y="${y + 67}" width="${bw}" height="5" rx="2.5" fill="#fff" opacity=".35"/>${T(bx + bw / 2, y + 91, 7.5, 'I', 'fill="#566870" font-weight="600"')}`);
  if (['fi', 'fils', 'afdd'].includes(p.type)) { const q = fi ? cx + w * .22 : slim ? null : cx + 27; if (q) out.push(`<rect x="${q - 9}" y="${y + 72}" width="18" height="18" rx="4" fill="#F2B632" stroke="#C48F17"/>${T(q, y + 81.5, 10, 'T', 'font-weight="600"')}`); }
  if (p.type === 'uess') for (let i = 0; i < n; i++) out.push(`<rect x="${x + i * U + 6}" y="${y + 64}" width="28" height="30" rx="3" fill="#F7F9F9" stroke="#C3CDCD"/><rect x="${x + i * U + 13}" y="${y + 70}" width="14" height="9" rx="1.5" fill="#3E9B3A"/>`);
  if (p.type === 'zaehler') out.push(`<rect x="${cx - w * .3}" y="${y + 66}" width="${w * .6}" height="24" rx="3" fill="#DCE8D8" stroke="#8E9C9E"/>${T(cx, y + 78.5, 12, '0 0 0 0')}`);
  if (!slim && p.poles && p.type !== 'klemme') out.push(T(cx, y + 103, 9, p.w < 2.5 ? cut(poleName(p), 13) : poleName(p), 'fill="#566870"'));
  if (p.name) out.push(T(cx, y + (slim || p.w < 1 ? 109 : 116), p.name.length > 4 && slim ? 10 : 14, cut(p.name, Math.max(3, Math.round(p.w * 6))), 'font-weight="600" fill="#B84A10"'));
  if (mark) out.push(`<circle cx="${x + w - 9}" cy="${y + 9}" r="9" fill="#E2661F"/>${T(x + w - 9, y + 9.5, 13, '?', 'fill="#fff" font-weight="600"')}`);
  return out.join('');
}
/** Phasenschiene: dunkler Kamm unter den Geräten, je Zahn der Außenleiter. */
function busbar(b, X0, y, opt) {
  const x = X0 + b.x0 * U - 11, w = (b.x1 - b.x0) * U + 22, uses = [...new Set(b.pins.map(q => q.ader))].sort(), o = [`<rect x="${x}" y="${y + 6}" width="${w}" height="16" rx="3" fill="#34464D"/>`];
  uses.forEach((a, i) => o.push(`<path d="M${x + 3} ${y + 19.5 - i * 1.6}H${x + w - 3}" stroke="${a === 'L2' ? '#000' : col(a)}" stroke-width="1.2"/>`));
  for (const q of b.pins) { const c = X0 + q.x * U, on = opt.wsel && opt.wsel === q.w.id && q.w.b.p === q.p.id; o.push(`<g ${opt.wires ? `data-wire="${q.w.id}"` : ''}><rect x="${c - 4}" y="${y - 7}" width="8" height="15" fill="url(#vb)" stroke="#9A742A" stroke-width=".8"/><rect x="${c - 9}" y="${y + 7}" width="18" height="11" rx="2" fill="${on ? '#E2661F' : col(q.ader)}"${q.ader === 'L2' && !on ? ' stroke="#7E8890" stroke-width=".6"' : ''}/>${T(c, y + 12.8, 8.5, q.ader, 'fill="#fff" font-weight="600"')}${opt.wires ? `<rect x="${c - 13}" y="${y + 4}" width="26" height="24" fill="#000" fill-opacity="0"/>` : ''}</g>`); }
  return o.join('');
}
/** N- und PE-Schienen mit Beschriftung, was wo aufgelegt ist. Bricht bei vielen Klemmen um. */
function railBox(f, d, x, y, W) {
  const C = 30, L = 46, max = Math.max(3, Math.floor((W - L) / C)), lines = []; let cur = null, free = 0;
  for (const [k, l] of Object.entries(railLoad(f, d.id))) for (let i = 0, step = Math.max(1, Math.ceil(l.length / Math.ceil(l.length / max))); i === 0 || i < l.length; i += step) { const names = l.slice(i, i + step), cells = Math.min(max, Math.max(3, names.length)), w = L + cells * C; if (!cur || w + 10 > free) { lines.push((cur = [])); free = W; } else free -= 10; cur.push({ k, names, cells, w }); free -= w; }
  const o = []; lines.forEach((l, r) => { const extra = (W - l.reduce((s, q) => s + q.w, 0) - (l.length - 1) * 10) / l.reduce((s, q) => s + q.cells, 0), Y = y + r * 46; let X = x;
    for (const q of l) { const c = C + extra, w = L + q.cells * c, pe = q.k === 'PE', bg = pe ? '#3E9B3A' : '#1F78D1';
      o.push(`<rect x="${X}" y="${Y}" width="${w}" height="40" rx="5" fill="#fff" stroke="${bg}" stroke-width="1.4"/><path d="M${X + 5} ${Y}H${X + 36}V${Y + 40}H${X + 5}a5 5 0 0 1 -5 -5V${Y + 5}a5 5 0 0 1 5 -5Z" fill="${bg}"/>${pe ? `<path d="M${X + 2} ${Y + 34}H${X + 36}" stroke="#F2D22E" stroke-width="5"/>` : ''}${T(X + 18, Y + (pe ? 17 : 20.5), 15, q.k, 'fill="#fff" font-weight="600"')}<rect x="${X + 41}" y="${Y + 6}" width="${w - 46}" height="14" rx="2" fill="url(#vb)"/>`);
      for (let i = 0; i < q.cells; i++) { const cx = X + L - 2 + (i + .5) * c; o.push(screw(cx, Y + 13, 4.2)); if (q.names[i]) o.push(T(cx, Y + 30, q.names[i].length > 4 ? 9.5 : 11.5, cut(q.names[i], 6))); } X += w + 10; } });
  return { svg: o.join(''), h: lines.length * 46 };
}
function strip(p, x, y) {
  const w = p.w * U, z = p.type === 'zuleit' && readSupply(p), s = p.text || (z && p.amp ? `Zuleitung ${p.cable.split(',')[0]}, ${p.amp} A` : z ? 'Zuleitung' : ''); if (!s) return ''; const cx = x + w / 2;
  if (p.w >= 2.5) { const l = ['']; for (const wd of s.split(/\s+/)) { if (l.at(-1) && (l.at(-1) + ' ' + wd).length > p.w * 6) l.push(wd); else l.push([l.pop(), wd].filter(Boolean).join(' ')); } return l.slice(0, 3).map((t, i) => T(cx, y + 14 + i * 16, 13, cut(t, Math.round(p.w * 6.5)))).join(''); }
  const max = 15, lines = []; let l = ''; for (const wd of s.split(/\s+/)) { if (l && (l + ' ' + wd).length > max) { lines.push(l); l = wd; } else l = l ? l + ' ' + wd : wd; } lines.push(l);
  const k = Math.min(lines.length, p.w < 1.4 ? 2 : 4), use = lines.slice(0, k); if (lines.length > k) use[k - 1] = cut(use[k - 1] + ' ' + lines[k], max);
  return use.map((t, i) => { const X = cx + (i - (k - 1) / 2) * 13; return `<text x="${X}" y="${y + 38}" font-size="${Math.min(12, Math.round(1300 / Math.max(1, t.length)) / 10)}" transform="rotate(-90 ${X} ${y + 38})">${esc(cut(t, max))}</text>`; }).join('');
}

/** opt: wires (Verdrahtung), sel (Bauteil), wsel (Ader), from („teil:klemme“), marks (Set), tap (Einsetzfelder), w (Anzeigebreite) */
export function panelSvg(f, d, opt = {}) {
  const ps = partsOf(f, d.id), R = Math.max(rowsOf(d), ...ps.map(p => p.row + 1)), te = teOf(d), wide = Math.max(te, ...ps.map(p => p.x + p.w)), by = new Map(ps.map(p => [p.id, p])), ws = opt.wires ? wiresOf(f, d.id).filter(w => !isBar(f, w)) : [], rails = shownRails(f, d.id), up = rails.filter(k => k[0] === 'L'), down = [...rails.filter(k => k[0] === 'N'), 'PE'], bb = bars(f, d.id), hasBar = new Set(bb.map(b => b.row)), zu = blockOf(f, d.id);
  // Jede Ausgangsklemme bekommt je Kanal eine eigene Spur, damit nichts übereinander liegt
  const lanes = Array.from({ length: R + 1 }, () => new Map()), gut = new Map(), lane = (c, k) => { const m = lanes[c]; if (!m.has(k)) m.set(k, m.size); return m.get(k); };
  const spot = e => { if (e.p === '@') { const i = up.indexOf(e.k), j = down.indexOf(e.k); return i >= 0 ? { bar: i, ch: 0 } : j >= 0 ? { low: j, ch: R } : null; } const p = by.get(e.p), i = p && pins(p).find(q => q.k === e.k); return i ? { p, i, ch: i.side === 'o' ? p.row : p.row + 1 } : null; };
  const routes = []; for (const w of ws) { const a = spot(w.a), b = spot(w.b); if (!a || !b) continue; const k = `${w.a.p}:${w.a.k}`; const r = { w, a, b, la: lane(a.ch, k), lb: lane(b.ch, k) }; if (a.ch !== b.ch) { if (!gut.has(k)) gut.set(k, gut.size); r.g = gut.get(k); } routes.push(r); }
  const G = opt.wires ? 12 + gut.size * LANE : 0, X0 = PAD + G, W = X0 + wide * U + PAD, off = i => (i && hasBar.has(i - 1) ? SCH : 0), chH = i => (opt.wires ? 26 + lanes[i].size * LANE + off(i) : i < R ? 12 : 6), chY = [], rowY = [];
  let y = opt.wires ? (up.length ? BAR : 24) : zu && !zu.row ? 40 : 4; for (let i = 0; i <= R; i++) { chY[i] = y; y += chH(i); if (i < R) { rowY[i] = y; y += H + (opt.wires ? 0 : STRIP + (hasBar.has(i) ? SCH : 4)); } }
  const railY = y, box = opt.wires ? { svg: '', h: 52 } : railBox(f, d, X0, y, wide * U), h = y + box.h + 10;
  const pin = s => (s.p ? { x: X0 + (s.p.x + s.i.fx * s.p.w) * U, y: rowY[s.p.row] + (s.i.side === 'o' ? 0 : H) } : s.low != null ? { x: X0 + ((s.low + .5) * wide * U) / down.length, y: railY + 8 } : { x: X0 + ((s.bar + .5) * wide * U) / up.length, y: BAR - 12 }), LY = (c, l) => chY[c] + 14 + off(c) + l * LANE;
  const o = []; o.push(`${DEFS}<rect x="2" y="2" width="${W - 4}" height="${h - 4}" rx="14" fill="#F8FAF9" stroke="#A9B8B7" stroke-width="2"/><rect x="8" y="8" width="${W - 16}" height="${h - 16}" rx="9" fill="#DFE7E5"/>`);
  for (let i = 0; i < R; i++) {
    o.push(`<rect data-rail="${i}" x="${X0}" y="${rowY[i] + H / 2 - 16}" width="${te * U}" height="32" fill="url(#vr)" stroke="#9FADAE"/><path d="M${X0} ${rowY[i] + H / 2 - 9}H${X0 + te * U}M${X0} ${rowY[i] + H / 2 + 9}H${X0 + te * U}" stroke="#9FADAE"/>`);
    if (!opt.wires) o.push(`<rect x="${X0}" y="${rowY[i] + H + (hasBar.has(i) ? SCH : 4)}" width="${te * U}" height="${STRIP - 8}" rx="3" fill="#fff" stroke="#C3CDCD"/>`);
    if (opt.tap) for (let q = 0; q < te; q++) if (!ps.some(p => p.row === i && p.x < q + 1 && p.x + p.w > q)) o.push(`<g data-slot="${i}:${q}"><rect x="${X0 + q * U + 1}" y="${rowY[i]}" width="${U - 2}" height="${H}" rx="4" fill="${opt.slot === `${i}:${q}` ? '#FBE8DD' : '#fff'}" fill-opacity="${opt.slot === `${i}:${q}` ? 1 : .35}" stroke="${opt.slot === `${i}:${q}` ? '#E2661F' : '#A9B8B7'}" stroke-dasharray="4 4"/><path d="M${X0 + (q + .5) * U - 6} ${rowY[i] + H / 2}h12m-6 -6v12" stroke="#7E9294" stroke-width="2"/></g>`);
  }
  for (const p of ps) { const x = X0 + p.x * U; o.push(`<g data-part="${p.id}">${device(p, x, rowY[p.row], opt.sel === p.id, opt.marks?.has(p.id), opt.wires, p.row ? [rowY[p.row] - 11, rowY[p.row] - 5] : [2, rowY[0] - 24])}${opt.wires ? '' : strip(p, x, rowY[p.row] + H + (hasBar.has(p.row) ? SCH : 4))}</g>`); }
  for (const b of bb) o.push(busbar(b, X0, rowY[b.row] + H, opt)); if (!opt.wires) o.push(box.svg);
  if (opt.wires) {
    down.forEach((k, i) => { const s = pin({ low: i }), w = (wide * U) / down.length - 8, c = col(k[0] === 'N' ? 'N' : k); o.push(`<rect x="${s.x - w / 2}" y="${railY + 2}" width="${w}" height="12" rx="2" fill="url(#vb)" stroke="#9A742A" stroke-width=".8"/><rect x="${s.x - w / 2}" y="${railY + 18}" width="${w}" height="24" rx="4" fill="${c}"/>${k === 'PE' ? `<path d="M${s.x - w / 2 + 2} ${railY + 39}h${w - 4}" stroke="#F2D22E" stroke-width="4"/>` : ''}${T(s.x, railY + (k === 'PE' ? 28 : 30.5), 13, w > 70 ? (k === 'PE' ? 'PE-Schiene' : `N-Schiene${k.length > 1 ? ' ' + k.slice(1) : ''}`) : k, 'fill="#fff" font-weight="600"')}`); });
    up.forEach((k, i) => { const s = pin({ bar: i }), c = ADER[k[0] === 'N' ? 'N' : k][1]; o.push(`<rect x="${s.x - 17}" y="8" width="34" height="22" rx="5" fill="${c}"/>${T(s.x, 19.5, 12, k, 'fill="#fff" font-weight="600"')}<path d="M${s.x} 30V${s.y}" stroke="${c}" stroke-width="3"/>`); });
    for (const r of routes) {
      const a = pin(r.a), b = pin(r.b), ya = LY(r.a.ch, r.la), yb = LY(r.b.ch, r.lb), gx = PAD + (r.g ?? 0) * LANE, path = r.g == null ? `M${a.x} ${a.y}V${ya}H${b.x}V${b.y}` : `M${a.x} ${a.y}V${ya}H${gx}V${yb}H${b.x}V${b.y}`, c = ADER[r.w.ader]?.[1] ?? '#555', on = opt.wsel === r.w.id, th = r.w.kind === 'sch' ? 4 : 2.4;
      o.push(`<g data-wire="${r.w.id}" fill="none" stroke-linejoin="round">${on ? `<path d="${path}" stroke="#F0A273" stroke-width="10"/>` : ''}<path d="${path}" stroke="${c}" stroke-width="${th}"/>${r.w.ader === 'PE' ? `<path d="${path}" stroke="#F2D22E" stroke-width="${th}" stroke-dasharray="7 7"/>` : ''}<path d="${path}" stroke="#000" stroke-opacity="0" stroke-width="9"/></g>`);
    }
    const dot = (id, s, lb) => { const q = pin(s), on = opt.from === id; return `<g data-pin="${id}"><circle cx="${q.x}" cy="${q.y}" r="17" fill="#000" fill-opacity="0"/><circle cx="${q.x}" cy="${q.y}" r="${on ? 9 : 6}" fill="${on ? '#E2661F' : '#fff'}" stroke="#1E2F38" stroke-width="1.6"/>${lb ? T(q.x, q.y + (s.i.side === 'o' ? 15 : -14), 9, lb, 'fill="#566870"') : ''}</g>`; };
    for (const p of ps) for (const i of pins(p)) o.push(dot(`${p.id}:${i.k}`, { p, i }, p.type === 'zuleit' ? '' : i.label)); up.forEach((k, i) => o.push(dot(`@:${k}`, { bar: i }))); down.forEach((k, i) => o.push(dot(`@:${k}`, { low: i })));
  }
  return `<svg class="vsvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h}" ${opt.w ? `width="${Math.round(opt.w)}" height="${Math.round((opt.w * h) / W)}"` : ''} data-w="${W}" font-family="'Barlow Semi Condensed',Barlow,sans-serif" text-anchor="middle" dominant-baseline="central" fill="#1E2F38">${o.join('')}</svg>`;
}

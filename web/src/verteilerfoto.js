// Schnellaufnahme: macht aus den gelesenen Texten eines Fotos die Anordnung im Verteiler.
// Eingabe: tokens [{ t: Text, c: Sicherheit 0–1, q: [[x,y] ×4] links oben, rechts oben, rechts unten, links unten }] in Bildpunkten.
// Maßstab ist der Abstand gleicher Aufdrucke auf benachbarten Geräten: Er entspricht 1 TE.
import { parseArt, stdWidth, PT } from './verteiler.js';

const AMPS = [2, 4, 6, 10, 13, 16, 20, 25, 32, 40, 50, 63], median = a => [...a].sort((x, y) => x - y)[a.length >> 1];
const digits = s => s.replace(/[OQD]/g, '0').replace(/[IL|]/g, '1').replace(/S/g, '5').replace(/Z/g, '2');
const BRAND = [[/HAGER|^.?AGER$/, 'Hager'], [/SIEMENS|S[I1]EMEN/, 'Siemens'], [/^[^A-Z]?A[B8]{2}\b|STOTZ/, 'ABB'], [/^[^A-Z]?AEG\b/, 'AEG'],
  [/EATON/, 'Eaton'], [/MOELLER/, 'Moeller'], [/SCHNEIDER/, 'Schneider Electric'], [/LEGRAND/, 'Legrand'], [/DOEPKE/, 'Doepke'], [/GEWISS/, 'Gewiss'], [/^CH[IN]?NT$/, 'Chint']];
const JUNK = /^(OFF|ON|0N|IN|OUT|TEST|MONTHLY|TESTEN|MONATLICH|PR[UÜ]FEN|DR[UÜ]CKEN|TASTE|CE|EAC|IEC|EN|VDE|NF|KEMA|MADE|GERMANY|ITALY|FRANCE|TYP|TYPE|NEUTRAL|SHUTTERSTOCK)\b/;

/** Was steht auf dem Aufdruck? Liefert { v: Kennlinie+Strom, art, ma, amp, brand, off } mit dem, was erkannt wurde. */
export function readToken(text) {
  const s = text.toUpperCase().replace(/€/g, 'E').trim(), o = {}; let m;
  const a = parseArt(s); if (a) o.art = a;
  for (const [re, b] of BRAND) if (re.test(s)) o.brand = b;
  if ((m = /0[.,]\s?(03|01|0?[13]|5)(?:\s?A|4)?(?![\d])/.exec(s)) && /A|Δ|∆|N|=/.test(s)) o.ma = { '03': 30, '01': 10, 1: 100, 3: 300, 5: 500 }[m[1]];
  else if ((m = /\b(10|30|100|300|500)\s?MA\b/.exec(s))) o.ma = +m[1];
  if (!a) {
    if ((m = /(?:^|[\s(])([BCDEKZ])\s?([0-9OQDILSZ]{1,2})(?:A|\b)/.exec(s)) && AMPS.includes(+digits(m[2])) && /\d/.test(digits(m[2])) && !/^[BCDEKZ]\s?[A-Z]{2}$/.test(s)) o.v = { char: m[1], amp: +digits(m[2]) };
    else if ((m = /^8(6|10|13|16|20|25|32|40)$/.exec(s))) o.v = { char: 'B', amp: +m[1], q: 1 }; // „B16“ wird gern als „816“ gelesen
    if (!o.v && (m = /(?:^|[^\d.,])(16|25|40|50|63|80|100|125)\s?A(?![A-HJ-Z])/.exec(s))) o.amp = +m[1];
  }
  if ((m = /^S20([1-4])[A-Z]?$/.exec(s)) || (m = /^E(?:P?[689])([1-4])S?$/.exec(s)) || (m = /(?:^|\s)([1-4])P$/.exec(s))) o.poles = m[1] === '4' ? '3N' : m[1];
  if (/^[0O·.\s-]*OFF\b|^[I1|]\s?-?\s?ON\b/.test(s)) o.off = 1;
  return Object.keys(o).length ? o : null;
}
const label = s => { const t = s.trim(); return /\p{L}{3,}/u.test(t) && !JUNK.test(t.toUpperCase()) && !/\d{3,}|IEC|OFF|\d+\s?V\b|WWW|\.COM/i.test(t) && /[aeiouäöü]/i.test(t); };

/** Grundabstand (1 TE): größter Wert, von dem die Abstände gleicher Aufdrucke Vielfache sind. */
function pitch(keys) {
  const D = []; for (const kind of ['v', 'art', 'brand', 'off', 'ma']) {
    const l = keys.filter(k => k[kind]).sort((a, b) => a.x - b.x);
    for (const a of l) { const n = l.filter(b => b.x > a.x + a.h * 1.8 && Math.abs(b.y - a.y) < a.h * 2.5)[0]; if (n) D.push(n.x - a.x); }
  }
  if (!D.length) return null; D.sort((a, b) => a - b); let best = null;
  for (const c of D) for (const n of [1, 2, 3]) { const P = c / n; if (P < median(keys.map(k => k.h)) * 1.8) continue; const fit = D.filter(d => Math.abs(d / P - Math.round(d / P)) < .16 && Math.round(d / P) > 0).length / D.length, ones = D.filter(d => Math.abs(d / P - 1) < .16).length / D.length, s = fit + ones * .8 - (n > 1 ? .5 : 0); if (!best || s > best.s + 1e-6) best = { s, P }; }
  return best && median(D.filter(d => Math.abs(d / best.P - 1) < .2).concat(best.P));
}
/**
 * Ergebnis: { rows: [[Bauteil …] …], te, unsure } mit x in TE. Unsichere Bauteile tragen q: Grund. box: Lage im Foto für die Anzeige.
 */
export function readPanel(tokens) {
  const T = tokens.map(t => { const [a, b, c, d] = t.q; return { ...t, w: Math.hypot(b[0] - a[0], b[1] - a[1]), h: Math.hypot(d[0] - a[0], d[1] - a[1]), a: Math.atan2(b[1] - a[1], b[0] - a[0]), X: (a[0] + b[0] + c[0] + d[0]) / 4, Y: (a[1] + b[1] + c[1] + d[1]) / 4 }; });
  const long = T.filter(t => t.w > t.h * 1.6 && Math.abs(t.a) < .5), ang = long.length ? median(long.map(t => t.a)) : 0, cs = Math.cos(-ang), sn = Math.sin(-ang);
  for (const t of T) { t.x = t.X * cs - t.Y * sn; t.y = t.X * sn + t.Y * cs; }
  const keys = T.map(t => { const r = readToken(t.t); return r && { ...t, ...r }; }).filter(Boolean), none = { rows: [], te: 12, unsure: 0 };
  const strong = keys.filter(k => k.v || k.art || k.ma); if (!strong.length) return none;
  const P = pitch(keys) ?? median(strong.map(k => k.h)) * 5.5;
  // Reihen: Aufdrucke auf ähnlicher Höhe. Ein Gerät ist 2,5 TE hoch sichtbar, die nächste Reihe beginnt frühestens 7 TE tiefer
  const lines = []; for (const k of strong.sort((a, b) => a.y - b.y)) { const l = lines.at(-1); if (l && k.y - median(l.map(q => q.y)) < 2.6 * P) l.push(k); else lines.push([k]); }
  // Beschriftungsstreifen: entweder unter oder über den Geräten, im ganzen Verteiler gleich
  const mid = lines.map(l => median(l.map(k => k.y))), words = T.filter(t => label(t.t) && !readToken(t.t)), strip = (i, side) => words.filter(t => { const v = (t.y - mid[i]) * side; return v > 1.2 * P && v < 4.8 * P; });
  const below = strip(lines.length - 1, 1).length >= strip(0, -1).length ? 1 : -1;
  const rows = lines.map((l, i) => {
    const y = mid[i], near = keys.filter(k => Math.abs(k.y - y) < 2.4 * P), seeds = [];
    const at = (x, r) => seeds.filter(s => Math.abs(s.x - x) < r * P).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
    const seed = k => { const s = { x: k.x, y: k.y, ks: [] }; seeds.push(s); return s; };
    for (const k of near.filter(k => k.v)) if (!at(k.x, .6)) Object.assign(seed(k), { v: k.v });
    for (const k of near.filter(k => k.art)) { const s = at(k.x, .6) ?? seed(k); s.art ??= k.art; }
    // Reiner FI: Fehlerstrom ohne Kennlinie. Seine Aufdrucke verteilen sich über bis zu 4 TE
    for (const k of near.filter(k => k.ma)) { const s = at(k.x, .6) ?? seeds.find(s => s.fi && Math.abs(s.x - k.x) < 2 * P) ?? Object.assign(seed(k), { fi: 1 }); s.ma ??= k.ma; }
    for (const k of near.filter(k => k.amp)) { const s = at(k.x, .6) ?? seeds.find(s => (s.fi || s.art?.type === 'fi') && Math.abs(s.x - k.x) < 2 * P) ?? Object.assign(seed(k), { only: 1 }); s.amp ??= k.amp; }
    for (const k of near.filter(k => k.brand)) { const s = at(k.x, .75) ?? seeds.find(s => (s.fi || s.only) && Math.abs(s.x - k.x) < 2 * P); if (s) s.brand ??= k.brand; else Object.assign(seed(k), { blank: 1, brand: k.brand }); }
    for (const k of near.filter(k => k.poles)) { const s = at(k.x, .6); if (s) s.poles ??= k.poles; }
    // Hebel ohne lesbaren Aufdruck: Da sitzt ein Gerät
    const offs = near.filter(k => k.off); for (const k of offs) if (!at(k.x, .75) && !seeds.some(s => (s.fi || s.only || s.art?.type === 'fi') && Math.abs(s.x - k.x) < 2 * P)) Object.assign(seed(k), { blank: 1 });
    seeds.sort((a, b) => a.x - b.x);
    let end = 0; const out = seeds.map((s, i) => {
      const nx = seeds[i + 1], gap = nx ? Math.max(1, Math.round((nx.x - s.x) / P)) : null, p = { type: 'ls', poles: '1' }; let q = '';
      if (s.art) { Object.assign(p, s.art); if (s.v && (s.v.amp !== s.art.amp || s.v.char !== s.art.char)) q = 'Aufdruck und Artikelnummer passen nicht zusammen'; }
      else if (s.v) { Object.assign(p, { char: s.v.char, amp: s.v.amp }, s.poles ? { poles: s.poles } : {}); if (s.v.q) q = 'Kennlinie schlecht lesbar'; if (s.ma) Object.assign(p, { type: 'fils', poles: '1N', ma: s.ma }); else if (s.v.char === 'E') Object.assign(p, { type: 'sls', poles: '3' }); }
      else if (s.ma) { Object.assign(p, { type: 'fi', ma: s.ma, poles: gap && gap < 3 ? '1N' : '3N' }, s.amp ? { amp: s.amp } : {}); if (!s.amp) q = 'Bemessungsstrom nicht gelesen'; }
      else if (s.amp) { Object.assign(p, { type: 'haupt', amp: s.amp, poles: gap && gap <= 4 ? { 1: '1', 2: '2', 3: '3', 4: '3N' }[gap] : '3' }); q = 'Art des Geräts nicht sicher erkannt'; }
      else { p.type = 'sonst'; delete p.poles; q = 'Aufdruck nicht lesbar'; }
      if (s.brand && !p.brand) p.brand = s.brand; if (p.brand == null) delete p.brand;
      // Breite: Ohne Artikelnummer verrät der Abstand zum nächsten Gerät die Polzahl
      if (!s.art && !s.poles && p.type === 'ls' && gap && gap > 1 && gap <= 4) { p.poles = { 2: '1N', 3: '3', 4: '3N' }[gap]; q ||= 'Polzahl aus der Breite geschlossen'; }
      let w = p.w ?? stdWidth(p.type, p.poles); if (p.type === 'fils' && gap === 1) w = 1; if (nx && w > gap + .5) w = Math.max(1, gap); p.w = w;
      return { ...p, gap, s, q };
    });
    // Lage: von links nach rechts über die gerundeten Abstände
    let x = 0; for (const p of out) { p.x = Math.max(x, end); end = p.x + p.w; x = p.x + (p.gap ?? 0); if (p.gap && (p.type === 'fi' || p.type === 'haupt') && x < end) x = end; }
    const texts = strip(i, below); for (const p of out) { const l = texts.filter(t => t.x > p.s.x - P * (p.type === 'fi' ? 2 : .55) && t.x < p.s.x + P * (p.w - .4) && t.w < (p.w + .4) * P).sort((a, b) => a.y - b.y); if (l.length) p.text = l.map(t => t.t.trim()).join(' ').slice(0, 80); }
    return out.map(({ gap, s, q, ...p }) => { void gap; const back = (x, y) => [Math.round(x * cs + y * sn), Math.round(-x * sn + y * cs)], x0 = s.x - (['fi', 'haupt'].includes(p.type) ? p.w / 2 : .5) * P, box = [back(x0, y - 1.3 * P), back(x0 + p.w * P, y - 1.3 * P), back(x0 + p.w * P, y + 1.3 * P), back(x0, y + 1.3 * P)]; if (p.type === 'fi') p.rcd ??= 'A'; if (p.type === 'fils') p.rcd ??= 'A'; if (!PT[p.type].amp) delete p.amp; return { ...p, box, ...(q ? { q } : {}) }; });
  }).filter(r => r.length);
  const te = Math.max(12, Math.ceil(Math.max(...rows.map(r => r.at(-1).x + r.at(-1).w)) / 12) * 12);
  return { rows, te: Math.min(60, te), unsure: rows.flat().filter(p => p.q).length };
}

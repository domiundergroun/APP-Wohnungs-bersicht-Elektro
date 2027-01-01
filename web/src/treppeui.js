// Eigenschaftenfeld der Treppe: Art, Maße, Geländer, Prüfung. Einheit ist cm, wie bei allen Bauteilen.
import { ARTEN, MATERIAL, RAILS, RANGE, spec, shape, rate, change, comfy, roundTurn, snap, fits } from './treppe.js';
import { r1 } from './geom.js';

const de = v => String(r1(v)).replace('.', ',');
/** h: Bausteine aus main.js (num, ic). Felder heißen data-f="tr-…", Knöpfe data-tr="…". */
export function stairSheet(d, { num, ic, f: floor }) {
  const q = shape(d), s = q.s, t = ARTEN[s.art], R = rate(d), sel = (k, l, L, on, wide = '') => `<label class="f${wide}"><span>${l}</span><span class="in"><select data-f="tr-${k}">${Object.entries(L).map(([i, n]) => `<option value="${i}"${i === String(on) ? ' selected' : ''}>${n.name ?? n}`).join('')}</select></span></label>`;
  const turn = t.dir ? `<div class="hz two2" role="group" aria-label="Drehrichtung">${[['l', 'Linksherum'], ['r', 'Rechtsherum']].map(([k, n]) => `<button type="button" data-tr="dir-${k}" aria-pressed="${s.dir === k}"><b>${n}</b>beim Hinaufgehen</button>`).join('')}</div>` : '';
  const f = (k, l, v, u) => num('tr-' + k, l, v, u);
  const size = t.rund ? f('dm', 'Durchmesser', s.dm) + f('sp', 'Säule in der Mitte', s.sp) + f('w', 'Drehung insgesamt', s.w, 'Grad') : f('b', 'Stufenlänge (Laufbreite)', s.b) + f('a', 'Stufentiefe (Auftritt)', q.a);
  const more = (t.k ? f('k', t.podest || s.art === 'lpodest' ? 'Stufen vor dem Podest' : 'Stufen vor der Ecke', s.k, 'Stk.') : '') + (t.podest ? f('p', 'Podesttiefe', s.p) : '') + (t.e ? f('e', 'Abstand der beiden Läufe', s.e) : '');
  const note = R.ok ? `<p class="trok">${ic('check')}Passt zur DIN 18065 für Wohnungen</p>` : `<div class="trwarn">${R.list.map(x => `<p>${x}</p>`).join('')}</div>`;
  const out = floor && d.room && !fits(floor, d) ? '<div class="trwarn trout"><p>Die Treppe ragt über den Raum hinaus. Verschiebe oder drehe sie, oder wähle eine kürzere Art.</p></div>' : '';
  return out + turn + `<div class="grid">${sel('art', 'Treppenart', ARTEN, s.art, ' wide')}${f('h', 'Höhe bis zum oberen Boden', s.h)}${f('n', 'Anzahl Stufen (Steigungen)', s.n, 'Stk.')}${f('s', 'Stufenhöhe (Steigung)', q.rise)}${size}${more}</div>${note}`
    + `<button type="button" class="btn wide" data-tr="comfy">${ic('ruler')}Bequeme Maße berechnen</button>`
    + `<p class="hint">Grundfläche ${de(q.w)} × ${de(q.d)} cm, Neigung ${Math.round(R.angle)}°, Schrittmaß ${de(R.step)} cm${t.rund ? `, Stufenlänge ${de(q.rund.R - q.rund.r)} cm, Stufentiefe in der Mitte ${de(q.a)} cm` : ''}. Die letzte Steigung endet auf dem Boden der oberen Etage.</p>`
    + `<div class="grid">${sel('rail', 'Geländer', RAILS, s.rail)}${sel('mat', 'Material', MATERIAL, s.mat)}${sel('offen', 'Zwischen den Stufen', { 0: 'Geschlossen', 1: 'Offen' }, s.offen)}</div>`;
}
/** Ein Feld übernehmen. v: Text aus einer Auswahl oder Zahl. Ergebnis: Hinweis, wenn der Wert nicht passt. */
export function stairSet(f, d, k, v) {
  const s = spec(d);
  if (['art', 'rail', 'mat'].includes(k)) change(f, d, { [k]: v }); else if (k === 'offen') change(f, d, { offen: +v }); else if (k === 'dir') change(f, d, { dir: v });
  else if (k === 'comfy') { const c = comfy(s.h, s.art); if (ARTEN[s.art].rund) { c.w = roundTurn(s.h, c.n, s.dm, s.sp); delete c.a; } change(f, d, c); }
  else {
    if (v == null || !(v >= 0)) return 'Dieser Wert passt nicht.';
    if (k === 'h') { if (v < 40 || v > 1000) return 'Die Höhe muss zwischen 40 und 1000 cm liegen.'; change(f, d, { h: v }); }
    else if (k === 's') { const n = Math.round(s.h / v); if (!v || n < RANGE.n[0] || n > RANGE.n[1]) return 'Diese Stufenhöhe passt nicht zur Höhe der Treppe.'; change(f, d, { n }); return Math.abs(s.h / n - v) > .05 ? { info: `${n} Steigungen mit je ${de(s.h / n)} cm, damit es oben genau aufgeht.` } : null; }
    else { const [a, b] = RANGE[k]; if (v < a || v > b) return `Erlaubt sind ${a} bis ${b}.`; if (k === 'k' && v > s.n - 2) return `Bei ${s.n} Steigungen geht höchstens ${s.n - 2}.`; if (k === 'sp' && v > s.dm - 40) return 'Die Säule ist für diesen Durchmesser zu dick.'; change(f, d, { [k]: v }); if (k === 'a' && Math.abs(shape(d).a - v) > .1) return { info: 'So viele Stufen brauchen für die Wendung mindestens diese Tiefe.' }; }
  }
  snap(f, d, k === 'art' || k === 'dir' ? 60 : 12); return null;
}

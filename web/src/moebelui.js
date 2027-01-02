// Eigenschaften von Möbeln im Editor: Schränke aus Elementen zusammenstellen, Farben, Arbeitsplatte und Griffe. Das übrige Eigenschaftenfeld kommt aus main.js.
import { DEV } from './catalog.js';
import { edge, r1 } from './geom.js';
import { byId, fitOff } from './model.js';
import { TEILE, FARBEN, PLATTEN, GRIFFE, BREITEN, MIN, MAX_TEILE, istSatz, elemente, setTeil, addTeil, delTeil, moveTeil, farbeVon, fronten, frontSvg } from './moebel.js';
import { parseNum } from './util.js'; import { gartenHtml } from './gartenui.js'; import { eckig, treppeAnlegen } from './garten.js';

export function setupMoebel(app, { edit, toast, ic, redraw }) {
  let at = { id: null, i: 0 }; const pick = o => { if (at.id !== o.id) at = { id: o.id, i: 0 }; return (at.i = Math.min(at.i, elemente(o).length - 1)); };
  const de = v => String(r1(v)).replace('.', ','), swatch = (k, c, name, on, v = c) => `<button type="button" data-mb="${k}" data-mv="${v}" style="background:${c}" aria-label="${name}" title="${name}" aria-pressed="${on}"></button>`;
  /** Felder für ein Möbel, leer bei allen anderen Bauteilen. */
  function html(o) {
    const t = DEV[o.type]; if (t.garten) return gartenHtml(app, o, ic, FARBEN); if (!t.moebel) return ''; const farbe = t.farbe ? `<div class="f mb-wide"><span>${t.satz ? 'Farbe der Fronten' : 'Farbe'}</span><div class="sw">${Object.entries(FARBEN).map(([c, n]) => swatch('farbe', c, n, farbeVon(o).toUpperCase() === c)).join('')}</div></div>` : ''; if (!t.satz) return farbe && `<div class="mb">${farbe}</div>`;
    const l = elemente(o), i = pick(o), e = l[i], W = o.w ?? t.w, H = o.h ?? t.h, art = TEILE[t.satz], F = fronten(o), c = '#4A5568';
    const view = l.map((q, n) => `<button type="button" data-mb="wahl" data-mv="${n}" style="flex:${q.w.toFixed(1)} 0 0" aria-pressed="${n === i}" aria-label="${art[q.k] ?? 'Element'}, ${de(q.w)} cm"><svg viewBox="${q.x.toFixed(1)} 0 ${q.w.toFixed(1)} ${H}" preserveAspectRatio="none" fill="#fff" stroke="${c}" stroke-width="1.2">${F.platte ? `<rect x="${q.x}" y="0" width="${q.w}" height="${F.platte}" fill="${c}"/>` : ''}${F.sockel ? `<rect x="${q.x}" y="${H - F.sockel}" width="${q.w}" height="${F.sockel}" fill="${c}" fill-opacity=".35"/>` : ''}${frontSvg(o, 0, 0, c, n)}</svg><b>${de(q.w)}</b></button>`).join('');
    return `<div class="mb"><div class="mb-front" style="--mb:${Math.min(4.2, W / H).toFixed(3)}">${view}</div>
    <div class="mb-bar"><span>Element ${i + 1} von ${l.length}</span><button type="button" class="ib" data-mb="links" aria-label="Element nach links schieben"${i ? '' : ' disabled'}>${ic('back')}</button><button type="button" class="ib" data-mb="rechts" aria-label="Element nach rechts schieben"${i < l.length - 1 ? '' : ' disabled'}>${ic('fwd')}</button><button type="button" class="ib red" data-mb="weg" aria-label="Element entfernen"${l.length > 1 ? '' : ' disabled'}>${ic('trash')}</button><button type="button" class="btn sm" data-mb="neu">${ic('plus')}Element</button></div>
    <div class="grid"><label class="f"><span>Art</span><span class="in"><select data-mb-art>${Object.entries(art).map(([k, n]) => `<option value="${k}"${k === e.k ? ' selected' : ''}>${n}`).join('')}${art[e.k] ? '' : `<option value="${e.k}" selected>Anderes`}</select></span></label><label class="f"><span>Breite des Elements</span><span class="in"><input data-mb-w inputmode="decimal" value="${de(e.w)}"><b>cm</b></span></label></div>
    <div class="mb-chips" role="group" aria-label="Übliche Breiten">${BREITEN.map(b => `<button type="button" data-mb="breite" data-mv="${b}" aria-pressed="${Math.abs(e.w - b) < .1}">${b}</button>`).join('')}</div>
    ${farbe}${t.platte ? `<div class="f mb-wide"><span>Arbeitsplatte</span><div class="sw">${Object.entries(PLATTEN).map(([k, [n, c]]) => swatch('platte', c, n, (o.platte ?? t.platte) === k, k)).join('')}</div></div>` : ''}<div class="mb-chips" role="group" aria-label="Griffe">${Object.entries(GRIFFE).map(([k, n]) => `<button type="button" data-mb="griff" data-mv="${k}" aria-pressed="${(o.griff ?? t.griff) === k}">${n}</button>`).join('')}</div></div>`;
  }
  /** Neue Elemente übernehmen, wenn sie an die Wand passen. Die linke Kante bleibt, wo sie ist. */
  function put(o, q, i = at.i) {
    const r = byId(app.floor.rooms, o.room), len = o.edge != null && r ? edge(r.pts, o.edge % r.pts.length).len : Infinity, w = o.w ?? DEV[o.type].w; if (q.w > len + .05) { toast(`Die Wand ist nur ${de(len)} cm lang. Mach zuerst ein anderes Element schmaler.`); return redraw(); }
    at.i = i; edit(() => { o.teile = q.teile; o.w = q.w; if (o.edge != null) o.off = r1(fitOff(len, o.off + (q.w - w) / 2, q.w)); });
  }
  function click(d) {
    const o = app.selected(); if (!o || !DEV[o.type].moebel) return; const k = d.mb, v = d.mv; if (k === 'eckig') return edit(() => eckig(o)); if (k === 'treppe') return edit(f => { if (!treppeAnlegen(f, o, 400)) toast('In der Nähe ist keine Kante, an der es hinaufgeht. Schiebe die Treppe vor die Terrasse oder die Hauswand.'); }); if (k === 'farbe' || k === 'platte' || k === 'griff') return edit(() => { o[k] = v; }); if (!istSatz(o)) return;
    const l = elemente(o), i = pick(o), e = l[i];
    switch (k) {
      case 'wahl': at.i = +v; return redraw(); case 'links': return put(o, moveTeil(o, i, i - 1), i - 1); case 'rechts': return put(o, moveTeil(o, i, i + 1), i + 1); case 'weg': return put(o, delTeil(o, i), Math.max(0, i - 1)); case 'breite': return put(o, setTeil(o, i, { w: +v }));
      case 'neu': { if (l.length >= MAX_TEILE) return toast('Mehr Elemente passen nicht in ein Möbel.'); const same = ['tuer', 'tuer2', 'schub', 'auszug', 'offen', 'klappe', 'glas', 'spiegel', 'schiebe'].includes(e.k); return put(o, addTeil(o, i + 1, { k: same ? e.k : 'tuer', w: same ? e.w : 60 }), i + 1); }
    }
  }
  /** Auswahlfeld und Breite anschließen. */
  function wire(s) {
    const o = app.selected(), a = s.querySelector('[data-mb-art]'), w = s.querySelector('[data-mb-w]'); if (!a || !o) return; const i = pick(o);
    a.onchange = () => put(o, setTeil(o, i, { k: a.value })); w.onchange = () => { const v = parseNum(w.value); if (v == null || v < MIN || v > 400) { toast(`Ein Element ist zwischen ${MIN} und 400 cm breit.`); return redraw(); } put(o, setTeil(o, i, { w: v })); };
  }
  return { html, click, wire };
}

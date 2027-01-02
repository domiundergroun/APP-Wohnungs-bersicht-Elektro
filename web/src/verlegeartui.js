// Verlegung einer Leitung im Eigenschaftenfeld: eine Zeile, die sich erst beim Antippen öffnet, damit das Feld kurz bleibt.
import * as M from './model.js';
import { isUmbau } from './umbau.js';
import { LAGE, INHALT, SLIT, canLay, lageOf, inhaltOf, hasSlit, artText, setArt } from './verlegeart.js';

export function setupArt(app, { dialog, closeDialog, toast, ic, edit, redraw }) {
  let open = false; const was = new Map(); // was: Leitungsart, bevor nur noch ein leeres Rohr übrig blieb
  const chips = (k, list, on) => `<div class="hz three two3" role="group" aria-label="${k === 'lage' ? 'Wo liegt die Leitung' : 'Kabel oder Rohr'}">${Object.entries(list).map(([v, [n, s]]) => `<button type="button" data-va="${k}" data-to="${v}" aria-pressed="${on === v}"><b>${n}</b>${s}</button>`).join('')}</div>`;
  function html(o) {
    if (!canLay(o)) return ''; const g = lageOf(o), up = g === 'up';
    return `<button type="button" class="vrow" data-va="open" aria-expanded="${open}"><span>Verlegung</span><b>${artText(o)}</b>${ic('down')}</button>${open ? `<div class="vbox">${chips('lage', LAGE, g)}${g === 'kanal' ? '' : chips('inhalt', INHALT, inhaltOf(o))}${up && !o.bau ? `<button type="button" class="vsl" data-va="schlitz" aria-pressed="${hasSlit(o)}"><i style="background:${SLIT}"></i><span><b>Kabelschlitz</b>${hasSlit(o) ? 'im Plan und an der Wand rot' : 'kein Schlitz nötig'}</span><em></em></button>` : ''}<button type="button" class="btn wide" data-va="viele">${ic('copy')}Auch für andere Leitungen</button></div>` : ''}`;
  }
  function click(d) {
    const o = app.selected(); if (d.va === 'open') { open = !open; return redraw(); } if (d.va === 'viele') return many(o);
    if (d.to === 'leer' && o.type !== 'rohr') was.set(o.id, o.type);
    edit(() => setArt(o, d.va === 'schlitz' ? { schlitz: !hasSlit(o) } : { [d.va]: d.to }, was.get(o.id)));
    if (d.to === 'leer') toast('Jetzt ist hier nur das Rohr eingezeichnet, ohne Kabel.');
  }
  /** Dieselbe Verlegung für einen Raum oder das ganze Stockwerk. Leere Rohre und Bestand bleiben, wie sie sind. */
  function many(o) {
    const f = app.floor, at = l => l.pts.map(q => q.dev && M.byId(f.devices, q.dev)?.room).filter(Boolean), rooms = f.rooms.filter(r => at(o).includes(r.id)), ok = l => l !== o && canLay(l) && l.type !== 'rohr' && !l.bau && app.may({ kind: 'lines', id: l.id });
    const sets = [...rooms.map(r => [r.id, `In „${r.name || 'Raum'}“`, f.lines.filter(l => ok(l) && at(l).includes(r.id))]), ['', 'Auf diesem Stockwerk', f.lines.filter(ok)]].filter(s => s[2].length); if (!sets.length) return toast('Hier gibt es keine weiteren Leitungen, die du ändern kannst.');
    const art = { lage: lageOf(o), inhalt: inhaltOf(o) === 'leer' ? 'kabel' : inhaltOf(o), schlitz: hasSlit(o) };
    dialog('Gleiche Verlegung', `<p>„${artText({ ...o, type: o.type === 'rohr' ? 'nym315' : o.type })}“ gilt dann auch für:</p>${sets.map(([v, n, l], i) => `<label class="tg"><span>${n.replace(/[<&]/g, c => (c === '<' ? '&lt;' : '&amp;'))} (${l.length})</span><input type="radio" name="wo" value="${v}"${i ? '' : ' checked'}></label>`).join('')}<p class="hint">Strom- und Netzwerkleitungen.${isUmbau(app.project) ? ' Bestand bleibt unverändert.' : ''} Leere Rohre bleiben, wie sie sind.</p>`, g => {
      const l = sets.find(s => s[0] === g.elements.wo.value)[2]; closeDialog(); edit(() => l.forEach(x => setArt(x, art))); toast(`${l.length} ${l.length === 1 ? 'Leitung' : 'Leitungen'} geändert`);
    }, 'Übernehmen');
  }
  return { html, click };
}

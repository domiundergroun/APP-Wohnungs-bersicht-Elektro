// Dialog „Normprüfung“: listet Abweichungen der offenen Etage, führt zum Bauteil und rückt es auf Wunsch zurecht.
import * as M from './model.js';
import { checkFloor, applyFix, fixAll } from './pruefung.js';
import { $, esc } from './util.js';

export function setupNorm(app, { dialog, closeDialog, toast, ic, edit }) {
  const std = () => M.stdOf(app.project), may = d => app.may({ kind: 'devices', id: d.id });
  function open() {
    const f = app.floor, list = checkFloor(f, std()), can = list.filter(q => q.fix && may(q.dev)), rooms = f.rooms.map(r => [r, list.filter(q => q.dev.room === r.id)]).filter(([, l]) => l.length);
    if (!f.devices.length) return toast('Auf dieser Etage gibt es noch keine Bauteile.');
    const row = q => `<div class="nq${q.bad ? ' bad' : ''}"><button type="button" data-i="${list.indexOf(q)}">${ic('alert')}<span><b>${esc(q.text)}</b><small>${esc(q.why)}</small></span></button>${can.includes(q) ? `<button type="button" class="btn sm" data-fix="${list.indexOf(q)}">Richten</button>` : ''}</div>`;
    const dl = dialog(`Normprüfung: ${f.name}`, list.length ? `<p>${list.length === 1 ? 'Eine Stelle weicht' : `${list.length} Stellen weichen`} ab. Tippe auf eine Zeile, um das Bauteil im Plan zu sehen.</p>${rooms.map(([r, l]) => `<h3>${esc(r.name)}</h3>${l.map(row).join('')}`).join('')}` : `<div class="nok">${ic('okc')}<p><b>Keine Abweichungen gefunden</b><br>Geprüft sind Höhen, Abstände zu Türen und die Schutzbereiche im Bad.</p></div>`,
      can.length > 1 ? () => { let n = 0; edit(f => { n = fixAll(f, std(), may, M.shiftDevice); }); toast(`${n} Bauteile zurechtgerückt. Rückgängig oben in der Leiste.`); open(); return ''; } : null, `Alle ${can.length} richten`);
    $('.bd', dl).insertAdjacentHTML('beforeend', '<p class="hint">Grundlage: Höhen und Zonen nach DIN 18015-3, Abstände im Bad nach DIN VDE 0100-701. Eine Planungshilfe, die Prüfung durch deine Elektrofachkraft ersetzt sie nicht.</p>'); $('[data-x]', dl).textContent = 'Schließen';
    dl.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const { i, fix } = b.dataset;
      if (i != null) { closeDialog(); app.select({ kind: 'devices', id: list[i].dev.id }); app.plan.reveal(); app.plan.render(); }
      if (fix != null) { edit(f => applyFix(f, [list[fix]], M.shiftDevice)); open(); } });
  }
  return { open, count: () => checkFloor(app.floor, std()).length };
}

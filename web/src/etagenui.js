// Oberfläche für mehrere Stockwerke: Auswahl mit Reihenfolge, Grundriss übernehmen, Deckendurchbrüche und Leitungen von Stockwerk zu Stockwerk.
import * as M from './model.js'; import * as E from './etagen.js';
import { DEV, LINES } from './catalog.js';
import { sourceOf } from './verlegen.js';
import { $, esc, m2 } from './util.js';

export function setupFloors(app, { dialog, closeDialog, field, toast, ic, edit, setFloor, head, del, go }) {
  const P = () => app.project, rooms = f => `${f.rooms.length} ${f.rooms.length === 1 ? 'Raum' : 'Räume'}`, choice = (n, l, opts, v) => `<label class="f"><span>${l}</span><span class="in"><select name="${n}">${opts.map(([k, t]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></span></label>`, tick = (n, l, on) => `<label class="tg"><span>${l}</span><input type="checkbox" name="${n}"${on ? ' checked' : ''}></label>`;
  const WALLS = [['alle', 'Alle Räume mit allen Wänden'], ['aussen', 'Nur die Außenwände']];

  // ---------- Auswahl ----------
  function open(sort = false) {
    const p = P(), ed = app.mayNew('floor'), n = p.floors.length, from = p.floors.some((f, i) => i !== app.fi && f.rooms.length);
    const row = (x, i) => `<div class="fl"><button type="button" data-i="${i}" ${i === app.fi ? 'aria-current="true"' : ''}>${esc(x.name)}<small>${rooms(x)}</small></button>${sort ? `<button type="button" class="ib" data-up="${i}" aria-label="${esc(x.name)} nach oben"${i === n - 1 ? ' disabled' : ''}>${ic('up')}</button><button type="button" class="ib" data-dn="${i}" aria-label="${esc(x.name)} nach unten"${i ? '' : ' disabled'}>${ic('dn')}</button>` : ed ? `<button type="button" class="ib" data-rn="${i}" aria-label="Umbenennen">${ic('pen')}</button>${n > 1 ? `<button type="button" class="ib red" data-dl="${i}" aria-label="Löschen">${ic('trash')}</button>` : ''}` : ''}</div>`;
    const f = dialog(sort ? 'Reihenfolge ändern' : 'Stockwerke', `<div class="menu">${p.floors.map(row).reverse().join('')}</div>${n > 1 ? '<p class="hint">Oben steht das oberste Stockwerk. So liegen sie auch im 3D-Modell übereinander.</p>' : ''}${!ed || sort ? '' : `<button type="button" class="btn wide" data-nw>${ic('plus')}Neues Stockwerk</button>${n > 1 ? `<button type="button" class="btn wide" data-so>${ic('layers')}Reihenfolge ändern</button>` : ''}${from ? `<button type="button" class="btn wide" data-cp>${ic('copy')}Grundriss hierher übernehmen</button>` : ''}`}`);
    $('[data-x]', f).textContent = 'Fertig';
    f.onclick = e => { const b = e.target.closest('button'); if (!b) return; const { i, rn, dl, up, dn } = b.dataset;
      if (i != null) { closeDialog(); return setFloor(+i); }
      if (up ?? dn) { const id = app.floor.id; edit(() => { E.moveFloor(p, +(up ?? dn), up ? 1 : -1); app.fi = p.floors.findIndex(x => x.id === id); }); const box = $('.bd', f).scrollTop; open(true); $('#dlg .bd').scrollTop = box; return $(`#dlg [data-${up ? 'up' : 'dn'}="${+(up ?? dn) + (up ? 1 : -1)}"]`)?.focus(); }
      if (rn != null) return dialog('Stockwerk umbenennen', field('name', 'Name', p.floors[rn].name), g => { edit(() => (p.floors[rn].name = g.elements.name.value.trim() || p.floors[rn].name)); }, 'Speichern');
      if (dl != null) return dialog('Stockwerk löschen?', `<p>„${esc(p.floors[dl].name)}“ (${rooms(p.floors[dl])}) wird mit allem darin gelöscht. Kabel, die dorthin führen, werden auch auf den anderen Stockwerken gelöscht.</p>`, () => { const id = app.floor.id; edit(() => { p.floors.splice(+dl, 1); E.number(p); app.fi = Math.max(0, p.floors.findIndex(x => x.id === id)); }); setFloor(app.fi); }, 'Löschen', true);
      if ('so' in b.dataset) return open(true); if ('cp' in b.dataset) return copy(); if ('nw' in b.dataset) return add(); };
  }
  function add() {
    const p = P(), src = app.floor, has = src.rooms.length; let own = false;
    const g = dialog('Neues Stockwerk', choice('at', 'Lage', [['oben', 'Ganz oben'], ['unten', 'Ganz unten, zum Beispiel Keller']], 'oben') + field('name', 'Name', E.floorName(p, false)) + (has ? choice('cp', 'Grundriss', [['', 'Leer beginnen'], ...WALLS.map(([k, t]) => [k, `${t} von „${src.name}“`])], 'alle') + tick('op', 'Fenster und Türen übernehmen', true) : ''), q => {
      const { at, name, cp, op } = q.elements; edit(() => { const nf = E.addFloor(p, name.value.trim() || 'Stockwerk', at.value === 'unten'); if (cp?.value) E.copyPlan(src, nf, { walls: cp.value, openings: op.checked }); app.fi = p.floors.indexOf(nf); }); closeDialog(); setFloor(app.fi); toast(`„${app.floor.name}“ angelegt`);
    }, 'Anlegen');
    g.elements.name.oninput = () => { own = true; }; g.elements.at.onchange = () => { if (!own) g.elements.name.value = E.floorName(p, g.elements.at.value === 'unten'); };
  }
  function copy() {
    const p = P(), to = app.floor, src = p.floors.filter(f => f !== to && f.rooms.length), full = to.rooms.length, n = to.devices.filter(d => !E.isRiser(d)).length, near = [...src].sort((a, b) => Math.abs(p.floors.indexOf(a) - app.fi) - Math.abs(p.floors.indexOf(b) - app.fi))[0];
    if (full && ['rooms', 'openings', 'devices', 'lines'].some(k => to[k].some(o => !app.may({ kind: k, id: o.id })))) return toast('Auf diesem Stockwerk liegen Teile, die du nicht bearbeiten darfst.');
    dialog(`Grundriss für „${to.name}“`, choice('from', 'Übernehmen von', src.map(f => [f.id, f.name]), near.id) + choice('walls', 'Was', WALLS, 'alle') + tick('op', 'Fenster und Türen übernehmen', true) + '<p class="hint">Alles kommt an dieselbe Stelle, damit die Stockwerke genau übereinanderliegen. Aus den Außenwänden wird ein großer Raum, den du mit „Neue Wand einziehen“ aufteilst. Die Haustür wird nicht kopiert.</p>' + (full ? `<p class="hint"><b>Vorhandenes wird ersetzt:</b> ${rooms(to)}${n ? ` und ${n} ${n === 1 ? 'Bauteil' : 'Bauteile'} mit ihren Leitungen` : ''}${to.photos?.length ? ', auch die Wandfotos' : ''}. Mit Rückgängig holst du alles zurück.</p>` : ''), g => {
      const from = M.byId(p.floors, g.elements.from.value); edit(f => { for (const r of [...f.rooms]) M.removeRoom(f, r); f.devices = f.devices.filter(E.isRiser); f.openings = []; f.lines = []; f.parts = []; f.wires = []; f.tests = []; E.copyPlan(from, f, { walls: g.elements.walls.value, openings: g.elements.op.checked }); for (const d of f.devices) d.room = M.roomAt(f, d)?.id ?? null; }, true);
      closeDialog(); setFloor(app.fi); toast(`Grundriss von „${from.name}“ übernommen`);
    }, full ? 'Ersetzen' : 'Übernehmen', !!full);
  }

  // ---------- Von Stockwerk zu Stockwerk ----------
  /** Zielstockwerk bestimmen, bei mehr als einem nachfragen. */
  function target(title, then) {
    const p = P(), ok = p.floors.map((f, i) => ({ f, i })).filter(q => q.i !== app.fi && q.f.rooms.length); if (!ok.length) return toast(p.floors.length < 2 ? 'Lege zuerst ein weiteres Stockwerk an. Tippe dazu oben auf den Namen des Stockwerks.' : 'Auf den anderen Stockwerken gibt es noch keine Räume.');
    if (ok.length === 1) return then(ok[0].i); const f = dialog(title, `<div class="menu">${ok.map(q => `<button type="button" data-i="${q.i}">${ic(q.i > app.fi ? 'up' : 'dn')}<span>${esc(q.f.name)}</span></button>`).reverse().join('')}</div>`);
    f.onclick = e => { const i = e.target.closest('[data-i]')?.dataset.i; if (i != null) { closeDialog(); then(+i); } };
  }
  const outside = (j, at) => !M.roomAt(P().floors[j], at) && !(M.nearestWall(P().floors[j], at, M.OUTER + 2));
  const warn = (j, at) => outside(j, at) && ` Dort liegt auf „${P().floors[j].name}“ kein Raum, prüfe die Lage.`;
  /** Durchbruch an die angetippte Stelle setzen. */
  function place(type, p) {
    const f = app.floor; if (!M.roomAt(f, p) && !M.nearestWall(f, p, M.OUTER + 2)) return toast('Bitte in einen Raum tippen.'); const at = M.snapPoint(f, p, { wallR: Math.max(20, 24 / app.plan.v.s), grid: 1 });
    target('Wohin führt der Durchbruch?', j => { let id; edit(() => { id = E.addRisers(P(), app.fi, j, at, type)[0].d.id; }); app.tool = null; app.select({ kind: 'devices', id }); navigator.vibrate?.(8); toast(`Durchbruch nach „${P().floors[j].name}“ gesetzt.${warn(j, at) || ''}`); });
  }
  /** Die Leitung, die gerade gezeichnet wird, auf einem anderen Stockwerk fortsetzen. */
  function cross() {
    const t = app.tool; if (t?.mode !== 'line' || !t.pts.length) return; if (!app.mayNew('device', E.riserFor(t.type))) return toast('Dafür fehlt dir das Recht.');
    target('Auf welchem Stockwerk geht es weiter?', j => { let r; edit(() => { r = E.crossLine(P(), app.fi, j, t.type, t.pts, t.kabel); }); setFloor(j); app.tool = { mode: 'line', type: t.type, pts: [r.start], kabel: r.kabel }; go(); toast(`Weiter auf „${app.floor.name}“. Tippe die nächsten Punkte an.${warn(j, r.start) || ''}`); });
  }
  /** Knopf in der Zeile der Leitung. */
  const button = t => (t.mode === 'line' && t.pts.length && P().floors.length > 1 ? `<button class="btn" data-b="cross">${ic('layers')}Stockwerk</button>` : '');

  // ---------- Eigenschaften eines Durchbruchs ----------
  function props(o) {
    const o2 = E.partner(P(), o), f = app.floor, ls = f.lines.filter(l => l.pts.some(q => q.dev === o.id));
    return head(DEV[o.type].name, o2 ? `führt ${o.z > 0 ? 'nach oben' : 'nach unten'}: ${esc(o2.f.name)}` : 'Gegenstück fehlt', del) + (o2 ? `<button class="btn wide" data-b="other">${ic(o.z > 0 ? 'up' : 'dn')}${esc(o2.f.name)} zeigen</button>` : '<p class="hint">Das Ende auf dem anderen Stockwerk gibt es nicht mehr. Lösche diesen Durchbruch und setze ihn neu.</p>')
      + (ls.length ? `<h3>${ls.length === 1 ? 'Eine Leitung' : `${ls.length} Leitungen`}</h3>${ls.map(l => `<p class="lk"><span>${LINES[l.type].name}${l.note ? `, ${esc(l.note)}` : ''}</span><b>${m2(E.cableLength(P(), l))} m</b></p>`).join('')}` : '<p class="hint">Hier läuft noch keine Leitung durch. Zeichne eine Leitung bis zu diesem Punkt und tippe dann auf „Stockwerk“.</p>')
      + '<p class="hint">Verschiebst du den Durchbruch, wandert er auf dem anderen Stockwerk mit. Vor dem Bohren durch eine Decke muss eine Fachperson Statik und vorhandene Leitungen prüfen.</p>';
  }
  function other() { const o = E.partner(P(), app.selected()); if (!o) return; setFloor(o.i); app.select({ kind: 'devices', id: o.d.id }); }
  /** Hinweis bei einer Leitung, die auf anderen Stockwerken weitergeht. */
  const lineHint = l => { const q = E.cableParts(P(), l).filter(x => x.l !== l && x.l.id !== l.id); return q.length ? `<p class="hint">Geht weiter auf: ${[...new Set(q.map(x => esc(x.f.name)))].join(', ')}. Ganzes Kabel ${m2(E.cableLength(P(), l))} m. Art und Löschen gelten für das ganze Kabel.</p>` : ''; };
  /** Stockwerk, von dem der Strom kommt, wenn hier kein Verteiler sitzt. */
  const feed = () => { if (sourceOf(app.floor)) return null; const g = E.powerFloor(P(), app.fi); return g < 0 ? null : g; };
  return { open, place, cross, button, props, other, lineHint, feed };
}

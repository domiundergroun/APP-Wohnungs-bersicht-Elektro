// Prüfprotokoll als eigene Ansicht über dem Verteiler: Messwerte, Sichtprüfung und Angaben eintragen, als PDF ausgeben.
import * as P from './pruefprotokoll.js';
import * as V from './verteiler.js';
import * as M from './model.js';
import * as Br from './bridge.js';
import { $, esc } from './util.js';

const TABS = [['mess', 'Messwerte'], ['look', 'Sichtprüfung'], ['head', 'Angaben']];
const TAG = { ok: 'grn', bad: 'red', open: '', skip: '' };

export function setupProtocol(app, { dialog, closeDialog, toast, ic, root, edit, travel }) {
  let S = null; // { id, tab, sel, key }
  const el = () => $('#mp'), may = () => !app.rec || app.mayNew('test'), F = () => app.floor, D = () => M.byId(F()?.devices ?? [], S.id), part = () => (S.sel ? M.byId(F().parts ?? [], S.sel) : null);
  const put = (p, k, v) => { let ok = true; if (k in P.VALUES && !P.parse(k, v)) ok = false; else edit(f => { P.put(f, M.byId(f.devices, S.id), p === '@' ? '@' : M.byId(f.parts, p.id), k, v); }); return ok; };
  function open(id) { S = { id, tab: 'mess', sel: null }; draw(); }
  function close() { S = null; el()?.remove(); }

  // ---------- Zeichnen ----------
  /** Aufbau nur neu zeichnen, wenn sich die Ansicht ändert. Sonst nur Ergebnisse nachführen: Beim Wechsel von Feld zu Feld bliebe der Tipp sonst ohne Wirkung und die Tastatur ginge zu. */
  function draw() {
    if (!S) return; if (!app.project || !V.isPanel(D())) return close(); if (S.sel && !part()) S.sel = null;
    const p = part(), key = [S.tab, S.sel, p?.type, may()].join(); let e = el();
    if (!e) { e = document.createElement('section'); e.id = 'mp'; root.insertBefore(e, $('#toast', root)); e.onclick = click; e.onchange = change; e.onkeydown = enter; S.key = null; }
    if (key !== S.key) {
      const old = $('.vscroll', e), top = old && S.key?.split(',')[0] === S.tab ? old.scrollTop : 0; S.key = key; e.className = p ? 'has' : '';
      e.innerHTML = `<header class="bar"><button class="ib" data-v="back" aria-label="Zurück zum Verteiler">${ic('back')}</button><div class="ttl"><b>Prüfprotokoll</b><small data-sum></small></div><button class="ib" data-v="undo" aria-label="Rückgängig">${ic('undo')}</button><button class="ib" data-v="redo" aria-label="Wiederholen">${ic('redo')}</button><button class="ib" data-v="pdf" aria-label="Als PDF ausgeben">${ic('print')}</button></header>
      <div class="vtabs" role="tablist">${TABS.map(([k, n]) => `<button role="tab" data-tab="${k}" aria-selected="${k === S.tab}">${n}</button>`).join('')}</div>
      <div class="vmain"><div class="vscroll">${S.tab === 'look' ? looks() : S.tab === 'head' ? heads() : '<div data-list></div>'}</div></div>${p ? `<div class="vsheet">${sheet(p)}</div>` : ''}`;
      $('.vscroll', e).scrollTop = top; if (!may()) e.querySelectorAll('input,select').forEach(i => (i.disabled = true));
    }
    patch(e, p); if (p) $(`[data-row="${p.id}"]`, e)?.scrollIntoView({ block: 'nearest' });
  }
  function patch(e, p) {
    const s = P.summary(F(), D()), h = P.head(F(), D()), t = p ? P.record(F(), D(), p) : null;
    $('[data-sum]', e).textContent = s.bad ? `${s.bad} ${s.bad === 1 ? 'Mangel' : 'Mängel'}, ${s.done} von ${s.all - s.skip} in Ordnung` : s.verdict === 'ok' ? 'Vollständig, ohne Mangel' : `${s.done} von ${s.all - s.skip} gemessen`;
    $('[data-v=undo]', e).disabled = !app.undo.length; $('[data-v=redo]', e).disabled = !app.redo.length;
    const l = $('[data-list]', e); if (l) l.innerHTML = list(s);
    for (const b of e.querySelectorAll('[data-look]')) b.setAttribute('aria-pressed', h[b.dataset.look] === b.dataset.a);
    for (const i of e.querySelectorAll('[data-f]')) { const [who, k] = i.dataset.f.split(':'), r = who === '@' ? h : t ?? {}; if (i === document.activeElement && i.matches('input:not([type=checkbox])')) continue; if (i.type === 'checkbox') i.checked = !!r[k]; else i.value = k in P.VALUES ? P.show(k, r) : r[k] ?? ''; }
    const v = $('[data-res]', e); if (v) v.innerHTML = result(s.rows.find(r => r.p === p)); const pl = $('[data-plant]', e); if (pl) pl.innerHTML = s.plant.map(msg).join('');
    const todo = $('[data-todo]', e); if (todo) todo.textContent = s.todo.length ? `Noch offen: ${s.todo.join(', ')}.` : 'Alle Angaben sind vollständig.';
  }
  const msg = m => `<p class="mm ${m.lv}">${ic(m.lv === 'bad' ? 'alert' : 'info')}<span>${esc(m.text)}</span></p>`;
  const tag = lv => `<i class="tag ${TAG[lv]}">${P.LEVEL[lv]}</i>`;
  const result = r => (!r ? '' : r.msgs.map(msg).join('') + (r.lv === 'open' ? `<p class="hint">Es fehlt noch: ${esc(r.missing.join(', '))}.</p>` : r.lv === 'ok' ? `<p class="mm ok">${ic('okc')}<span>Grenzwerte eingehalten.</span></p>` : ''));
  const shown = r => P.fieldsFor(r.p).filter(k => r.t[k] != null).map(k => `${P.VALUES[k].sym} ${P.show(k, r.t)} ${P.VALUES[k].unit}`).join(' · ');
  function list(s) {
    if (!s.all) return '<div class="vempty"><p>Im Verteiler sind noch keine Stromkreise. Setze zuerst im Aufbau FI-Schalter und LS-Schalter ein.</p></div>';
    return `<div class="vlist">${s.rows.map(r => `<button data-row="${r.p.id}" aria-pressed="${S.sel === r.p.id}"><b class="vn">${esc(r.p.name || '–')}</b><span class="t"><b>${esc(r.p.text || (r.out ? 'Ohne Beschriftung' : V.ptype(r.p).name))}</b><small>${shown(r) || esc([V.rating(r.p), r.p.cable].filter(Boolean).join(' · '))}</small></span>${tag(r.lv)}</button>`).join('')}</div><p class="hint vnote" data-todo></p>`;
  }
  const box = (k, l, inner, unit = '', cls = '') => `<label class="f ${cls}"><span>${l}</span><span class="in">${inner}${unit ? `<b>${unit}</b>` : ''}</span></label>`;
  const num = (who, k) => { const v = P.VALUES[k]; return box(k, `${v.name} ${v.sym}`, `<input data-f="${who}:${k}" ${k === 'iso' ? '' : 'inputmode="decimal"'} enterkeyhint="next" placeholder="${v.ph}" autocomplete="off">`, v.unit); };
  const txt = (who, k, l, ph = '', type = 'text') => box(k, l, `<input data-f="${who}:${k}" type="${type}" ${type === 'text' ? 'maxlength="500"' : ''} placeholder="${ph}" autocomplete="off">`, '', type === 'date' ? '' : 'wide');
  const sel = (k, l, o, cls = 'wide') => box(k, l, `<select data-f="@:${k}"><option value="">bitte wählen${Object.entries(o).map(([v, n]) => `<option value="${v}">${esc(n)}`).join('')}</select>`, '', cls);
  const chk = (who, k, l) => `<label class="tg"><span>${l}</span><input type="checkbox" data-f="${who}:${k}"></label>`;
  function sheet(p) {
    const ks = P.fieldsFor(p), max = P.zsMax(p);
    return `<div class="hd"><div><b>${esc([p.name, p.text].filter(Boolean).join(' ') || V.ptype(p).name)}</b><small>${esc([V.longName(p), p.cable].filter(Boolean).join(', '))}</small></div><button class="ib" data-v="unsel" aria-label="Schließen">${ic('x')}</button></div>
    <div class="grid">${ks.map(k => num('p', k)).join('')}</div><div data-res aria-live="polite"></div>
    ${ks.includes('zs') ? `<p class="hint">${max ? `Schleifenimpedanz höchstens ${String(Math.floor(max * 100) / 100).replace('.', ',')} Ω. ` : ''}Es genügt Impedanz oder Kurzschlussstrom. Trage jeweils den ungünstigsten Wert des Stromkreises ein.</p>` : '<p class="hint">Es genügt Auslösestrom oder Auslösezeit beim Nennfehlerstrom.</p>'}
    ${chk('p', 'bad', 'Mangel festgestellt')}${chk('p', 'skip', 'Nicht geprüft, z. B. Reserve')}<div class="grid">${txt('p', 'note', 'Bemerkung', 'frei')}</div><button class="btn wide" data-v="next">Nächster${ic('next')}</button>`;
  }
  function looks() { return `<div class="mform">${['Besichtigen', 'Erproben'].map(g => `<h3>${g}</h3>${P.CHECKS.filter(c => c.part === g).map(c => `<div class="mk"><span>${esc(c.name)}</span><div class="seg" role="group" aria-label="${esc(c.name)}">${Object.entries(P.ANSWERS).map(([a, n]) => `<button data-look="${c.k}" data-a="${a}" ${may() ? '' : 'disabled'}>${n}</button>`).join('')}</div></div>`).join('')}`).join('')}</div>`; }
  function heads() {
    return `<div class="mform"><p class="hint" data-todo></p><div class="grid">${sel('kind', 'Art der Prüfung', P.KINDS)}${txt('@', 'date', 'Datum der Prüfung', '', 'date')}${txt('@', 'next', 'Nächste Prüfung', '', 'date')}${sel('netz', 'Netzform', Object.fromEntries(P.NETS.map(n => [n, n])), '')}${txt('@', 'geraet', 'Messgerät', 'Hersteller, Typ, Nummer')}${txt('@', 'pruefer', 'Prüfer', 'Name')}${txt('@', 'firma', 'Firma', 'frei')}${txt('@', 'kunde', 'Auftraggeber', 'frei')}${txt('@', 'anlage', 'Anlage, Anschrift', 'frei')}${num('@', 'ra')}${num('@', 'rpa')}</div><div data-plant></div>${chk('@', 'last', 'Isolation mit angeschlossenen Verbrauchern gemessen')}<div class="grid">${txt('@', 'note', 'Bemerkung zur Anlage', 'frei')}</div>
    <p class="hint">Die Netzform steht beim Netzbetreiber oder im Zählerschrank. Die App vergleicht mit den Grenzwerten, das Ergebnis bestätigt eine Elektrofachkraft mit ihrer Unterschrift.</p>${may() ? `<button class="btn wide" data-v="again">${ic('refresh')}Neue Prüfung beginnen</button>` : ''}</div>`;
  }

  // ---------- Bedienung ----------
  function change(e) {
    const i = e.target.closest('[data-f]'); if (!i || !may()) return; const [who, k] = i.dataset.f.split(':'), p = who === '@' ? '@' : part(); if (!p) return;
    i.closest('.in')?.classList.remove('no');
    if (!put(p, k, i.type === 'checkbox' ? i.checked : i.value)) { i.closest('.in').classList.add('no'); toast(k === 'iso' ? 'Bitte eine Zahl eingeben, z. B. 500 oder >999.' : 'Bitte eine Zahl eingeben, z. B. 0,45.'); }
    else if (k in P.VALUES) i.value = P.show(k, P.record(F(), D(), p));
  }
  /** Weiter-Taste der Tastatur springt ins nächste Feld, nach dem letzten zum nächsten Stromkreis. */
  function enter(e) { if (e.key !== 'Enter' || !e.target.matches('input:not([type=checkbox])')) return; e.preventDefault(); const l = [...el().querySelectorAll('.grid input')].filter(x => x.type !== 'date'), n = l[l.indexOf(e.target) + 1]; if (n && !(S.sel && n.dataset.f === 'p:note')) n.focus(); else { e.target.blur(); if (S.sel && !$('.no', el())) step(true); } }
  function step(focus) { const l = P.rows(F(), D()), i = l.findIndex(r => r.p.id === S.sel), n = l[i + 1]; S.sel = n?.p.id ?? null; draw(); if (!n) toast('Das war der letzte Stromkreis.'); else { const s = $('.vsheet', el()); s.scrollTop = 0; if (focus) $('input', s).focus(); } }
  function click(e) {
    e.stopPropagation(); const d = e.target.closest('button')?.dataset; if (!d) return;
    if (d.tab) { S.tab = d.tab; S.sel = null; return draw(); } if (d.row) { S.sel = S.sel === d.row ? null : d.row; return draw(); }
    if (d.look) return may() && put('@', d.look, P.head(F(), D())[d.look] === d.a ? '' : d.a);
    switch (d.v) {
      case 'back': return close(); case 'unsel': S.sel = null; return draw(); case 'next': return step(false); case 'undo': return travel('undo', 'redo'); case 'redo': return travel('redo', 'undo'); case 'pdf': return pdf();
      case 'again': return dialog('Neue Prüfung beginnen?', '<p>Alle Messwerte, die Sichtprüfung und das Datum werden geleert. Anlage, Prüfer und Messgerät bleiben stehen. Gib das bisherige Protokoll vorher als PDF aus.</p>', () => { closeDialog(); edit(f => P.restart(f, M.byId(f.devices, S.id))); toast('Bereit für eine neue Prüfung.'); }, 'Leeren', true);
    }
  }
  function pdf() {
    const s = P.summary(F(), D()), go = () => { closeDialog(); Br.printHtml(`Prüfprotokoll ${V.panelName(D())}`, P.protocol(app.project, F(), D())); }; if (!s.todo.length) return go();
    dialog('Protokoll ist noch nicht vollständig', `<p>Es fehlt: ${esc(s.todo.join(', '))}.</p><p class="hint">Im PDF steht dann, was offen ist.</p>`, go, 'Trotzdem ausgeben');
  }
  function back() { if (!S) return false; if (S.sel) { S.sel = null; draw(); } else close(); return true; }
  return { open, close, draw, back, isOpen: () => !!S };
}

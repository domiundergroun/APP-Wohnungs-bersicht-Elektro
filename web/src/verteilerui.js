// Verteiler-Ansicht im Editor: Aufbau, Verdrahtung, Stromkreise, Prüfung und Schnellaufnahme per Foto.
import * as V from './verteiler.js';
import * as M from './model.js';
import * as Br from './bridge.js';
import { DEV, hasCircuit } from './catalog.js';
import { setupProtocol } from './pruefprotokollui.js';
import { panelSvg } from './verteilerbild.js';
import { circuitLines, checkLines, cableType, cableLen, joinCable, lineText } from './leitungen.js';
import { labelPages, listPage, schematicPages, printable } from './verteilerplan.js';
import { readPanel } from './verteilerfoto.js';
import { $, esc, parseNum } from './util.js';

const FAST = [['ls', {}], ['ls', { amp: 10 }], ['ls', { poles: '3' }], ['ls', { char: 'C' }], ['fi', {}], ['fi', { amp: 63 }], ['fils', {}], ['haupt', {}], ['uess', {}]];
const TABS = [['bau', 'Aufbau'], ['draht', 'Verdrahtung'], ['kreis', 'Stromkreise'], ['check', 'Prüfung']];

export function setupPanel(app, ui) {
  const { dialog, closeDialog, field, toast, ic, root, edit, travel, setFloor, inUse } = ui;
  let S = null; // { id, tab, sel, wsel, from, slot, zoom, draft, photo, marks }
  const proto = setupProtocol(app, ui);
  const el = () => $('#vt'), may = () => S?.draft || app.mayNew('part');
  const F = () => (S.draft ? S.draft.f : app.floor), D = () => M.byId(F().devices, S.id), sel = () => M.byId(F().parts ?? [], S.sel);
  const change = fn => { if (S.draft) { fn(F()); draw(); } else edit(fn); };

  // ---------- Öffnen und Anlegen ----------
  const all = () => (app.project?.floors ?? []).flatMap((f, i) => f.devices.filter(V.isPanel).map(d => ({ f, i, d })));
  /** Aus der Leiste: vorhandenen Verteiler öffnen, wählen oder den ersten anlegen. */
  function start(tab) {
    const l = all(); if (!l.length) return create(); if (l.length === 1 && !app.mayNew('device', 'verteiler')) return go(l[0], tab); if (tab && l.length === 1) return go(l[0], tab);
    const dl = dialog('Verteiler', `<div class="menu">${l.map((x, i) => `<button type="button" data-i="${i}">${ic('panelbox')}<span>${esc(V.panelName(x.d))}<br><small>${esc([x.f.name, M.byId(x.f.rooms, x.d.room)?.name].filter(Boolean).join(', '))}</small></span><small>${V.partsOf(x.f, x.d.id).length} Bauteile</small></button>`).join('')}</div>${app.mayNew('device', 'verteiler') ? `<button type="button" class="btn wide" data-nw>${ic('plus')}Weiteren Verteiler anlegen</button>` : ''}`);
    dl.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.i != null) { closeDialog(); go(l[+b.dataset.i], tab); } if ('nw' in b.dataset) create(); };
  }
  function go({ i, d }, tab) { if (app.fi !== i) setFloor(i); open(d.id); if (tab) { S.tab = tab; draw(true); } }
  const mount = on => `<label class="f"><span>Einbau</span><span class="in"><select name="flush"><option value="">Aufputz, Kasten vor der Wand<option value="1"${on ? ' selected' : ''}>Unterputz, Kasten in der Wand</select></span></label>`;
  function create() {
    if (!app.mayNew('device', 'verteiler')) return toast('Du darfst im Bereich Elektro nichts anlegen.');
    const rooms = app.floor.rooms, fl = rooms.find(r => /flur|diele|eingang|keller|hauswirt|technik/i.test(r.name)) ?? rooms[0];
    dialog('Neuer Verteiler', field('name', 'Name', '', '', 'placeholder="z. B. Unterverteilung Wohnung"') + (rooms.length ? `<label class="f"><span>Raum</span><span class="in"><select name="room">${rooms.map(r => `<option value="${r.id}"${r === fl ? ' selected' : ''}>${esc(r.name)}`).join('')}</select></span></label>` : '') + `<div class="two">${field('rows', 'Reihen', '2', 'Reihen')}${field('te', 'Plätze je Reihe', '12', 'TE')}</div>${rooms.length ? mount(false) : ''}<p class="hint">Üblich sind 12 Plätze je Reihe. Reihen kommen bei Bedarf von selbst dazu. Die genaue Stelle an der Wand legst du später im Plan fest.</p>`, g => {
      const rows = parseNum(g.elements.rows.value), te = parseNum(g.elements.te.value); const bad = sizeError(rows, te); if (bad) return bad;
      let d; edit(f => { const r = M.byId(f.rooms, g.elements.room?.value), o = { note: g.elements.name.value.trim(), rows, te, w: Math.max(36, Math.round(te * 1.75 + 12)), h: Math.max(40, rows * 15 + 15) };
        if (r) { const a = r.pts[0], b = r.pts[1]; d = M.addDevice(f, 'verteiler', { x: a.x, y: a.y }, { room: r.id, edge: 0, off: M.fitOff(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(b.x - a.x, b.y - a.y) / 2, o.w), ...o }); }
        else { d = { id: M.uid(), type: 'verteiler', z: DEV.verteiler.z, circuit: '', ...o, room: null, x: 0, y: 0, rot: 0 }; f.devices.push(d); } if (g.elements.flush?.value) V.setFlush(d, true); V.addPart(f, d, 'zuleit'); });
      closeDialog(); open(d.id);
    }, 'Anlegen');
  }
  const sizeError = (r, t) => (!Number.isInteger(r) || r < 1 || r > 20 ? 'Bitte 1 bis 20 Reihen eingeben.' : !Number.isInteger(t) || t < 4 || t > 60 ? 'Bitte 4 bis 60 Plätze je Reihe eingeben.' : null);
  function open(id) { S = { id, tab: 'bau', zoom: 0, brand: V.partsOf(app.floor, id).findLast(p => V.BRANDS.includes(p.brand))?.brand ?? '' }; app.sel = null; app.tray = null; inUse(true); if (may() && V.freeBlock(app.floor, id, true)) change(f => V.freeBlock(f, id)); draw(true); }
  function close() { proto.close(); S = null; el()?.remove(); inUse(false); }

  // ---------- Zeichnen ----------
  function draw(fresh) {
    if (!S) return; if (!app.project || !D()) { drag?.stop(); return close(); } if (drag?.on) { drag.later = true; return; }
    if (S.sel && !sel()) S.sel = null; if (S.wsel && !M.byId(F().wires ?? [], S.wsel)) S.wsel = null; if (S.from && !S.from.startsWith('@') && !M.byId(F().parts ?? [], S.from.split(':')[0])) S.from = null;
    let e = el(); if (!e) { e = document.createElement('section'); e.id = 'vt'; root.insertBefore(e, $('#toast', root)); // Meldungen stehen damit unter den Reitern, siehe verteiler.css
      e.onclick = click; e.onchange = ev => { const i = ev.target.closest('[data-f]'); if (i) apply(i); }; fresh = true; e.onpointerdown = hold; e.oncontextmenu = ev => { if (drag || ev.target.closest('.vsvg')) ev.preventDefault(); }; e.addEventListener('touchmove', ev => { if (drag?.on) ev.preventDefault(); }, { passive: false }); }
    const old = $('.vscroll', e), at = fresh || !old ? [0, 0] : [old.scrollLeft, old.scrollTop], d = D(), f = F(), ps = V.partsOf(f, d.id), sh = sheet(), tab = S.draft ? 'bau' : S.tab;
    e.className = (sh ? 'has ' : '') + (may() ? '' : 'lock');
    e.innerHTML = `<header class="bar"><button class="ib" data-v="back" aria-label="${S.draft ? 'Aufnahme verwerfen' : 'Zurück zum Plan'}">${ic('back')}</button><button class="ttl" data-v="size" ${may() ? '' : 'disabled'}><b>${S.draft ? 'Aufnahme prüfen' : esc(V.panelName(d))}</b><small>${V.rowsOf(d)} ${V.rowsOf(d) === 1 ? 'Reihe' : 'Reihen'} mit ${V.teOf(d)} TE${S.draft ? '' : ic('down')}</small></button>${S.draft ? '' : `<button class="ib" data-v="undo" aria-label="Rückgängig" ${app.undo.length ? '' : 'disabled'}>${ic('undo')}</button><button class="ib" data-v="redo" aria-label="Wiederholen" ${app.redo.length ? '' : 'disabled'}>${ic('redo')}</button>${may() ? `<button class="ib" data-v="cam" aria-label="Mit Kamera aufnehmen">${ic('camera')}</button>` : ''}`}</header>
    ${S.draft ? banner(ps) : `<div class="vtabs" role="tablist">${TABS.map(([k, n]) => `<button role="tab" data-tab="${k}" aria-selected="${k === tab}">${n}${k === 'check' && ps.length ? badge() : ''}</button>`).join('')}</div>`}
    <div class="vmain"><div class="vscroll">${tab === 'kreis' ? table() : tab === 'check' ? checks() : board(ps)}</div>${['bau', 'draht'].includes(tab) && (ps.length || S.tab === 'draht') ? `<button class="fab" data-v="zoom" aria-label="${S.zoom ? 'Ganze Breite zeigen' : 'Größer zeigen'}">${ic(S.zoom ? 'fit' : 'zoomin')}</button>` : ''}</div>${sh ? `<div class="vsheet">${sh}</div>` : ''}`;
    const sc = $('.vscroll', e); size(sc); sc.scrollLeft = at[0]; sc.scrollTop = at[1]; show(sc); if (!may()) e.querySelectorAll('.vsheet input,.vsheet select').forEach(i => (i.disabled = true));
  }
  /** Neu gewähltes Bauteil ins Bild holen, das Blatt darunter verdeckt sonst oft die Hälfte. */
  function show(sc) { const id = S.sel ?? S.slot; if (!id || id === S.shown) return void (S.shown = id); S.shown = id; const g = sc.querySelector(`[data-part="${S.sel}"] rect,[data-slot="${S.slot}"] rect`); if (!g) return; const a = g.getBoundingClientRect(), b = sc.getBoundingClientRect(); if (a.top < b.top + 8 || a.bottom > b.bottom - 8) sc.scrollTop += a.top - b.top - Math.max(8, (b.height - a.height) / 2); if (a.left < b.left || a.right > b.right) sc.scrollLeft += a.left - b.left - 20; }
  /** Grafik auf die Breite bringen; Bauteile bleiben dabei immer mit dem Finger treffbar. */
  function size(sc) { const g = $('svg.vsvg', sc); if (!g) return; const fitW = sc.clientWidth - 20, k = (S.zoom ? 1.7 : 1) * Math.max(fitW / +g.dataset.w, (S.tab === 'draht' && !S.draft ? 30 : 24) / 40), kk = Math.min(k, S.zoom ? 2.2 : 1.5); g.setAttribute('width', +g.dataset.w * kk); g.setAttribute('height', g.viewBox.baseVal.height * kk); }
  const findings = () => [...V.check(app.project, F(), D()), ...V.checkBig(app.project, F(), D()), ...checkLines(app.project, F(), D())].sort((a, b) => (a.lv === 'info') - (b.lv === 'info'));
  const badge = () => { const n = findings().filter(c => c.lv === 'warn').length; return n ? `<em>${n}</em>` : ''; };
  /** Ausschnitt des Fotos, in dem Geräte erkannt wurden. */
  function view() { const { w, h, box } = S.photo, l = [...box.values()].flat(); if (!l.length) return `0 0 ${w} ${h}`; const xs = l.map(c => c[0]), ys = l.map(c => c[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), m = (x1 - x0) * .06, n = (y1 - y0) * .35; const X = Math.max(0, x0 - m), Y = Math.max(0, y0 - n); return [X, Y, Math.min(w, x1 + m) - X, Math.min(h, y1 + n) - Y].map(Math.round).join(' '); }
  function banner(ps) {
    const q = ps.filter(p => S.marks.has(p.id)).length;
    return `<div class="vfoto"><div class="vpic">${S.photo ? `<svg viewBox="${view()}"><image href="${esc(S.photo.img)}" width="${S.photo.w}" height="${S.photo.h}"/>${ps.filter(p => S.photo.box.has(p.id)).map(p => { const b = S.photo.box.get(p.id), u = S.photo.w / 100; return `<g data-part="${p.id}"><polygon points="${b.map(c => c.join(',')).join(' ')}" fill="${S.sel === p.id ? '#E2661F' : '#fff'}" fill-opacity="${S.sel === p.id ? .3 : .06}" stroke="${S.marks.has(p.id) ? '#FF8A45' : '#54D08A'}" stroke-width="${u * .5}"/></g>`; }).join('')}</svg>` : ''}</div>
    <div class="vq"><p><b>${ps.length} ${ps.length === 1 ? 'Bauteil' : 'Bauteile'} erkannt</b>${q ? `<br>${q === 1 ? 'Eines ist' : `${q} sind`} unsicher und mit ? markiert. Tippe zum Prüfen darauf.` : '<br>Vergleiche die Anordnung kurz mit dem Foto.'}</p><div><button class="btn" data-v="more">${ic('camera')}Weiteres Foto</button><button class="btn pri" data-v="take">Übernehmen</button></div></div></div>`;
  }
  function board(ps) {
    const d = D(), wires = S.tab === 'draht' && !S.draft;
    if (ps.every(p => p.type === 'zuleit') && !S.slot && !S.sel && !S.draft) return `<div class="vempty">${may() ? `<div class="big"><button data-v="cam">${ic('camera')}<b>Mit Kamera aufnehmen</b><small>Foto machen, die App erkennt Anordnung und Bauteile</small></button><button data-v="add">${ic('plus')}<b>Von Hand aufbauen</b><small>Bauteile von Hager, Siemens, ABB, AEG einsetzen</small></button><button data-v="sample">${ic('panelbox')}<b>Mit Vorlage beginnen</b><small>Üblicher Aufbau für eine Wohnung, danach frei änderbar</small></button></div>${ps.length ? `<p>${ic('okc')} Der Klemmblock für die Zuleitung ist schon angelegt.</p><div class="vsv">${panelSvg(F(), d, {})}</div>` : ''}` : '<p>Dieser Verteiler ist noch leer.</p>'}</div>`;
    const bare = !wires && !S.draft && may() && V.circuits(F(), d.id).length && !V.wiresOf(F(), d.id).length;
    return `${bare ? `<div class="vhelp"><span>Noch ohne Stromschiene und Adern</span><button class="btn sm" data-v="auto">${ic('wand')}Anschließen</button></div>` : ''}${wires && may() ? `<div class="vhelp"><span>${S.from ? 'Jetzt die zweite Klemme antippen' : 'Zwei Klemmen nacheinander antippen, um eine Ader zu ziehen'}</span><button class="btn sm" data-v="auto">${ic('wand')}Automatisch</button></div>` : ''}<div class="vsv">${panelSvg(F(), d, { wires, sel: S.sel, wsel: S.wsel, from: S.from, marks: S.marks, tap: !wires && may(), slot: S.slot })}</div>${wires ? legend() : ''}`;
  }
  const legend = () => { const u = new Set(V.wiresOf(F(), S.id).map(w => w.ader)), b = V.balance(F(), D()); return u.size ? `<div class="vleg">${Object.entries(V.ADER).filter(([k]) => u.has(k)).map(([, [n, c]]) => `<span><i style="background:${c}"></i>${n}</span>`).join('')}</div><p class="hint vbal">Abgänge je Außenleiter: L1 ${b.L1}, L2 ${b.L2}, L3 ${b.L3}</p>` : ''; };
  function table() {
    const f = F(), l = V.circuits(f, S.id), G = V.feeds(f, S.id), zu = V.blockOf(f, S.id), card = zu || may() ? `<button ${zu ? `data-row="${zu.id}"` : 'data-v="block"'} aria-pressed="${!!zu && S.sel === zu.id}"><b class="vn">Zul.</b><span class="t"><b>Zuleitung</b><small>${zu?.amp && zu.cable ? esc(`Vorsicherung ${zu.amp} A · ${zu.cable}`) : zu ? 'Noch nicht berechnet' : 'Klemmblock einsetzen und berechnen'}</small></span>${ic('next')}</button>` : '';
    if (!l.length) return (card ? `<div class="vlist">${card}</div>` : '') + '<div class="vempty"><p>Noch keine Abgänge. Setze zuerst im Aufbau LS-Schalter ein.</p></div>';
    const C = circuitLines(app.project, f, D());
    return `<div class="vprint"><button class="btn sm" data-v="print">${ic('share')}Drucken: Beschriftung, Liste, Stromlaufplan</button></div><div class="vlist">${card}${l.map(p => { const v = V.feedOf(p, G), n = V.loads(app.project, p.name).length; return `<button data-row="${p.id}" aria-pressed="${S.sel === p.id}"><b class="vn">${esc(p.name || '–')}</b><span class="t"><b>${esc(p.text || 'Ohne Beschriftung')}</b><small>${[V.rating(p) + (p.poles?.startsWith('3') ? ' 3-polig' : ''), p.cable && esc(cableType(p.cable)), lineText(C.get(p.id)), v && v.ph.join(' '), v?.rcd && v.rcd !== p && esc(v.rcd.name), n ? `${n} im Plan` : ''].filter(Boolean).join(' · ')}</small></span>${ic('next')}</button>`; }).join('')}</div>`;
  }
  function checks() {
    const l = findings(); if (!V.partsOf(F(), S.id).length) return '<div class="vempty"><p>Noch nichts zu prüfen.</p></div>';
    return `<div class="vlist"><button data-v="proto">${ic('list')}<span class="t"><b>Prüfprotokoll</b><small>Messwerte je Stromkreis eintragen und als PDF ausgeben</small></span>${ic('next')}</button></div><div class="vlist chk">${l.length ? l.map(c => `<${c.id ? `button data-row="${c.id}"` : 'div'} class="${c.lv}">${ic(c.lv === 'warn' ? 'alert' : 'info')}<span class="t">${esc(c.text)}</span></${c.id ? 'button' : 'div'}>`).join('') : `<div class="ok">${ic('okc')}<span class="t">Nichts Auffälliges gefunden.</span></div>`}</div><p class="hint vnote">Die Prüfung ist eine Planungshilfe und ersetzt keine Fachkraft. Arbeiten im Verteiler dürfen nur eingetragene Elektrofachbetriebe ausführen.</p>`;
  }

  // ---------- Eigenschaften ----------
  const head = (t, sub = '', act = '') => `<div class="hd"><div><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</div>${act}<button class="ib" data-v="unsel" aria-label="Schließen">${ic('x')}</button></div>`;
  const pick = (k, l, v, opts, none) => `<label class="f"><span>${l}</span><span class="in"><select data-f="${k}">${none != null ? `<option value="">${none}` : ''}${(opts.some(([o]) => String(o) === String(v ?? '')) || v == null || v === '' ? opts : [[v, v], ...opts]).map(([o, n]) => `<option value="${esc(o)}"${String(o) === String(v ?? '') ? ' selected' : ''}>${esc(n)}`).join('')}</select></span></label>`;
  const txt = (k, l, v, ph = '', cls = '') => `<label class="f ${cls}"><span>${l}</span><span class="in"><input data-f="${k}" value="${esc(v ?? '')}" placeholder="${ph}" autocomplete="off"></span></label>`;
  const b = (v, icon, label, cls = '') => `<button class="ib ${cls}" data-v="${v}" aria-label="${label}">${ic(icon)}</button>`;
  function sheet() {
    const f = F(), p = sel();
    if (S.wsel) { const w = M.byId(f.wires, S.wsel); return head(V.ADER[w.ader]?.[0] ?? 'Ader', `${esc(ends(w.a))} nach ${esc(ends(w.b))}`, may() ? b('wdel', 'trash', 'Ader löschen', 'red') : '') + `<div class="grid">${pick('w.ader', 'Ader', w.ader, Object.entries(V.ADER).map(([k, [n]]) => [k, n]))}${pick('w.mm', 'Querschnitt', w.mm, V.WIRE_MM.map(m => [m, `${String(m).replace('.', ',')} mm²`]))}${[w.a, w.b].some(e => e.p === V.blockOf(f, S.id)?.id) ? '' : pick('w.kind', 'Ausführung', w.kind, [['sch', 'Phasenschiene']], 'Einzelader')}</div>`; }
    if (p && S.tab !== 'draht') return props(p);
    if (S.slot && may() && (S.draft || S.tab === 'bau')) return palette(); return '';
  }
  const ends = e => { if (e.p === '@') return e.k === 'PE' ? 'PE-Schiene' : /^N\d/.test(e.k) ? `N-Schiene ${e.k.slice(1)}` : `Zuleitung ${e.k}`; const p = M.byId(F().parts, e.p); return `${p.name || V.ptype(p).name} Klemme ${V.pins(p).find(i => i.k === e.k)?.label ?? e.k}`; };
  function props(p) {
    const zu = p.type === 'zuleit', t = V.ptype(p), num = l => l.map(v => [v, String(v)]), n = V.loads(app.project, p.name), sug = V.artFor(p.brand, p), why = S.marks?.get(p.id), run = t.out && !S.draft ? circuitLines(app.project, F(), D()).get(p.id) : null;
    return head(esc(p.name ? `${p.name}: ${V.longName(p)}` : V.longName(p)), `Reihe ${p.row + 1}, ${String(p.w).replace('.', ',')} TE breit`, may() ? b('dup', 'copy', 'Daneben noch einmal einsetzen') + b('del', 'trash', 'Löschen', 'red') : '')
      + (why ? `<p class="vwhy">${ic('alert')}<span>${esc(why)}. Bitte prüfen.</span><button class="btn sm" data-v="good">Stimmt so</button></p>` : '')
      + (may() ? `<div class="vmove" role="group" aria-label="Verschieben">${b('left', 'back', 'Nach links')}${b('right', 'fwd', 'Nach rechts')}${b('up', 'up', 'Eine Reihe höher')}${b('down', 'dn', 'Eine Reihe tiefer')}<span>Oder im Bild gedrückt halten und ziehen</span></div>` : '')
      + (zu && !S.draft && may() ? `<button class="btn pri wide vopen" data-v="calc">${ic('wand')}Zuleitung berechnen</button>` : '')
      + `<div class="grid">${pick('type', 'Bauteil', p.type, Object.entries(V.PT).map(([k, x]) => [k, x.name]))}${t.poles ? pick('poles', p.type === 'aktor' ? 'Kanäle' : 'Pole', p.poles, t.poles.map(q => [q, V.poleName({ ...p, poles: q })])) : ''}${t.char ? pick('char', p.type === 'uess' ? 'Typ' : zu ? 'Verlegeart' : 'Kennlinie', p.char, zu ? t.char.map(k => [k, `${k}: ${V.LAY[k]}`]) : num(t.char), zu ? 'keine Angabe' : null) : ''}${t.amp ? pick('amp', zu ? 'Vorsicherung' : 'Nennstrom', p.amp, t.amp.map(a => [a, `${a} A`]), p.amp && !zu ? null : 'unbekannt') : ''}${t.ma ? pick('ma', 'Fehlerstrom', p.ma, t.ma.map(a => [a, `${a} mA`])) : ''}${t.rcd ? pick('rcd', 'FI-Typ', p.rcd, num(t.rcd)) : ''}
      ${txt('name', 'Bezeichnung', p.name, 'z. B. F3')}${txt('text', 'Beschriftung', p.text, 'z. B. Küche Steckdosen')}${t.out ? pick('cable', 'Abgehende Leitung', cableType(p.cable), V.CABLES.map(c => [c, c]), 'keine Angabe') + (p.cable ? txt('len', 'Länge in m', String(cableLen(p.cable) ?? '').replace('.', ','), run?.m != null && !run.hand ? `${Math.ceil(run.m)} aus dem Plan` : 'aus dem Plan') : '') : zu ? `<label class="f"><span>Leitung</span><span class="in"><input value="${esc(p.cable || 'noch nicht berechnet')}" disabled></span></label>` : ''}${pick('brand', 'Hersteller', p.brand, V.BRANDS.map(x => [x, x]), 'keine Angabe')}${txt('art', 'Artikelnummer', p.art, sug || 'frei')}${txt('w', 'Breite in TE', String(p.w).replace('.', ','))}${txt('note', 'Notiz', p.note, 'frei')}</div>`
      + (sug && p.art === sug ? '<p class="hint">Artikelnummer aus Hersteller und Werten vorgeschlagen. Vor dem Bestellen bitte prüfen.</p>' : '')
      + (run?.u != null ? `<p class="hint">${Math.ceil(run.m)} m ${run.hand ? 'von Hand eingetragen' : 'nach dem Plan'}, Spannungsfall ${String(Math.round(run.sum * 10) / 10).replace('.', ',')} % ab dem Zähler${run.better ? `. Mit ${String(run.better).replace('.', ',')} mm² bliebe er unter 3 %` : ''}.</p>` : '')
      + (t.out && !S.draft ? `<h3>Im Plan an diesem Stromkreis</h3><p class="hint">${n.length ? esc(n.slice(0, 8).map(({ f, d }) => `${DEV[d.type].name}${M.byId(f.rooms, d.room) ? ` (${M.byId(f.rooms, d.room).name})` : ''}`).join(', ')) + (n.length > 8 ? ` und ${n.length - 8} weitere` : '') : 'Noch nichts zugeordnet.'}</p>${may() ? `<button class="btn wide" data-v="assign">${ic('plug')}Bauteile aus dem Plan zuordnen</button>` : ''}` : '');
  }
  function palette() {
    const it = (t, o, n) => `<button data-add='${esc(JSON.stringify([t, o]))}'>${n}</button>`, short = ([t, o]) => { const p = { type: t, ...V.PT[t].def, ...o }; return `<b>${esc(V.rating(p) || V.PT[t].name)}</b>${esc({ ls: 'LS', fi: 'FI', fils: 'FI/LS', haupt: 'Hauptschalter', uess: 'Überspannung' }[t] + (t === 'uess' ? '' : ' ' + V.poleName(p).replace('-polig', 'p')))}`; };
    return head('Bauteil einsetzen', `Reihe ${+S.slot.split(':')[0] + 1}, Platz ${+S.slot.split(':')[1] + 1}`) + `<div class="chips vbr" role="group" aria-label="Hersteller">${[['', 'Ohne Hersteller'], ...V.BRANDS.map(x => [x, x])].map(([k, n]) => `<button data-br="${k}" aria-pressed="${S.brand === k}">${n}</button>`).join('')}</div><div class="vfast">${FAST.map(q => it(...q, short(q))).join('')}</div><h3>Große Anschlüsse</h3><div class="vfast">${Object.entries(V.READY).map(([, [n, o]]) => it('fils', { poles: '3N', text: n, ...o }, `<b>${n.replace('CEE-Steckdose', 'CEE')}</b>FI/LS ${o.char}${o.amp}, 3p + N`)).join('')}</div>${Object.entries(V.PCATS).map(([c, n]) => `<h3>${n}</h3><div class="vall">${Object.entries(V.PT).filter(([, t]) => t.cat === c).map(([k, t]) => it(k, {}, esc(t.name))).join('')}</div>`).join('')}`;
  }
  function apply(i) {
    const k = i.dataset.f, v = i.value.trim();
    if (k.startsWith('w.')) { const g = k.slice(2); return change(f => { const w = M.byId(f.wires, S.wsel); if (g === 'mm') w.mm = +v; else if (v) w[g] = v; else delete w[g]; }); }
    if (k === 'w') { const w = parseNum(v), p = sel(); if (w == null || w < .5 || w > V.teOf(D()) || !Number.isInteger(w * 2)) { toast('Bitte eine Breite in halben TE eingeben, z. B. 1 oder 4,5.'); return draw(); } if (!V.free(F(), D(), p.row, p.x, w, p)) { toast('Daneben ist kein Platz für diese Breite.'); return draw(); } return change(f => (M.byId(f.parts, S.sel).w = w)); }
    if (k === 'len') { const m = v ? parseNum(v) : null; if (v && !(m > 0 && m <= 500)) { toast('Bitte eine Länge bis 500 m eingeben.'); return draw(); } return change(f => { const p = M.byId(f.parts, S.sel); p.cable = joinCable(cableType(p.cable), m); }); }
    if (k === 'cable') return change(f => { const p = M.byId(f.parts, S.sel); p.cable = joinCable(v, cableLen(p.cable)); });
    let full = false;
    change(f => {
      const p = M.byId(f.parts, S.sel), d = M.byId(f.devices, S.id), sug = V.artFor(p.brand, p), auto = !p.art || p.art === sug, was = p.name;
      if (['amp', 'ma'].includes(k)) { if (v) p[k] = +v; else delete p[k]; } else if (['brand', 'art', 'char', 'rcd'].includes(k)) { if (v) p[k] = v; else delete p[k]; } else p[k] = v.slice(0, 200);
      if (k === 'type') { for (const q of ['poles', 'char', 'amp', 'ma', 'rcd']) delete p[q]; Object.assign(p, V.PT[v].def); p.name = V.nextName({ ...f, parts: f.parts.filter(q => q !== p) }, p.panel, v); }
      if (k === 'type' || k === 'poles') { // andere Breite: bleiben, sonst an eine freie Stelle rücken
        const w = V.stdWidth(p.type, p.poles); if (w !== p.w) { if (V.free(f, d, p.row, p.x, w, p)) p.w = w; else { const s = V.findSpot({ ...f, parts: f.parts.filter(q => q !== p) }, d, w, p.row, 0); if (s) Object.assign(p, s, { w }); else full = true; } }
        const ok = new Set(V.pins(p).map(q => q.k)); f.wires = (f.wires ?? []).filter(w => [w.a, w.b].every(e => e.p !== p.id || ok.has(e.k)));
      }
      if (auto && k !== 'art') { if (!V.suggest(p) && p.art === sug) delete p.art; }
      // Umbenannt: Der Stromkreis im Plan zieht mit, sofern kein anderer Abgang so heißt
      if (k === 'name' && was && p.name && !S.draft && !app.project.floors.some(g => (g.parts ?? []).some(q => q !== p && V.key(q.name) === V.key(was)))) for (const { d: q } of V.loads(app.project, was)) if (!app.rec || app.mayNew('device', q.type)) q.circuit = p.name;
      S.marks?.delete(p.id);
    });
    if (full) toast('Für die neue Breite ist im Verteiler kein Platz. Bitte die Breite selbst anpassen oder eine Reihe ergänzen.');
  }
  function assign(p) {
    const list = app.project.floors.flatMap(f => f.devices.filter(d => hasCircuit(d.type) && !V.isPanel(d) && (!app.rec || app.mayNew('device', d.type))).map(d => ({ f, d }))); if (!list.length) return toast('Im Plan sind noch keine Bauteile, die du zuordnen kannst.');
    const groups = new Map(); for (const x of list) { const r = M.byId(x.f.rooms, x.d.room), g = [r?.name ?? 'Außerhalb der Räume', app.project.floors.length > 1 ? x.f.name : ''].filter(Boolean).join(', '); (groups.get(g) ?? groups.set(g, []).get(g)).push(x); }
    dialog(`Stromkreis ${p.name}`, [...groups].map(([g, l]) => `<h3>${esc(g)}</h3>${l.map(({ d }) => `<label class="tg"><span>${esc(DEV[d.type].name)}${d.note ? `, ${esc(d.note)}` : ''}${d.circuit && V.key(d.circuit) !== V.key(p.name) ? `<small> bisher ${esc(d.circuit)}</small>` : ''}</span><input type="checkbox" name="${d.id}" ${V.key(d.circuit) === V.key(p.name) ? 'checked' : ''}></label>`).join('')}`).join(''), g => {
      const on = new Set([...g.querySelectorAll('input:checked')].map(i => i.name)); edit(() => { for (const { d } of app.project.floors.flatMap(f => f.devices.map(d => ({ d })))) if (list.some(x => x.d.id === d.id)) { if (on.has(d.id)) d.circuit = p.name; else if (V.key(d.circuit) === V.key(p.name)) d.circuit = ''; } });
    }, 'Übernehmen');
  }
  function print() {
    const f = F(), d = D(), n = V.panelName(d), L = { label: ['Beschriftungsstreifen', 'In Originalgröße zum Ausschneiden', () => labelPages(f, d)], list: ['Stromkreisliste', 'Für die Innenseite der Tür', () => listPage(app.project, f, d)], plan: ['Stromlaufplan', 'Einspeisung, FI-Schalter und alle Abgänge', () => schematicPages(app.project, f, d)] };
    const dl = dialog('Drucken oder als PDF speichern', `<div class="menu">${Object.entries(L).map(([k, [t, s]]) => `<button type="button" data-p="${k}">${ic('file')}<span>${t}<br><small>${s}</small></span></button>`).join('')}</div>`); dl.onclick = e => { const k = e.target.closest('[data-p]')?.dataset.p; if (!k) return; closeDialog(); Br.printHtml(`${n} ${L[k][0]}`, printable(`${n} ${L[k][0]}`, L[k][2]())); };
  }
  // ---------- Zuleitung ----------
  function calc() {
    const p = V.blockOf(F(), S.id), z = V.readSupply(p), big = new Set(V.circuits(F(), S.id).flatMap(q => V.loads(app.project, q.name).map(x => x.d.type))), sp = V.splitDemand(z.kva), kind = sp.kind, extra = z.kva == null ? (big.has('wallbox') || big.has('cee16') ? 11 : 0) + (big.has('cee32') ? 22 : 0) : sp.extra, c = n => String(n).replace('.', ','), opt = (l, v) => l.map(([k, n]) => `<option value="${k}"${String(k) === String(v) ? ' selected' : ''}>${n}`).join(''), sl = (k, n, l, v) => `<label class="f"><span>${n}</span><span class="in"><select name="${k}">${opt(l, v)}</select></span></label>`;
    const g = dialog('Zuleitung berechnen', `${sl('kind', 'Was wird versorgt?', [['ohne', 'Wohnung, Warmwasser ohne Strom (14,5 kVA)'], ['mit', 'Wohnung mit Durchlauferhitzer (34 kVA)'], ['eigen', 'Eigene Leistung, z. B. Garage']], kind)}<div data-own>${field('kva', 'Leistung, die gleichzeitig läuft', c(z.kva ?? 11), 'kVA')}</div><div data-extra>${sl('extra', 'Läuft zusätzlich gleichzeitig', V.EXTRA, extra)}</div><div class="two">${field('m', 'Länge', c(z.m ?? 10), 'm')}${sl('poles', 'Anschluss', [['3N', 'Drehstrom'], ['1N', 'Wechselstrom']], p.poles)}</div>${sl('art', 'So liegt die Leitung', Object.entries(V.LAY).map(([k, n]) => [k, `${n} (${k})`]), z.art)}${sl('geraet', 'Vorsicherung im Zählerschrank', [['SLS', 'SLS-Schalter'], ['gG', 'Schmelzsicherung (D02, NH)']], z.geraet)}${sl('drop', 'Erlaubter Spannungsfall', [[.5, '0,5 %'], [1, '1 %'], [1.5, '1,5 %'], [2, '2 %']], z.drop ?? 1)}<div class="vres" role="status"></div><p class="hint">Gerechnet für NYM-J mit Kupfer bei 25 °C, ohne weitere Leitungen direkt daneben. Werte nach DIN VDE 0298-4 und DIN 18015-1. Abschaltbedingung und Kurzschluss muss eine Elektrofachkraft prüfen, die Vorsicherung legt sie mit dem Netzbetreiber fest.</p>`, () => {
      const r = res(); if (r.error) return r.error; change(f => { const q = M.byId(f.parts, p.id); if (r.in.poles !== q.poles) { const w = V.stdWidth('zuleit', r.in.poles), d = M.byId(f.devices, S.id); if (V.free(f, d, q.row, q.x, w, q)) { q.w = w; } else { const s = V.findSpot({ ...f, parts: f.parts.filter(x => x !== q) }, d, w, q.row, 0); if (s) Object.assign(q, s, { w }); } q.poles = r.in.poles; const ok = new Set(V.pins(q).map(x => x.k)); f.wires = f.wires.filter(x => [x.a, x.b].every(e => e.p !== q.id || ok.has(e.k))); } q.amp = r.amp; q.char = r.in.art; q.cable = V.writeSupply(r.in, r.cable); S.sel = q.id; });
    }, 'Übernehmen'), E = g.elements;
    const res = () => { const k = E.kind.value, i = { kva: k === 'eigen' ? parseNum(E.kva.value) : V.DEMAND[k] + +E.extra.value, m: parseNum(E.m.value), poles: E.poles.value, art: E.art.value, geraet: E.geraet.value, drop: +E.drop.value, wohnung: k !== 'eigen' }; if (!(i.kva >= .1 && i.kva <= 69)) return { error: 'Bitte eine Leistung bis 69 kVA eingeben.' }; if (!(i.m >= 1 && i.m <= 200)) return { error: 'Bitte eine Länge von 1 bis 200 m eingeben.' }; i.m = Math.ceil(i.m); i.kva = Math.round(i.kva * 10) / 10; return { in: i, ...V.supply(i) }; };
    const upd = () => { $('[data-own]', g).hidden = E.kind.value !== 'eigen'; $('[data-extra]', g).hidden = E.kind.value === 'eigen'; const r = res(); $('.vres', g).innerHTML = r.error ? `<p>${esc(r.error)}</p>` : `<b>${r.in.geraet === 'gG' ? 'Schmelzsicherung' : 'SLS-Schalter'} ${r.amp} A${r.in.poles === '3N' ? ', 3-polig' : ''}</b><b>${r.cable} mm²</b><p>Betriebsstrom ${c(Math.round(r.ib * 10) / 10)} A, Leitung belastbar bis ${r.iz} A, Spannungsfall ${c(Math.round(r.u * 100) / 100)} %.${{ drop: ' Der Querschnitt ist wegen der Länge größer.', wohnung: ' Die Leitung zum ersten Verteiler einer Wohnung muss 63 A tragen.', amp: '' }[r.by]}</p>${r.in.geraet === 'gG' ? '<p>Bei einem Kurzschluss kann die Schmelzsicherung zusammen mit dem LS-Schalter auslösen. Ein SLS-Schalter lässt ihm den Vortritt.</p>' : ''}`; };
    g.addEventListener('input', upd); g.addEventListener('change', upd); upd();
  }
  function sizeDialog() {
    const d = D(); dialog('Verteiler einstellen', (S.draft ? '' : field('name', 'Name', d.note ?? '', '', 'placeholder="z. B. Unterverteilung Wohnung"')) + `<div class="two">${field('rows', 'Reihen', V.rowsOf(d), 'Reihen')}${field('te', 'Plätze je Reihe', V.teOf(d), 'TE')}</div>${S.draft || d.edge == null ? '' : mount(V.isFlush(d))}<p class="hint">1 TE ist so breit wie ein einpoliger LS-Schalter (17,5 mm). Belegte Reihen und Plätze bleiben immer erhalten.</p>`, g => {
      const r = parseNum(g.elements.rows.value), t = parseNum(g.elements.te.value), bad = sizeError(r, t); if (bad) return bad;
      closeDialog(); change(f => { const q = M.byId(f.devices, S.id); if (g.elements.name) q.note = g.elements.name.value.trim(); V.resize(f, q, r, t); if (g.elements.flush) V.setFlush(q, !!g.elements.flush.value); });
    }, 'Speichern');
  }
  function sample() {
    change(f => { const d = M.byId(f.devices, S.id); V.resize(f, d, Math.max(3, V.rowsOf(d)), Math.max(12, V.teOf(d))); for (const p of V.partsOf(f, d.id)) if (p.type === 'zuleit') Object.assign(p, { row: 0, x: 0 }); else return; if (!V.blockOf(f, d.id)) V.addPart(f, d, 'zuleit'); const a = (t, r, o = {}) => { const p = V.addPart(f, d, t, { ...(S.brand ? { brand: S.brand } : {}), ...o }, r); if (p) V.suggest(p); };
      a('haupt', 0); a('uess', 0); const g = (r, l) => { a('fi', r); for (const [text, o] of l) a('ls', r, { text, cable: 'NYM-J 3×1,5', ...o }); };
      g(1, [['Herd', { poles: '3', cable: 'NYM-J 5×2,5' }], ['Küche Steckdosen'], ['Geschirrspüler'], ['Wohnen'], ['Licht 1', { amp: 10 }], ['Reserve', { cable: '' }]]); g(2, [['Bad'], ['Waschmaschine'], ['Schlafen'], ['Kind'], ['Flur'], ['Licht 2', { amp: 10 }], ['Reserve', { cable: '' }]]); V.autoWire(f, d); });
    toast('Vorlage eingesetzt. Passe sie an deine Wohnung an.');
  }

  // ---------- Schnellaufnahme ----------
  function camera() {
    const dl = dialog('Verteiler aufnehmen', `<ol class="vtips"><li>Klappe öffnen, die Abdeckung mit den Schaltern bleibt drauf.</li><li>Gerade davor stehen, etwa 40 cm Abstand, ohne Spiegelung.</li><li>Bei mehreren Reihen gern jede Reihe einzeln aufnehmen.</li></ol><div class="big"><button type="button" data-s="cam">${ic('camera')}<b>Foto aufnehmen</b><small>Öffnet die Kamera des Handys</small></button><button type="button" data-s="pick">${ic('image')}<b>Vorhandenes Foto wählen</b><small>Aus der Galerie oder einem Ordner</small></button></div><p class="hint">Das Foto wird nur auf dem Handy ausgewertet und danach gelöscht.</p>`);
    dl.onclick = e => { const s = e.target.closest('[data-s]')?.dataset.s; if (!s) return; closeDialog(); if (!Br.panelPhoto(s, got)) toast('Die Aufnahme gibt es nur in der Android-App.'); };
  }
  function got(m) {
    if (!S) return; if (m.busy) { const g = dialog('Foto wird ausgewertet', '<p class="hint">Aufdrucke werden gelesen. Das dauert ein paar Sekunden.</p><progress></progress>'); $('footer', g).hidden = true; g.dataset.busy = 1; return; }
    if ($('#dlg form')?.dataset.busy) closeDialog(); if (m.cancel) return; if (m.error) return toast(m.error);
    const r = readPanel(m.tokens); if (!r.rows.length) return dialog('Nichts erkannt', `<p>Auf dem Foto war kein Aufdruck wie B16 oder eine Artikelnummer lesbar.</p><p class="hint">Am besten näher herangehen, Licht einschalten und jede Reihe einzeln aufnehmen. Der Aufdruck muss auf dem Foto scharf sein.</p>`, () => { closeDialog(); camera(); }, 'Noch einmal');
    const add = !!S.draft, f = add ? S.draft.f : { devices: [{ id: S.id, type: 'verteiler', rows: r.rows.length, te: r.te }], parts: [], wires: [], rooms: [] }, d = f.devices[0], base = add ? V.rowsOf(d) : 0;
    if (base + r.rows.length > 20) return toast('Mehr als 20 Reihen gehen nicht.'); if (!add) { S.back = { tab: S.tab }; S.marks = new Map(); }
    d.rows = base + r.rows.length; d.te = Math.max(V.teOf(d), r.te); const box = new Map();
    r.rows.forEach((l, i) => { for (const { box: q, q: why, x, ...o } of l) { const p = V.addPart(f, d, o.type, o, base + i, x); if (!p) continue; box.set(p.id, q); if (why) S.marks.set(p.id, why); if (!p.art) V.suggest(p); } });
    S.draft = { f }; S.photo = { img: m.img, w: m.w, h: m.h, box }; S.sel = S.wsel = S.from = S.slot = null; draw(true);
  }
  function take() {
    const n = S.draft.f, ps = V.partsOf(n, S.id), nd = n.devices[0], block = V.blockOf(app.floor, S.id), old = V.partsOf(app.floor, S.id).filter(p => p !== block); if (!ps.length) return toast('Es ist kein Bauteil mehr da.');
    const put = keep => { closeDialog(); leave(); edit(f => {
      const d = M.byId(f.devices, S.id); if (!keep) V.removePanel(f, S.id); const base = keep ? Math.max(0, ...V.partsOf(f, S.id).map(p => p.row + 1)) : 0;
      d.rows = base + V.rowsOf(nd); d.te = keep ? Math.max(V.teOf(d), V.teOf(nd)) : V.teOf(nd); for (const p of ps) { const q = { ...p, row: p.row + base }; if (keep) q.name = V.nextName(f, S.id, q.type); f.parts.push(q); }
      if (!keep && block && !ps.some(p => p.type === 'zuleit')) { const { id, panel, row, x, type, ...r } = block; void [id, panel, row, x]; V.addPart(f, d, type, r); } }); toast(`${ps.length} Bauteile übernommen`); };
    if (!old.length) return put(false); const over = Math.max(...old.map(p => p.row + 1)) + V.rowsOf(nd) > 20;
    const g = dialog('Aufnahme übernehmen', `<p>In diesem Verteiler sind schon ${old.length} Bauteile.</p>${over ? '' : '<button type="button" class="btn wide" data-k>Als weitere Reihen darunter setzen</button>'}`, () => put(false), 'Alles ersetzen', true); if (!over) $('[data-k]', g).onclick = () => put(true);
  }
  function leave() { S.draft = S.photo = S.marks = null; S.sel = S.slot = null; }

  // ---------- Bauteile ziehen: gedrückt halten hebt das Bauteil an, danach folgt es dem Finger ----------
  let drag = null;
  function hold(ev) {
    drag?.stop(); const g = ev.target.closest('.vsvg [data-part]'); if (!g || ev.button || !S || !may() || !(S.draft || S.tab === 'bau')) return; const svg = g.ownerSVGElement, sc = svg.closest('.vscroll'); if (!sc) return;
    const id = g.dataset.part, start = { x: ev.clientX, y: ev.clientY }, U = 40; let at = { ...start }, grab, to, mark, tick, ctx;
    const pt = q => new DOMPoint(q.x, q.y).matrixTransform(svg.getScreenCTM().inverse());
    const lift = () => {
      const f = F(), p = M.byId(f.parts, id), d = D(); if (!p) return stop(); me.on = true; const rails = [...svg.querySelectorAll('[data-rail]')].map(r => ({ row: +r.dataset.rail, x: +r.getAttribute('x'), y: +r.getAttribute('y') + 16 })), q = pt(start); ctx = { f, p, d, rails, half: [p, ...V.partsOf(f, d.id)].some(o => !Number.isInteger(o.x) || !Number.isInteger(o.w)) };
      grab = { x: q.x - rails[0].x - p.x * U, y: q.y, home: rails.find(r => r.row === p.row) }; mark = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); for (const [k, v] of Object.entries({ fill: '#E2661F', 'fill-opacity': .18, stroke: '#E2661F', 'stroke-width': 3, 'stroke-dasharray': '7 5', rx: 5, height: 150, width: p.w * U, 'pointer-events': 'none' })) mark.setAttribute(k, v); svg.append(mark, g); svg.classList.add('drag'); g.classList.add('up'); navigator.vibrate?.(15); tick = setInterval(edge, 30); follow();
    };
    const edge = () => { const b = sc.getBoundingClientRect(), v = (a, lo, hi) => (a < lo + 46 ? -9 : a > hi - 46 ? 9 : 0), dx = v(at.x, b.left, b.right), dy = v(at.y, b.top, b.bottom); if (!dx && !dy) return; const was = [sc.scrollLeft, sc.scrollTop]; sc.scrollLeft += dx; sc.scrollTop += dy; if (was[0] !== sc.scrollLeft || was[1] !== sc.scrollTop) follow(); };
    const follow = () => {
      const { f, p, d, rails, half } = ctx, q = pt(at), X = q.x - grab.x - rails[0].x, r = rails.reduce((a, c) => (Math.abs(c.y - q.y) < Math.abs(a.y - q.y) ? c : a)), s = half ? .5 : 1, x = Math.max(0, Math.min(V.teOf(d) - p.w, Math.round(X / U / s) * s)), a = V.arrange(f, d, p, r.row, x);
      g.setAttribute('transform', `translate(${X - p.x * U} ${q.y - grab.y})`); to = a && { row: r.row, x }; mark.setAttribute('visibility', a ? 'visible' : 'hidden'); if (a) { mark.setAttribute('x', rails[0].x + a.get(p.id) * U); mark.setAttribute('y', r.y - 75); }
      // Nachbarn rücken schon beim Ziehen zur Seite
      for (const o of V.partsOf(f, d.id)) if (o !== p) { const n = svg.querySelector(`[data-part="${o.id}"]`), dx = a?.has(o.id) ? (a.get(o.id) - o.x) * U : 0; if (dx) n.setAttribute('transform', `translate(${dx} 0)`); else n.removeAttribute('transform'); }
    };
    const move = e => { if (e.pointerId !== ev.pointerId) return; at = { x: e.clientX, y: e.clientY }; if (me.on) follow(); else if (Math.hypot(at.x - start.x, at.y - start.y) > 9) stop(); };
    const end = e => { if (e.pointerId !== ev.pointerId) return; const on = me.on, goal = e.type === 'pointerup' ? to : null, p = ctx?.p; stop(); if (!on) return; S.held = Date.now(); if (goal && (goal.row !== p.row || goal.x !== p.x)) change(f => { V.moveTo(f, M.byId(f.devices, S.id), M.byId(f.parts, id), goal.row, goal.x); }); else { draw(); if (!goal && e.type === 'pointerup') toast('In dieser Reihe ist kein Platz.'); } };
    const stop = () => { clearTimeout(timer); clearInterval(tick); removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); const l = me.later; me.on = false; if (drag === me) drag = null; if (l) draw(); };
    const me = drag = { on: false, stop }, timer = setTimeout(lift, 380); addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }

  // ---------- Bedienung ----------
  function click(e) {
    e.stopPropagation(); if (S.held && Date.now() - S.held < 400) { S.held = 0; return; } const q = s => e.target.closest(s), bt = q('button'), d = bt?.dataset ?? {};
    if (d.tab) { S.tab = d.tab; S.sel = S.wsel = S.from = S.slot = null; return draw(true); }
    if (d.br != null) { S.brand = d.br; return keepSheet(); }
    if (d.add) { const [t, o] = JSON.parse(d.add), [r, x] = S.slot.split(':').map(Number); let p; change(f => { const dv = M.byId(f.devices, S.id); p = V.addPart(f, dv, t, { ...V.cableFor(t, o), ...o, ...(S.brand && !['blind', 'zuleit'].includes(t) ? { brand: S.brand } : {}) }, r, x); if (!p) return; V.suggest(p); if (!S.draft) V.joinBar(f, dv, p); const s = V.findSpot(f, dv, 1, p.row, Math.ceil(p.x + p.w)); S.slot = s ? `${s.row}:${Math.floor(s.x)}` : null; }); if (!p) toast('Im Verteiler ist kein Platz mehr.'); return keepSheet(); }
    if (d.row) { S.sel = d.row; S.slot = null; if (S.tab === 'check') S.tab = 'bau'; return draw(); }
    if (d.v) return act(d.v);
    const pin = q('[data-pin]')?.dataset.pin, wire = q('[data-wire]')?.dataset.wire, part = q('[data-part]')?.dataset.part, slot = q('[data-slot]')?.dataset.slot;
    if (pin && may()) { S.wsel = null; if (!S.from) { S.from = pin; return draw(); } const cut = s => { const i = s.indexOf(':'); return { p: s.slice(0, i), k: s.slice(i + 1) }; }, a = cut(S.from), z = cut(pin); S.from = null; if (a.p === z.p && a.k === z.k) return draw(); let w; change(f => { w = V.addWire(f, S.id, a, z); if (w) S.wsel = w.id; }); return; }
    if (wire) { S.wsel = S.wsel === wire ? null : wire; S.from = null; return draw(); }
    if (part) { if (S.tab === 'draht' && !S.draft) return; S.sel = S.sel === part ? null : part; S.slot = null; return draw(); }
    if (slot) { S.slot = S.slot === slot ? null : slot; S.sel = null; return draw(); }
    if (q('.vsvg') && (S.sel || S.wsel || S.from || S.slot)) { S.sel = S.wsel = S.from = S.slot = null; draw(); }
  }
  /** Nach dem Einsetzen bleibt die Auswahl offen und an derselben Stelle stehen. */
  function keepSheet() { const t = $('.vsheet', el())?.scrollTop ?? 0; draw(); const s = $('.vsheet', el()); if (s) s.scrollTop = t; }
  function act(v) {
    const move = (dx, dr) => { let ok; change(f => { const p = M.byId(f.parts, S.sel), d = M.byId(f.devices, S.id); ok = V.relocate(f, d, p, () => V.shift(f, d, p, dx, dr)); }); if (!ok) toast('Dort ist kein Platz.'); };
    const step = () => (Number.isInteger(sel().x) && Number.isInteger(sel().w) ? 1 : .5);
    switch (v) {
      case 'back': return back(); case 'undo': return travel('undo', 'redo'); case 'redo': return travel('redo', 'undo'); case 'size': return sizeDialog(); case 'proto': return proto.open(S.id); case 'cam': case 'more': return camera(); case 'take': return take(); case 'sample': return sample();
      case 'zoom': S.zoom = S.zoom ? 0 : 1; return draw(); case 'add': { const s = V.findSpot(F(), D(), 1) ?? { row: 0, x: 0 }; S.slot = `${s.row}:${Math.floor(s.x)}`; return draw(); }
      case 'print': return print(); case 'calc': return calc(); case 'block': { change(f => { S.sel = V.addPart(f, M.byId(f.devices, S.id), 'zuleit')?.id ?? null; }); return S.sel ? calc() : toast('Im Verteiler ist kein Platz mehr.'); } case 'unsel': S.sel = S.wsel = S.from = S.slot = null; return draw(); case 'good': S.marks.delete(S.sel); return draw();
      case 'left': return move(-step(), 0); case 'right': return move(step(), 0); case 'up': return move(0, -1); case 'down': return move(0, 1);
      case 'del': return change(f => { const p = M.byId(f.parts, S.sel); S.sel = null; V.removePart(f, p); }); case 'wdel': return change(f => { const id = S.wsel; S.wsel = null; f.wires = f.wires.filter(w => w.id !== id); });
      case 'dup': { let p; change(f => { const o = M.byId(f.parts, S.sel), { id, panel, row, x, name, type, ...r } = o; void [id, panel, name]; p = V.addPart(f, M.byId(f.devices, S.id), type, { ...r, text: '' }, row, x); if (p) { S.sel = p.id; if (!S.draft) V.joinBar(f, M.byId(f.devices, S.id), p); } }); if (!p) toast('Im Verteiler ist kein Platz mehr.'); return; }
      case 'assign': return assign(sel());
      case 'auto': { const go = () => { let n; closeDialog(); change(f => { n = V.autoWire(f, M.byId(f.devices, S.id)); }); toast(n ? 'Verdrahtung vorgeschlagen. Jede Ader lässt sich antippen und ändern.' : 'Setze zuerst im Aufbau Bauteile ein.'); }; return V.wiresOf(F(), S.id).length ? dialog('Neu verdrahten?', '<p>Alle Adern dieses Verteilers werden durch den üblichen Aufbau ersetzt: Hauptschalter, FI-Schalter, Phasenschiene, Abgänge.</p>', go, 'Neu verdrahten') : go(); }
    }
  }
  function back() {
    if (!S) return false; if (proto.back()) return true; if (S.sel || S.wsel || S.from || S.slot) { S.sel = S.wsel = S.from = S.slot = null; draw(); return true; }
    if (S.draft) { dialog('Aufnahme verwerfen?', '<p>Die erkannten Bauteile gehen verloren.</p>', () => { closeDialog(); leave(); draw(true); }, 'Verwerfen', true); return true; }
    close(); return true;
  }
  addEventListener('resize', () => { const s = S && el() && $('.vscroll', el()); if (s) size(s); });
  return { start, open, close, draw: () => { draw(); proto.draw(); }, back, isOpen: () => !!S, all };
}

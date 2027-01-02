// Wandansicht im Editor: jede Wand eines Raums von innen gesehen, mit genauen Maßen. Die Zeichnung kommt aus wand.js, das Eigenschaftenfeld aus main.js.
import * as M from './model.js';
import { edge, clamp } from './geom.js';
import { DEV, OPEN, CATS, BAU } from './catalog.js';
import { wallData, wallSvg, wallKey, wallName, nearText, cm } from './wand.js';
import { VIEWS, isUmbau } from './umbau.js';
import { slitHints, slitLength } from './verlegeart.js'; import { isFlush } from './verteiler.js';
import { $, esc, m2 } from './util.js';

export function setupWall(app, { dialog, closeDialog, toast, ic, root, travel, props, wire, print, photos, inUse }) {
  let S = null; // { room, i, zones, lines, zoom, k (Pixel je cm), seen }
  const el = () => $('#wa'), R = () => M.byId(app.floor?.rooms ?? [], S.room), mine = (r, i) => o => o.room === r.id && o.edge != null && o.edge % r.pts.length === i;
  const used = (r, i) => app.vis.devices.filter(mine(r, i)).length;

  // ---------- Öffnen ----------
  function open(roomId, i) {
    const r = M.byId(app.floor.rooms, roomId); if (!r) return; i ??= Math.max(0, r.pts.findIndex((_, k) => used(r, k)));
    S = { zones: false, lines: true, zoom: 0, ...S, room: r.id, i: i % r.pts.length, k: 0, seen: null }; app.tray = null; if (app.sel && !shown(app.sel)) app.sel = null; inUse(true); draw(true);
  }
  /** Gehört das ausgewählte Teil zu dieser Wand? */
  const shown = s => { const r = R(), o = (s.kind === 'devices' || s.kind === 'openings') && M.byId(app.floor[s.kind], s.id); return !!o && !!r && (mine(r, S.i)(o) || (s.kind === 'openings' && !!(M.wallHoles(app.vis)[`${r.id}:${S.i}`] ?? []).find(h => h.o === o))); };
  /** Vom ausgewählten Teil, vom ausgewählten Raum oder über die Raumliste. */
  function start() {
    const f = app.floor, o = app.selected(); if (!f.rooms.length) return toast('Lege zuerst einen Raum an.');
    if (o && app.sel.kind === 'rooms') return open(o.id); if (o?.edge != null) return open(o.room, o.edge); if (f.rooms.length === 1) return open(f.rooms[0].id); rooms();
  }
  function rooms() {
    const f = app.floor, dl = dialog('Welcher Raum?', `<div class="menu">${f.rooms.map(r => { const n = f.devices.filter(d => d.room === r.id && d.edge != null).length; return `<button type="button" data-i="${r.id}"${S?.room === r.id ? ' aria-current="true"' : ''}>${ic('room')}<span>${esc(r.name || 'Raum')}</span><small>${n ? `${n} ${n === 1 ? 'Bauteil' : 'Bauteile'}` : 'noch leer'}</small></button>`; }).join('')}</div>`);
    dl.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; closeDialog(); app.sel = null; open(b.dataset.i); };
  }
  function close() { if (!S) return; S = null; el()?.remove(); inUse(false); }
  function back() { if (!S) return false; if (app.sel) { app.sel = null; draw(); } else close(); return true; }
  function go(i) { S.i = i; S.k = 0; S.seen = null; app.sel = null; draw(true); }

  // ---------- Zeichnen ----------
  function draw(fresh) {
    if (!S) return; const r = app.project && R(); if (!r || S.i >= r.pts.length) return close(); if (app.sel && !shown(app.sel)) { const o = app.selected(); if (o?.room === r.id && o.edge != null) { S.i = o.edge; S.k = 0; } else app.sel = null; }
    let e = el(); if (!e) { e = document.createElement('section'); e.id = 'wa'; root.insertBefore(e, $('#toast', root)); fresh = true; }
    const old = $('.vscroll', e), at = fresh || !old ? null : [old.scrollLeft, old.scrollTop], top = $('.vsheet', e)?.scrollTop ?? 0, same = S.seen === app.sel?.id, f = app.vis, D = wallData(f, r, S.i, { layers: { ...app.layers, lines: S.lines }, glow: app.glow }), pic = photos?.(app.floor, r, S.i);
    e.className = app.sel && !app.may(app.sel) ? 'lock' : '';
    e.innerHTML = `<header class="bar"><button class="ib" data-w="back" aria-label="Zurück zum Plan">${ic('back')}</button><button class="ttl" data-w="rooms"><b>${esc(r.name || 'Raum')}</b><small>Wand ${wallName(S.i)}<span>, ${m2(D.len)} × ${m2(D.H)} m</span>${ic('down')}</small></button>${pic ? `<button class="ib" data-w="photo" aria-label="${esc(pic.name)}">${ic('camera')}${pic.count ? `<em>${pic.count}</em>` : ''}</button>` : ''}<button class="ib" data-w="undo" aria-label="Rückgängig" ${app.undo.length ? '' : 'disabled'}>${ic('undo')}</button>${app.redo.length ? `<button class="ib" data-w="redo" aria-label="Wiederholen">${ic('redo')}</button>` : ''}<button class="ib" data-w="print" aria-label="Wände drucken">${ic('print')}</button></header>
    <div class="vtabs wtabs" role="tablist">${r.pts.map((_, i) => `<button role="tab" data-i="${i}" aria-selected="${i === S.i}"><b>${wallName(i)}</b><small>${m2(edge(r.pts, i).len)} m</small></button>`).join('')}</div>
    <div class="wtg"><button data-w="zones" aria-pressed="${S.zones}">Zonen</button><button data-w="lines" aria-pressed="${S.lines}">Leitungen</button>${isUmbau(app.project) ? `<button data-w="stand" aria-label="Ansicht wechseln">${VIEWS[app.stand]}</button>` : ''}${S.zones ? '<span><i></i>DIN 18015-3</span>' : ''}<div class="wkey" aria-hidden="true">${wallKey(r, S.i)}</div></div>
    <div class="vmain"><div class="vscroll"></div><button class="fab" data-w="zoom" aria-label="${S.zoom ? 'Ganze Wand zeigen' : 'Größer zeigen'}">${ic(S.zoom ? 'fit' : 'zoomin')}</button></div>
    <div class="vsheet">${app.sel ? props() : list(D)}</div>`;
    e.onclick = click; if (app.sel) wire($('.vsheet', e)); if (same) $('.vsheet', e).scrollTop = top;
    const sc = $('.vscroll', e); paint(sc, D); if (at) { sc.scrollLeft = at[0]; sc.scrollTop = at[1]; } else sc.scrollLeft = 0;
    if (app.sel && !same) show(sc); S.seen = app.sel?.id ?? null; $('.wtabs [aria-selected=true]', e).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  /** Maßstab: erst die ganze Wand, mit der Lupe so groß, wie die Höhe es hergibt. Er ändert sich nicht, wenn das Feld unten wächst. */
  function paint(sc, D) {
    const W = sc.clientWidth - 8, H = sc.clientHeight - 8, o = { zones: S.zones }; if (!S.k) { let k = 1; for (let n = 0; n < 3; n++) { const q = wallSvg(D, { s: k, ...o }); const kw = (W - (q.w - D.len * k)) / D.len; k = clamp(Math.max(Math.min(kw, (H - (q.h - D.H * k)) / D.H), Math.min(kw, .7)), .3, 3); } S.k = k; } // Ränder mit den Maßen sind in Pixeln immer etwa gleich breit. Auf kleinen Handys lieber nach unten rollen als unlesbar klein
    const k = S.zoom ? clamp(Math.max(S.k * 1.8, 1.5), S.k, 4) : S.k, q = wallSvg(D, { ...o, s: k, sel: app.sel?.id, numbers: !app.sel }); S.view = { k, pad: q.pad, H: D.H, D };
    sc.innerHTML = `<div class="wsv">${q.svg}</div>`; $('svg', sc).addEventListener('click', pick);
  }
  /** Ausgewähltes Teil ins Bild holen. */
  function show(sc) { const g = sc.querySelector(`[data-id="${app.sel.id}"]`); if (!g) return; const a = g.getBoundingClientRect(), b = sc.getBoundingClientRect(); sc.scrollLeft += (a.left + a.right) / 2 - (b.left + b.right) / 2; sc.scrollTop += (a.top + a.bottom) / 2 - (b.top + b.bottom) / 2; }
  const info = q => [q.t.real ? `Unterkante ${cm(q.z)} cm` : `Höhe ${cm(q.z)} cm`, nearText(q) || `${cm(Math.min(q.m.fromLeft, q.m.fromRight))} von der ${q.m.fromLeft <= q.m.fromRight ? 'linken' : 'rechten'} Ecke`, isFlush(q.d) && 'unterputz', q.bau && BAU[q.bau].name, q.dark && 'Leitungsverlauf unbekannt'].filter(Boolean).join(', ');
  /** Kabelschlitze dieser Wand in einem Satz, dazu was bei ihrer Größe zu beachten ist. Aufgeklappt wird nur auf Wunsch. */
  function slitInfo(D) {
    if (!D.slits.length) return ''; const n = slitLength(D.slits), h = slitHints(app.vis, D.slits), top = k => cm(Math.max(...D.slits.map(q => q[k])));
    return `<details class="sli"><summary><i></i><span><b>Kabelschlitze ${m2(n.up + n.flat)} m</b><small>bis ${top('w')} cm breit und ${top('t')} cm tief${h.length ? `, ${h.length} ${h.length === 1 ? 'Hinweis' : 'Hinweise'}` : ''}</small></span>${ic('down')}</summary>${h.map(t => `<p class="hint">${t}</p>`).join('')}<p class="hint">Senkrecht ${m2(n.up)} m, waagerecht ${m2(n.flat)} m. Die Tiefe ist ohne Putz gerechnet, 5 mm mehr als die Leitung. Die Grenzen stammen aus DIN EN 1996 und gelten für Mauerwerk. Was du fräsen darfst, klärt im Zweifel eine Fachperson für Statik.</p></details>`;
  }
  function list(D) {
    const own = D.holes.filter(h => h.o.room === D.room.id); if (!D.items.length && !own.length) return slitInfo(D) + `<p class="hint wno">An dieser Wand ist noch nichts eingezeichnet.</p>`;
    return `${D.items.some(q => q.dark) ? '<p class="hint">Bei den Teilen mit „?“ ist nicht bekannt, wo die Leitungen laufen. Suche vor dem Bohren mit einem Leitungssucher.</p>' : ''}${slitInfo(D)}<div class="wli">${D.items.map(q => `<button data-k="devices" data-pick="${q.d.id}"><i style="background:${CATS[q.t.cat].color}">${q.no}</i><span><b>${q.t.name}</b><small>${info(q)}</small></span></button>`).join('')}${own.map(h => `<button data-k="openings" data-pick="${h.o.id}"><i class="op"></i><span><b>${OPEN[h.o.type].name}</b><small>${cm(h.o.w)} × ${cm(h.o.h)} cm${h.z0 > 1 ? `, Brüstung ${cm(h.z0)} cm` : ''}, ${cm(h.x0)} von der linken Ecke</small></span></button>`).join('')}</div>`;
  }

  // ---------- Bedienen ----------
  /** Liegen Tippflächen übereinander, gewinnt das Teil, dessen Mitte am nächsten liegt. Kleines geht vor Großem. */
  function pick(ev) {
    ev.stopPropagation(); const b = ev.currentTarget.getBoundingClientRect(), { k, pad, H, D } = S.view, x = (ev.clientX - b.left) / k - pad.x, z = H - ((ev.clientY - b.top) / k - pad.y), t = 20 / k, far = q => Math.hypot(Math.max(q.x0 - x, x - q.x1, 0), Math.max(q.z0 - z, z - q.z1, 0));
    const near = l => l.map(q => ({ q, d: far(q), m: Math.hypot((q.x0 + q.x1) / 2 - x, (q.z0 + q.z1) / 2 - z) })).filter(q => q.d <= t).sort((a, b) => a.d - b.d || a.m - b.m)[0]?.q;
    const o = near(D.items.filter(q => !DEV[q.d.type].real)) ?? near(D.items.filter(q => DEV[q.d.type].real)), h = !o && near(D.holes), s = o ? { kind: 'devices', id: o.d.id } : h ? { kind: 'openings', id: h.o.id } : null;
    app.sel = s?.id === app.sel?.id ? null : s; draw();
  }
  function click(ev) { // Knöpfe des Eigenschaftenfelds reicht das Feld an den Editor weiter
    const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.i != null && b.closest('.wtabs')) { ev.stopPropagation(); return go(+d.i); } if (d.pick) { ev.stopPropagation(); app.sel = { kind: d.k, id: d.pick }; return draw(); } if (!d.w) return; ev.stopPropagation();
    switch (d.w) {
      case 'back': return app.sel && !root.classList.contains('side') ? back() : close(); case 'rooms': return rooms(); case 'zones': case 'lines': S[d.w] = !S[d.w]; return draw();
      case 'stand': { const k = Object.keys(VIEWS); app.setStand(k[(k.indexOf(app.stand) + 1) % k.length]); return; }
      case 'zoom': S.zoom = S.zoom ? 0 : 1; draw(true); return app.sel && show($('.vscroll', el())); case 'undo': return travel('undo', 'redo'); case 'redo': return travel('redo', 'undo'); case 'print': return print(S.room); case 'photo': return photos(app.floor, R(), S.i).open();
    }
  }
  addEventListener('resize', () => { if (S && !/^(INPUT|SELECT)$/.test(document.activeElement?.tagName)) { S.k = 0; draw(true); } });
  return { start, open, close, back, draw, on: () => !!S };
}

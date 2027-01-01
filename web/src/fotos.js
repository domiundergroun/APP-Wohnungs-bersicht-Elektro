// Fotos der Wände: im Grundriss eine Wand wählen, aufnehmen, ansehen, vergrößern. Die Bilder liegen außerhalb des Projekts, siehe pics in bridge.js.
import * as M from './model.js';
import { pics, shareFile } from './bridge.js';
import { DEV, OPEN } from './catalog.js';
import { OUTER } from './model.js';
import { bbox, edge, onEdge, clamp } from './geom.js';
import { drawFloor, CSS } from './plan2d.js';
import { viewOf } from './umbau.js';
import { $, esc, fmt, m2 } from './util.js';

const day = t => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
const count = n => `${n} ${n === 1 ? 'Foto' : 'Fotos'}`;
export const photoBytes = p => M.allPhotos(p).reduce((s, o) => s + (pics.have.get(o.id) || 0), 0);

/** Dateien für den Export: das Projekt, dazu je Wand ein Ordner mit Bildern. Was auf dem Handy fehlt, bleibt weg. */
export async function* photoFiles(projects, name, json) {
  yield { name, data: new TextEncoder().encode(json) }; const done = new Set();
  for (const p of projects) for (const f of p.floors) for (const o of f.photos ?? []) if (pics.has(o.id) && !done.has(o.id)) { done.add(o.id); const r = M.byId(f.rooms, o.room), dir = `${r?.name || 'Raum'}, Wand ${o.edge + 1}`.replace(/[\\/:*?"<>|\0-\x1f]+/g, ' ').replace(/^[. ]+/, ''); yield { name: `fotos/${dir}/${o.id}.jpg`, data: await pics.bytes(o.id) }; }
}
/** Bilder aus einer eingelesenen Datei ablegen, aber nur die, die zu den Projekten gehören und noch fehlen. → Anzahl der fehlenden */
export async function takeFiles(projects, files) {
  const at = new Map(); for (const [n, get] of files) { const m = /^fotos\/(?:.*\/)?([\w-]{1,40})\.jpg$/.exec(n); if (m) at.set(m[1], get); } let lost = 0;
  for (const id of new Set(projects.flatMap(M.allPhotos).map(o => o.id))) if (!pics.has(id)) { let ok = false; try { ok = at.has(id) && pics.put(id, await at.get(id)()); } catch { /* zählt als fehlend */ } if (!ok) lost++; }
  return lost;
}
/** Bilder löschen, die zu keinem Projekt mehr gehören. */
export function sweep(projects) { const used = new Set(projects.flatMap(M.allPhotos).map(o => o.id)); for (const id of [...pics.have.keys()]) if (!used.has(id)) pics.remove(id); }

export function setupPhotos(app, ui) {
  const { dialog, closeDialog, toast, ic, root, edit, setFloor, save } = ui, failed = new Map();
  let S = null; // { room, edge, id: offenes Foto, z: Ausschnitt }
  const el = () => $('#fv'), F = () => app.floor, R = () => M.byId(F().rooms, S.room), may = () => app.mayNew('photo'), here = () => M.wallPhotos(F(), S.room, S.edge), one = () => M.byId(F().photos ?? [], S.id);
  const all = () => M.wallPhotos(F(), S.room).sort((a, b) => a.edge - b.edge || b.at - a.at);

  function open(room, i) {
    const f = F(); if (!f?.rooms.length) return toast('Lege zuerst einen Raum an.'); if (!M.byId(f.rooms, room)) room = (f.rooms.find(r => M.wallPhotos(f, r.id).length) ?? f.rooms[0]).id;
    S = { room, edge: i ?? M.wallPhotos(f, room).sort((a, b) => a.edge - b.edge)[0]?.edge ?? 0 }; draw(true);
  }
  function close() { S = null; el()?.remove(); }
  function draw(fresh) {
    if (!S) return; if (!app.project || !R()) return close(); S.edge %= R().pts.length; if (S.id && !one()) S.id = null;
    let e = el(); if (!e) { e = document.createElement('section'); e.id = 'fv'; root.insertBefore(e, $('#toast', root)); e.onclick = click; e.onchange = ev => { if (ev.target.matches('[data-note]')) { const v = ev.target.value.trim().slice(0, 500), o = one(); if (o) edit(() => (o.note = v)); } }; fresh = true; }
    if (S.id) return viewer(e); const at = fresh ? 0 : $('.fscroll', e)?.scrollTop ?? 0, r = R(), l = here(), w = edge(r.pts, S.edge);
    S.shown = null; e.className = '';
    e.innerHTML = `<header class="bar"><button class="ib" data-v="close" aria-label="Zurück zum Plan">${ic('back')}</button><button class="ttl" data-v="room"><b>Fotos: ${esc(r.name)}</b><small>${esc(F().name)}${ic('down')}</small></button></header>
    <div class="fmain"><div class="fpl">${map(r)}<p class="hint">Tippe auf eine Wand. ${M.wallPhotos(F(), r.id).length ? 'Wände mit Fotos sind orange.' : ''}</p></div>
    <div class="fscroll"><div class="fhd"><button class="ib" data-v="prev" aria-label="Vorige Wand">${ic('back')}</button><div><b>Wand ${S.edge + 1}</b><small>${m2(w.len)} m${what(r) ? ', ' + esc(what(r)) : ''}</small></div><button class="ib" data-v="next" aria-label="Nächste Wand">${ic('fwd')}</button></div>
    ${l.length ? `<div class="fgrid">${l.map(o => `<button data-photo="${o.id}" aria-label="Foto vom ${day(o.at)}">${pic(o, true)}<span>${esc(o.note || day(o.at))}</span></button>`).join('')}</div>` : `<p class="fno">${may() ? 'Noch kein Foto von dieser Wand. Fotografiere sie gerade von vorn, solange die Leitungen zu sehen sind. Ein angelegter Zollstock hilft später beim Messen.' : 'Noch kein Foto von dieser Wand.'}</p>`}</div>
    ${may() ? `<div class="fbt"><button class="btn pri" data-v="cam">${ic('camera')}Aufnehmen</button><button class="btn" data-v="pick">${ic('image')}Aus der Galerie</button></div>` : ''}</div>`;
    $('.fscroll', e).scrollTop = at; fetchMissing(l);
  }
  /** Was sonst an der Wand ist, damit man sie im Raum wiedererkennt. */
  function what(r) {
    const n = new Map(); for (const o of F().openings) if (o.room === r.id && o.edge === S.edge) n.set(OPEN[o.type].name, (n.get(OPEN[o.type].name) || 0) + 1); for (const d of F().devices) if (d.room === r.id && d.edge === S.edge) n.set(DEV[d.type].name, (n.get(DEV[d.type].name) || 0) + 1);
    const l = [...n].map(([k, c]) => (c > 1 ? `${c} × ${k}` : k)); return l.slice(0, 4).join(', ') + (l.length > 4 ? ' und mehr' : '');
  }
  function map(r) {
    const f = viewOf(app.project, F(), 'neu'), W = 360, H = 230, pad = 46, b = bbox(r.pts), s = Math.min((W - pad * 2) / b.w, (H - pad * 2) / b.h), px = 1 / s, mine = o => o.room === r.id, sub = { ...f, rooms: [r], openings: f.openings.filter(mine), devices: f.devices.filter(d => mine(d) && d.edge != null), lines: [] };
    const has = new Set(M.wallPhotos(f, r.id).map(o => o.edge)), t = 24 * px;
    const wall = (_, i) => { const e = edge(r.pts, i), on = i === S.edge, k = Math.min(OUTER, t) / 2, c = onEdge(e, e.len / 2, -(OUTER + 15 * px)), a = onEdge(e, 0, -k), z = onEdge(e, e.len, -k), col = on ? '#B84A10' : has.has(i) ? '#E2661F' : '#566870';
      return `<g data-wall="${i}" role="button" aria-label="Wand ${i + 1}" aria-pressed="${on}"><path d="M${a.x} ${a.y}L${z.x} ${z.y}" stroke="transparent" stroke-width="${46 * px}"/>${on || has.has(i) ? `<path d="M${a.x} ${a.y}L${z.x} ${z.y}" stroke="${col}" stroke-width="${(on ? 9 : 5) * px}"/>` : ''}<circle cx="${c.x}" cy="${c.y}" r="${13 * px}" fill="${on ? col : '#fff'}" stroke="${col}" stroke-width="${2 * px}"/><text x="${c.x}" y="${c.y}" font-size="${14 * px}" font-weight="600" fill="${on ? '#fff' : col}">${i + 1}</text></g>`; };
    return `<svg viewBox="0 0 ${W} ${H}"><style>${CSS}</style><g transform="translate(${W / 2 - (b.x0 + b.w / 2) * s} ${H / 2 - (b.y0 + b.h / 2) * s}) scale(${s})">${drawFloor(sub, { s, layers: app.layers })}${r.pts.map(wall).join('')}</g></svg>`;
  }
  const pic = (o, small) => (pics.has(o.id) ? `<img src="${esc(pics.url(o.id, small))}" alt="" ${small ? 'loading="lazy"' : 'draggable="false"'}>` : `<i class="fmiss">${ic(failed.has(o.id) ? 'cloudoff' : 'cloud')}${esc(failed.get(o.id) ?? 'Wird geladen …')}</i>`);
  /** Bilder von anderen Geräten erst holen, wenn man sie ansieht. */
  async function fetchMissing(l) {
    const rec = app.rec; for (const o of l) { if (pics.has(o.id) || failed.has(o.id)) continue; if (!rec) { failed.set(o.id, 'Bild fehlt'); continue; } try { await app.cloud.loadPhoto(rec, o.id); } catch (e) { failed.set(o.id, e.code === 'pending' ? 'Wird noch von einem anderen Handy übertragen' : e.message); } if (S && app.rec === rec) draw(); else return; }
  }
  let seen; /** Nach einem Abgleich noch einmal versuchen, was vorher fehlte. */
  function synced() { const r = app.rec, k = r && `${r.state.since} ${app.cloud.net}`; if (!S || k === seen) return; seen = k; if (failed.size) { failed.clear(); draw(); } }

  // ---------- Großes Bild mit Zoom ----------
  function viewer(e) {
    const o = one(), l = all(), i = l.indexOf(o), key = `${o.id} ${pics.has(o.id)} ${failed.get(o.id)}`;
    if (S.shown !== key) {
      S.shown = key; S.z = { s: 1, x: 0, y: 0 }; e.className = 'big1';
      e.innerHTML = `<header class="bar"><button class="ib" data-v="list" aria-label="Zurück zur Übersicht">${ic('back')}</button><div class="ttl"><b>${esc(R().name)}, Wand ${o.edge + 1}</b><small>${day(o.at)}</small></div>${pics.has(o.id) ? `<button class="ib" data-v="share" aria-label="Foto teilen">${ic('share')}</button>` : ''}${may() ? `<button class="ib" data-v="del" aria-label="Foto löschen">${ic('trash')}</button>` : ''}</header>
      <div class="fz">${pic(o)}</div><footer><button class="ib" data-v="p0" aria-label="Voriges Foto" ${i > 0 ? '' : 'disabled'}>${ic('back')}</button><span class="in"><input data-note value="${esc(o.note)}" placeholder="${may() ? 'Notiz, z. B. Leitung 30 cm über Boden' : 'Keine Notiz'}" aria-label="Notiz" autocomplete="off" maxlength="500" ${may() ? '' : 'disabled'}></span><button class="ib" data-v="p1" aria-label="Nächstes Foto" ${i < l.length - 1 ? '' : 'disabled'}>${ic('fwd')}</button></footer>`;
      zoomable($('.fz', e)); fetchMissing([o]);
    } else { const n = $('[data-note]', e); if (document.activeElement !== n) n.value = o.note; }
  }
  function zoomable(box) {
    const img = $('img', box); if (!img) return; const P = new Map(); let last = 0, moved = false;
    const put = () => { const z = S.z, w = box.clientWidth, h = box.clientHeight, k = Math.min(w / (img.naturalWidth || w), h / (img.naturalHeight || h)), mx = Math.max(0, ((img.naturalWidth || w) * k * z.s - w) / 2), my = Math.max(0, ((img.naturalHeight || h) * k * z.s - h) / 2); z.x = clamp(z.x, -mx, mx); z.y = clamp(z.y, -my, my); img.style.transform = `translate(${z.x}px,${z.y}px) scale(${z.s})`; };
    const zoom = (f, x, y) => { const z = S.z, b = box.getBoundingClientRect(), s = clamp(z.s * f, 1, 8), g = s / z.s, cx = x - b.left - b.width / 2, cy = y - b.top - b.height / 2; z.x = cx - (cx - z.x) * g; z.y = cy - (cy - z.y) * g; z.s = s; put(); };
    const pinch = () => { const [a, b] = [...P.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    box.onpointerdown = e => { document.activeElement?.blur?.(); try { box.setPointerCapture(e.pointerId); } catch { /* egal */ } P.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (P.size === 1) moved = false; };
    box.onpointermove = e => { const p = P.get(e.pointerId); if (!p || !S?.z) return; const a = P.size > 1 && pinch(), dx = e.clientX - p.x, dy = e.clientY - p.y; if (Math.hypot(dx, dy) > 3) moved = true; p.x = e.clientX; p.y = e.clientY; if (a) { const b = pinch(); S.z.x += b.x - a.x; S.z.y += b.y - a.y; zoom(b.d / a.d, b.x, b.y); } else if (moved) { S.z.x += dx; S.z.y += dy; put(); } };
    box.onpointerup = box.onpointercancel = e => { P.delete(e.pointerId); if (moved || P.size || e.type !== 'pointerup') return; const t = Date.now(); if (t - last < 320) { last = 0; zoom(S.z.s > 1.2 ? .01 : 3, e.clientX, e.clientY); } else last = t; };
    box.onwheel = e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .002), e.clientX, e.clientY); };
  }

  // ---------- Bedienung ----------
  function click(e) {
    e.stopPropagation(); const w = e.target.closest('[data-wall]'), b = e.target.closest('button'), n = R()?.pts.length;
    if (w) { S.edge = +w.dataset.wall; return draw(true); } if (!b) return; if (b.dataset.photo) { const id = b.dataset.photo; if (failed.delete(id)) return draw(); S.id = id; return draw(); }
    const step = k => { const l = all(), o = l[l.indexOf(one()) + k]; if (o) { S.id = o.id; S.edge = o.edge; draw(); } };
    switch (b.dataset.v) {
      case 'close': return close(); case 'list': S.id = null; return draw(true); case 'p0': return step(-1); case 'p1': return step(1);
      case 'prev': S.edge = (S.edge + n - 1) % n; return draw(true); case 'next': S.edge = (S.edge + 1) % n; return draw(true);
      case 'room': return rooms(); case 'cam': case 'pick': return pics.take(b.dataset.v, JSON.stringify({ p: app.project.id, f: F().id, r: S.room, e: S.edge }));
      case 'share': { const o = one(); return pics.bytes(o.id).then(u => shareFile(`${R().name}_Wand_${o.edge + 1}.jpg`.replace(/[^\p{L}\p{N}_.-]+/gu, '_'), 'image/jpeg', u)).catch(x => toast(x.message)); }
      case 'del': { const o = one(); S.id = null; edit(f => (f.photos = f.photos.filter(x => x.id !== o.id))); return toast('Foto gelöscht. Rückgängig geht im Plan, solange das Projekt offen ist.'); }
    }
  }
  function rooms() {
    const l = app.project.floors.flatMap((f, i) => f.rooms.map(r => ({ f, i, r }))), dl = dialog('Raum wählen', `<div class="menu">${l.map((x, k) => `<button type="button" data-i="${k}"><span>${esc(x.r.name)}${app.project.floors.length > 1 ? `<br><small>${esc(x.f.name)}</small>` : ''}</span><small>${M.wallPhotos(x.f, x.r.id).length ? count(M.wallPhotos(x.f, x.r.id).length) : ''}</small></button>`).join('')}</div>`);
    dl.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; const x = l[+b.dataset.i]; closeDialog(); close(); if (app.fi !== x.i) setFloor(x.i); open(x.r.id); };
  }
  /** Ein neues Foto ist da. Es gehört zu der Wand, für die es aufgenommen wurde, auch wenn die App dazwischen neu gestartet ist. */
  function arrive(m) {
    if (m.cancel) return; if (m.error) return toast(m.error); if (m.busy) return toast(m.busy > 1 ? `${m.busy} Fotos werden gespeichert …` : 'Foto wird gespeichert …');
    pics.have.set(m.id, m.size); let t = {}; try { t = JSON.parse(m.for); } catch { /* unbekannt */ }
    const live = app.project?.id === t.p, rec = live ? app.rec : app.cloud.recs.get(t.p), p = live ? app.project : rec?.project ?? app.projects.get(t.p), f = p && M.byId(p.floors, t.f), r = f && M.byId(f.rooms, t.r);
    if (!r || !(t.e < r.pts.length)) { pics.remove(m.id); return toast('Der Raum zu diesem Foto ist nicht mehr da.'); }
    const o = { id: m.id, room: t.r, edge: t.e, note: '', at: Math.round(m.at), w: m.w, h: m.h }, put = () => (f.photos ??= []).push(o); if (rec) rec.up = [...(rec.up ?? []), o.id];
    if (live) { edit(put); } else { put(); p.updated = Date.now(); save(p, rec); } toast(`Foto gespeichert: ${r.name}, Wand ${t.e + 1}`);
  }
  return { open, close, draw, arrive, synced, get on() { return !!S; }, back() { if (!S) return false; if (S.id) { S.id = null; draw(true); } else close(); return true; } };
}

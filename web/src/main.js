import * as Br from './bridge.js';
import * as M from './model.js';
import { area, edge, dist, clamp, r1, selfIntersects, clockwise } from './geom.js';
import { DEV, CATS, OPEN, LINES, BAU, FLOORS, WALLS, ROOMS, hasCircuit } from './catalog.js';
import { DOCK, short } from './leiste.js';
import { Plan, floorSvg, symbolSvg } from './plan2d.js';
import { View3D } from './view3d.js';
import { report, csv, planPng, fileName, materialHtml } from './export.js';
import { printPlans, wallsOf, TRADES } from './druck.js';
import { demoProject } from './demo.js'; import { layPower, needsPower, wantsPower, powered, isPower, sourceOf } from './verlegen.js';
import { $, esc, fmt, m2, parseNum, parseMeters } from './util.js';
import * as U from './update.js';
import { setupOnline } from './online.js';
import { WRAP } from './cloud.js';
import { lock, lockedFile, unlock, MINPW } from './geheim.js';
import { setupPanel } from './verteilerui.js';
import { isPanel, isFlush, setFlush, copyPanel, partsOf } from './verteiler.js';
import { setupPhotos, photoFiles, photoBytes, takeFiles, sweep } from './fotos.js'; import { zip, unzip, lockParts, unlockBlob, kindOf } from './paket.js';
import { setupNorm } from './normui.js'; import { setupWall } from './wandui.js';
import * as E from './etagen.js'; import { setupFloors } from './etagenui.js';
import * as B from './umbau.js'; import { connected, summary } from './verbund.js';
import { setupArt } from './verlegeartui.js'; import * as T from './treppe.js'; import { stairSheet, stairSet } from './treppeui.js';
import I from './icons.js';
import { MENU, VORGABEN, viewSheet, menuSheet } from './gliederung.js'; import * as Ga from './garten.js'; import { gartenSub, hoeheName } from './gartenui.js';
import * as Mb from './moebel.js'; import { setupMoebel } from './moebelui.js';

globalThis.RS = {};
const app = { projects: new Map(), project: null, rec: null, log: [], fi: 0, sel: null, tool: null, layers: {}, sub: {}, view: '2d', undo: [], redo: [], stand: 'alles', get floor() { return this.project?.floors[this.fi]; },
  /** Was gerade zu sehen ist, und womit Abstände gerechnet werden: beim Umbau der gewählte Stand, sonst die Etage selbst. */
  get vis() { return this.floor && B.viewOf(this.project, this.floor, this.stand); }, /** Ansichtsmodus: alles, was mit dem angetippten Teil zusammenhängt. */
  get glow() { const s = this.look && this.sel; if (!s) return null; const f = this.calc; const old = !M.byId(f[s.kind] ?? [], s.id); return connected(old ? this.vis : f, s, this.project.floors.filter(g => g !== this.floor).map(g => B.viewOf(this.project, g, old || this.stand === 'alt' ? 'alt' : 'neu'))); }, look: false,
  get calc() { return B.viewOf(this.project, this.floor, this.stand === 'alt' ? 'alt' : 'neu'); } };
const root = $('#app');
const ic = n => `<i class="ic">${I[n]}</i>`;

// ---------- Bildschirmform ----------
// slim: Außendisplay eines Fold; wide: aufgeklappt oder Tablet; side: Breitformat mit Leiste links und Feld rechts; low: Handy quer.
// Die Bildschirmtastatur verkleinert nur die Höhe und darf das Layout beim Tippen nicht umwerfen.
let lw = 0;
function shape() {
  const w = innerWidth, h = innerHeight; if (w === lw && /^(INPUT|SELECT)$/.test(document.activeElement?.tagName)) return; lw = w;
  const c = document.documentElement.classList, side = w >= 600 && w > h; for (const [k, on] of [['slim', w < 380], ['wide', w >= 600], ['side', side], ['low', side && h < 480]]) c.toggle(k, on);
}
shape(); addEventListener('resize', () => { const was = duo(); shape(); if (was !== duo() && app.project && app.tray) drawSheet(); });
/** Aufgeklappt stehen Gruppen und Teile nebeneinander. */
function duo() { const c = document.documentElement.classList; return c.contains('wide') && !c.contains('side'); }
// Geht die Tastatur auf, bleibt oft nur die halbe Höhe: das Feld, in das man tippt, in die Mitte holen
const inView = () => { const e = document.activeElement; if (e?.closest?.('#dlg,#sheet,.vsheet,.mform') && e.matches('input,select')) e.scrollIntoView({ block: innerHeight <= 520 ? 'center' : 'nearest' }); };
addEventListener('resize', inView); document.addEventListener('focusin', () => requestAnimationFrame(inView));

// ---------- Speichern ----------
let st;
const persist = () => { clearTimeout(st); st = 0; const p = app.project; if (!p) return; if ((app.rec ? app.saveOnline() : Br.save(p.id, JSON.stringify(p))) === false) toast('Speichern nicht möglich. Bitte exportieren, damit nichts verloren geht.'); };
const changed = () => { app.project.updated = Date.now(); clearTimeout(st); st = setTimeout(persist, 400); };
addEventListener('visibilitychange', () => document.hidden && st && persist());
const state = () => ({ s: JSON.stringify([app.project.floors, M.stdOf(app.project), app.project.umbau]), n: app.log.length });
function snap() { app.undo.push(state()); if (app.undo.length > 80) app.undo.shift(); app.redo = []; }
/** keep: übernommene Teile behalten ihre Angabe Bestand oder neu. */
function edit(fn, keep) { snap(); const had = E.idsAll(app.project), was = E.before(app.project), f = app.floor, r = fn(f); if (!keep && B.isUmbau(app.project)) E.tagAll(app.project, had, app.stand); app.also = E.follow(app.project, was, f); refresh(); return r; }
function refresh(sheet = true) { changed(); app.plan.render(); if (app.view === '3d') { app.v3.build(); app.v3.wake(); } if (sheet) drawSheet(); bar(); panel.draw(); fotos.draw(); wall.draw(); }
function redraw() { // Stand hat sich durch andere geändert
  if (app.sel && !app.selected()) app.sel = null; app.plan.render(); if (app.view === '3d') { if (!app.floor.rooms.length) return setView('2d'); app.v3.curRoom = null; app.v3.build(); if (app.v3.mode === 'walk') app.v3.enterWalk(true); app.v3.wake(); } drawSheet(); bar(); panel.draw(); fotos.draw(); wall.draw();
}
function travel(a, b) { if (!app[a].length) return; app[b].push(state()); const fid = app.floor?.id; const q = app[a].pop(), [floors, std, umbau] = JSON.parse(q.s), r = online.rebase({ ...app.project, floors, std, umbau: umbau ?? undefined }, q.n); app.project.floors = r.floors; app.project.std = r.std; if (r.umbau) app.project.umbau = 1; else delete app.project.umbau; const at = app.project.floors.findIndex(f => f.id === fid); app.fi = at < 0 ? Math.min(app.fi, app.project.floors.length - 1) : at; if (app.sel && !app.selected()) app.sel = null; if (app.tool?.pts) app.tool.pts = []; refresh(); }

// ---------- Hinweise und Dialoge ----------
let tt; const toast = app.toast = s => { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3200); };
function dialog(title, body, ok, okText = 'Fertig', danger) {
  closeDialog(); const d = document.createElement('div'); d.id = 'dlg';
  d.innerHTML = `<form class="box" role="dialog" aria-label="${esc(title)}"><h2>${esc(title)}</h2><div class="bd">${body}</div><p class="err" role="alert"></p><footer><button type="button" class="btn ghost" data-x>Abbrechen</button>${ok ? `<button class="btn ${danger ? 'danger' : 'pri'}">${okText}</button>` : ''}</footer></form>`;
  root.append(d); const fm = $('form', d); new MutationObserver(([m]) => m.target.textContent && m.target.scrollIntoView({ block: 'nearest' })).observe($('.err', d), { childList: true });
  // Der Tipp, der das Fenster geöffnet hat, darf darin nichts mehr auslösen
  const t0 = performance.now(); let began; d.addEventListener('pointerdown', () => { began = true; }, true); d.addEventListener('click', e => { if (e.detail && !began && performance.now() - t0 < 500) { e.stopPropagation(); e.preventDefault(); } }, true);
  let pressed; d.onpointerdown = e => { pressed = e.target === d; }; // nur echte Tipps neben den Dialog schließen ihn. Nichts zurückgeben: false verwirft den Tipp, dann bekommt kein Feld den Fokus
  d.onclick = e => { if ((e.target === d && pressed) || e.target.closest('[data-x]')) closeDialog(); };
  fm.onsubmit = e => { e.preventDefault(); const r = ok?.(fm); if (typeof r === 'string') $('.err', d).textContent = r; else if ($('#dlg') === d) closeDialog(); };
  return fm;
}
const closeDialog = () => $('#dlg')?.remove();
const field = (n, l, v, unit = '', extra = '') => `<label class="f"><span>${l}</span><span class="in"><input name="${n}" value="${esc(v)}" autocomplete="off" ${unit ? 'inputmode="decimal"' : ''} ${extra}>${unit ? `<b>${unit}</b>` : ''}</span></label>`;
/** Passwortfeld mit Auge: Ein zufälliges Startpasswort tippt sich blind schlecht ab. */
const secret = (n, l, extra = '') => `<label class="f"><span>${l}</span><span class="in pwf"><input name="${n}" type="password" autocapitalize="off" spellcheck="false" ${extra}><button type="button" class="ib" data-eye aria-label="Passwort anzeigen">${ic('eye')}</button></span></label>`;
document.addEventListener('click', e => { const b = e.target.closest?.('[data-eye]'); if (!b) return; e.preventDefault(); const i = $('input', b.parentNode), on = i.type === 'password'; i.type = on ? 'text' : 'password'; b.innerHTML = ic(on ? 'eyeoff' : 'eye'); b.setAttribute('aria-label', on ? 'Passwort verbergen' : 'Passwort anzeigen'); i.focus(); });

const online = setupOnline(app, { dialog, secret, closeDialog: () => closeDialog(), field, toast, ic, home: () => home(), refreshHome, open: (p, r) => open(p, r), exportDialog: p => exportDialog(p), redraw, rights: () => rights(), dragging: () => !!base,
  putLocal(p) { p = M.parseProject(JSON.stringify(p)); app.projects.set(p.id, p); Br.save(p.id, JSON.stringify(p)); }, dropLocal: id => app.projects.delete(id), renew(p) { const q = { ...p, id: M.uid(), name: p.name + ' (auf diesem Handy)' }; if (Br.save(q.id, JSON.stringify(q)) === false) return; app.projects.delete(p.id); app.projects.set(q.id, q); Br.remove(p.id); }, synced: () => fotos?.synced() });
for (const k of ['may', 'mayNew', 'mayMeta']) { const ok = app[k]; app[k] = (...a) => !app.look && ok(...a); } // im Ansichtsmodus ändert sich nichts
const panel = setupPanel(app, { dialog, closeDialog: () => closeDialog(), field, toast, ic, root, edit: fn => edit(fn), travel: (a, b) => travel(a, b), setFloor: i => setFloor(i), inUse(on) { if (on && app.tool) finishTool(); if (on) { drawSheet(); bar(); app.plan.render(); } } });
const norm = setupNorm(app, { dialog, closeDialog: () => closeDialog(), toast, ic, edit: fn => edit(fn) });
const wall = setupWall(app, { dialog, closeDialog: () => closeDialog(), toast, ic, root, travel: (a, b) => travel(a, b), props: () => props(), wire: s => wire(s), print: id => planDialog(app.project, id), photos: (f, r, i) => ({ name: 'Fotos dieser Wand', count: M.wallPhotos(f, r.id, i).length, open: () => app.openPhotos(r.id, i) }), inUse(on) { if (on && app.tool) finishTool(); drawSheet(); bar(); app.plan.render(); } });

const moebel = setupMoebel(app, { edit: fn => edit(fn), toast, ic, redraw: () => { drawSheet(); wall.draw(); } });
const art = setupArt(app, { dialog, closeDialog: () => closeDialog(), toast, ic, edit: fn => edit(fn), redraw: () => drawSheet() });
const floors = setupFloors(app, { dialog, closeDialog: () => closeDialog(), field, toast, ic, edit: (fn, keep) => edit(fn, keep), setFloor: i => setFloor(i), head: (...a) => head(...a), del: `<button class="ib red" data-p="del" aria-label="Löschen">${ic('trash')}</button>`, go: () => { drawSheet(); bar(); app.plan.render(); } });
const fotos = setupPhotos(app, { dialog, closeDialog: () => closeDialog(), toast, ic, root, edit: fn => edit(fn), setFloor: i => setFloor(i), save(p, rec) { if (rec) { app.cloud.store(rec); app.cloud.sync(rec).catch(() => {}); } else Br.save(p.id, JSON.stringify(p)); } });
app.openPhotos = (room, i) => fotos.open(room, i);
/** Bilder ohne Projekt löschen. Nicht gleich beim Start: Ein Foto, bei dem Android die App beendet hat, kommt erst kurz danach an. Nie, wenn ein Projekt nicht lesbar war. */
let broken = 0, takingIn = 0, tidyOn = false; const tidy = () => { if (tidyOn && !broken && !app.project && !takingIn) sweep([...app.projects.values(), ...[...app.cloud.recs.values()].map(r => app.cloud.full(r))]); };

// ---------- Startseite ----------
const MARK = '<svg class="mark" viewBox="0 0 48 48" aria-hidden="true"><path d="M7 41V9H41V41H30M7 41H17" fill="none" stroke="#fff" stroke-width="4.5"/><path d="M23.5 45V33C23.5 26 16 28 16 20M23.5 33C23.5 25 32 27 32 18" fill="none" stroke="#FF8A45" stroke-width="3.6" stroke-linecap="round"/><circle cx="16" cy="18" r="3.7" fill="#6FC7E8"/><circle cx="32" cy="17" r="3.7" fill="#FF8A45"/></svg>';
const card = (id, p, name, sub) => { const f = p?.floors.find(f => f.rooms.length), n = p ? p.floors.reduce((s, f) => s + f.rooms.length, 0) : 0, A = p ? p.floors.reduce((s, f) => s + f.rooms.reduce((t, r) => t + area(r.pts), 0), 0) : 0; return `<article><button class="open" data-open="${esc(id)}"><div class="th">${f ? floorSvg(B.viewOf(p, f, 'neu'), { w: 320, h: 200, pad: 40, print: false, bg: '#EEF3F1', layers: { lines: false, garten: false } }) : ic(p ? 'plan' : 'cloud')}</div><b>${esc(name)}</b><small>${n ? `${n} ${n === 1 ? 'Raum' : 'Räume'}, ${fmt(A / 1e4, 1)} m²` : p ? 'Noch leer' : 'Antippen zum Laden'}<br>${sub}</small></button><button class="ib more" data-more="${esc(id)}" aria-label="Projekt-Menü">${ic('more')}</button></article>`; };
const lists = () => { const l = online.cards(); return l.length ? `<div class="cards">${l.map(c => card(c.id, c.project, c.name, `<span class="on${c.warn ? ' w' : ''}">${ic(c.icon)}${esc(c.info)}</span>`)).join('')}</div>` : online.empty(); };
/** Kopfzeile: links die Projektauswahl mit dem Konto, rechts Plus und Zahnrad. Auf der Anmeldeseite nur das Zeichen der App. */
const top = gate => { const m = gate ? '' : online.mark(); return `${gate ? MARK : `<div><h1>Projekt auswählen</h1>${online.title()}</div><button class="ib add" data-a="plus" aria-label="Neues Projekt oder importieren">${ic('plus')}</button>`}<button class="ib gear" data-a="set" aria-label="Einstellungen">${ic('gear')}${m ? `<em>${m}</em>` : ''}</button>`; };
let shown = null, held = null; // shown: wofür die Startseite gerade steht; held: Datei aus einer anderen App, die auf die Anmeldung wartet
function refreshHome() { if (app.project) return; if (shown !== null && shown !== online.gate()) return home(); const l = $('#lists'); if (l) { l.innerHTML = lists(); $('.hero').innerHTML = top(''); } }
function home() {
  online.admin.left(); panel.close(); fotos.close(); wall.close(); if (st) persist(); if (app.rec) online.leave(); app.v3?.show(false); app.project = null; app.plan = app.v3 = null; app.sel = app.tool = null;
  const gate = (shown = online.gate()); root.className = gate ? 'home gate' : 'home'; setTimeout(tidy);
  root.innerHTML = `<header class="hero">${top(gate)}</header>
  <main>${updBanner()}${gate ? online.gatePage(gate) : `<div id="lists">${lists()}</div>
  <button class="btn ghost" data-a="demo">${ic('cube')}Beispielwohnung öffnen</button>`}</main><div id="toast" role="status"></div>`;
  root.onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const { a, open: o, more } = b.dataset;
    if (o) online.has(o) ? online.open(o) : open(app.projects.get(o)); if (more) online.has(more) ? online.menu(more) : projectMenu(app.projects.get(more));
    if (a === 'plus') addMenu(); if (a === 'rest') online.rest(); if (a === 'demo') { const p = demoProject(); app.projects.set(p.id, p); open(p); persist(); }
    if (a === 'set') settingsDialog(); if (a === 'neu') online.request(); if (a === 'raus') online.leaveAccount(); if (a === 'bak') backupDialog(); if (a === 'acc' || a === 'login') online.account(); if (a === 'upd') installUpdate(U.known());
  };
  if (!gate && held) { const b = held; held = null; setTimeout(() => takeBlob(b, true)); }
}
function addMenu() {
  const f = dialog('Projekt hinzufügen', `<div class="menu"><button type="button" data-a="new">${ic('plus')}Neues Projekt</button><button type="button" data-a="imp">${ic('import')}Importieren<small>Datei vom Handy</small></button></div>`);
  f.onclick = e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a === 'new') newProject(); if (a === 'imp') { closeDialog(); importProject(); } };
}
function newProject() {
  dialog('Neues Projekt', field('name', 'Name', '', '', 'placeholder="z. B. Wohnung Lindenstraße" autofocus') + '<p class="hint">Weitere Stockwerke kannst du im Projekt anlegen.</p>' + online.newField(), f => { const p = M.newProject(f.elements.name.value.trim() || 'Meine Wohnung'); app.projects.set(p.id, p); open(p); persist(); online.created(p, f); roomDialog(); }, 'Anlegen').name.focus();
}
// ---------- Einstellungen und Updates ----------
const updBanner = () => { const u = U.known(); return u ? `<div class="upd"><div><b>Version ${esc(u.version)} ist da</b><small>Deine Projekte bleiben erhalten.</small></div><button class="btn pri" data-a="upd">Installieren</button></div>` : ''; };
function licences() { const show = () => dialog('Lizenzen', `<pre class="lt">${esc(globalThis.LIZENZEN || '')}</pre>`), x = document.createElement('script'); if (globalThis.LIZENZEN) show(); else { x.src = 'lizenzen.js'; x.onload = show; document.head.append(x); } }
const SAFE = { true: 'Projekte und Anmeldung liegen verschlüsselt auf diesem Handy. Den Schlüssel verwahrt Android, er verlässt das Handy nie.', false: 'Der Schlüsselspeicher dieses Handys antwortet nicht. Projekte liegen deshalb unverschlüsselt im geschützten Speicher der App.' };
function settingsDialog() {
  const f = dialog('Einstellungen', `${online.settings()}<h3>App-Version ${esc(U.VERSION)}</h3><p class="hint" id="ust"></p><label class="tg"><span>Automatisch nach Updates suchen</span><input type="checkbox" name="auto" ${U.settings().auto ? 'checked' : ''}></label><button type="button" class="btn wide" data-u></button><h3>Sicherheit und Datenschutz</h3><p class="hint">${SAFE[Br.encrypts()] ?? 'Projekte liegen im Speicher dieses Browsers.'}</p><p class="hint">Der Kamera-Scan läuft auf den Google Play-Diensten für AR (ARCore), die von Google bereitgestellt werden und der <button type="button" class="lnk" data-g>Datenschutzerklärung von Google</button> unterliegen. Bilder vom Scan und vom Verteiler werden nur ausgewertet und nicht gespeichert. Fotos der Wände liegen verschlüsselt auf diesem Handy und gehen nur an deinen Server, wenn das Projekt online ist.</p><button type="button" class="btn wide" data-bak>${ic('save')}Alle Projekte sichern</button><button type="button" class="btn ghost wide" data-l>Lizenzen anzeigen</button>`);
  $('[data-x]', f).textContent = 'Fertig'; const s = $('#ust', f), b = $('[data-u]', f);
  const draw = t => { const u = U.known(); s.textContent = t || (u ? `Version ${u.version} steht bereit.` : U.settings().at ? `Zuletzt geprüft am ${new Date(U.settings().at).toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} Uhr. Du hast die neueste Version.` : 'Noch nicht nach Updates gesucht.'); b.textContent = u ? `Version ${u.version} installieren` : 'Jetzt nach Updates suchen'; };
  $('[data-acc]', f).onclick = online.account; if (f.elements.keep) f.elements.keep.onchange = e => online.setKeep(e.target.checked); if ($('[data-rest]', f)) $('[data-rest]', f).onclick = online.rest;
  f.onclick = e => { const t = e.target.closest('[data-adm]')?.dataset.adm; if (t) { closeDialog(); online.admin.open(t, settingsDialog); } };
  draw(); f.elements.auto.onchange = e => U.store({ auto: e.target.checked }); $('[data-l]', f).onclick = licences; $('[data-bak]', f).onclick = backupDialog; $('[data-g]', f).onclick = () => Br.browse('https://policies.google.com/privacy?hl=de');
  b.onclick = async () => { const u = U.known(); if (u) return installUpdate(u); b.disabled = true; s.textContent = 'Suche läuft …'; try { await U.check(); draw(); } catch (e) { draw(e.message); } b.disabled = false; };
}
function installUpdate(u) {
  if (!u) return; const f = dialog(`Update auf Version ${u.version}`, `${u.notes ? `<div class="notes">${esc(u.notes)}</div>` : ''}<p class="hint" id="up">Wird geladen …</p><progress max="100"></progress><button type="button" class="btn wide" hidden>Noch einmal versuchen</button>`), p = $('#up', f), g = $('progress', f), b = $('.wide', f); $('[data-x]', f).textContent = 'Schließen';
  const go = () => { b.hidden = true; g.hidden = false; g.removeAttribute('value'); p.textContent = 'Wird geladen …'; if (!Br.update(u, cb)) cb({ error: 'Updates installiert nur die Android-App.' }); };
  const cb = m => { if (!p.isConnected) return; if (m.error || m.done) { b.hidden = !Br.native; b.textContent = m.done ? 'Installation öffnen' : 'Noch einmal versuchen'; } if (m.error) { p.textContent = m.error; g.hidden = true; } else if (m.state) { p.textContent = m.state; g.hidden = !!m.done; } else { g.value = m.percent; p.textContent = `Wird geladen … ${m.percent} %${u.size ? ` von ${fmt(u.size / 1e6)} MB` : ''}`; } };
  b.onclick = go; go();
}
async function autoUpdate() { if (!Br.native || !U.due()) return; const had = U.known()?.version; try { const u = await U.check(); if (u && u.version !== had && root.classList.contains('home') && !$('#dlg')) home(); } catch { /* ohne Netz einfach beim nächsten Start */ } }
addEventListener('visibilitychange', () => document.hidden || autoUpdate()); // die App bleibt oft tagelang offen

function projectMenu(p) {
  const f = dialog(p.name, `<div class="menu"><button type="button" data-m="ren">${ic('pen')}Umbenennen</button><button type="button" data-m="dup">${ic('copy')}Kopie anlegen</button>${online.publishItem(p)}<button type="button" data-m="exp">${ic('share')}Exportieren</button><button type="button" data-m="del" class="red">${ic('trash')}Löschen</button></div>`);
  f.onclick = e => { const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return;
    if (m === 'exp') exportDialog(p); if (m === 'pub') online.publish(p);
    if (m === 'ren') dialog('Umbenennen', field('name', 'Name', p.name), g => { p.name = g.name.value.trim() || p.name; p.updated = Date.now(); Br.save(p.id, JSON.stringify(p)); home(); }, 'Speichern');
    if (m === 'dup') { const q = structuredClone(p); q.id = M.uid(); q.name += ' (Kopie)'; q.updated = Date.now(); app.projects.set(q.id, q); Br.save(q.id, JSON.stringify(q)); home(); }
    if (m === 'del') dialog('Projekt löschen?', `<p>„${esc(p.name)}“ wird endgültig vom Gerät gelöscht.</p>`, () => { app.projects.delete(p.id); Br.remove(p.id); home(); }, 'Löschen', true);
  };
}
const importProject = () => Br.pickFile(b => takeBlob(b));
/** Gewählte oder geteilte Datei: ZIP mit Fotos, verschlüsselte Datei oder reiner Text. */
async function takeBlob(b, ask) {
  try {
    const k = await kindOf(b);
    if (k === 'geheim') return askPw(pw => unlockBlob(b, pw), x => takeBlob(x));
    if (k === 'text') { if (b.size > 40e6) throw new Error('Die Datei ist zu groß für die App.'); return takeFile(await b.text(), ask); }
    const z = await unzip(b), main = z.get('projekt.json') ?? z.get('sicherung.json'); if (!main) throw new Error('In dieser ZIP-Datei ist kein Raumader-Projekt.'); takeFile(new TextDecoder().decode(await main()), ask, z);
  } catch (e) { toast(e.message); }
}
function askPw(run, then) {
  const f = dialog('Datei mit Passwort', pwField('pw', 'Passwort der Datei'), g => { const er = $('.err', g); run(g.elements.pw.value).then(x => { if (!er.isConnected) return; closeDialog(); return then(x); }).catch(e => (er.isConnected ? (er.textContent = e.message) : toast(e.message))); return 'Wird entschlüsselt …'; }, 'Öffnen'); f.elements.pw.focus();
}
/** Nach dem Übernehmen der Projekte die Bilder dazu ablegen. */
async function takePics(ps, files, text) { const n = new Set(ps.flatMap(M.allPhotos).map(o => o.id)).size; if (!n || !files) return toast(text); takingIn++; toast('Fotos werden übernommen …'); let lost = 0; try { lost = await takeFiles(ps, files); } finally { takingIn--; } toast(lost ? `${text}, ${lost === 1 ? 'ein Foto fehlt' : `${lost} Fotos fehlen`}` : text); }
/** Projektdatei, Sicherung oder Datei mit Passwort. ask: Die Datei kam von einer anderen App, dann erst nachfragen. */
function takeFile(t, ask, files) {
  let z, d; try { z = lockedFile(t); d = z || M.parseFile(t); } catch (e) { return toast(e.message); }
  if (z) return askPw(pw => unlock(z, pw), x => { if (lockedFile(x)) throw new Error('Die Datei ist beschädigt.'); takeFile(x); });
  const has = p => app.projects.has(p.id) || online.has(p.id), put = q => { app.projects.set(q.id, q); Br.save(q.id, JSON.stringify(q)); }, copy = q => { q.id = M.uid(); q.name += ' (Import)'; put(q); };
  if (d.backup) {
    const same = p => { const q = app.projects.get(p.id); return q && JSON.stringify(M.parseProject(JSON.stringify(q))) === JSON.stringify(p); }, neu = d.projects.filter(p => !same(p)), n = neu.length;
    if (!n) return toast('Alle Projekte aus der Sicherung sind schon da.');
    return dialog('Sicherung einlesen?', `<p>${n === 1 ? 'Ein Projekt wird' : `${n} Projekte werden`} übernommen. Was du auf dem Handy schon hast, bleibt unverändert.</p>`, () => { for (const p of neu) has(p) ? copy(p) : put(p); home(); takePics(neu, files, n === 1 ? 'Ein Projekt übernommen' : `${n} Projekte übernommen`); }, 'Einlesen');
  }
  const p = d.projects[0], done = go => { go(p); home(); takePics([p], files, `„${p.name}“ importiert`); };
  if (!has(p)) return ask ? dialog('Projekt importieren?', `<p>„${esc(p.name)}“ wird zu deinen Projekten hinzugefügt.</p>`, () => done(put), 'Importieren') : done(put);
  const own = app.projects.has(p.id), f = dialog('Projekt ist schon vorhanden', `<p>„${esc(p.name)}“ gibt es bereits auf diesem Gerät.</p>${own ? '<button type="button" class="btn wide" data-n>Als Kopie importieren</button>' : ''}`, () => done(own ? put : copy), own ? 'Ersetzen' : 'Als Kopie importieren', own);
  if (own) $('[data-n]', f).onclick = () => done(copy);
}
// ---------- Export, auf Wunsch mit Passwort ----------
const pwField = (n, l) => secret(n, l, 'autocomplete="off"');
const secretFields = () => `<label class="tg"><span>Datei mit Passwort verschlüsseln</span><input type="checkbox" name="geheim"></label><div class="pws" hidden>${pwField('p1', `Passwort, mindestens ${MINPW} Zeichen`)}${pwField('p2', 'Passwort wiederholen')}<p class="hint">Merke dir das Passwort gut. Ohne lässt sich die Datei nicht mehr öffnen.</p></div>`;
const wireSecret = f => (f.elements.geheim.onchange = e => { $('.pws', f).hidden = !e.target.checked; if (e.target.checked) f.elements.p1.focus(); });
/** Projekte mit ihren Fotos als eine Datei, auf Wunsch verschlüsselt. false, wenn die Eingabe noch nicht passt. */
async function packed(f, list, inner, json, name, mode) {
  if (!pwOk(f)) return false; const er = $('.err', f), { geheim, p1 } = f.elements, pw = geheim.checked && p1.value; er.textContent = 'Fotos werden gepackt …'; const parts = zip(photoFiles(list, inner, json));
  await Br.shareParts(name + (pw ? '.raumader' : '.zip'), pw ? 'application/octet-stream' : 'application/zip', pw ? lockParts(parts, pw) : parts, mode); er.textContent = ''; return true;
}
/** Inhalt der Datei, bei gewünschtem Passwort verschlüsselt; null, wenn die Eingabe noch nicht passt. */
async function sealed(f, text) {
  if (!pwOk(f)) return null; const er = $('.err', f), { geheim, p1 } = f.elements; if (!geheim.checked) return text;
  er.textContent = 'Wird verschlüsselt …'; const t = await lock(text, p1.value); er.textContent = ''; return t;
}
function pwOk(f) {
  const er = $('.err', f), { geheim, p1, p2 } = f.elements; er.textContent = ''; if (!geheim.checked) return true;
  if (p1.value.length < MINPW) return (er.textContent = `Das Passwort braucht mindestens ${MINPW} Zeichen.`), false; if (p1.value !== p2.value) return (er.textContent = 'Die beiden Passwörter sind verschieden.'), false; return true;
}
function backupDialog() {
  const list = online.loggedIn() ? online.locals() : [...app.projects.values()]; if (!list.length) return toast('Auf diesem Handy liegen noch keine eigenen Projekte.');
  const f = dialog('Alle Projekte sichern', `<p>${list.length === 1 ? 'Ein Projekt kommt' : `${list.length} Projekte kommen`} ${photoBytes({ floors: list.flatMap(p => p.floors) }) ? 'mit allen Fotos ' : ''}in eine Datei. Auf einem neuen Handy liest du sie über das Plus und „Importieren“ wieder ein.${online.loggedIn() ? ' Online-Projekte sind nicht dabei, die liegen auf dem Server.' : ''}</p>${secretFields()}`, g => { save(g, 'save'); return $('.err', g).textContent || 'Einen Moment …'; }, 'Speichern');
  const save = async g => { try { await write(g); } catch (e) { const er = $('.err', g); er.isConnected ? (er.textContent = e.message) : toast(e.message); } }, write = async g => { const d = new Date(), n = `Raumader-Sicherung-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; if (photoBytes({ floors: list.flatMap(p => p.floors) })) { if (await packed(g, list, 'sicherung.json', M.backup(list), n, 'save')) closeDialog(); return; } const t = await sealed(g, M.backup(list)); if (t == null) return; closeDialog(); await Br.shareFile(n + '.json', 'application/json', t, 'save'); };
  wireSecret(f);
}
function exportDialog(p) {
  const fl = app.project === p ? app.floor : p.floors.find(f => f.rooms.length) || p.floors[0];
  const np = M.allPhotos(p).length, it = (k, i, t, s) => `<div class="ex"><span>${ic(i)}</span><div><b>${t}</b><small>${s}</small></div><button type="button" class="ib" data-e="${k}" data-w="save" aria-label="${t} speichern">${ic('save')}</button><button type="button" class="ib" data-e="${k}" data-w="share" aria-label="${t} teilen">${ic('share')}</button></div>`;
  const f = dialog('Exportieren', it('json', 'file', 'Projektdatei', 'Zum Sichern, Weitergeben und Importieren') + (np ? `<label class="tg"><span>Fotos der Wände mitnehmen (${np}${photoBytes(p) ? `, ${fmt(Math.max(.1, photoBytes(p) / 1e6), 1)} MB` : ''})</span><input type="checkbox" name="fotos" checked></label>` : '') + secretFields() + it('png', 'image', 'Plan als Bild', 'PNG, ' + esc(fl.name)) + it('csv', 'list', 'Materialliste', 'CSV für Excel') + `<button type="button" class="btn wide" data-e="mat">${ic('list')}Materialliste ansehen</button><button type="button" class="btn wide" data-e="pdf">${ic('print')}PDF mit Plan, Legende und Raumliste</button><button type="button" class="btn pri wide" data-e="plan">${ic('ruler')}Übersichtspläne drucken</button>`);
  wireSecret(f);
  f.onclick = async e => { const b = e.target.closest('[data-e]'); if (!b) return; const n = fileName(p.name), w = b.dataset.w;
    if (b.dataset.e !== 'json' && !fl.rooms.length) return toast('Lege zuerst einen Raum an.');
    try {
      if (b.dataset.e === 'json') { let q = online.has(p.id) ? { ...p, id: M.uid() } : p;
        if (f.elements.fotos?.checked) { if (!pwOk(f)) return; const rec = app.cloud.recs.get(p.id); if (rec) { $('.err', f).textContent = 'Fotos werden geladen …'; await app.cloud.fetchPhotos(rec).catch(x => toast(`Nicht alle Fotos sind dabei: ${x.message}`)); } return void (await packed(f, [q], 'projekt.json', JSON.stringify(q), n, w)); }
        if (np) q = { ...q, floors: q.floors.map(x => ({ ...x, photos: [] })) }; const t = await sealed(f, JSON.stringify(q)); if (t != null) await Br.shareFile(n + '.raumader.json', 'application/json', t, w); }
      if (b.dataset.e === 'png') await Br.shareFile(`${n}_${fileName(fl.name)}.png`, 'image/png', await planPng(app.project === p ? app.vis : B.viewOf(p, fl, 'alles'), E.riserNames(p)), w);
      if (b.dataset.e === 'csv') await Br.shareFile(n + '_Material.csv', 'text/csv', csv(p), w);
      if (b.dataset.e === 'mat') matDialog(p);
      if (b.dataset.e === 'plan') return planDialog(p);
      if (b.dataset.e === 'pdf') Br.printHtml(p.name, report(p));
    } catch (x) { $('.err', f).textContent = ''; toast('Export fehlgeschlagen: ' + x.message); }
  };
}

/** Übersichtspläne: Draufsicht und jede Wand einzeln. Der Druckdialog von Android kann auch als PDF speichern. */
function planDialog(p, room) {
  const fs = p.floors.filter(f => f.rooms.length), cur = app.project === p && app.floor.rooms.length ? app.floor : fs[0], sel = room ?? (app.project === p && app.sel?.kind === 'rooms' ? app.sel.id : '');
  const pick = (n, l, opts, v) => `<label class="f"><span>${l}</span><span class="in"><select name="${n}">${opts.map(([k, t]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></span></label>`, tick = (n, l, on) => `<label class="tg"><span>${l}</span><input type="checkbox" name="${n}"${on ? ' checked' : ''}></label>`;
  const where = fs.flatMap(f => [[f.id, fs.length > 1 ? `${f.name}, alle Räume` : 'Alle Räume'], ...f.rooms.map(r => [`${f.id}:${r.id}`, fs.length > 1 ? `${f.name}, ${r.name || 'Raum'}` : r.name || 'Raum'])]); if (fs.length > 1) where.unshift(['', 'Ganzes Projekt']);
  const f = dialog('Übersichtspläne drucken', tick('plan', 'Draufsicht', true) + tick('walls', 'Einzelne Wände', true) + pick('where', 'Räume', where, sel ? `${cur.id}:${sel}` : cur.id) + pick('trade', 'Inhalt', Object.entries(TRADES).map(([k, t]) => [k, t.name]), 'alles') + (B.isUmbau(p) ? pick('stand', 'Stand', [['alles', 'Bestand und Umbau, farbig'], ['alt', 'Nur Bestand'], ['neu', 'Nach dem Umbau']], app.project === p ? app.stand : 'alles') : '') + tick('lines', 'Leitungen einzeichnen', true)
    + `<div data-w>${pick('per', 'Wände je Seite', [['2', 'Zwei, Hochformat'], ['1', 'Eine, groß im Querformat']], '2')}${tick('skip', 'Wände ohne Anschlüsse weglassen', false)}</div>` + pick('paper', 'Papier', [['A4', 'A4'], ['A3', 'A3']], 'A4') + '<p class="hint" data-n></p>', g => {
    const o = opts(g); if (!o.plan && !o.walls) return 'Bitte Draufsicht oder Wände auswählen.'; if (!o.plan && !count(o)) return 'Hier gibt es keine Wand mit Anschlüssen.'; Br.printHtml(`${p.name} Übersichtspläne`, printPlans(p, o));
  }, 'Drucken oder als PDF');
  const opts = g => { const e = g.elements, [floor, room] = e.where.value.split(':'); return { plan: e.plan.checked, walls: e.walls.checked, floor, room, trade: e.trade.value, stand: e.stand?.value, lines: e.lines.checked, per: +e.per.value, skip: e.skip.checked, paper: e.paper.value }; };
  const count = o => (o.walls ? fs.filter(f => !o.floor || f.id === o.floor).reduce((s, f) => s + wallsOf(B.viewOf(p, f, o.stand ?? 'alles'), o.room ? f.rooms.filter(r => r.id === o.room) : f.rooms, o).length, 0) : 0);
  const draw = () => { const o = opts(f), n = count(o); $('[data-w]', f).hidden = !o.walls; $('[data-n]', f).textContent = o.walls ? `${n} ${n === 1 ? 'Wand' : 'Wände'}${o.plan ? ' und die Draufsicht' : ''}. Jede Wand hat einen Buchstaben, den du in der Draufsicht wiederfindest.` : ''; };
  f.onchange = draw; draw();
}

// ---------- Editor ----------
function open(p, rec = null) {
  fotos.close(); Object.assign(app, { project: p, rec, log: [], fi: 0, sel: null, tool: null, undo: [], redo: [], layers: {}, view: '2d', stand: 'alles', look: false, tray: null });
  root.className = 'ed'; root.onclick = null;
  root.innerHTML = `<header class="bar"><button class="ib" data-b="home" aria-label="Zurück zu den Projekten">${ic('back')}</button><button class="ttl" data-b="floors"><b></b><small></small></button><button class="ib" data-b="undo" aria-label="Rückgängig">${ic('undo')}</button><button class="ib" data-b="redo" aria-label="Wiederholen">${ic('redo')}</button><button class="ib" data-b="cloud" hidden></button><button class="ib lb" data-b="ansicht">${ic('eye')}Ansicht</button><button class="ib lb" data-b="menue">${ic('menu')}Menü</button></header>
  <div class="stage"><div id="s2"></div><div id="s3" hidden><div id="joy" aria-hidden="true"><i></i></div><div id="where"></div></div>
  <div class="seg vw"><button data-v="2d">Plan</button><button data-v="3d">3D</button></div><div class="seg st" role="group" aria-label="Jetzt oder Planung" hidden><button data-st="alt">Jetzt</button><button data-st="alles">Planung</button></div><div class="lvls" role="group" aria-label="Was in 3D zu sehen ist"></div><div class="under"><button class="lgd" data-b="umbau" aria-label="Was die Farben bedeuten">${['neu', 'weg', 'alt'].map(k => `<span><i style="background:${BAU[k].color}"></i>${{ neu: 'neu', weg: 'kommt weg', alt: 'bleibt' }[k]}</span>`).join('')}</button><button class="rochip" data-b="look"></button></div><div class="ur"><button class="ib" data-b="undo" aria-label="Rückgängig">${ic('undo')}</button><button class="ib" data-b="redo" aria-label="Wiederholen">${ic('redo')}</button></div><button class="fab" data-b="fit" aria-label="Alles zeigen">${ic('fit')}</button></div>
  <div id="hint"></div><div id="sheet"></div><nav id="dock">${DOCK.map(d => `<button data-d="${d.id}">${ic(d.icon)}<span>${d.name}</span></button>`).join('')}</nav><nav id="dock3" aria-label="3D">${[['model', 'cube', 'Ansehen'], ['walk', 'steps', 'Begehen'], ['lines', 'route', 'Leitungen'], ['night', 'moon', 'Nacht']].map(([k, i, n]) => `<button data-3="${k}">${ic(i)}<span>${n}</span></button>`).join('')}</nav><div id="toast" role="status"></div>`;
  app.plan = new Plan($('#s2'), app); app.v3 = new View3D($('#s3'), app);
  root.onclick = click; joystick(); bar(); drawSheet(); app.plan.fit(true);
  new ResizeObserver(() => app.plan?.resized()).observe($('#s2'));
}
function bar() {
  $('.ttl b').textContent = app.project.name; $('.ttl small').innerHTML = esc(app.floor.name) + ic('down');
  document.querySelectorAll('[data-b=undo]').forEach(b => (b.disabled = app.look || !app.undo.length)); document.querySelectorAll('[data-b=redo]').forEach(b => (b.disabled = app.look || !app.redo.length));
  document.querySelectorAll('[data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === app.view));
  const um = B.isUmbau(app.project); $('.st').hidden = !um && (app.look || !app.mayMeta('umbau') || !app.project.floors.some(f => f.rooms.length)); document.querySelectorAll('[data-st]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.st === 'alt') === (!um || app.stand === 'alt')));
  $('.lgd').hidden = !um || app.stand !== 'alles' || app.view === '3d'; for (const k of ['ansicht', 'menue']) $(`[data-b=${k}]`).setAttribute('aria-pressed', app.tray === '@' + k);
  document.querySelectorAll('[data-d]').forEach(b => b.classList.toggle('on', b.dataset.d === app.tray));
  const v = app.v3; for (const [k, on] of [['model', v.mode !== 'walk'], ['walk', v.mode === 'walk'], ['night', v.night], ['lines', v.showLines]]) $(`[data-3=${k}]`).setAttribute('aria-pressed', on); levels();
  $('#joy').hidden = $('#where').hidden = v.mode !== 'walk'; root.classList.toggle('v3', app.view === '3d'); root.classList.toggle('walk', app.view === '3d' && v.mode === 'walk');
  const l = $('.rochip'); l.disabled = !app.look; l.innerHTML = app.look ? `Nur ansehen${ic('x')}` : 'Nur ansehen'; l.setAttribute('aria-label', app.look ? 'Nur ansehen beenden' : 'Nur ansehen'); root.classList.toggle('look', app.look);
  hint(); rights();
}
/** Auswahl in 3D: beim Ansehen das ganze Haus oder ein Stockwerk, beim Begehen das Stockwerk oder der Garten. */
function levels() {
  const e = $('.lvls'), v = app.v3, p = app.project, walk = v.mode === 'walk', out = walk && v.me?.on?.out, fs = p.floors.map((f, i) => [f, i]).filter(([f]) => f.rooms.length).reverse(), L = [...(walk ? [] : [['haus', 'Ganzes Haus', v.mode === 'haus']]), ...fs.map(([f, i]) => [i, f.name, v.mode !== 'haus' && !out && i === app.fi]), ...(walk && app.layers.garten !== false && Ga.gartenEtage(p) >= 0 ? [['garten', 'Garten', !!out]] : [])];
  e.hidden = app.view !== '3d' || L.length < 2; const h = L.map(([k, n, on]) => `<button data-lv="${k}" aria-pressed="${on}">${esc(n)}</button>`).join(''); if (e.innerHTML !== h) e.innerHTML = h;
}
function toLevel(k) {
  const v = app.v3; app.sel = null; if (k === 'garten') { if (!v.goGarten()) toast('Draußen ist vor keiner Tür genug Platz.'); } else if (k === 'haus') v.setMode('haus');
  else { if (v.mode === 'haus') { v.mode = 'model'; v.showLines = true; } if (v.mode === 'walk' && v.me?.on?.out) v.me = null; setFloor(+k); } drawSheet(); bar();
}
// Was dieser Nutzer nicht bearbeiten darf, wird gar nicht erst angeboten
const mayTab = t => (t.cmd ? false : t.walls ? app.mayNew('room') || app.mayNew('opening', 'wand') : t.room ? app.mayNew('room') : t.open ? app.mayNew('opening') : !!t.dev?.some(i => app.mayNew('device', i)) || !!t.line?.some(i => app.mayNew('line', i)));
const mayDock = k => DOCK.find(d => d.id === k).tabs.some(mayTab), seeTab = t => (t.cmd ? app.sees('strom') : t.walls ? app.floor.rooms.length > 0 && mayTab(t) : mayTab(t));
function rights() {
  if (!app.project) return; let n = 0; document.querySelectorAll('#dock [data-d]').forEach(b => { b.hidden = (app.look || !!app.rec) && !mayDock(b.dataset.d); n += !b.hidden; });
  root.classList.toggle('ro', !n); if (app.tray && app.tray[0] !== '@' && !mayDock(app.tray)) { app.tray = null; drawSheet(); }
}
function hint() {
  const t = app.tool, h = $('#hint'); if (app.view === '3d' || !t) { h.className = ''; h.innerHTML = !app.floor.rooms.length && app.view === '2d' ? '' : ''; return; }
  const txt = t.mode === 'device' ? `<b>${t.stair ? T.ARTEN[t.stair].name : DEV[t.type].name}</b> ${DEV[t.type].mount === 'wall' ? 'an eine Wand tippen' : DEV[t.type].aussen ? 'in den Garten tippen' : 'in den Raum tippen'}` : t.mode === 'weg' ? '<b>Wand entfernen</b> auf die Wand tippen' : t.mode === 'split' ? '<b>Neue Wand</b> antippen, wo sie an der alten Wand beginnt' : t.mode === 'opening' ? `<b>${OPEN[t.type].name}</b> auf eine Wand tippen` : t.mode === 'line' ? `<b>${LINES[t.type].name}</b> ${t.pts.length ? (app.project.floors.length > 1 ? 'nächster Punkt' : 'nächsten Punkt antippen') : 'Startpunkt oder Bauteil antippen'}` : `<b>Raum zeichnen</b> ${t.pts.length < 3 ? 'Ecke für Ecke antippen' : 'zum Schließen auf die erste Ecke tippen'}`;
  const hz = t.mode === 'device' && M.hzOf(t.type) ? hzChips(t.hz === 'eigen' ? null : t.hz ?? M.hzOf(t.type), t.z) : '';
  h.className = 'on'; h.innerHTML = `${hz}<span>${txt}</span>${t.pts?.length ? `<button class="ib" data-b="back1" aria-label="Letzten Punkt entfernen">${ic('undo')}</button>` : ''}${floors.button(t)}<button class="btn pri" data-b="done">Fertig</button>`;
}
function hzChips(on, own) { const std = M.stdOf(app.project); return `<div class="hz" role="group" aria-label="Höhe">${Object.entries({ dose: 'Steckdose', schalter: 'Schalter', arbeit: 'Arbeitsfläche' }).map(([k, n]) => `<button type="button" data-hz="${k}" aria-pressed="${on === k}"><b>${r1(std[k])} cm</b>${n}</button>`).join('')}<button type="button" data-hz="eigen" aria-pressed="${!on}"><b>${!on && own != null ? r1(own) + ' cm' : '… cm'}</b>Eigenes Maß</button></div>`; }
function ownHeight(v, cb) { dialog('Eigene Höhe', field('v', 'Mitte der Dose über dem fertigen Fußboden', v ?? '', 'cm'), g => { const z = parseNum(g.elements.v.value); if (z == null || z < 0 || z > 400) return 'Bitte eine Höhe zwischen 0 und 400 cm eingeben.'; closeDialog(); cb(z); }, 'Übernehmen').elements.v.select(); }
function layDialog() {
  const f = app.floor, far = floors.feed(), G = far == null ? null : app.project.floors[far]; if (!sourceOf(f) && !G) return toast('Setze zuerst einen Sicherungskasten, unter „Elektro“, „Verteiler“.');
  const ds = f.devices.filter(d => wantsPower(d) && M.byId(f.rooms, d.room)), on = powered(f), rooms = f.rooms.filter(r => ds.some(d => d.room === r.id)); if (!rooms.length) return toast(f.devices.some(needsPower) ? 'Hier gibt es nichts Neues anzuschließen. Bestand bleibt, wie er ist.' : 'Hier gibt es noch keine Steckdosen, Schalter oder Lampen.');
  if (app.stand === 'alt') app.setStand('neu');
  dialog('Stromleitungen verlegen', `<p>Jeder Raum bekommt eine eigene Zuleitung vom Sicherungskasten. Im Raum geht es an den Wänden entlang und gerade über die Decke zu den Lampen.</p>${G ? `<p>Der Sicherungskasten sitzt auf „${esc(G.name)}“. Die Zuleitungen gehen von dort gemeinsam durch die Decke. Soll „${esc(f.name)}“ einen eigenen bekommen, setze ihn vorher.</p>` : ''}<label class="f"><span>Raum</span><span class="in"><select name="room"><option value="">Alle Räume</option>${rooms.map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select></span></label>${f.lines.some(isPower) ? '<label class="tg"><span>Vorhandene Stromleitungen ersetzen</span><input type="checkbox" name="fresh"></label>' : ''}${B.isUmbau(app.project) ? '<p class="hint">Angeschlossen wird nur Neues. Alte Steckdosen und Schalter lässt die App aus.</p>' : ''}<p class="hint">Eine Planungshilfe. Die Ausführung legt deine Elektrofachkraft fest.</p>`, g => {
    const fresh = !!g.elements.fresh?.checked, to = rooms.filter(r => !g.elements.room.value || r.id === g.elements.room.value);
    if (!fresh && !ds.some(d => to.some(r => r.id === d.room) && !on.has(d.id))) return 'Hier ist schon alles angeschlossen. Zum Neuverlegen schalte „ersetzen“ ein.';
    closeDialog(); app.tray = null; const may = l => app.may({ kind: 'lines', id: l.id }), r = edit(f => (G ? E.layAcross(app.project, app.fi, far, to, { fresh, may, mayOther: l => app.mayNew('line', l.type) }) : layPower(f, to, { fresh, may }))); if (r.error) { travel('undo', 'redo'); app.redo.pop(); bar(); return toast(r.error); }
    toast(r.lost.length ? `Kein Weg vom Sicherungskasten zu: ${r.lost.map(x => x.name).join(', ')}. Diese Räume berühren keinen anderen.` : `${r.lines} ${r.lines === 1 ? 'Leitung' : 'Leitungen'} verlegt.`);
  }, 'Verlegen');
}
function setTool(t) { app.tool = t; app.sel = null; app.tray = null; drawSheet(); bar(); app.plan.render(); }
function finishTool() {
  const t = app.tool; app.tool = null;
  if (t?.mode === 'line' && t.pts.length > 1) { const l = { id: M.uid(), type: t.type, note: '', pts: t.pts }; edit(f => { f.lines.push(l); E.joinCable(app.project, f, l, t.kabel); }); app.select({ kind: 'lines', id: l.id }); }
  else if (t?.mode === 'room' && t.pts.length > 2) closeRoom(t.pts);
  bar(); app.plan.render();
}
function closeRoom(pts) {
  if (selfIntersects(pts)) { toast('Die Wände überkreuzen sich. Bitte den letzten Punkt zurücknehmen.'); app.tool = { mode: 'room', pts }; return; }
  app.tool = null;
  roomMeta('Raum anlegen', (name, h) => { const r = edit(f => M.addRoom(f, { name, height: h, pts })); app.select({ kind: 'rooms', id: r.id }); });
}
const nameField = (v = '') => `${field('name', 'Name', v, '', 'list="rn" placeholder="z. B. Wohnzimmer"')}<datalist id="rn">${ROOMS.map(r => `<option>${r}`).join('')}</datalist><div class="chips">${ROOMS.slice(0, 8).map(r => `<button type="button" data-n="${r}">${r}</button>`).join('')}</div>`;
const wireNames = f => $('.chips', f).addEventListener('click', e => { const n = e.target.dataset.n; if (n) f.elements.name.value = n; });
const lastH = () => app.floor.rooms.at(-1)?.height ?? 250;
const okH = v => v != null && v >= 100 && v <= 1000;
function roomMeta(title, cb) { const f = dialog(title, nameField() + field('h', 'Raumhöhe', m2(lastH()), 'm'), g => { const h = parseMeters(g.elements.h.value); if (!okH(h)) return 'Die Raumhöhe muss zwischen 1 und 10 m liegen.'; closeDialog(); cb(g.elements.name.value.trim() || 'Raum', h); }, 'Anlegen'); wireNames(f); }
function roomDialog() {
  const f = dialog('Raum nach Maß', nameField() + `<div class="seg wide" role="group"><button type="button" data-s="r" aria-pressed="true">Rechteck</button><button type="button" data-s="l" aria-pressed="false">L-Form</button><button type="button" data-s="w" aria-pressed="false">Wand für Wand</button></div><div class="dims"></div>${field('h', 'Raumhöhe', m2(lastH()), 'm')}`, g => {
    const v = n => parseMeters(g.elements[n]?.value ?? ''), h = v('h'); if (!okH(h)) return 'Die Raumhöhe muss zwischen 1 und 10 m liegen.';
    let pts; const o = M.freeSpot(app.floor);
    if (mode === 'w') {
      const w = [...g.querySelectorAll('.wl')].map(x => ({ len: parseMeters($('input', x).value), t: +$('select', x).value })); if (w.length < 2 || w.some(x => !x.len)) return 'Bitte jede Wandlänge eintragen.';
      let p = { ...o }, a = 0; pts = [{ ...p }]; for (const x of w) { p = { x: p.x + Math.cos(a) * x.len, y: p.y + Math.sin(a) * x.len }; pts.push(p); a += (x.t * Math.PI) / 180; }
      if (dist(pts.at(-1), pts[0]) < 12) pts.pop(); if (pts.length < 3) return 'Ein Raum braucht mindestens drei Wände.'; if (selfIntersects(pts)) return 'Mit diesen Maßen überkreuzen sich Wände. Bitte Längen und Richtungen prüfen.';
    } else {
      const l = v('l'), b = v('b'); if (!l || !b || l < 30 || b < 30) return 'Bitte Länge und Breite in Metern eintragen, z. B. 4,25.'; if (l > 10000 || b > 10000) return 'Das Maß ist zu groß.';
      if (mode === 'l') { const cl = v('cl'), cb = v('cb'); if (!cl || !cb || cl >= l || cb >= b) return 'Die Aussparung muss kleiner als der Raum sein.'; pts = M.lshape(o.x, o.y, l, b, cl, cb); } else pts = M.rect(o.x, o.y, l, b);
    }
    const r = edit(fl => M.addRoom(fl, { name: g.elements.name.value.trim() || 'Raum ' + (fl.rooms.length + 1), height: h, pts })); app.select({ kind: 'rooms', id: r.id }); app.plan.fit(); toast('Raum angelegt. Zum Verschieben ziehen, er rastet an Nachbarwänden ein.');
  }, 'Anlegen');
  let mode = 'r'; const D = $('.dims', f);
  const wl = (n) => `<div class="wl"><b>${n}</b><span class="in"><input inputmode="decimal" placeholder="Länge" aria-label="Länge Wand ${n}"><b>m</b></span><select aria-label="Danach"><option value="90">dann rechts ↴</option><option value="-90">dann links ↰</option><option value="45">45° rechts</option><option value="-45">45° links</option></select></div>`;
  const draw = () => { D.innerHTML = mode === 'w' ? `<p class="hint">Beginne oben links und gehe im Uhrzeigersinn. Die letzte Wand schließt die App selbst.</p>${wl(1)}${wl(2)}${wl(3)}<button type="button" class="btn ghost" data-add>${ic('plus')}Weitere Wand</button>` : `<div class="two">${field('l', 'Länge', '', 'm', 'placeholder="4,25"')}${field('b', 'Breite', '', 'm', 'placeholder="3,60"')}</div>` + (mode === 'l' ? `<p class="hint">Aussparung unten rechts (später drehbar)</p><div class="two">${field('cl', 'Länge', '', 'm')}${field('cb', 'Breite', '', 'm')}</div>` : ''); };
  draw(); wireNames(f);
  f.addEventListener('click', e => { const s = e.target.closest('[data-s]'); if (s) { mode = s.dataset.s; f.querySelectorAll('[data-s]').forEach(b => b.setAttribute('aria-pressed', b === s)); draw(); } const a = e.target.closest('[data-add]'); if (a) a.insertAdjacentHTML('beforebegin', wl(f.querySelectorAll('.wl').length + 1)); });
}
function startScan() {
  if (!Br.scan(M.stdOf(app.project), js => { try { const s = JSON.parse(js); roomMeta('Gescannten Raum übernehmen', (name, h) => { const r = edit(f => M.importScan(f, { ...s, height: h }, name)); app.select({ kind: 'rooms', id: r.id }); app.plan.fit(); toast('Scan übernommen. Maße kannst du durch Antippen korrigieren.'); }); $('#dlg [name=h]').value = m2(s.height); } catch (e) { toast('Scan konnte nicht übernommen werden: ' + e.message); } })) toast('Der Kamera-Scan funktioniert nur in der Android-App.');
}

app.selected = () => app.sel && M.byId(app.floor[app.sel.kind] || [], app.sel.id);
app.select = s => { app.sel = s; app.tray = null; app.full = false; drawSheet(); bar(); app.plan.render(); wall.draw(); if (app.view === '3d') { app.v3.build(); app.v3.wake(); } };
// In der Küche sitzen Steckdosen meist über der Arbeitsfläche
const stdHz = (type, room) => (/^steckdose/.test(type) && /küche/i.test(room?.name) ? 'arbeit' : M.hzOf(type));
app.tap = (p, hit) => {
  const t = app.tool, f = app.floor, s = app.plan.v.s;
  if (!t) return app.select(hit);
  if (t.mode === 'device' && DEV[t.type].riser) return f.rooms.length ? floors.place(t.type, p) : toast('Lege zuerst einen Raum an.');
  if (t.mode === 'device' && (DEV[t.type].garten || (Ga.darfRaus(t.type) && f.rooms.length && !M.roomAt(f, p) && Ga.draussen(f, p)))) { const C = DEV[t.type];
    if (C.garten && !Ga.istFlaeche({ type: t.type }) && !Ga.draussen(f, p)) return toast('Dieses Teil gehört nach draußen. Bitte neben das Haus tippen.');
    const n = edit(q => Object.assign(Ga.setzen(q, t.type, p), { circuit: app.lastCircuit?.[C.cat] || '' })); navigator.vibrate?.(8);
    if (Ga.griffe(n) || t.type === 'stufen') { app.tool = null; if (t.type === 'stufen' && n.h == null) toast('Setze die Treppe näher an die Terrasse oder die Hauswand, dann passt sie ihre Höhe an.'); app.select({ kind: 'devices', id: n.id }); } return; }
  if (t.mode === 'device') { if (!f.rooms.length) return toast('Lege zuerst einen Raum an.'); const w = DEV[t.type].mount === 'wall' && M.nearestWall(f, p); if (w && w.dd > Math.max(80, 50 / s)) return toast('Bitte näher an eine Wand tippen.'); if (!w && DEV[t.type].mount !== 'wall' && !M.roomAt(f, p)) return toast('Bitte in einen Raum tippen.'); const r = w ? w.room : M.roomAt(f, p), k = { circuit: app.lastCircuit?.[DEV[t.type].cat] || '' }, std = M.stdOf(app.project);
    if (M.hzOf(t.type)) { k.hz = t.hz === 'eigen' ? null : t.hz ?? stdHz(t.type, r); k.z = Math.min(k.hz ? std[k.hz] : t.z, r.height); const q = M.stdPlace(app.calc, r, w.i, w.off, t.type, k.z, std); if (q) { k.off = q.off; toast(`${r1(k.z)} cm hoch, ${q.moved ? 'neben dem Nachbarn' : `${std[q.by === 'ecke' ? 'ecke' : 'tuer']} cm ${{ tuer: 'neben der Tür', fenster: 'neben dem Fenster', ecke: 'von der Ecke' }[q.by]}`}`); } }
    if (t.type === 'treppe') { const n = edit(q => T.place(q, p, t.stair, k)); app.tool = null; navigator.vibrate?.(8); return app.select({ kind: 'devices', id: n.id }); }
    const C = DEV[t.type]; if (w && C.id === 'ap_stecker') { const s = Mb.steckplatz(app.calc, r, w.i, w.off); if (s) Object.assign(k, { off: s.off, z: s.z, circuit: s.circuit }); else toast('Hier ist keine Steckdose in der Nähe. Setze noch eine dazu.'); } else if (w && Mb.rastetAn(C.id)) { const q = { type: C.id }, hs = M.wallHoles(app.calc)[`${r.id}:${w.i}`] ?? []; k.off = Mb.rasten(app.calc, r, w.i, w.off, q, 25, null, hs); const o = Mb.davor(q, k.off, hs)?.o; if (o) toast(`Steht vor einer Öffnung: ${OPEN[o.type].name}. Mach das Möbel schmaler oder zieh es an eine andere Wand.`); }
    const n = edit(q => { const d = M.addDevice(q, t.type, p, k); if (d && !w && C.moebel) { const c = M.byId(q.rooms, d.room); C.dock ? Mb.anlehnen(c, d) : Mb.anWand(c, d, 15); } return d; }); navigator.vibrate?.(8);
    if (n && C.satz) { app.tool = null; app.select({ kind: 'devices', id: n.id }); } }
  else if (t.mode === 'weg' || t.mode === 'split') { const w = f.rooms.length && M.nearestWall(f, p); if (!w || w.dd > Math.max(80, 50 / s)) return toast('Bitte auf eine Wand tippen.'); return t.mode === 'weg' ? dropWall(w) : splitDialog(w); }
  else if (t.mode === 'opening') { const w = M.nearestWall(f, p); if (!w || w.dd > Math.max(80, 50 / s)) return toast('Bitte auf eine Wand tippen.'); edit(q => M.addOpening(q, t.type, p)); navigator.vibrate?.(8); }
  else {
    const last = t.pts.at(-1), room = t.mode === 'room';
    if (room && t.pts.length > 2 && dist(p, t.pts[0]) < 26 / s) return closeRoom(t.pts), bar(), app.plan.render();
    const prev = last && (last.dev ? M.linePts(f, { pts: [last] })[0] : last);
    let q = M.snapPoint(f, p, room ? { prev, grid: 10 } : { prev, devR: 26 / s, wallR: 16 / s });
    if (room && t.pts.length > 1) { if (Math.abs(q.x - t.pts[0].x) < 14 / s) q.x = t.pts[0].x; if (Math.abs(q.y - t.pts[0].y) < 14 / s) q.y = t.pts[0].y; }
    if (last && (q.dev ? q.dev === last.dev : dist(q, last) < 2)) return finishTool();
    t.pts.push(q); hint(); app.plan.render();
  }
};
let base;
app.dragStart = () => { base = JSON.stringify(app.floor); app.was = E.before(app.project); snap(); };
app.dragCancel = () => { if (!base) return; app.project.floors[app.fi] = JSON.parse(base); app.undo.pop(); base = null; app.plan.render(); };
app.dragEnd = () => { base = null; const o = app.selected(); if (app.sel?.kind === 'rooms' && o && (selfIntersects(o.pts) || Math.abs(area(o.pts)) < 2500)) { travel('undo', 'redo'); app.redo.pop(); bar(); return toast('Diese Form ist nicht möglich.'); } if (app.sel?.kind === 'rooms') { fixWinding(o); } E.follow(app.project, app.was, app.floor); refresh(); };
function fixWinding(r) { if (area(r.pts) < 0) { r.pts = clockwise(r.pts); } }
app.dragMove = (d, a, b, thr) => {
  app.project.floors[app.fi] = JSON.parse(base); const f = app.floor, o = app.selected(), k = app.sel.kind;
  if (k === 'rooms' && d.corner != null) {
    const n = o.pts.length, pv = o.pts[(d.corner + n - 1) % n], nx = o.pts[(d.corner + 1) % n], c = o.pts[d.corner]; let q = { x: Math.round(b.x / 5) * 5, y: Math.round(b.y / 5) * 5 };
    for (const w of [pv, nx]) { if (Math.abs(b.x - w.x) < thr) q.x = w.x; if (Math.abs(b.y - w.y) < thr) q.y = w.y; } Object.assign(c, q); M.refit(f, o);
  } else if (k === 'rooms') { M.moveRoom(f, o, b.x - a.x, b.y - a.y); const s = M.snapRoom(f, o, thr); M.moveRoom(f, o, s.x, s.y); }
  else if (k === 'lines') { const pr = o.pts[d.point - 1] || o.pts[d.point + 1]; const q = M.snapPoint(f, b, { prev: pr && !pr.dev ? pr : null, devR: thr * 1.4, wallR: thr }); o.pts[d.point] = q; }
  else if (k === 'openings') { const w = M.nearestWall(f, b); if (w) { const nw = Math.min(o.w, w.e.len); Object.assign(o, { room: w.room.id, edge: w.i, w: nw, off: r1(M.fitOff(w.e.len, Math.round(w.off), nw)) }); } }
  else if (E.isRiser(o)) { const q = M.snapPoint(f, b, { wallR: thr * 1.5, grid: 1 }); Object.assign(o, { x: q.x, y: q.y, room: M.roomAt(f, q)?.id ?? null }); }
  else if (d.gecke != null || d.mitte != null) { const q = { x: Math.round(b.x / 5) * 5, y: Math.round(b.y / 5) * 5 }, E = Ga.ecken(o), fest = E.filter((_, i) => i !== d.gecke), i = d.gecke; // rastet auf Fluchten der anderen Ecken und am Haus ein
    for (const w of o.form || d.mitte != null ? fest : []) { if (Math.abs(b.x - w.x) < thr * .8) q.x = w.x; if (Math.abs(b.y - w.y) < thr * .8) q.y = w.y; } const s = Ga.amRand(f, o, b, thr); Object.assign(q, s ?? {}); if (i != null) Ga.zieheEcke(o, i, q); else Ga.neueEcke(o, d.mitte, q); }
  else if (d.ende != null) Ga.zieheEnde(f, o, d.ende, b, thr);
  else if (DEV[o.type].garten) { Object.assign(o, { x: r1(o.x + b.x - a.x), y: r1(o.y + b.y - a.y), room: null }); Ga.einrasten(f, o, thr); if (o.type === 'stufen') Ga.treppeAnlegen(f, o, Math.max(20, thr * 1.5)); }
  else { const t = DEV[o.type]; if (t.mount === 'wall') { const w = M.nearestWall(f, b); if (w) { const snug = Mb.rastetAn(o.type) && Mb.rasten(app.calc, w.room, w.i, Math.round(w.off), o, Math.min(12, thr), M.byId(app.calc.devices, o.id)), q = M.hzOf(o.type) && M.stdPlace(app.calc, w.room, w.i, w.off, o.type, o.z, M.stdOf(app.project), Math.min(8, thr * .6), o); M.shiftDevice(f, o, () => Object.assign(o, { room: w.room.id, edge: w.i, off: snug ? snug : q && !q.moved && Math.abs(q.off - w.off) < 9 ? q.off : r1(M.fitOff(w.e.len, Math.round(w.off), o.w ?? t.w)) })); } } else { let x = o.x + b.x - a.x, y = o.y + b.y - a.y; const r = M.roomAt(f, { x, y }); if (r) { const c = [(Math.min(...r.pts.map(p => p.x)) + Math.max(...r.pts.map(p => p.x))) / 2, (Math.min(...r.pts.map(p => p.y)) + Math.max(...r.pts.map(p => p.y))) / 2]; if (Math.abs(x - c[0]) < thr * .7) x = c[0]; if (Math.abs(y - c[1]) < thr * .7) y = c[1]; } Object.assign(o, { x: r1(x), y: r1(y), room: r?.id ?? null }); if (t.moebel && !t.under) Mb.anWand(r, o, Math.min(14, thr)); if (o.type === 'treppe') T.snap(f, o, thr); } }
  app.plan.render();
};
app.editEdge = i => { if (!app.may(app.sel)) return; const r = app.selected(), e = edge(r.pts, i); const f = dialog('Wandlänge', field('v', `Wand ${i + 1} von ${r.pts.length}`, m2(e.len), 'm') + '<p class="hint">Die anschließende Wand wird verschoben.</p>', g => { const v = parseMeters(g.elements.v.value); if (!v || v < 20 || v > 10000) return 'Bitte eine Länge in Metern eintragen, z. B. 4,25.'; const old = JSON.stringify(app.project.floors); let bad; edit(fl => { M.setEdgeLength(fl, r, i, v); bad = selfIntersects(r.pts) || area(r.pts) < 2500; }); if (bad) { app.undo.pop(); app.project.floors = JSON.parse(old); refresh(); return 'Mit dieser Länge überkreuzen sich Wände.'; } }, 'Übernehmen'); f.elements.v.select(); };
app.onRoom = (name, floor) => { levels(); const w = $('#where'); if (w) w.textContent = name + (floor && app.project.floors.length > 1 ? `, ${floor}` : ''); };
// Beim Begehen über die Treppe oder beim Antippen im Haus: das Stockwerk wechselt, die Ansicht bleibt
app.onFloor = i => { const had = app.sel; app.fi = i; app.sel = app.tool = null; drawSheet(); bar(); app.plan.fit(true); if (had) { app.v3.build(); app.v3.wake(); } };
function setFloor(i) { app.fi = i; app.sel = app.tool = null; drawSheet(); bar(); app.plan.fit(true); if (app.view === '3d') { app.v3.curRoom = null; app.v3.lit = null; app.v3.build(); app.v3.mode === 'walk' ? app.v3.enterWalk(true) : app.v3.frame(); app.v3.wake(); } }
function setView(v) {
  if (v === app.view) return; if (v === '3d' && !app.floor.rooms.length) return toast('Lege zuerst einen Raum an.');
  if (app.tool) finishTool(); app.view = v; app.tray = null; $('#s2').hidden = v === '3d'; $('#s3').hidden = v !== '3d';
  try { app.v3.show(v === '3d'); } catch (e) { console.error(e); app.view = '2d'; $('#s2').hidden = false; $('#s3').hidden = true; toast('3D wird auf diesem Gerät nicht unterstützt.'); }
  bar(); drawSheet(); app.plan.render();
}

// ---------- Auswahl- und Eigenschaftenblatt ----------
const tile = (k, v, ico, name) => `<button class="tile" data-${k}="${v}">${ico}<span>${name}</span></button>`;
const lineIco = t => `<svg width="44" height="44" viewBox="0 0 44 44"><path d="M4 34V14H26V30H40" fill="none" stroke="${t.color}" stroke-width="${t.r > 1 ? 4 : 2.6}" stroke-dasharray="${t.dash || ''}"/></svg>`;
function openIco(id) { const f = M.newFloor(''), r = M.addRoom(f, { name: '', pts: M.rect(0, 0, 220, 130) }); r.name = ''; M.addOpening(f, id, { x: 110, y: 1 }); return floorSvg(f, { w: 84, h: 46, pad: 26, print: false, bg: 'none' }).replace(/<text[^]*?<\/text>/g, ''); }
let drawn = null;
function drawSheet() {
  const s = $('#sheet'), k = app.tray, top = !k && app.sel && drawn === app.sel.id ? s.scrollTop : 0; let h = ''; drawn = k ? null : app.sel?.id;
  const keep = k && trayAt === k + (app.sub[k] ?? '') ? s.scrollTop : 0; trayAt = k && k + (app.sub[k] ?? '');
  if (k === '@ansicht') h = viewSheet(app, { head, ic, umbau: B.isUmbau(app.project) });
  else if (k === '@menue') h = menuSheet(app, { head, ic, may: menuMay });
  else if (k) h = traySheet(DOCK.find(d => d.id === k));
  else if (app.sel) h = props();
  s.innerHTML = h; s.className = h ? 'on' + (app.sel && !k ? ' pr' : '') : ''; s.scrollTop = k ? keep : top;
  if (h && app.sel && !k) wire(s);
}
/** Felder des Eigenschaftenfelds anschließen, ohne Recht zum Bearbeiten sperren. */
function wire(s) {
  s.querySelectorAll('[data-f]').forEach(i => (i.onchange = () => apply(i))); moebel.wire(s);
  if (!app.may(app.sel)) { s.classList.add('lock'); s.querySelectorAll('input,select,button:not([data-b=close],[data-b=popen],[data-b=pics],[data-b=wall])').forEach(i => (i.disabled = true)); $('.hd small', s)?.insertAdjacentText('beforeend', ' (nur ansehen)'); }
}
let trayAt = null;
/** Erst die Gruppen eines Bereichs, dann die Teile der gewählten Gruppe. Aufgeklappt steht beides nebeneinander. */
function traySheet(c) {
  const tabs = c.tabs.filter(seeTab), two = duo(), only = tabs.length === 1 || (c.id === 'raum' && !app.floor.rooms.length), t = tabs.find(t => t.id === app.sub[c.id] && !t.cmd) ?? (two || only ? tabs.find(t => !t.cmd) : null);
  const start = c.id === 'garten' && !app.floor.devices.some(d => d.type === 'rasen') ? `<div class="big one"><button data-b="garten">${ic('wand')}<b>Garten anlegen</b><small>Rasen, Sockel und Terrasse in einem Schritt</small></button></div>` : '';
  const groups = `<div class="grp" role="group" aria-label="${c.name}">${tabs.map(x => `<button ${x.cmd ? `data-b="${x.cmd}"` : `data-sub="${x.id}"`}${two && !x.cmd ? ` aria-pressed="${x === t}"` : ''}>${ic(x.icon)}<span>${x.name}</span></button>`).join('')}</div>`;
  if (only && t) return head(t.name) + parts(t); if (two && t) return head(c.name) + start + `<div class="duo">${groups}<div>${parts(t)}</div></div>`;
  return t ? head(t.name, c.name, '', `<button class="ib bk" data-b="groups" aria-label="Zurück zu ${c.name}">${ic('back')}</button>`) + parts(t) : head(c.name) + start + groups;
}
/** Die Teile einer Gruppe. Lange Listen zeigen zuerst das Häufige. */
function parts(t) {
  const big = l => `<div class="big">${l.filter(Boolean).map(([a, i, n, s]) => `<button ${a}>${ic(i)}<b>${n}</b><small>${s}</small></button>`).join('')}</div>`;
  if (t.room) return big([['data-r="mass"', 'ruler', 'Nach Maß', 'Länge und Breite eintippen'], ['data-r="scan"', 'scan', 'Mit Kamera scannen', 'Ecken im Raum anvisieren'], ['data-r="frei"', 'pen', 'Frei zeichnen', 'Ecken im Plan antippen']]);
  if (t.walls) return big([app.mayNew('room') && ['data-r="split"', 'split', 'Neue Wand einziehen', 'Teilt einen Raum in zwei'], app.mayNew('opening', 'wand') && ['data-r="weg"', 'bricks', 'Wand entfernen', 'Beim Umbau zwei Räume verbinden']]);
  const l = t.stairs ? Object.entries(T.ARTEN).map(([i, a]) => `<button class="tile" data-tr="new-${i}">${T.stairIcon(i, CATS.geraet.color)}<span>${a.name}</span></button>`) : t.open ? t.open.map(i => tile('o', i, openIco(i), OPEN[i].name))
    : [...(t.line ?? []).filter(i => app.mayNew('line', i)).map(i => tile('l', i, lineIco(LINES[i]), LINES[i].name)), ...(t.dev ?? []).filter(i => app.mayNew('device', i)).map(i => tile('t', i, symbolSvg(i, CATS[DEV[i].cat].color, 44), DEV[i].name))];
  if (t.id === 'gstrom') l.push(...l.splice(0, (t.line ?? []).filter(i => app.mayNew('line', i)).length)); // im Garten stehen die Geräte vor den Erdkabeln
  const n = app.more === t.id ? l.length : short(l.length, duo());
  return (t.lay && app.mayNew('line', 'nym325') ? big([['data-b="lay"', 'wand', 'Verlegen lassen', 'Die App führt Leitungen zu allen Anschlüssen']]) : '') + `<div class="tiles t3">${l.slice(0, n).join('')}</div>${n < l.length ? `<button class="mehr" data-b="more" data-g="${t.id}">${ic('down')}${l.length - n} weitere anzeigen</button>` : ''}`;
}
/** Was im Menü steht, hängt von Rechten und Projekt ab. */
const menuMay = k => { const rooms = app.floor.rooms.length > 0, um = B.isUmbau(app.project); return { lay: rooms && app.mayNew('line', 'nym325'), wall: rooms, pics: rooms, std: app.mayMeta('std'), umbau: um && !app.look, norm: rooms && mayDock('strom'), proto: app.sees('strom') && panel.all().length > 0, mat: rooms, drucken: rooms, export: true }[k]; };
const head = (t, sub = '', act = '', back = '') => `<div class="hd">${back}<div><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</div>${act}<button class="ib" data-b="close" aria-label="Schließen">${ic('x')}</button></div>`;
const num = (k, l, v, u = 'cm') => `<label class="f"><span>${l}</span><span class="in"><input data-f="${k}" inputmode="decimal" value="${u === 'm' ? m2(v) : String(r1(v)).replace('.', ',')}"><b>${u}</b></span></label>`;
const txt = (k, l, v, ph = '') => `<label class="f"><span>${l}</span><span class="in"><input data-f="${k}" value="${esc(v)}" placeholder="${ph}"></span></label>`;
/** Knopf zu den Fotos: beim Raum immer, an einer einzelnen Wand nur, wenn es dort welche gibt. */
const picBtn = (room, i) => { const n = M.wallPhotos(app.floor, room, i).length; return i != null && !n ? '' : `<button class="btn wide vopen" data-b="pics" data-w="${i ?? ''}">${ic('camera')}${i == null ? 'Fotos der offenen Wände' : 'Fotos dieser Wand'}${n ? ` (${n})` : ''}</button>`; };
function props() {
  const f = app.floor, o = app.selected(); if (!o) return ''; if (app.glow) return lookSheet(o); const k = app.sel.kind, room = M.byId(f.rooms, o.room);
  const walls = t => (wall.on() ? '' : `<button class="btn wide" data-b="wall">${ic('wall')}${t}</button>`);
  const del = `<button class="ib red" data-p="del" aria-label="Löschen">${ic('trash')}</button>`, dup = `<button class="ib" data-p="dup" aria-label="Duplizieren">${ic('copy')}</button>`, rot = `<button class="ib" data-p="rot" aria-label="Um 90 Grad drehen">${ic('rotate')}</button>`;
  if (k === 'rooms') return head(esc(o.name), `${fmt(area(o.pts) / 1e4, 1)} m²${app.may(app.sel) ? '. Orange Maße antippen zum Ändern.' : ''}`, rot + dup + del) + walls('Wände mit Maßen ansehen') + picBtn(o.id) + (B.isUmbau(app.project) && oldIn(o).length ? `<button class="btn wide" data-b="strip">${ic('hammer')}Altes in diesem Raum entfernen</button>` : '') + `<div class="grid">${txt('name', 'Name', o.name)}${num('height', 'Raumhöhe', o.height, 'm')}<label class="f"><span>Boden</span><span class="in"><select data-f="floor">${Object.entries(FLOORS).map(([i, n]) => `<option value="${i}"${i === o.floor ? ' selected' : ''}>${n}`).join('')}</select></span></label><div class="f"><span>Wandfarbe</span><div class="sw">${WALLS.map(c => `<button data-c="${c}" style="background:${c}" aria-label="Farbe ${c}" aria-pressed="${c === o.color}"></button>`).join('')}</div></div></div>`;
  if (k === 'openings' && B.isWand(o)) { const len = edge(room.pts, o.edge).len; return head(o.bau ? 'Wand kommt weg' : 'Neue Wand', esc(room.name), del) + `<p class="hint">${o.bau ? 'Ob die Wand tragend ist, muss vor dem Abriss eine Fachperson klären.' : 'Löschen entfernt nur die Kennzeichnung, die Räume bleiben geteilt.'}</p><div class="grid">${num('w', 'Breite', o.w)}${num('left', 'Von linker Ecke', o.off - o.w / 2)}${num('right', 'Von rechter Ecke', len - o.off - o.w / 2)}</div>`; }
  if (k === 'openings') { const t = OPEN[o.type], len = edge(room.pts, o.edge).len; return head(t.name, esc(room.name), ((t.kind === 'door' && o.type !== 'durchgang') || o.type === 'balkon' ? `<button class="ib" data-p="hinge" aria-label="Anschlag wechseln">${ic('flipx')}</button>${o.type !== 'schiebe' && o.type !== 'balkon' ? `<button class="ib" data-p="side" aria-label="Öffnungsrichtung wechseln">${ic('flipy')}</button>` : ''}` : '') + del) + bauChips(o) + `<div class="grid"><label class="f wide"><span>Art</span><span class="in"><select data-f="type">${Object.entries(OPEN).filter(([, n]) => n.kind !== 'wall').map(([i, n]) => `<option value="${i}"${i === o.type ? ' selected' : ''}>${n.name}`).join('')}</select></span></label>${num('w', 'Breite', o.w)}${num('h', 'Höhe', o.h)}${t.kind === 'window' ? num('sill', 'Brüstungshöhe', o.sill) : ''}${num('left', 'Von linker Ecke', o.off - o.w / 2)}${num('right', 'Von rechter Ecke', len - o.off - o.w / 2)}</div>` + walls('An der Wand ansehen'); }
  if (k === 'lines') { const t = LINES[o.type]; return head(t.name, `Länge ${m2(M.lineLength(f, o))} m inklusive senkrechter Stücke`, del) + bauChips(o) + art.html(o) + `<div class="grid"><label class="f"><span>Art</span><span class="in"><select data-f="type">${Object.entries(LINES).map(([i, n]) => `<option value="${i}"${i === o.type ? ' selected' : ''}>${n.name}`).join('')}</select></span></label>${num('z', 'Verlegehöhe', M.shownZ(f, o))}${txt('note', 'Notiz', o.note)}</div>` + floors.lineHint(o); }
  if (E.isRiser(o)) return bauChips(o) ? floors.props(o).replace('</div>', '</div>' + bauChips(o)) : floors.props(o);
  const t = DEV[o.type], wall_ = o.edge != null, len = wall_ ? edge(room.pts, o.edge).len : 0, W = o.w ?? t.w, half = M.halfGang(o.type), hz = wall_ && M.hzOf(o.type), std = M.stdOf(app.project), od = wall_ && M.openDist(app.calc, o), odn = od?.by === 'tuer' ? 'Zur Tür' : 'Zum Fenster';
  const spots = hz ? M.stdSpots(app.calc, room, o.edge, o.type, o.z, std) : [], near = by => spots.filter(c => (c.by === 'ecke') === (by === 'ecke')).sort((a, b) => Math.abs(a.off - o.off) - Math.abs(b.off - o.off))[0];
  const place = [near('tuer'), near('ecke')].filter(Boolean).map(c => `<button type="button" data-spot="${c.off}" aria-pressed="${Math.abs(c.off - o.off) < .2}"><b>${r1(std[c.by === 'ecke' ? 'ecke' : 'tuer'])} cm</b>${{ tuer: 'neben der Tür', fenster: 'neben dem Fenster', ecke: 'von der Ecke' }[c.by]}</button>`).join('');
  const box = isPanel(o) ? `<button class="btn pri wide vopen" data-b="popen">${ic('panelbox')}Verteiler öffnen${partsOf(f, o.id).length ? ` (${partsOf(f, o.id).length} Bauteile)` : ''}</button>${wall_ ? `<div class="hz two2" role="group" aria-label="Einbau">${[['', 'Aufputz', 'Kasten vor der Wand'], [1, 'Unterputz', 'Kasten in der Wand']].map(([v, n, s]) => `<button type="button" data-flush="${v}" aria-pressed="${isFlush(o) === !!v}"><b>${n}</b>${s}</button>`).join('')}</div>${isFlush(o) ? '<p class="hint">Die Wand muss für die Nische tief genug sein. Bei tragenden oder dünnen Wänden vorher klären, ob sie ausgestemmt werden darf.</p>' : ''}` : ''}` : wall_ && room ? picBtn(room.id, o.edge) : '';
  const poe = t.poe ? `<p class="hint">Der Strom kommt über das Netzwerkkabel (PoE), ein Stromkreis ist nicht nötig.${Mb.hatNetz(f, o) ? '' : ' Es ist noch kein Kabel eingezeichnet: unter „Elektro“, „Leitungen“ die Leitung „Netzwerk Cat 7“ vom Router oder Netzwerkschrank hierher ziehen.'}</p>` : '';
  const vorn = (Ga.istFlaeche(o) || Ga.istSockel(o)) && t.h > 3; // Terrasse, Sockel: die Höhe ist das Wichtigste
  return head(t.name, esc(room?.name ?? (t.garten ? gartenSub(f, o) : 'Außerhalb der Räume')), (wall_ || Ga.istSockel(o) ? '' : rot) + (Ga.istSockel(o) ? '' : dup) + del) + bauChips(o) + poe + moebel.html(o) + box + (o.type === 'treppe' ? stairSheet(o, { num, ic, f }) : '') + (hz ? hzChips(o.hz, o.z) + (place ? `<div class="hz two2" role="group" aria-label="Standardabstand">${place}</div>` : '') : '') + `<div class="grid">${wall_ ? num('z', t.real ? 'Unterkante über Boden' : 'Höhe über Boden', o.z) + (od ? num('do', odn, od.dist) : '') + num('dl', 'Von linker Ecke', o.off - half) + num('dr', 'Von rechter Ecke', len - o.off - half) : t.moebel && !Ga.istSockel(o) ? (vorn ? num('dh', hoeheName(o), o.h ?? t.h) : '') + num('rot', 'Drehung', o.rot || 0, '°') : ''}${t.real && o.type !== 'treppe' ? (Ga.istSockel(o) ? '' : num('dw', t.satz ? 'Gesamtbreite' : t.garten === 'reihe' ? 'Länge' : 'Breite', W)) + (isFlush(o) ? '' : num('dd', Ga.istSockel(o) ? 'Überstand' : t.garten === 'reihe' ? 'Dicke' : 'Tiefe', o.d ?? t.d)) + (t.h > 3 && !vorn ? num('dh', t.garten ? hoeheName(o) : 'Höhe', o.h ?? t.h) : '') : ''}${hasCircuit(o.type) ? txt('circuit', 'Stromkreis', o.circuit, 'z. B. F3') : ''}${txt('note', 'Notiz', o.note, 'frei')}</div>` + blindBtn(f, o) + (wall_ ? walls('Genaue Maße an der Wand ansehen') : '');
}
/** Ansichtsmodus: was an dem angetippten Teil hängt. */
function lookSheet(o) {
  const dev = app.sel.kind === 'devices', f = app.calc, v = app.glow, s = summary(M.byId(f[app.sel.kind], o.id) ? f : app.vis, v, app.project.floors.filter(g => g !== app.floor)), dark = dev && B.unknown(app.floor).has(o.id), row = (a, b) => (b ? `<p class="lk"><span>${a}</span><b>${esc(b)}</b></p>` : '');
  return head(dev ? DEV[o.type].name : LINES[o.type].name, dev ? esc(M.byId(app.floor.rooms, o.room)?.name ?? '') : `Länge ${m2(E.cableLength(app.project, o))} m`) + (s.size > 1 ? row('Gehört zusammen', s.text) + row('Stromkreis', s.circuits.join(', ')) + row(s.rooms.length > 1 ? 'Räume' : 'Raum', s.rooms.join(', ')) + (s.hub ? row('Kommt von', DEV[s.hub.type].name + (s.hubFloor ? `, ${s.hubFloor}` : '')) : '')
    : `<p class="hint">${dark ? 'Leitungsverlauf unbekannt.' : 'Hier ist noch keine Leitung eingezeichnet.'} Trägst du bei zusammengehörenden Teilen denselben Stromkreis ein, leuchten sie auch ohne Leitung gemeinsam.</p>`) + (dev && o.edge != null && !wall.on() ? `<button class="btn wide" data-b="wall">${ic('wall')}An der Wand ansehen</button>` : '');
}
function setLook(on) { if (app.tool) finishTool(); app.look = on; app.sel = app.tray = null; drawSheet(); bar(); app.plan.render(); if (app.view === '3d') { app.v3.build(); app.v3.wake(); } toast(on ? 'Nur ansehen. Tippe auf einen Schalter oder eine Steckdose, dann leuchtet alles, was dazugehört.' : 'Bearbeiten'); }
/** Bestand, kommt weg oder neu: nur, wenn das Projekt ein Umbau ist. */
const bauChips = o => (B.isUmbau(app.project) ? `<div class="hz three" role="group" aria-label="Bestand oder Umbau">${['alt', 'weg', 'neu'].map(k => `<button type="button" data-bau="${k}" aria-pressed="${(o.bau ?? 'neu') === k}"><i style="background:${BAU[k].color}"></i>${BAU[k].name}</button>`).join('')}</div>` : '');
function blindBtn(f, o) {
  if (!B.canBlind(o) || o.bau === 'weg') return ''; const on = B.unknown(f).has(o.id); if (!on && f.lines.some(l => l.bau !== 'weg' && l.pts.some(q => q.dev === o.id))) return '';
  return `<button type="button" class="btn wide blind" data-blind aria-pressed="${on}">${ic(on ? 'check' : 'route')}Leitungsverlauf unbekannt</button>${on ? '<p class="hint">Im Plan steht ein Fragezeichen. Suche vor dem Bohren mit einem Leitungssucher.</p>' : ''}`;
}
/** Bestand an Technik in einem Raum (oder auf der ganzen Etage), den man auf einmal entfernen kann. */
const oldIn = r => app.floor.devices.filter(d => d.bau === 'alt' && (!r || d.room === r.id) && app.may({ kind: 'devices', id: d.id }));
function stripDialog(r) {
  const ds = oldIn(r), n = new Map(); for (const d of ds) n.set(DEV[d.type].cat, (n.get(DEV[d.type].cat) || 0) + 1); if (!n.size) return toast('Hier ist kein Bestand eingezeichnet.');
  dialog(r ? `Altes in „${r.name}“ entfernen` : 'Altes auf dieser Etage entfernen', `<p>Was du auswählst, wird als „Kommt weg“ gekennzeichnet. Alte Leitungen, die nur dorthin führen, kommen mit weg.</p>${[...n].map(([c, k]) => `<label class="tg"><i style="background:${CATS[c].color}"></i><span>${CATS[c].name} (${k})</span><input type="checkbox" name="${c}"${['strom', 'licht', 'daten'].includes(c) ? ' checked' : ''}></label>`).join('')}`, g => {
    const pick = new Set(ds.filter(d => g.elements[DEV[d.type].cat]?.checked).map(d => d.id)); if (!pick.size) return 'Bitte etwas auswählen.'; closeDialog();
    edit(f => { for (const d of f.devices) if (pick.has(d.id)) d.bau = 'weg'; const off = id => { const d = M.byId(f.devices, id); return !d || d.bau === 'weg' || ['verteiler', 'zaehler'].includes(d.type); }; for (const l of f.lines) { const to = l.pts.map(q => q.dev).filter(Boolean); if (l.bau === 'alt' && to.some(id => pick.has(id)) && to.every(off) && app.may({ kind: 'lines', id: l.id })) l.bau = 'weg'; } }); toast(`${pick.size} ${pick.size === 1 ? 'Teil kommt' : 'Teile kommen'} weg`);
  }, 'Kommt weg');
}
app.setStand = v => { app.stand = v; if (app.sel && !seen()) app.sel = null; drawSheet(); bar(); app.plan.render(); wall.draw(); if (app.view === '3d') { app.v3.build(); app.v3.wake(); } };
const seen = () => M.byId(app.vis[app.sel.kind] ?? [], app.sel.id);
/** Umbau einschalten oder erklären. then: danach weitermachen, zum Beispiel mit dem Werkzeug „Wand entfernen“. */
function umbauDialog(then) {
  const p = app.project, on = B.isUmbau(p), key = (k, t) => `<p class="ky"><i style="background:${BAU[k].color}"></i><span><b>${BAU[k].name}</b> ${t}</span></p>`, some = p.floors.some(f => B.KINDS.some(k => f[k].length));
  const text = key('alt', 'ist schon da und bleibt.') + key('weg', 'ist noch da, wird aber entfernt.') + key('neu', 'kommt dazu. Wasser- und Heizungsleitungen behalten ihre Farbe und sind rot hinterlegt.') + '<p class="hint">Oben links wechselst du zwischen „Jetzt“ und „Planung“. Was du unter „Jetzt“ einzeichnest, ist Bestand, unter „Planung“ ist es neu. Beim Antippen eines Teils kannst du es ändern.</p>';
  if (on) { const f = dialog('Bestand und Umbau', text + (oldIn().length ? `<button type="button" class="btn wide" data-strip>${ic('hammer')}Altes auf dieser Etage entfernen</button>` : '')); $('[data-x]', f).textContent = 'Fertig'; const s = $('[data-strip]', f); if (s) s.onclick = () => stripDialog(); return; }
  if (!app.mayMeta('umbau')) return toast('Das kann nur, wer Räume bearbeiten darf.');
  dialog('Umbau planen', text + (some ? '<label class="tg"><span>Alles bisher Gezeichnete ist Bestand</span><input type="checkbox" name="alt" checked></label>' : ''), g => {
    const old = g.elements.alt?.checked; closeDialog(); app.tray = null; app.stand = some ? 'alles' : 'alt'; edit(() => { p.umbau = 1; if (old) B.allOld(p, (k, o) => app.mayNew(k.slice(0, -1), o.type)); });
    if (then) then(); else toast(some ? 'Umbau eingeschaltet. Neues kommt jetzt farbig dazu.' : 'Zeichne zuerst den Bestand. Danach oben auf „Planung“ wechseln.');
  }, 'Einschalten');
}
function dropWall({ room, i, off }) {
  if (app.stand === 'alt') app.stand = 'alles'; let r; edit(f => { r = B.removeWall(f, M.byId(f.rooms, room.id), i, off, (k, o) => app.may({ kind: k, id: o.id })); }); if (!r) { app.undo.pop(); bar(); return toast('Hier kommt die Wand schon weg.'); }
  app.tool = null; app.select({ kind: 'openings', id: r.o.id }); toast(`${r.nb ? 'Wand kommt weg.' : 'Das ist eine Außenwand oder eine Wand ohne Raum dahinter.'}${r.n ? ` ${r.n} ${r.n === 1 ? 'Teil' : 'Teile'} daran auch.` : ''}`);
}
/** Neue Wand rechtwinklig zur angetippten Wand. Maß ist das lichte Maß, wie man es im Raum misst. */
function splitDialog({ room, i, off, e }) {
  const um = B.isUmbau(app.project), old = app.stand === 'alt', T = 11.5, x = clamp(Math.round((off - T / 2) / 5) * 5, 20, Math.max(20, e.len - T - 20)), no = (k, o) => o.room === room.id && !app.may({ kind: k, id: o.id });
  if (app.rec && ['openings', 'devices'].some(k => app.floor[k].some(o => no(k, o)))) return toast('In diesem Raum liegen Teile, die du nicht bearbeiten darfst. Er lässt sich deshalb nicht teilen.');
  const f = dialog('Neue Wand', `<p>„${esc(room.name)}“ wird geteilt. Die Wand beginnt an der ${m2(e.len)} m langen Wand und läuft rechtwinklig zur anderen Seite.</p><div class="two">${field('l', 'Von linker Ecke', m2(x), 'm')}${field('r', 'Von rechter Ecke', m2(e.len - x - T), 'm')}</div>${field('t', 'Wandstärke', String(T).replace('.', ','), 'cm')}${nameField('')}${um ? `<p class="hint">${old ? 'Du bist in der Ansicht Bestand: Die Wand gilt als vorhanden.' : 'Die Wand wird als neu gekennzeichnet.'}</p>` : ''}`, g => {
    const left = parseMeters(g.elements.l.value), thick = parseNum(g.elements.t.value); if (left == null) return 'Bitte den Abstand in Metern eintragen, z. B. 2,40.'; if (thick == null || thick < 5 || thick > 48) return 'Die Wandstärke muss zwischen 5 und 48 cm liegen.';
    let r; edit(fl => { r = B.splitRoom(fl, M.byId(fl.rooms, room.id), i, { left, thick, name: g.elements.name.value.trim(), old: old || !um }); }); if (r.error) { app.undo.pop(); bar(); return r.error; }
    closeDialog(); app.tool = null; app.select({ kind: 'rooms', id: r.room.id }); toast('Raum geteilt. Eine Tür findest du unter „Türen und Fenster“.');
  }, 'Einziehen'); wireNames(f); $('[name=name]', f).closest('.f').querySelector('span').textContent = 'Name des neuen Raums';
  const link = (a, b) => (f.elements[a].oninput = () => { const v = parseMeters(f.elements[a].value), t = parseNum(f.elements.t.value); if (v != null && t != null && e.len - v - t >= 0) f.elements[b].value = m2(e.len - v - t); }); link('l', 'r'); link('r', 'l'); f.elements.t.oninput = () => f.elements.l.oninput();
}
/** Treppe ändern; passt der Wert nicht, bleibt alles, wie es war. */
function stairEdit(k, v) {
  const r = edit(f => stairSet(f, app.selected(), k, v)); if (typeof r === 'string') { app.undo.pop(); toast(r); return refresh(); } if (r?.info) toast(r.info);
}
function apply(i) {
  const o = app.selected(), k = i.dataset.f, room = M.byId(app.floor.rooms, o.room), meters = k === 'height'; let v = i.value;
  if (k.startsWith('tr-')) return stairEdit(k.slice(3), i.tagName === 'SELECT' ? v : parseNum(v));
  if (!['name', 'floor', 'type', 'note', 'circuit'].includes(k)) { v = meters ? parseMeters(v) : parseNum(v); if (v == null || v < 0 || v > 5000 || (meters && !okH(v)) || (['w', 'h', 'dw', 'dd', 'dh'].includes(k) && v < 1)) { toast('Dieser Wert passt nicht.'); return drawSheet(); } }
  edit(f => {
    const len = room && o.edge != null ? edge(room.pts, o.edge).len : 0, W = o.w ?? DEV[o.type]?.w;
    const fit = off => { const go = () => { o.off = r1(M.fitOff(len, off, W)); }; app.sel.kind === 'devices' ? M.shiftDevice(f, o, go) : go(); };
    if (k === 'left') fit(v + W / 2); else if (k === 'right') fit(len - v - W / 2); else if (k === 'dl') fit(v + M.halfGang(o.type)); else if (k === 'dr') fit(len - v - M.halfGang(o.type)); else if (k === 'do') { const q = M.openDist(app.calc, o); if (q) fit(q.ref + q.dir * (v + M.halfGang(o.type))); }
    else if (k === 'dw' && Mb.istSatz(o)) { Object.assign(o, Mb.setBreite(o, len ? Math.min(v, r1(len)) : v)); if (len) o.off = r1(M.fitOff(len, o.off, o.w)); } else if (k === 'rot') o.rot = v % 360;
    else if (Ga.istFlaeche(o) && (k === 'dw' || k === 'dd')) Ga.setMass(o, k[1], Math.max(20, v));
    else if (k === 'w' || k === 'dw') { o.w = len ? Math.min(v, r1(len)) : v; if (len) o.off = r1(M.fitOff(len, o.off, o.w)); } else if (k === 'dd') o.d = v; else if (k === 'dh') o.h = Ga.istFlaeche(o) || Ga.istSockel(o) ? Math.min(v, 200) : v;
    else if (k === 'h') o.h = Math.min(v, room.height - o.sill); else if (k === 'sill') { o.sill = Math.min(v, room.height - 20); o.h = Math.min(o.h, room.height - o.sill); }
    else if (k === 'name') o.name = v.trim() || o.name; else if (k === 'type') { if (app.sel.kind === 'openings') M.setOpening(o, v); else { o.type = v; delete o.z; } }
    else if (k === 'z' && room) { o.z = clamp(v, 0, room.height); delete o.hz; } else o[k] = v;
    if (k === 'height') f.openings.forEach(q => { if (q.room === o.id) { q.sill = Math.min(q.sill, v - 20); q.h = Math.min(q.h, v - q.sill); } });
  });
}

function click(e) {
  const b = e.target.closest('button'); if (!b || b.closest('#dlg')) return; const d = b.dataset;
  if (d.va) return art.click(d); if (d.mb) return moebel.click(d); if (d.v) return setView(d.v); if (d.st) return d.st === 'alles' && !B.isUmbau(app.project) ? umbauDialog() : app.setStand(d.st); if (d.lv) return toLevel(d.lv); if (d.vor) { Object.assign(app.layers, VORGABEN[d.vor].layers); return seeLayers(); }
  if (app.tray === '@menue' && MENU.some(g => g.rows.some(r => r.b === d.b))) { app.tray = null; drawSheet(); bar(); }
  if (d.bau) { edit(() => B.setBau(app.selected(), d.bau)); if (!seen()) app.setStand('alles'); return; } if ('blind' in d) return edit(f => { const o = app.selected(); if (o.blind) delete o.blind; else o.blind = 1; });
  if (d[3]) { const v = app.v3; if (d[3] === 'night') v.setNight(!v.night); else if (d[3] === 'lines') { v.showLines = !v.showLines; v.build(); v.wake(); } else { if (d[3] === 'model' && v.mode !== 'walk') return; app.sel = null; v.setMode(d[3]); drawSheet(); if (d[3] === 'walk' && !app.walkTip) { app.walkTip = 1; toast('Links gehen, mit dem Finger umsehen. Lichtschalter, Türen und Treppen lassen sich antippen.'); } } return bar(); }
  if (d.d) { if (app.tool) finishTool(); app.sel = null; app.tray = app.tray === d.d ? null : d.d; delete app.sub[d.d]; app.more = null; drawSheet(); bar(); return app.plan.render(); }
  if (d.sub) { app.sub[app.tray] = d.sub; app.more = null; return drawSheet(); }
  if (d.t === 'sockel') { if (!needRoom()) return; const n = Ga.sockel(app.floor) ?? edit(f => Ga.setzen(f, 'sockel')); return app.select({ kind: 'devices', id: n.id }); }
  if (d.t) return (DEV[d.t].garten || needRoom()) && setTool({ mode: 'device', type: d.t }); if (d.o) return needRoom() && setTool({ mode: 'opening', type: d.o }); if (d.l) return setTool({ mode: 'line', type: d.l, pts: [] });
  if (d.r) { app.tray = null; drawSheet(); bar(); return d.r === 'mass' ? roomDialog() : d.r === 'scan' ? startScan() : d.r === 'split' ? setTool({ mode: 'split' }) : d.r === 'weg' ? (B.isUmbau(app.project) ? setTool({ mode: 'weg' }) : umbauDialog(() => setTool({ mode: 'weg' }))) : setTool({ mode: 'room', pts: [] }); }
  if (d.tr) { const [k, v] = d.tr.split('-'); return k === 'new' ? needRoom() && setTool({ mode: 'device', type: 'treppe', stair: v }) : stairEdit(k, v); }
  if (d.hz) { const t = app.tool, o = app.selected(), std = M.stdOf(app.project), top = z => Math.min(z, M.byId(app.floor.rooms, o?.room)?.height ?? 1000);
    if (t) { if (d.hz !== 'eigen') { t.hz = d.hz; return hint(); } return ownHeight(t.z, z => { t.hz = 'eigen'; t.z = z; hint(); }); }
    if (d.hz !== 'eigen') return edit(() => { o.hz = d.hz; o.z = top(std[d.hz]); }); return ownHeight(r1(o.z), z => edit(() => { delete o.hz; o.z = top(z); })); }
  if ('flush' in d) return edit(() => setFlush(app.selected(), !!d.flush));
  if (d.spot) return edit(f => { const o = app.selected(); M.shiftDevice(f, o, () => { o.off = +d.spot; }); });
  if (d.c) return edit(() => (app.selected().color = d.c));
  if (d.p) { const o = app.selected(), k = app.sel.kind;
    if (d.p === 'del') { if (app.rec && k === 'rooms' && ['openings', 'devices'].some(q => app.floor[q].some(x => x.room === o.id && !app.may({ kind: q, id: x.id })))) return toast('In diesem Raum liegen Bauteile, die du nicht bearbeiten darfst. Er bleibt deshalb stehen.'); edit(f => M.removeObj(f, k, o)); app.select(null); return toast(k === 'rooms' ? 'Raum gelöscht. Rückgängig oben in der Leiste.' : o.bau === 'alt' ? 'Gelöscht. Soll es im Bestand stehen bleiben, nimm Rückgängig und dann „Kommt weg“.' : app.also ? 'Gelöscht, auch auf dem anderen Stockwerk' : 'Gelöscht'); }
    if (d.p === 'rot') return edit(f => (k === 'rooms' ? M.rotateRoom(f, o) : ((o.rot = ((o.rot || 0) + 90) % 360), DEV[o.type].moebel && !DEV[o.type].under && Mb.anWand(M.byId(f.rooms, o.room), o, 0))));
    if (d.p === 'hinge' || d.p === 'side') return edit(() => (o[d.p] = o[d.p] ? 0 : 1));
    if (d.p === 'dup') { const n = edit(f => { if (k === 'rooms') return M.duplicateRoom(f, o); const c = { ...o, id: M.uid() }; if (c.edge != null) { const L = edge(M.byId(f.rooms, c.room).pts, c.edge).len, W = c.w ?? DEV[c.type].w, s = Math.max(W, 30); c.off = r1(M.fitOff(L, c.off + s + W / 2 > L ? c.off - s : c.off + s, W)); } else { c.x += 40; c.y += 40; } f.devices.push(c); if (isPanel(o)) copyPanel(f, o.id, f, c.id); return c; }); app.select({ kind: k, id: n.id }); if (k === 'rooms') app.plan.fit(); } return; }
  switch (d.b) {
    case 'home': return home(); case 'panel': return panel.start(); case 'pics': { const o = app.selected(), k = app.sel?.kind; return fotos.open(k === 'rooms' ? o.id : o?.room, d.w ? +d.w : undefined); } case 'popen': { const id = app.sel.id; wall.close(); return panel.open(id); } case 'lay': return layDialog(); case 'wall': return wall.start(); case 'look': return setLook(!app.look); case 'umbau': return umbauDialog(); case 'strip': return stripDialog(app.selected()); case 'norm': app.tray = null; drawSheet(); bar(); return norm.open(); case 'masse': return showDims(); case 'undo': return travel('undo', 'redo'); case 'redo': return travel('redo', 'undo'); case 'fit': return app.view === '3d' ? (app.v3.mode === 'walk' ? app.v3.enterWalk() : app.v3.frame(), app.v3.wake()) : app.plan.fitNext();
    case 'done': return finishTool(); case 'back1': app.tool.pts.pop(); if (!app.tool.pts.length) delete app.tool.kabel; hint(); return app.plan.render(); case 'close': app.tray = null; return app.select(null);
    case 'ansicht': case 'menue': { if (app.tool) finishTool(); const k = '@' + d.b; app.sel = null; app.tray = app.tray === k ? null : k; drawSheet(); bar(); app.plan.render(); if (app.view === '3d') { app.v3.build(); app.v3.wake(); } return; }
    case 'groups': delete app.sub[app.tray]; return drawSheet(); case 'more': app.more = d.g; return drawSheet(); case 'proto': return panel.start('check'); case 'mat': return matDialog(app.project); case 'drucken': return planDialog(app.project);
    case 'garten': return gartenAnlegen(); case 'cloud': return online.dialog(); case 'std': return stdDialog(); case 'export': return exportDialog(app.project); case 'layers': return layersDialog(); case 'floors': return floors.open(); case 'cross': return floors.cross(); case 'other': return floors.other();
  }
}
/** Rasen, Sockel und Terrassen in einem Schritt. */
function gartenAnlegen() {
  if (!needRoom()) return; const go = m => { closeDialog(); app.tray = null; const n = edit(f => Ga.anlegen(f, m)); app.select({ kind: 'devices', id: n[0].id }); app.plan.fit(); const t = n.filter(d => d.type === 'terrasse_a').length; toast(`Garten angelegt${t ? `, mit ${t === 1 ? 'einer Terrasse' : `${t} Terrassen`} vor der Tür` : ''}. Ecken ziehen ändert die Größe.`); };
  const da = app.floor.devices.some(d => d.type === 'rasen'), i = Ga.gartenEtage(app.project); if (da) return toast('Hier gibt es schon einen Rasen. Tippe ihn an, um ihn zu ändern.');
  const f = dialog('Garten anlegen', `<p>Rund ums Haus kommt Rasen, dazu der Haussockel und vor jede Terrassen- und Balkontür eine Terrasse. Alles lässt sich danach ändern.</p>${app.project.floors.length > 1 ? `<p class="hint">Der Garten gehört zu „${esc(app.floor.name)}“. ${i >= 0 && i !== app.fi ? `Auf „${esc(app.project.floors[i].name)}“ gibt es schon Gartenteile.` : 'Wähle vorher das Stockwerk, das auf Höhe des Gartens liegt.'}</p>` : ''}${field('m', 'Garten ums Haus', '5,00', 'm')}`, g => { const v = parseMeters(g.elements.m.value); if (!v || v < 50 || v > 10000) return 'Bitte einen Abstand in Metern eintragen, z. B. 5,00.'; go(v); }, 'Anlegen'); f.elements.m.select();
}
const needRoom = () => app.floor.rooms.length || (toast('Lege zuerst einen Raum an.'), false);
/** Ebene „Maße der Bauteile“ ein- oder ausschalten. */
function showDims() { const on = (app.layers.masse = !app.layers.masse); if (on) app.tray = null; drawSheet(); bar(); app.plan.render(); toast(on ? 'Höhen sind eingeblendet. Zoome näher heran, dann erscheinen auch die Abstände.' : 'Maße ausgeblendet'); }
const matDialog = p => dialog('Material', `<div class="matl">${materialHtml(p)}</div>`, () => {}, 'Schließen').querySelector('[data-x]').remove();
/** Nach einer Änderung der Ebenen alles neu zeichnen. */
function seeLayers() { drawSheet(); app.plan.render(); if (app.view === '3d') { app.v3.build(); app.v3.wake(); } }
document.addEventListener('change', e => { const k = e.target.dataset?.see; if (!k || !app.project) return; const on = e.target.checked; if (k === 'look') return setLook(on); if (k === 'neu') return app.setStand(on ? 'neu' : 'alles'); app.layers[k] = on; seeLayers(); if (k === 'masse' && on) toast('Zoome näher heran, dann erscheinen auch die Abstände.'); });
function layersDialog() {
  const L = [...Object.entries(CATS).filter(([k]) => app.sees(k)).map(([k, c]) => [k, c.name, c.color]), ['lines', 'Leitungen', '#7C6F64'], ...(app.floor.lines.some(l => l.schlitz) ? [['schlitze', 'Kabelschlitze', '#CF3329']] : []), ['fotos', 'Fotos an den Wänden', '#17424D'], ['dims', 'Wandlängen', '#41545E'], ['masse', 'Maße der Bauteile', '#B84A10']], opt = k => k === 'dims' || k === 'masse';
  const f = dialog('Ebenen', L.map(([k, n, c]) => `<label class="tg"><i style="background:${c}"></i><span>${n}</span><input type="checkbox" name="${k}" ${(opt(k) ? app.layers[k] : app.layers[k] !== false) ? 'checked' : ''}></label>`).join(''));
  $('[data-x]', f).textContent = 'Fertig'; f.onchange = e => { app.layers[e.target.name] = e.target.checked; seeLayers(); };
}
function stdDialog() {
  const std = M.stdOf(app.project), F = [['dose', 'Steckdosen, Netzwerk, TV'], ['schalter', 'Schalter und Taster'], ['arbeit', 'Über der Arbeitsfläche'], ['tuer', 'Neben Tür und Fenster'], ['ecke', 'Von der Wandecke']];
  const f = dialog('Standardmaße', `<div class="chips"><button type="button" data-pre="din">Üblich (DIN 18015-3)</button><button type="button" data-pre="frei">Barrierefrei (Schalter 85 cm)</button></div><h3>Höhe über fertigem Fußboden</h3><div class="grid">${F.slice(0, 3).map(([k, n]) => field(k, n, String(r1(std[k])).replace('.', ','), 'cm')).join('')}</div><h3>Abstand zur Mitte der Dose</h3><div class="grid">${F.slice(3).map(([k, n]) => field(k, n, String(r1(std[k])).replace('.', ','), 'cm')).join('')}</div><p class="hint">Höhen gelten auch für schon gesetzte Bauteile, außer du hast ein eigenes Maß eingetragen. Abstände gelten für neue Bauteile. Die Norm sieht 10 bis 30 cm neben der Rohbaukante vor.</p>`, g => {
    const n = {}; for (const [k, name] of F) { const v = parseNum(g.elements[k].value); if (v == null || v < (k === 'tuer' || k === 'ecke' ? 5 : 0) || v > 250) return `„${name}“ passt nicht.`; n[k] = v; }
    edit(() => M.applyStd(app.project, n)); toast('Standardmaße übernommen');
  }, 'Übernehmen');
  f.addEventListener('click', e => { const b = e.target.closest('[data-pre]'); if (!b) return; const v = b.dataset.pre === 'din' ? M.STD : { schalter: 85 }; for (const k in v) f.elements[k].value = String(v[k]).replace('.', ','); });
}
function joystick() {
  const j = $('#joy'), n = $('i', j); let id = null; const R = 44;
  const mv = e => { const b = j.getBoundingClientRect(); let x = (e.clientX - b.left - b.width / 2) / R, y = (e.clientY - b.top - b.height / 2) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } n.style.transform = `translate(${x * R}px,${y * R}px)`; app.v3.move = { x, y }; app.v3.wake(); };
  j.onpointerdown = e => { e.preventDefault(); id = e.pointerId; try { j.setPointerCapture(id); } catch { /* egal */ } mv(e); }; j.onpointermove = e => { if (e.pointerId === id) mv(e); };
  j.onpointerup = j.onpointercancel = e => { if (e.pointerId !== id) return; id = null; n.style.transform = ''; app.v3.move = { x: 0, y: 0 }; };
}
RS.onBack = () => { if ($('#dlg')) return closeDialog(), true; if (online.admin.back()) return true; if (!app.project) return false; if (fotos.back() || panel.back() || wall.back()) return true; if (app.tool) return app.tool.pts?.length ? (app.tool.pts.pop(), hint(), app.plan.render()) : ((app.tool = null), bar()), true; if (app.tray && app.sub[app.tray] && !duo()) return delete app.sub[app.tray], drawSheet(), true; if (app.tray || app.sel) return app.select(null), true; if (app.view === '3d') return setView('2d'), true; home(); return true; };
RS.flush = () => { if (st) persist(); }; RS.app = app; RS.toast = toast; RS.openFile = n => Br.fetched(n).then(b => { if (!online.gate()) return takeBlob(b, true); held = b; toast('Melde dich zuerst an. Danach öffnet sich die Datei.'); }).catch(e => toast(e.message)); RS.onWallPhoto = m => fotos.arrive(m);

const wraps = [];
for (const t of Br.loadAll()) try { const w = JSON.parse(t); if (w?.format === WRAP) { wraps.push(w); continue; } const p = M.parseProject(t); app.projects.set(p.id, p); } catch { broken++; }
online.start(Br.loadAccount(), wraps); home(); autoUpdate(); online.resume(); broken += Br.unreadable(); if (broken) toast(`${broken === 1 ? 'Ein Projekt konnte' : `${broken} Projekte konnten`} nicht gelesen werden. Die Dateien bleiben erhalten.`);
setTimeout(() => { tidyOn = true; tidy(); }, 15000);


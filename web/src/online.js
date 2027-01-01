// Oberfläche für Server, Anmeldung, Online-Projekte und Rechte. Die Technik dahinter steht in cloud.js.
import * as Br from './bridge.js';
import * as M from './model.js';
import { Cloud, applyOps } from './cloud.js';
import { HOME, codeOf, invitation } from './vertrauen.js';
import { setupAdmin } from './verwaltung.js';
import { AREAS, canEdit } from './abgleich.js';
import { $, esc } from './util.js';

const KEEP = 'raumader.keep', ALONE = 'raumader.ohne', LATER = 'raumader.spaeter', NEW = 'raumader.neu', OWNER = 'raumader.von', LV = ['ausgeblendet', 'nur ansehen', 'bearbeiten'], ONE = { device: 1, line: 1 };
const flag = k => { try { return localStorage[k] !== '0'; } catch { return true; } }, note = (k, v) => { try { localStorage[k] = v; } catch { /* egal */ } }, list = k => { try { const a = JSON.parse(localStorage[k] || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const keepNew = () => flag(KEEP), alone = new Set(list(ALONE)), copyOf = (id, on) => { on ? alone.delete(id) : alone.add(id); note(ALONE, JSON.stringify([...alone])); }; // alone: Projekte, deren Offline-Kopie jemand ausdrücklich nicht will
const names = a => (a.length > 2 ? `${a.slice(0, 2).join(', ')} und ${a.length - 2} weitere` : a.join(' und '));
const changes = n => `${n} ${n === 1 ? 'Änderung wartet' : 'Änderungen warten'} auf Verbindung`;
const when = t => (t ? new Date(t).toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + ' Uhr' : 'noch nie');

export function setupOnline(app, ui) {
  const { dialog, closeDialog, field, toast, ic } = ui, others = () => app.rec?.online || []; let was = '';
  const cloud = (app.cloud = new Cloud({ save: Br.save, remove: Br.remove, saveAccount: Br.saveAccount, fetch: Br.request, probe: Br.probe, download: Br.download, upload: Br.upload, pics: Br.pics, wants: id => keepNew() && !alone.has(id) && !app.projects.has(id) }, {
    change: () => { if (admin.on && !cloud.isAdmin) ui.home(); untangle(); app.project ? badge() : ui.refreshHome(); ui.synced(); if (cloud.net === 'login' && was !== 'login' && app.project) toast('Deine Anmeldung gilt nicht mehr. Du kannst hier weiterarbeiten, übertragen wird nach der nächsten Anmeldung.'); was = cloud.net; sendLater(); },
    foreign(rec, ops) { if (app.rec !== rec) return; const fid = app.floor?.id; app.log.push(...ops); app.project = rec.project; const i = app.project.floors.findIndex(f => f.id === fid); app.fi = Math.max(0, i); ui.redraw(); },
    note: t => toast(t),
    // Fremde Änderungen warten, solange gezogen, gezeichnet oder getippt wird
    idle: () => new Promise(ok => { const t0 = Date.now(), look = () => { const el = document.activeElement, typing = el?.closest?.('#sheet,.vsheet,#fv') && el.tagName === 'INPUT'; if (typing && Date.now() - t0 > 15000) el.blur(); if (ui.dragging() || $('#dlg:not([data-free])') || app.tool?.pts?.length || typing) setTimeout(look, 250); else ok(); }; look(); })
  }));
  addEventListener('online', () => cloud.nudge()); addEventListener('visibilitychange', () => (document.hidden ? cloud.sleep() : cloud.awake()));

  // ---- Projekte online stellen, auch später: Ohne Verbindung warten sie in later, bis der Server erreichbar ist ----
  const later = new Set(list(LATER)), setLater = (id, on) => { on ? later.add(id) : later.delete(id); note(LATER, JSON.stringify([...later])); }, trouble = e => (e.code === 'exists' ? 'Dieses Projekt gibt es auf dem Server schon. Lege eine Kopie an und stelle sie online.' : e.message); let sending = false;
  /** true, wenn das Projekt jetzt online ist. Der Wunsch bleibt gemerkt, bis der Server geantwortet hat, auch wenn die App dazwischen endet. */
  async function goOnline(p) {
    setLater(p.id, true); let r; try { r = await cloud.publish(p); } catch (e) { if (e.status && e.status !== 401 && e.status < 500 && e.code !== 'change') setLater(p.id, false); throw e; }
    if (!r) return false; setLater(p.id, false); ui.dropLocal(p.id); if (app.project === p) { app.rec = r; cloud.watch(r); badge(); } return true;
  }
  async function sendLater() {
    if (sending || !later.size || cloud.net !== 'online' || !cloud.account.user.canCreate) return; sending = true;
    try { for (const id of [...later]) { const p = app.projects.get(id); if (!p) { setLater(id, false); continue; } if (!own(id)) continue; try { if (await goOnline(p)) toast(`„${p.name}“ ist jetzt online.`); } catch (e) { if (later.has(id)) return; toast(`„${p.name}“ bleibt auf diesem Handy. ${trouble(e)}`); } } } finally { sending = false; if (!app.project) ui.refreshHome(); }
  }
  /** Liegt ein Online-Projekt auch als eigenes auf dem Handy, etwa aus einer Datei, bekommt das eigene eine neue Kennung. Sonst teilten sich beide einen Speicherplatz. */
  const untangle = () => { for (const e of cloud.list) { const p = app.projects.get(e.id); if (p && p !== app.project && !later.has(e.id) && !cloud.recs.has(e.id) && !cloud.creating.has(e.id)) ui.renew(p); } };

  // ---- Rechte im offenen Projekt ----
  const kindOf = { rooms: 'room', openings: 'opening', devices: 'device', lines: 'line' }, perms = () => cloud.perms(app.rec);
  app.may = s => !app.rec || (!!s && canEdit(perms(), kindOf[s.kind], ONE[kindOf[s.kind]] && M.byId(app.floor[s.kind], s.id)));
  app.mayNew = (k, type) => !app.rec || canEdit(perms(), k, { type });
  app.mayMeta = what => !app.rec || canEdit(perms(), 'meta', null, what);
  app.sees = area => !app.rec || (perms()[area] ?? 0) > 0;
  app.saveOnline = () => { const ok = cloud.store(app.rec); badge(); cloud.edited(app.rec); return ok; };

  // ---- Startseite ----
  const status = r => (r.dead ? 'Nicht mehr mit dir geteilt' : !cloud.ours(r) ? 'Hier warten noch Änderungen eines anderen Kontos' : r.pending ? changes(r.pending) : null);
  /** Projekte nur auf dem Handy gehören dem Konto, das sie angelegt hat. Teilen sich mehrere ein Gerät, sieht jeder nur seine. */
  let owner = {}; try { owner = JSON.parse(localStorage[OWNER] || '{}') || {}; } catch { /* dann gehören sie dem nächsten, der sich anmeldet */ }
  const me = () => String(cloud.account?.user?.user ?? '').toLowerCase(), own = id => (owner[id] ?? me()) === me();
  const claim = id => { owner[id] = me(); note(OWNER, JSON.stringify(owner)); };
  function locals() { if (!cloud.loggedIn) return []; for (const id in owner) if (!app.projects.has(id)) delete owner[id]; for (const id of app.projects.keys()) if (owner[id] == null) claim(id); return [...app.projects.values()].filter(p => own(p.id)); }
  /** Liegt auf dem Handy, steht aber nicht auf der Startseite: entzogene Projekte und die von anderen Konten. */
  const aside = () => { const r = [...cloud.recs.values()].filter(x => !cloud.shows(x) && cloud.entry(x.project.id)?.mine !== false), dead = r.filter(x => x.dead && x.user === cloud.account.user.id); return { dead, foreign: [...r.filter(x => !dead.includes(x)).map(x => x.project), ...[...app.projects.values()].filter(p => !own(p.id))] }; };
  const online = {
    /** Alles zum Auswählen, das zuletzt Bearbeitete zuerst: [{ id, name, project, info, icon, warn, at }] */
    cards() {
      const out = [...cloud.recs.values()].filter(r => cloud.shows(r)).map(r => { const e = cloud.entry(r.project.id), p = cloud.perms(r), o = e?.online || []; return { id: r.project.id, at: r.project.updated, project: r.project, name: r.project.name, warn: !!(r.dead || r.pending), info: status(r) || (o.length ? `${names(o)} ${o.length > 1 ? 'arbeiten' : 'arbeitet'} gerade daran` : Object.values(p).some(v => v > 1) ? 'Online' + (r.keep ? ', Kopie auf dem Handy' : '') : 'Online, nur ansehen'), icon: r.dead || cloud.net !== 'online' ? 'cloudoff' : 'cloud' }; });
      for (const e of cloud.list) if (e.mine !== false && !cloud.recs.has(e.id) && !app.projects.has(e.id)) out.push({ id: e.id, at: e.updated, name: e.name, info: cloud.net === 'online' ? 'Nur online' : 'Zum Öffnen ist eine Verbindung nötig', icon: 'cloud' });
      for (const p of locals()) out.push(later.has(p.id) ? { id: p.id, at: p.updated, project: p, name: p.name, warn: true, info: 'Geht online, sobald Verbindung da ist', icon: 'cloudoff' } : { id: p.id, at: p.updated, project: p, name: p.name, info: 'Nur auf diesem Handy', icon: 'phone' });
      return out.sort((a, b) => b.at - a.at);
    },
    title() { const a = cloud.account, t = { online: 'verbunden', offline: 'keine Verbindung', login: 'bitte neu anmelden', change: 'bitte Passwort festlegen', pin: 'Server prüfen', aus: 'abgemeldet' }[cloud.net]; return `<button class="srv" data-a="acc">${ic(cloud.net === 'online' ? 'cloud' : 'cloudoff')}<span>${esc(a?.user?.name || '')}, ${t}</span></button>`; },
    /** Zeichen am Zahnrad: Dort steht die Verwaltung, und jemand wartet oder etwas ist schiefgegangen. */
    mark: () => (cloud.isAdmin && admin.mark()) || '',
    /** Ohne Anmeldung zeigt die App nur die Anmeldeseite. Grund dafür: aus, login (gilt nicht mehr), change (erst eigenes Passwort), sonst leer. Die gespeicherte Anmeldung genügt, eine Verbindung braucht es nicht. */
    gate: () => (cloud.locked ? 'change' : cloud.loggedIn ? '' : cloud.net === 'login' ? 'login' : 'aus'),
    gatePage(why) {
      const n = app.projects.size + cloud.recs.size, open = [...cloud.recs.values()].reduce((s, r) => s + (r.pending || 0), 0);
      const [h, t, a, b] = { aus: ['Bitte anmelden', `Raumader arbeitet mit einem Konto auf ${HOME ? 'eurem' : 'deinem eigenen'} Server. Du meldest dich einmal an, danach geht die App auch ohne Internet.`, 'Anmelden', 'Zugang beantragen'], login: ['Bitte neu anmelden', 'Deine Anmeldung gilt auf dem Server nicht mehr, zum Beispiel nach einem neuen Passwort.', 'Anmelden'], change: ['Eigenes Passwort festlegen', 'Das Startpasswort gilt nur für die erste Anmeldung. Lege jetzt dein eigenes fest.', 'Passwort festlegen', 'Abmelden'] }[why];
      return `<section class="gt"><h2>${h}</h2><p>${t}</p><button class="btn pri" data-a="login">${ic(why === 'change' ? 'key' : 'user')}${a}</button>${b ? `<button class="btn ghost" data-a="${why === 'change' ? 'raus' : 'neu'}">${b}</button>` : ''}</section>${n ? `<section class="gk">${ic('phone')}<div><p>Auf diesem Handy ${n === 1 ? 'liegt ein Projekt. Es bleibt' : `liegen ${n} Projekte. Sie bleiben`} erhalten und ${n === 1 ? 'ist' : 'sind'} nach der Anmeldung wieder da.${open ? ` ${open === 1 ? 'Eine Änderung geht' : `${open} Änderungen gehen`} dann zum Server.` : ''}</p>${app.projects.size ? '<button class="lnk" data-a="bak">Eigene Projekte in eine Datei sichern</button>' : ''}</div></section>` : ''}`;
    },
    request: () => login(undefined, { neu: true }), leaveAccount: () => cloud.logout().then(() => ui.home()),
    locals,
    /** Schalter im Fenster „Neues Projekt“, nur für Konten, die Projekte online stellen dürfen. */
    newField: () => (cloud.account.user.canCreate ? `<label class="tg"><span>Online speichern, damit andere mitarbeiten können</span><input type="checkbox" name="online" ${flag(NEW) ? 'checked' : ''}></label>` : ''),
    created(p, f) { const o = f.elements.online; if (!o) return; note(NEW, o.checked ? '1' : '0'); if (o.checked) goOnline(p).then(ok => ok && toast(`„${p.name}“ ist jetzt online.`), e => later.has(p.id) || toast(`„${p.name}“ bleibt auf diesem Handy. ${trouble(e)}`)); },
    empty() { const { dead, foreign } = aside(), n = dead.length + foreign.length; return `<div class="empty"><p>Noch kein Projekt. Tippe oben auf das Plus, um eins anzulegen oder zu importieren. Projekte, für die dich ein Admin freischaltet, erscheinen hier von selbst.</p>${n ? `<p>Auf diesem Handy ${n === 1 ? 'liegt noch ein Projekt, das' : `liegen noch ${n} Projekte, die`} nicht für dein Konto freigegeben ${n === 1 ? 'ist' : 'sind'}. <button class="lnk" data-a="rest">Ansehen</button></p>` : ''}</div>`; },
    /** Alles ansehen, was nicht auf der Startseite steht. Inhalte anderer Konten bekommt nur ein Admin zu sehen, etwa nach einem neu aufgesetzten Server. */
    rest() {
      const { dead, foreign } = aside(), item = (p, x) => `<button type="button" data-r="${esc(p.id)}">${ic(x)}${esc(p.name)}</button>`;
      const f = dialog('Nicht auf der Startseite', `${dead.length ? `<h3>Nicht mehr mit dir geteilt</h3><div class="menu">${dead.map(r => item(r.project, 'cloudoff')).join('')}</div>` : ''}${foreign.length ? `<h3>Von anderen Konten</h3>${cloud.isAdmin ? `<div class="menu">${foreign.map(p => item(p, 'users')).join('')}</div>` : ''}<p class="hint">${foreign.length === 1 ? 'Ein Projekt gehört zu einem anderen Konto. Es erscheint' : `${foreign.length} Projekte gehören zu anderen Konten. Sie erscheinen`} wieder, sobald sich dieses Konto hier anmeldet.</p>` : ''}`); $('[data-x]', f).textContent = 'Fertig';
      f.onclick = e => { const id = e.target.closest('[data-r]')?.dataset.r, p = app.projects.get(id); if (!id) return; if (!p) return online.menu(id); dialog(p.name, '<p>Dieses Projekt liegt nur auf diesem Handy und gehört zu einem anderen Konto. Wenn du es übernimmst, steht es auf deiner Startseite.</p>', () => { claim(id); ui.home(); }, 'Übernehmen'); };
    },
    has: id => cloud.recs.has(id) || (!!cloud.entry(id) && !app.projects.has(id)),
    async open(id) {
      let r = cloud.recs.get(id);
      if (!r) { toast('Projekt wird geladen …'); try { r = await cloud.fetchProject(id, keepNew() && !alone.has(id) && cloud.entry(id)?.mine !== false); } catch (e) { return toast(e.message); } if (app.project) return; }
      admin.left(); ui.open(r.project, r); if (cloud.mine(r)) cloud.watch(r); badge();
    },
    menu(id) {
      const r = cloud.recs.get(id), e = cloud.entry(id), lead = r?.lead || e?.lead, name = r?.project.name || e?.name, on = r && cloud.mine(r), it = (k, i, t, c = '') => `<button type="button" data-m="${k}" class="${c}">${ic(i)}${t}</button>`;
      const f = dialog(name, `<div class="menu">${r ? '' : it('keep', 'phone', 'Kopie auf dem Handy speichern')}${on && canEdit(cloud.perms(r), 'meta', null, 'name') ? it('ren', 'pen', 'Umbenennen') : ''}${on ? (r.keep ? it('drop', 'phone', 'Offline-Kopie entfernen') : it('keep', 'phone', 'Kopie auf dem Handy speichern')) : ''}${r ? it('own', 'copy', r.dead ? 'Als eigenes Projekt behalten' : 'Als eigenes Offline-Projekt kopieren') + it('exp', 'share', 'Exportieren') : ''}${on && lead ? it('off', 'cloudoff', 'Offline nehmen, nur auf diesem Handy') : ''}${on && lead ? it('del', 'trash', 'Online-Projekt löschen', 'red') : ''}${r && !on ? it('rm', 'trash', 'Kopie vom Handy löschen', 'red') : ''}</div>`);
      f.onclick = async ev => {
        const m = ev.target.closest('[data-m]')?.dataset.m; if (!m) return; const done = t => { closeDialog(); ui.home(); if (t) toast(t); };
        if (m === 'exp') return ui.exportDialog(r.project);
        if (m === 'ren') return dialog('Umbenennen', field('name', 'Name', name), g => { r.project.name = g.elements.name.value.trim() || name; cloud.store(r); cloud.sync(r).catch(() => {}); ui.home(); }, 'Speichern');
        if (m === 'keep') { copyOf(id, true); if (r) { r.keep = true; cloud.store(r); return done('Kopie gespeichert. Das Projekt öffnet sich jetzt auch ohne Verbindung.'); } closeDialog(); toast('Kopie wird geladen …'); try { await cloud.fetchProject(id, true); done('Kopie gespeichert. Das Projekt öffnet sich jetzt auch ohne Verbindung.'); } catch (e) { toast(e.message); } return; }
        if (m === 'drop') { if (r.pending) return toast('Erst müssen deine Änderungen übertragen sein.'); copyOf(id, false); r.keep = false; cloud.store(r); cloud.recs.delete(id); return done('Offline-Kopie entfernt. Online ist alles noch da.'); }
        if (m === 'own') { if (!r.dead) { toast('Einen Moment …'); await cloud.fetchPhotos(r).catch(e => toast(`Nicht alle Fotos sind dabei: ${e.message}`)); } const p = structuredClone(cloud.full(r)); if (!r.dead) { p.id = M.uid(); p.name += ' (Kopie)'; } else cloud.detach(r); ui.putLocal(p); claim(p.id); return done('Liegt jetzt als eigenes Projekt auf dem Handy.'); }
        if (m === 'rm') return dialog('Kopie löschen?', `<p>Die Kopie von „${esc(name)}“ wird vom Handy gelöscht.${r.pending ? ` <b>${r.pending} deiner Änderungen wurden nie übertragen und gehen verloren.</b>` : ''}</p>`, () => { cloud.detach(r); Br.remove(id); ui.home(); }, 'Löschen', true);
        const take = m === 'off'; dialog(take ? 'Projekt offline nehmen?' : 'Online-Projekt löschen?', `<p>${take ? `„${esc(name)}“ gibt es danach nur noch auf diesem Handy. Alle anderen verlieren den Zugriff.` : `„${esc(name)}“ wird für alle vom Server gelöscht. Ein Admin kann es aus dem Papierkorb zurückholen.`}</p>`, g => {
          const er = $('.err'); er.textContent = 'Einen Moment …'; (async () => { try { if (take) { await cloud.sync(r); await cloud.fetchPhotos(r); } await cloud.removeOnline(r); const p = structuredClone(cloud.full(r)); cloud.detach(r); if (take) { ui.putLocal(p); claim(p.id); } else Br.remove(id); done(take ? 'Das Projekt ist jetzt offline.' : 'Online-Projekt gelöscht.'); } catch (e) { er.textContent = e.message; } })(); return 'Einen Moment …';
        }, take ? 'Offline nehmen' : 'Löschen', true);
      };
    },
    publishItem: p => `<button type="button" data-m="pub">${ic(later.has(p.id) ? 'cloudoff' : 'cloud')}${later.has(p.id) ? 'Doch nicht online stellen' : 'Online stellen'}</button>`,
    publish(p) {
      if (later.has(p.id)) { setLater(p.id, false); closeDialog(); ui.home(); return toast(`„${p.name}“ bleibt nur auf diesem Handy.`); } if (!cloud.account.user.canCreate) return toast('Dein Konto darf keine Projekte online stellen. Frag einen Admin.');
      const f = dialog('Online stellen', `<p>„${esc(p.name)}“ wird auf ${esc(host())} gespeichert. Wer mitarbeiten darf, legt ein Admin fest. Eine Kopie bleibt auf dem Handy.</p>`, () => {
        const er = $('.err', f), end = t => { closeDialog(); ui.home(); toast(t); }; goOnline(p).then(() => end(`„${p.name}“ ist jetzt online.`), e => { if (later.has(p.id)) { return end(`Gerade keine Verbindung. „${p.name}“ geht online, sobald der Server erreichbar ist.`); } er.isConnected ? (er.textContent = trouble(e)) : toast(trouble(e)); }); return 'Wird hochgeladen …';
      }, 'Online stellen');
    },
    loggedIn: () => cloud.loggedIn,
    account: () => (cloud.locked ? passwort() : cloud.net === 'pin' ? login() : cloud.loggedIn ? account() : login()),
    /** Nach dem Start: Wer sein eigenes Passwort noch nicht festgelegt hat, wird gleich danach gefragt. */
    resume() { if (cloud.locked) passwort(); },
    settings: () => `${cloud.isAdmin ? `<h3>Verwaltung</h3>${admin.entries()}` : ''}<h3>Konto</h3><button type="button" class="btn wide" data-acc>${ic('user')}${cloud.loggedIn ? `${esc(cloud.account.user.name)} auf ${esc(host())}` : HOME ? 'Anmelden' : 'Mit Server verbinden'}</button>${cloud.account ? `<label class="tg"><span>Online-Projekte von selbst auf dem Handy speichern</span><input type="checkbox" name="keep" ${keepNew() ? 'checked' : ''}></label>` : ''}${cloud.loggedIn && !cloud.locked && Object.values(aside()).some(a => a.length) ? '<button type="button" class="btn ghost wide" data-rest>Projekte, die nicht auf der Startseite stehen</button>' : ''}`,
    setKeep: v => { note(KEEP, v ? '1' : '0'); if (v) cloud.fill(); },
    leave() { cloud.leave(); app.rec = null; setTimeout(() => cloud.refresh().catch(() => {}), 1500); },
    rebase: (p, n) => (n < app.log.length ? applyOps(p, app.log.slice(n)) : p),
    start(account, wraps) { cloud.restore(account, wraps); cloud.refresh().catch(() => {}); setInterval(() => !app.project && !document.hidden && cloud.refresh().catch(() => {}), 60000); },
    dialog: team
  };
  const host = () => (cloud.account?.server || '').replace(/^https:\/\//, '');

  // ---- Anzeige im Editor ----
  function badge() {
    ui.rights(); const b = $('[data-b=cloud]'); if (!b) return; b.hidden = !app.rec; if (!app.rec) return; const r = app.rec, ok = cloud.mine(r) && cloud.net === 'online', o = others();
    b.innerHTML = ic(ok ? 'cloud' : 'cloudoff') + (r.pending && !ok ? `<em class="w">${r.pending > 99 ? '99+' : r.pending}</em>` : o.length ? `<em>${o.length + 1}</em>` : '');
    b.setAttribute('aria-label', ok ? (o.length ? `Online mit ${names(o)}` : 'Online') : 'Keine Verbindung'); const s = $('#team'); if (s) { s.innerHTML = teamHtml(); $('#pm').innerHTML = rightsHtml(r); }
  }
  const teamHtml = () => { const r = app.rec, ok = cloud.mine(r) && cloud.net === 'online', o = others(); return `<p><b>${r.dead ? 'Dieses Projekt ist nicht mehr mit dir geteilt.' : ok ? (r.pending ? 'Änderungen werden übertragen.' : 'Alles übertragen.') : cloud.net === 'login' ? 'Bitte neu anmelden.' : cloud.net === 'pin' ? 'Dieser Server hat einen anderen Prüfcode als bisher. Es wird nichts gesendet.' : cloud.net === 'change' ? 'Lege erst dein eigenes Passwort fest.' : 'Keine Verbindung. Du kannst normal weiterarbeiten.'}</b><br>${r.dead ? (r.pending ? `${r.pending} ${r.pending === 1 ? 'Änderung wurde' : 'Änderungen wurden'} nicht mehr übertragen. ` : '') + 'Über das Projekt-Menü auf der Startseite kannst du es als eigenes Projekt behalten. ' : !ok && r.pending ? changes(r.pending) + '. ' : ''}Letzter Abgleich: ${when(r.at)}.</p><p>${o.length ? `Gerade dabei: ${esc(names(o))}.` : ok ? 'Gerade ist niemand sonst im Projekt.' : ''}</p>`; };
  const rightsHtml = r => { const p = cloud.perms(r); return Object.entries(AREAS).map(([k, n]) => `<span>${esc(n)}</span><b class="l${p[k] ?? 0}">${LV[p[k] ?? 0]}</b>`).join(''); };
  function team() {
    const r = app.rec, guest = cloud.entry(r.project.id)?.mine === false, f = dialog('Zusammenarbeit', `<div id="team">${teamHtml()}</div>${guest ? '<p class="hint">Du siehst dieses Projekt als Admin. Auf deine Startseite kommt es, wenn du es dir in der Verwaltung unter „Projekte“ zuteilst.</p>' : `<label class="tg"><span>Kopie auf dem Handy behalten</span><input type="checkbox" name="keep" ${r.keep ? 'checked' : ''}></label>`}<h3>Deine Rechte</h3><div class="pm" id="pm">${rightsHtml(r)}</div><button type="button" class="btn wide" data-now ${r.dead ? 'hidden' : ''}>${['login', 'pin'].includes(cloud.net) ? 'Neu anmelden' : cloud.net === 'change' ? 'Passwort festlegen' : 'Jetzt abgleichen'}</button>`);
    f.parentNode.dataset.free = 1; $('[data-x]', f).textContent = 'Fertig'; if (!guest) f.elements.keep.onchange = e => { r.keep = e.target.checked; copyOf(r.project.id, r.keep); cloud.store(r); };
    $('[data-now]', f).onclick = async e => { if (['login', 'pin', 'change'].includes(cloud.net)) return online.account(); const b = e.currentTarget; b.disabled = true; try { await cloud.sync(r); } catch (x) { toast(x.message); } b.disabled = false; badge(); };
  }

  // ---- Anmelden, Konto beantragen, Konto ----
  const pw = (n, l) => ui.secret(n, l, `autocomplete="${n === 'pw' ? 'current-password' : 'new-password'}"`);
  const busyWin = (title, body, run, okText) => { // Aktion mit Netz: Fenster bleibt bei einem Fehler offen
    let busy = false; return dialog(title, body, g => { if (busy) return 'Einen Moment …'; const er = $('.err', g), bad = run(g.elements, true); if (typeof bad === 'string') return bad; busy = true; bad.then(() => er.isConnected && closeDialog(), e => (er.isConnected ? (er.textContent = e.message) : toast(e.message))).finally(() => (busy = false)); return 'Einen Moment …'; }, okText);
  };
  const plain = a => (a?.server || '').replace(/^https:\/\//, ''), bare = s => s.trim().replace(/#.*$/, '').toLowerCase();

  /** v: { srv, us, pass, name, neu } vorausgefüllt; hit: schon erkannter Server; go: gleich absenden. Der voreingestellte Server steht nur als Zeile da, das Adressfeld erscheint auf Wunsch. */
  function login(then, v = {}, hit = null, go = false) {
    const a = cloud.account; let neu = !!v.neu, busy = false;
    const title = HOME ? 'Anmelden' : 'Mit Server verbinden', f = dialog(title, `<div class="ro2" data-home hidden><span class="t"><b>Server</b><small>${esc(bare(HOME))}</small></span><button type="button" class="btn sm">Ändern</button></div><div class="sv">${field('srv', 'Adresse des Servers oder Einladung', v.srv ?? (plain(a) || HOME), '', 'placeholder="IP-Adresse oder Name" inputmode="url" autocapitalize="off" spellcheck="false"')}${HOME ? '<button type="button" class="btn ghost wide" data-std>Voreingestellten Server nehmen</button>' : ''}</div><div class="nm" hidden>${field('nm', 'Dein Name', v.name || '', '', 'placeholder="So sehen dich die anderen"')}</div>${field('us', 'Benutzername', v.us ?? a?.user?.user ?? '', '', 'placeholder="oder ganze Einladung einfügen" autocapitalize="off" spellcheck="false"')}${pw('pw', 'Passwort')}<div class="ot" hidden>${field('otp', 'Sechsstelliger Code aus deiner Code-App', '', '', 'inputmode="numeric" maxlength="10"')}</div>${a ? '' : '<p class="hint st">Neu eingerichteter Server? Melde dich mit dem Benutzernamen und dem Startpasswort aus der Compose-Datei an.</p>'}<button type="button" class="btn ghost wide" data-neu></button>`, g => {
      if (busy) return 'Einen Moment …'; const E = g.elements, val = n => E[n].value.trim(), er = $('.err', g), now = { srv: val('srv'), us: val('us'), pass: E.pw.value, name: val('nm'), neu };
      if (!now.srv) return 'Bitte die Adresse des Servers eintragen, z. B. die IP-Adresse.'; if (!now.us || !now.pass || (neu && !now.name)) return 'Bitte alle Felder ausfüllen.'; if (neu && now.pass.length < 10) return 'Das Passwort braucht mindestens 10 Zeichen.';
      busy = true; (async () => {
        try {
          if (!hit) { const r = await cloud.reach(now.srv, neu ? '' : now.pass); if (!er.isConnected) return; if (r.info.api > 1) throw new Error('Der Server ist neuer als die App. Bitte die App aktualisieren.'); if (r.how === 'ask') return compare(r, () => login(then, now, r, true), () => login(then, now)); hit = r; }
          if (neu) { if (hit.info.registration === false) throw new Error('Auf diesem Server legt nur ein Admin neue Konten an.'); await cloud.register(hit.server, { user: now.us, name: now.name, password: now.pass }, hit.pin); if (er.isConnected) dialog('Zugang beantragt', '<p>Ein Admin muss dein Konto noch freischalten. Danach kannst du dich hier mit Benutzername und Passwort anmelden.</p>'); return; }
          const pass = hit.password ?? now.pass; await cloud.login(hit.server, now.us, pass, Br.device(), $('.ot', g).hidden ? '' : val('otp').replace(/\s/g, ''), hit.pin); if (er.isConnected) { closeDialog(); if (!app.project) ui.home(); } // von der Anmeldeseite aus ist die Startseite schon da
          const done = () => { if (app.rec && cloud.mine(app.rec)) cloud.watch(app.rec); if (typeof then === 'function') then(); else toast(`Angemeldet als ${cloud.account.user.name}`); }; if (cloud.locked) passwort(pass, then ? done : null); else done();
        } catch (e) { // Konto mit Anmeldung in zwei Schritten: erst jetzt nach dem Code fragen
          if (er.isConnected) { er.textContent = e.message; if (e.code === 'otp' || e.code === 'otp_wrong') { $('.ot', g).hidden = false; g.elements.otp.value = ''; g.elements.otp.focus(); } }
        } finally { busy = false; }
      })(); return 'Verbindung wird aufgebaut …';
    }, 'Anmelden'), E = f.elements;
    const std = on => { $('[data-home]', f).hidden = !on; $('.sv', f).hidden = on; }, isHome = () => !!HOME && bare(E.srv.value) === bare(HOME); std(isHome());
    $('[data-home] button', f).onclick = () => { std(false); E.srv.select(); }; if (HOME) $('[data-std]', f).onclick = () => { hit = null; E.srv.value = HOME; std(true); };
    // Eine ganze Einladung füllt alle Felder, egal in welchem der beiden sie landet
    const take = el => { const i = invitation(el.value); if (!i) return; hit = null; E.us.value = i.user; if (i.server) { E.srv.value = i.server; std(isHome()); } if (i.password) E.pw.value = i.password; };
    E.srv.oninput = () => { hit = null; take(E.srv); }; E.us.oninput = () => take(E.us);
    E.pw.oninput = () => { if (hit?.password != null) hit = null; };
    const mode = () => { $('.nm', f).hidden = !neu; const st = $('.st', f); if (st) st.hidden = neu; $('h2', f).textContent = neu ? 'Zugang beantragen' : title; $('footer .pri', f).textContent = neu ? 'Beantragen' : 'Anmelden'; $('[data-neu]', f).textContent = neu ? 'Ich habe schon ein Konto' : 'Noch kein Konto? Zugang beantragen'; $('.err', f).textContent = ''; };
    f.parentNode.dataset.free = 1; mode(); $('[data-neu]', f).onclick = () => { neu = !neu; mode(); }; if (v.pass) E.pw.value = v.pass; if (go) f.requestSubmit();
  }
  /** Unbekannter Server: Ein Mensch vergleicht den Prüfcode, bevor die App ein Passwort sendet. */
  function compare(r, yes, no) {
    const f = dialog(r.changed ? 'Der Server hat sich geändert' : 'Ist das der richtige Server?', `<p>${r.changed ? 'Unter dieser Adresse antwortet ein Server mit einem anderen Prüfcode als bisher. Das ist nur richtig, wenn er neu aufgesetzt wurde. Frag den Admin.' : 'Mit diesem Server war die App noch nie verbunden. Vergleiche den Prüfcode mit dem in der App eines Admins. Er steht dort in den Einstellungen unter „Zugang für andere“.'}</p><pre class="code big">${codeOf(r.pin)}</pre><p class="hint">Sind die Codes verschieden, brich ab. Mit einer Einladung vom Admin entfällt dieser Schritt.</p>`, () => { yes(); }, 'Code ist gleich'); $('[data-x]', f).onclick = e => { e.stopPropagation(); no(); };
  }

  // ---- Passwort und Anmeldung in zwei Schritten ----
  /** old: gerade eingegebenes Startpasswort. Solange eins gilt, lässt der Server nichts anderes zu. */
  function passwort(old = null, then) {
    const first = cloud.locked, f = busyWin(first ? 'Lege dein eigenes Passwort fest' : 'Passwort ändern', `${first ? '<p class="hint">Das Startpasswort gilt nur für die erste Anmeldung.</p>' : ''}${old == null ? pw('pw', first ? 'Startpasswort' : 'Bisheriges Passwort') : ''}${pw('n1', 'Neues Passwort, mindestens 10 Zeichen')}${pw('n2', 'Neues Passwort wiederholen')}`, E => {
      const n = E.n1.value; if (n.length < 10) return 'Das neue Passwort braucht mindestens 10 Zeichen.'; if (n !== E.n2.value) return 'Die beiden neuen Passwörter sind verschieden.';
      return cloud.password(old ?? E.pw.value, n).then(() => { closeDialog(); toast(first ? 'Passwort festgelegt' : 'Passwort geändert. Andere Geräte müssen sich neu anmelden.'); if (!first) return; if (then) then(); else if (cloud.isAdmin && !app.project) admin.open(); });
    }, first ? 'Festlegen' : 'Ändern'); if (first) { f.parentNode.dataset.free = 1; const x = $('[data-x]', f); x.textContent = 'Abmelden'; x.onclick = online.leaveAccount; }
  }
  function otp(then = () => {}) {
    const u = () => cloud.account.user, ask = pw('pw', 'Zur Sicherheit dein Passwort'), set = v => { u().otp = v; cloud.saveAccount(); then(); };
    if (u().otp) return busyWin('Zwei Schritte ausschalten?', `<p>Danach reicht zum Anmelden wieder das Passwort.</p>${ask}`, E => cloud.api('POST', '/otp/off', { password: E.pw.value }).then(() => { set(false); toast('Ausgeschaltet'); }), 'Ausschalten');
    busyWin('Anmeldung in zwei Schritten', `<p>Beim Anmelden fragt der Server dann zusätzlich nach einem Code. Du brauchst dafür eine Code-App, zum Beispiel Google Authenticator oder Aegis.</p>${ask}`, E => cloud.api('POST', '/otp/start', { password: E.pw.value }).then(r => {
      const f = busyWin('Code-App verbinden', `<button type="button" class="btn wide" data-c>${ic('phone')}In der Code-App auf diesem Handy öffnen</button><p class="hint">Oder diesen Schlüssel dort von Hand eintragen, zeitbasiert mit sechs Stellen:</p><pre class="code">${esc(r.secret.match(/.{1,4}/g).join(' '))}</pre>${field('code', 'Code aus der Code-App', '', '', 'inputmode="numeric" maxlength="7"')}<p class="hint">Deine anderen Geräte werden danach einmal abgemeldet.</p>`, G => cloud.api('POST', '/otp/confirm', { code: G.code.value }).then(() => { set(true); toast('Anmeldung in zwei Schritten ist an'); }), 'Einschalten'); f.parentNode.dataset.free = 1; $('[data-c]', f).onclick = () => Br.codeApp(r.uri);
    }), 'Weiter');
  }
  function account() {
    const a = cloud.account, f = dialog(a.user.name, `<p class="hint">Angemeldet als ${esc(a.user.user)} auf ${esc(host())}</p><div class="menu"><button type="button" data-k="pw">${ic('key')}Passwort ändern</button><button type="button" data-k="otp">${ic('lock')}Anmeldung in zwei Schritten<small>${a.user.otp ? 'an' : 'aus'}</small></button><button type="button" data-k="out" class="red">${ic('x')}Abmelden</button></div>`); $('[data-x]', f).textContent = 'Fertig';
    f.onclick = e => { const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return;
      if (k === 'pw') passwort(); if (k === 'otp') otp(admin.on ? admin.load : undefined);
      if (k === 'out') { const n = [...cloud.recs.values()].reduce((s, r) => s + (r.pending || 0), 0); dialog('Abmelden?', `<p>Ohne Anmeldung lässt sich die App nicht nutzen, und für die nächste brauchst du eine Verbindung zum Server.${cloud.net === 'online' ? '' : ' <b>Die fehlt gerade.</b>'}</p><p>Alle Projekte bleiben auf dem Handy.${n ? ` <b>${changes(n)}.</b> Sie werden nach der nächsten Anmeldung übertragen.` : ''}</p>`, () => { cloud.logout().then(() => { ui.home(); toast('Abgemeldet'); }); }, 'Abmelden', true); }
    };
  }
  const admin = (online.admin = setupAdmin(cloud, ui, { otp, menu: account, project: id => online.open(id) }));
  return online;
}

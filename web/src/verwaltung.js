// Verwaltung des Servers für Admins: Benutzer, Projekte und Rechte, Backup, Updates, Protokoll, Einstellungen.
// Die Liste der Seiten steht in den Einstellungen der App. Aufgeklappt und Tablet: dieselbe Liste auch links (einklappbar), Seite rechts.
import * as Br from './bridge.js';
import { fileName } from './export.js';
import { SERVER, codeOf, inviteOf, isPreset, startPassword } from './vertrauen.js';
import { BASE } from './update.js';
import { $, esc } from './util.js';

const APP = BASE + 'Raumader.apk'; // immer die neueste Version
const MINI = 'raumader.verwaltung.schmal', HOUR = 60;
const date = t => (t ? new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' Uhr' : 'nie');
const ago = t => { if (!t) return 'noch nie'; const m = Math.round((Date.now() - t) / 6e4), h = Math.round(m / HOUR), d = Math.round(m / HOUR / 24); return m < 2 ? 'gerade eben' : m < HOUR ? `vor ${m} Minuten` : h < 24 ? `vor ${h} ${h === 1 ? 'Stunde' : 'Stunden'}` : d < 2 ? 'gestern' : d < 30 ? `vor ${d} Tagen` : `am ${new Date(t).toLocaleDateString('de-DE')}`; };
const size = b => (b > 1e9 ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB' : b > 1e6 ? (b / 1e6).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');
const n = (z, one, many) => `${z} ${z === 1 ? one : many}`, init = s => esc((s || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase());
const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'], KIND = { zeitplan: 'Zeitplan', manuell: 'Von Hand', update: 'Vor Update', vorher: 'Vor Wiederherstellung' };
const LV = [['eyeoff', 'ausgeblendet'], ['eye', 'nur ansehen'], ['pen', 'bearbeiten']];
const PRESETS = { all: ['Alles bearbeiten', () => 2], view: ['Nur ansehen', () => 1], el: ['Elektriker', a => (['strom', 'licht', 'daten'].includes(a) ? 2 : 1)], sa: ['Sanitär und Heizung', a => (['wasser', 'heizung'].includes(a) ? 2 : 1)], bau: ['Räume aufnehmen', a => (['raeume', 'oeffnungen'].includes(a) ? 2 : 1)] };
const TYPES = { smb: ['NAS', 'NAS im Netzwerk (SMB)', 'drive'], sftp: ['Zweiter Server', 'Anderer Server (SFTP)', 'server'], webdav: ['WebDAV', 'WebDAV, z. B. Nextcloud', 'cloud'] };
const LOAD = { users: ['/admin/users', '/admin/projects'], projects: ['/admin/projects', '/admin/users'], backup: ['/admin/backup'], update: ['/admin/update'], log: ['/admin/log'], settings: ['/admin/settings'] };
const TITLE = { start: 'Hinweise', users: 'Benutzer', projects: 'Projekte', backup: 'Backup', update: 'Server-Updates', log: 'Protokoll', settings: 'Zugang für andere' };
const ICON = { start: 'board', users: 'users', projects: 'folder', backup: 'archive', update: 'refresh', log: 'scroll', settings: 'share' };

/** ui: Helfer aus main.js, konto: { passwort(), otp(), menu() } aus online.js */
export function setupAdmin(cloud, ui, konto) {
  const { ic, field, toast } = ui, S = { on: false, tab: 'start', root: 'start', then: null, data: [], o: null, open: new Set(), logTab: 'conflicts', busy: '' };
  const api = (m, p, b, ms) => cloud.api(m, p, b, ms ? { ms } : {}), root = $('#app'), wide = () => document.documentElement.classList.contains('wide'), me = () => cloud.account.user;
  const host = () => cloud.account.server.replace(/^https:\/\//, '');

  // ---- Bausteine ----
  const toggle = (name, label, on, sub = '', x = '') => `<label class="tg"><span>${label}${sub ? `<small>${sub}</small>` : ''}</span><input type="checkbox" role="switch" name="${name}" ${on ? 'checked' : ''} ${x}></label>`;
  const line = (icon, title, sub, tag, end) => `${icon.length > 2 ? `<span class="av q">${ic(icon)}</span>` : `<span class="av">${icon}</span>`}<span class="t"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>${tag || ''}${ic(end)}`;
  /** Aufklappbarer Abschnitt; key merkt, ob er offen ist. */
  const fold = (key, icon, title, sub, body, tag) => `<details class="fo" data-k="${esc(key)}" ${S.open.has(key) ? 'open' : ''}><summary>${line(icon, title, sub, tag, 'down')}</summary><div class="fb">${body}</div></details>`;
  /** Gleiche Zeile, öffnet aber ein eigenes Fenster. */
  const door = (act, icon, title, sub, tag) => `<button class="fo" data-d="${act}">${line(icon, title, sub, tag, 'next')}</button>`;
  const note = (c, icon, title, text, act, label) => `<div class="nt ${c}">${ic(icon)}<div><b>${title}</b><p>${text}</p>${act ? `<button class="btn sm" ${act}>${label}</button>` : ''}</div></div>`;
  const row = (title, sub, end) => `<div class="ro2"><span class="t"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>${end || ''}</div>`;
  const tag = (c, t) => `<em class="tag ${c}">${t}</em>`, btn = (act, t, icon, c = '', x = '') => `<button type="button" class="btn sm ${c}" data-d="${act}" ${x}>${icon ? ic(icon) : ''}${t}</button>`;
  const pass = (name, label, x = 'autocomplete="current-password"') => ui.secret(name, label, x);
  /** Fenster mit Aktion: bleibt bei einem Fehler offen und zeigt ihn. ok gibt false zurück, wenn das Fenster offen bleiben soll. */
  function win(title, body, ok, okText = 'Speichern', danger) {
    let busy = false; const f = ui.dialog(title, body, ok && (g => {
      if (busy) return 'Einen Moment …'; busy = true; const er = $('.err', g), say = t => er.isConnected && (er.textContent = t);
      (async () => { try { const r = await ok(g.elements, say); if (er.isConnected) r === false ? say('') : ui.closeDialog(); } catch (e) { er.isConnected ? say(e.message) : toast(e.message); } busy = false; })(); return 'Einen Moment …';
    }), okText, danger); if (!ok) $('[data-x]', f).textContent = 'Schließen'; return f;
  }
  const ask = (title, text, okText, fn, danger = true) => win(title, `<p>${text}</p>`, fn, okText, danger);
  const act = async (fn, ok) => { try { const r = await fn(); if (ok) toast(ok); return r ?? true; } catch (e) { toast(e.message); return null; } };
  /** Auswahl aus einer Liste in einem eigenen Fenster. */
  const pick = (title, items, empty, cb) => { const f = win(title, items.length ? `<div class="menu">${items.map((i, k) => `<button type="button" data-i="${k}">${i.icon ? ic(i.icon) : `<span class="av">${init(i.name)}</span>`}${esc(i.name)}</button>`).join('')}</div>` : `<p class="hint">${empty}</p>`); f.onclick = e => { const b = e.target.closest('[data-i]'); if (b) { ui.closeDialog(); cb(items[+b.dataset.i]); } }; };

  // ---- Rahmen ----
  /** then: wohin es nach dem Schließen geht, etwa zurück in die Einstellungen. */
  function open(tab = 'start', then = null) { Object.assign(S, { on: true, tab, root: tab, then, data: [], o: cloud.overview }); frame(); load(); }
  function frame() {
    let mini = false; try { mini = localStorage[MINI] === '1'; } catch { /* egal */ }
    root.className = 'adm'; root.onclick = click;
    root.innerHTML = `<header class="bar"><button class="ib" data-d="back" aria-label="Zurück">${ic('back')}</button><div class="ttl"><b></b><small>${SERVER}</small></div><button class="ib" data-d="reload" aria-label="Neu laden">${ic('refresh')}</button></header><div class="ad ${mini ? 'mini' : ''}"><nav class="an"></nav><main class="ap"><div class="pg"></div></main></div><div id="toast" role="status"></div>`;
    root.onchange = change; root.ontoggle = null; $('.ap').addEventListener('toggle', e => { const k = e.target.dataset?.k; if (k) S.open[e.target.open ? 'add' : 'delete'](k); }, true); draw();
  }
  const close = (then = null) => { S.on = false; root.onchange = null; ui.home(); then?.(); };
  const warn = o => (o ? { start: todo(o).length, users: o.pending, backup: !o.backup.on || (o.backup.last && !o.backup.last.ok) || !o.backup.saved ? '!' : 0, update: o.update.status?.failed ? '!' : 0 } : {});
  const entries = () => { const w = warn(cloud.overview); return `<div class="menu adml">${Object.entries(TITLE).filter(([k]) => k !== 'start' || w.start).map(([k, t]) => `<button type="button" data-adm="${k}">${ic(ICON[k])}${t}${w[k] ? `<em>${w[k]}</em>` : ''}${ic('next')}</button>`).join('')}</div>`; };
  function draw() {
    if (!S.on) return; const o = S.o, b = o?.backup, u = o?.update, ad = $('.ad'); ad.dataset.tab = S.tab; $('.adm .ttl b').textContent = wide() ? 'Verwaltung' : TITLE[S.tab];
    const sub = o ? { start: todo(o).length ? `${todo(o).length} offen` : 'Alles in Ordnung', users: o.pending ? `${o.pending} ${o.pending === 1 ? 'wartet' : 'warten'} auf Freischaltung` : o.online.length ? `Gerade aktiv: ${o.online.join(', ')}` : `${o.users} angelegt, gerade niemand aktiv`, projects: `${n(o.projects, 'Projekt', 'Projekte')} online`, backup: !b.on ? 'Automatik ist ausgeschaltet' : b.last && !b.last.ok ? 'Letztes Backup unvollständig' : b.lastGood ? `Zuletzt ${ago(b.lastGood)}` : 'Noch kein Backup', update: `Version ${u.version}${u.auto ? ', automatisch' : ''}`, log: o.conflicts ? `${n(o.conflicts, 'Überschneidung', 'Überschneidungen')} in 7 Tagen` : 'Wer hat was geändert', settings: 'Einladung und Prüfcode' } : {};
    const w = { ...warn(o), start: 0 };
    $('.an').innerHTML = Object.entries(TITLE).map(([k, t]) => `<button data-tab="${k}" ${k === S.tab ? 'aria-current="page"' : ''} aria-label="${t}">${ic(ICON[k])}<span class="t"><b>${t}</b><small>${esc(sub[k] || '')}</small></span>${w[k] ? `<em>${w[k]}</em>` : ''}${ic('next')}</button>`).join('') + `<button class="fold" data-d="mini" aria-label="Menü ein- oder ausklappen">${ic('panel')}<span class="t"><b>Menü einklappen</b></span></button>`;
  }
  const body = html => { if (S.on) $('.pg').innerHTML = html; };
  async function load() {
    const tab = S.tab, need = LOAD[tab] || [];
    try {
      const [o, ...r] = await Promise.all([api('GET', '/admin/overview'), ...need.map(p => api('GET', p))]); if (!S.on || S.tab !== tab) return; cloud.overview = S.o = o; S.data = r;
      draw(); body(PAGES[tab](...r));
    } catch (e) {
      if (!S.on || S.tab !== tab) return; if (!cloud.isAdmin) { close(); return toast(e.message); }
      body(note('red', 'cloudoff', 'Das hat nicht geklappt', esc(e.message), 'data-d="reload"', 'Erneut versuchen'));
    }
  }
  function go(tab) { S.tab = tab; S.data = []; draw(); body(tab === 'start' && S.o ? PAGES.start() : '<p class="hint">Wird geladen …</p>'); $('.ap').scrollTop = $('.ad').scrollTop = 0; load(); }
  const back = () => { if (!wide() && S.tab !== S.root) go(S.root); else close(S.then); };

  const PAGES = {};
  // ---- Übersicht: nur, was zu tun ist. Antippen führt direkt hin. ----
  PAGES.start = () => { const l = todo(S.o); return l.length ? `<div class="td">${l.join('')}</div>` : note('grn', 'okc', 'Alles in Ordnung', 'Es gibt gerade nichts zu tun.'); };
  function todo(o) {
    const b = o.backup, u = o.update, L = [], N = (c, icon, t, s, x) => L.push(`<button class="${c}" ${x || ''}>${ic(icon)}<span class="t"><b>${t}</b><small>${s}</small></span>${x ? ic('next') : ''}</button>`), tab = k => `data-tab="${k}"`;
    if (o.pending) N('', 'userplus', o.pending === 1 ? 'Eine Person wartet auf Freischaltung' : `${o.pending} Personen warten auf Freischaltung`, 'Erst danach ist eine Anmeldung möglich.', tab('users'));
    if (!b.saved) N('red', 'key', 'Sichere den Wiederherstellungs&shy;schlüssel', 'Alle Backups sind verschlüsselt. Geht der Server kaputt, brauchst du diesen Schlüssel.', 'data-d="bkey"');
    if (b.last && !b.last.ok) N('red', 'alert', 'Das letzte Backup ist nicht vollständig', b.last.results.filter(r => !r.ok).map(r => `${esc(r.name)}: ${esc(r.error)}`).join('<br>'), tab('backup'));
    if (!b.on) N('red', 'alert', 'Das automatische Backup ist ausgeschaltet', 'Ohne Backup sind die Projekte bei einem Defekt verloren.', tab('backup')); else if (!b.external) N('', 'drive', 'Backups liegen nur auf diesem Server', 'Mit einem NAS oder zweiten Server überstehen sie auch einen Ausfall.', tab('backup'));
    if (!me().otp) N('', 'lock', 'Schütze dein Admin-Konto', 'Mit der Anmeldung in zwei Schritten reicht ein gestohlenes Passwort nicht aus.', 'data-d="otp"');
    if (u.status?.failed) N('red', 'alert', 'Ein Server-Update ist fehlgeschlagen', 'Der Server läuft mit der vorherigen Version weiter.', tab('update')); if (!u.updater) N('', 'refresh', 'Automatische Updates laufen nicht', 'Der Update-Dienst auf dem Server meldet sich nicht.', tab('update'));
    if (o.disk && o.disk.free < 2e9) N('red', 'drive', 'Der Speicherplatz auf dem Server wird knapp', `Noch ${size(o.disk.free)} frei.`);
    return L;
  }

  // ---- Rechte ----
  const areas = () => S.data.find(d => d.areas)?.areas || {}, user = id => S.data.flatMap(d => d.users || []).find(u => u.id === id), project = id => S.data.flatMap(d => d.projects || []).find(p => p.id === id);
  const summary = m => { if (m.lead) return 'Projektleitung, darf alles'; const A = areas(), l = v => Object.keys(A).filter(a => m.areas[a] === v), e = l(2), h = l(0), t = x => x.map(a => A[a]).join(', '); return e.length === Object.keys(A).length ? 'Darf alles bearbeiten' : [e.length ? 'Bearbeitet ' + t(e) : 'Nur ansehen', h.length ? 'ausgeblendet: ' + t(h) : ''].filter(Boolean).join('; '); };
  function rights(p, u, m) {
    const self = u.id === me().id, url = `/admin/projects/${p.id}/members/${u.id}`, done = () => { load(); if (self) cloud.refresh().catch(() => {}); };
    if (u.role === 'admin') return m ? ask('Zuteilung entfernen?', `„${esc(p.name)}“ steht danach nicht mehr auf der Startseite von ${esc(u.name)}. Öffnen dürfen Admins das Projekt weiterhin, über die Verwaltung.`, 'Entfernen', async () => { await api('DELETE', url); done(); }) : act(() => api('PUT', url, { lead: true, areas: {} }), self ? 'Steht jetzt auf deiner Startseite' : `${u.name} sieht das Projekt jetzt auf der Startseite`).then(r => r && done());
    const A = areas(), st = { lead: !!m?.lead, areas: { ...Object.fromEntries(Object.keys(A).map(a => [a, 1])), ...m?.areas } };
    const f = win(u.name, `<p class="hint">Rechte in „${esc(p.name)}“</p><div class="r"></div>${m ? `<button type="button" class="btn ghost wide red" data-rm>Zugriff entfernen</button>` : ''}`, async () => { await api('PUT', url, st); toast('Rechte gespeichert'); load(); }, m ? 'Speichern' : 'Zuteilen'), r = $('.r', f);
    const paint = () => { r.innerHTML = toggle('lead', 'Projektleitung', st.lead, 'Darf alles bearbeiten und das Projekt löschen') + (st.lead ? '' : `<div class="chips" role="group" aria-label="Vorlagen">${Object.entries(PRESETS).map(([k, [t, fn]]) => `<button type="button" data-p="${k}" aria-pressed="${Object.keys(A).every(a => st.areas[a] === fn(a))}">${t}</button>`).join('')}</div>${Object.entries(A).map(([a, t]) => `<div class="rg"><span><b>${esc(t)}</b><small>${LV[st.areas[a]][1]}</small></span><div class="seg" role="group" aria-label="${esc(t)}">${LV.map(([i, l], v) => `<button type="button" data-ar="${a}" data-v="${v}" aria-pressed="${st.areas[a] === v}" aria-label="${l}" ${a === 'raeume' && !v ? 'disabled' : ''}>${ic(i)}</button>`).join('')}</div></div>`).join('')}<p class="hint">Räume und Wände bleiben immer sichtbar, weil alles andere daran hängt.</p>`); };
    paint(); r.onclick = e => { const b = e.target.closest('button'); if (b?.dataset.p) for (const a in A) st.areas[a] = PRESETS[b.dataset.p][1](a); else if (b?.dataset.ar) st.areas[b.dataset.ar] = +b.dataset.v; else return; paint(); };
    r.onchange = e => { if (e.target.name === 'lead') { st.lead = e.target.checked; paint(); } };
    if (m) $('[data-rm]', f).onclick = () => ask('Zugriff entfernen?', `${esc(u.name)} sieht „${esc(p.name)}“ danach nicht mehr. Eine Offline-Kopie auf dem Gerät kann der Server nicht löschen.`, 'Entfernen', async () => { await api('DELETE', url); load(); });
  }
  const member = (pid, uid, name, m) => `<button class="ro2" data-d="rights" data-p="${pid}" data-u="${uid}"><span class="t"><b>${esc(name)}</b><small>${esc(summary(m))}</small></span>${ic('pen')}</button>`;

  // ---- Benutzer ----
  PAGES.users = ({ users }) => {
    const wait = users.filter(u => u.status === 'pending'), rest = users.filter(u => u.status !== 'pending');
    return `<button class="btn pri top" data-d="newuser">${ic('userplus')}Benutzer anlegen</button>${wait.map(u => `<div class="nt"><span class="av">${init(u.name)}</span><div><b>${esc(u.name)}</b><p>${esc(u.user)} hat ${ago(u.created)} Zugang beantragt.</p>${btn('activate', 'Freischalten', 'check', 'pri', `data-u="${u.id}"`)}${btn('deluser', 'Ablehnen', '', '', `data-u="${u.id}"`)}</div></div>`).join('')}` +
      rest.map(u => { const self = u.id === me().id, x = `data-u="${u.id}"`; return fold('u' + u.id, init(u.name), esc(u.name) + (self ? ' (du)' : ''), `${esc(u.user)}, ${u.seen ? `zuletzt aktiv ${ago(u.seen)}` : 'noch nie angemeldet'}`,
        `<h3>Projekte</h3>${u.role === 'admin' ? '<p class="hint">Admins dürfen alle Projekte öffnen. Auf der Startseite stehen nur eigene und zugeteilte.</p>' : ''}${u.projects.map(p => member(p.project, u.id, p.name, p)).join('') || (u.role === 'admin' ? '' : '<p class="hint">Noch keinem Projekt zugeteilt.</p>')}${u.role === 'admin' ? '' : toggle('canCreate', 'Darf eigene Projekte online stellen', u.canCreate, '', x)}` +
        `<div class="bs">${btn('addproject', 'Projekt zuteilen', 'plus', 'pri', x)}${self ? btn('konto', 'Mein Konto', 'user') : btn('user', 'Konto verwalten', 'gear', '', x)}</div>`,
        u.status === 'blocked' ? tag('red', 'Gesperrt') : u.role === 'admin' ? tag('', 'Admin') : ''); }).join('');
  };
  function userMenu(u) {
    const it = (k, i, t, c = '', s = '') => `<button type="button" data-m="${k}" class="${c}">${ic(i)}${t}${s ? `<small>${s}</small>` : ''}</button>`, id = '/admin/users/' + u.id, set = (o, t) => act(() => api('PATCH', id, o), t).then(r => r && load());
    const f = win(u.name, `<div class="menu">${it('name', 'pen', 'Name ändern')}${it('pw', 'key', 'Neues Startpasswort')}${it('dev', 'phone', 'Angemeldete Geräte', '', u.devices.length)}${u.otp ? it('otp', 'lock', 'Zwei Schritte zurücksetzen') : ''}${it('role', 'users', u.role === 'admin' ? 'Adminrechte entziehen' : 'Zum Admin machen')}${it('block', u.status === 'blocked' ? 'check' : 'x', u.status === 'blocked' ? 'Entsperren' : 'Sperren')}${it('del', 'trash', 'Löschen', 'red')}</div>`);
    f.onclick = e => { const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return; const N = esc(u.name);
      if (m === 'name') win('Name ändern', field('name', 'Name', u.name), async g => { await api('PATCH', id, { name: g.name.value }); load(); });
      if (m === 'pw') ask('Neues Startpasswort?', `Das bisherige Passwort von ${N} gilt dann nicht mehr und alle Geräte werden abgemeldet. Beim nächsten Anmelden legt ${N} wieder ein eigenes fest.`, 'Erzeugen', async () => { const p = startPassword(); await api('PATCH', id, { password: p }); load(); invite(u, p); }, false);
      if (m === 'dev') { const g = win('Angemeldete Geräte', u.devices.map(d => row(esc(d.device || 'Unbekanntes Gerät'), `zuletzt ${ago(d.seen)}`, `<button type="button" class="btn sm" data-dev="${d.id}">Abmelden</button>`)).join('') || '<p class="hint">Gerade ist kein Gerät angemeldet.</p>'); g.onclick = async e => { const b = e.target.closest('[data-dev]'); if (b && (await act(() => api('DELETE', `${id}/devices/${b.dataset.dev}`), 'Gerät abgemeldet'))) { b.closest('.ro2').remove(); load(); } }; }
      if (m === 'otp') ask('Zwei Schritte zurücksetzen?', `${N} meldet sich danach nur mit dem Passwort an. Nur nutzen, wenn die Code-App verloren ist.`, 'Zurücksetzen', async () => { await api('PATCH', id, { otpOff: true }); load(); });
      if (m === 'role') { const up = u.role !== 'admin'; ask(up ? 'Zum Admin machen?' : 'Adminrechte entziehen?', up ? `${N} darf danach alles: Benutzer, Projekte, Rechte und Backup.` : `${N} sieht danach nur noch zugeteilte Projekte.`, up ? 'Zum Admin machen' : 'Entziehen', async () => { await api('PATCH', id, { role: up ? 'admin' : 'user' }); load(); }, !up); }
      if (m === 'block') { ui.closeDialog(); u.status === 'blocked' ? set({ status: 'active' }, 'Entsperrt') : set({ status: 'blocked' }, 'Gesperrt und überall abgemeldet'); }
      if (m === 'del') A.deluser({ u: u.id });
    };
  }
  /** Alles, was die Person zum Anmelden braucht. Die App liest den Text beim Einfügen in das Adressfeld wieder aus. */
  function invite(u, pw) {
    const a = cloud.account, preset = isPreset(a.server), paste = u || a.pin || !preset, text = `Zugang zu Raumader\n\nApp laden: ${APP}\n\n${paste ? 'In der App „Anmelden“ antippen und diese ganze Nachricht in das Feld „Benutzername“ einfügen.' : 'In der App „Anmelden“ antippen.'}\n${preset ? (a.pin ? `\nPrüfcode: ${codeOf(a.pin)}` : '') : `\nAdresse: ${inviteOf(a.server, a.pin)}`}${u ? `\nBenutzername: ${u.user}\nStartpasswort: ${pw}\n\nBeim ersten Anmelden legst du ein eigenes Passwort fest.` : '\n\nDanach „Zugang beantragen“ antippen.'}`;
    win(u ? `Einladung für ${u.name}` : 'Einladung', `<pre class="code">${esc(text)}</pre><p class="hint">${u ? 'Schick sie nur an diese Person. Das Startpasswort gilt bis zur ersten Anmeldung und wird danach nicht mehr angezeigt.' : 'Neue Konten musst du trotzdem erst freischalten.'}</p>`, () => { Br.shareText(text); return false; }, 'Teilen');
  }

  // ---- Projekte ----
  PAGES.projects = ({ projects }) => {
    const live = projects.filter(p => !p.deleted), gone = projects.filter(p => p.deleted);
    return (live.map(p => fold('p' + p.id, 'folder', esc(p.name), `${n(p.members.length, 'Person', 'Personen')}, geändert ${ago(p.updated)}${p.online.length ? `, gerade aktiv: ${esc(p.online.join(', '))}` : ''}`,
      `${p.members.map(m => member(p.id, m.id, m.name, m)).join('') || '<p class="hint">Noch niemand zugeteilt. Admins haben immer Zugriff.</p>'}<div class="bs">${btn('openp', 'Öffnen', 'folder', 'pri', `data-p="${p.id}"`)}${btn('addmember', 'Person zuteilen', 'userplus', '', `data-p="${p.id}"`)}${p.members.some(m => m.id === me().id) ? '' : btn('mine', 'Auf meine Startseite', 'board', '', `data-p="${p.id}"`)}${btn('export', 'Datei speichern', 'save', '', `data-p="${p.id}"`)}${btn('trash', 'Löschen', 'trash', 'red', `data-p="${p.id}"`)}</div>`)).join('') || '<div class="empty">Noch keine Online-Projekte. Wähle auf der Startseite im Menü eines Projekts „Online stellen“, dann erscheint es hier.</div>') +
      (gone.length ? fold('trash', 'trash', 'Papierkorb', `${n(gone.length, 'Projekt', 'Projekte')}, wird nach 30 Tagen geleert`, gone.map(p => row(esc(p.name), `gelöscht ${ago(p.deleted)}`, `${btn('untrash', 'Zurückholen', '', '', `data-p="${p.id}"`)}<button class="ib red" data-d="final" data-p="${p.id}" aria-label="Endgültig löschen">${ic('trash')}</button>`)).join('')) : '');
  };

  // ---- Backup ----
  PAGES.backup = b => {
    const l = b.runs[0], bad = r => r.results.filter(x => !x.ok).map(x => `<br>${esc(x.name)}: ${esc(x.error)}`).join('');
    return `<button class="btn pri top" data-d="run" ${b.running ? 'disabled' : ''}>${ic('archive')}${b.running ? 'Backup läuft …' : 'Jetzt sichern'}</button>` +
      (b.running ? note('', 'refresh', 'Backup läuft', esc(b.state)) : l ? note(l.ok ? 'grn' : 'red', l.ok ? 'okc' : 'alert', l.ok ? 'Letztes Backup war erfolgreich' : 'Letztes Backup ist nicht vollständig', date(l.at) + bad(l)) : '') +
      door('sched', 'clock', 'Zeitplan', b.on ? `${b.days.length === 7 ? 'Täglich' : b.days.map(d => DAYS[d - 1]).join(', ')} um ${esc(b.time)} Uhr, ${n(b.keep, 'Backup wird', 'Backups werden')} aufbewahrt` : 'Ausgeschaltet', b.on ? '' : tag('red', 'Aus')) +
      fold('bt', 'drive', 'Speicherorte', ['Dieser Server', ...b.targets.map(t => esc(t.name) + (t.on ? '' : ' (aus)'))].join(', '), `${row('Dieser Server', 'Immer aktiv')}${b.targets.map(t => row(esc(t.name), `${esc(TYPES[t.type]?.[1] || t.type)}${t.on ? '' : ', ausgeschaltet'}`, btn('target', 'Ändern', '', '', `data-t="${t.id}"`))).join('')}<div class="bs">${btn('newtarget', 'NAS oder Server hinzufügen', 'plus', 'pri')}</div>`) +
      door('pull', 'save', 'NAS holt selbst ab', b.pull ? 'Eingerichtet' : 'Für ein NAS zu Hause hinter dem Router') +
      door('bkey', 'key', 'Wiederherstellungs&shy;schlüssel', b.saved ? 'Gesichert, alle Backups sind verschlüsselt' : 'Bitte jetzt sichern', b.saved ? '' : tag('red', 'Offen')) +
      fold('bf', 'archive', 'Vorhandene Backups', b.files.length ? `${b.files.length} auf diesem Server` : 'Noch keine', b.files.map(f => row(date(f.at), `${KIND[/-([a-z]+)\.rmb$/.exec(f.name)?.[1]] ?? ''}, ${size(f.size)}`, `<button class="ib" data-d="bfile" data-f="${esc(f.name)}" aria-label="Datei speichern">${ic('save')}</button>${btn('restore', 'Einspielen', '', '', `data-f="${esc(f.name)}"`)}`)).join('') + `<div class="bs">${btn('upload', 'Backupdatei vom Handy einspielen', 'upload')}</div>`) +
      (b.runs.length ? fold('bl', 'scroll', 'Verlauf', 'Die letzten Läufe', b.runs.map(r => row(date(r.at), `${KIND[r.kind] ?? esc(r.kind)}: ${r.results.map(x => esc(x.name) + (x.ok ? '' : ' (' + esc(x.error) + ')')).join(', ')}`, r.ok ? tag('grn', 'Gut') : tag('red', 'Fehler'))).join('')) : '');
  };
  function schedule(b) {
    const mine = Intl.DateTimeFormat().resolvedOptions().timeZone, zones = [...new Set([b.tz, mine])];
    win('Zeitplan', `${toggle('on', 'Automatisch sichern', b.on)}<h3>Wochentage</h3><div class="days">${DAYS.map((d, i) => `<label><input type="checkbox" name="day" value="${i + 1}" ${b.days.includes(i + 1) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div><div class="two">${field('time', 'Uhrzeit', b.time, '', 'type="time" required')}${field('keep', 'Aufbewahren', b.keep, '', 'type="number" min="1" max="365" required')}</div>${zones.length > 1 ? `<label class="f"><span>Zeitzone</span><span class="in"><select name="tz">${zones.map(z => `<option>${esc(z)}</option>`).join('')}</select></span></label>` : ''}<p class="hint">Ältere Backups über die Anzahl hinaus werden gelöscht.</p>`,
      async g => { await api('PUT', '/admin/backup/schedule', { on: g.on.checked, days: [...g.day].filter(d => d.checked).map(d => +d.value), time: g.time.value, keep: +g.keep.value, tz: g.tz?.value || b.tz }); toast('Zeitplan gespeichert'); load(); });
  }
  function target(t) {
    const neu = !t.id, no = 'autocapitalize="off" spellcheck="false"';
    const f = win(neu ? TYPES[t.type][1] : t.name, field('name', 'Bezeichnung', t.name ?? TYPES[t.type][0]) + (t.type === 'webdav' ? field('url', 'Adresse', t.url, '', `placeholder="https://" inputmode="url" ${no}`) : field('host', 'IP-Adresse oder Name', t.host, '', `placeholder="${t.type === 'smb' ? 'z. B. 192.168.178.20' : 'z. B. backup.example.de'}" ${no}`)) +
      (t.type === 'smb' ? field('share', 'Name der Freigabe', t.share, '', `placeholder="z. B. backup" ${no}`) : '') + field('path', 'Ordner, der schon da ist (leer: oberste Ebene)', t.path, '', no) + `<div class="two">${field('user', 'Benutzer', t.user, '', no)}${pass('pass', t.hasPass ? 'Passwort (leer: bleibt)' : 'Passwort', 'autocomplete="new-password"')}</div>${t.type === 'webdav' ? '' : field('port', 'Port (leer: Standard)', t.port, '', 'inputmode="numeric"')}${neu ? '' : toggle('on', 'Aktiv', t.on)}<p class="hint">${t.type === 'smb' ? 'Das NAS muss vom Server aus erreichbar sein, etwa über VPN. Steht es zu Hause hinter dem Router, nimm „NAS holt selbst ab“. ' : ''}Beim Speichern wird eine kleine Testdatei geschrieben und wieder gelöscht.</p>${neu ? '' : '<button type="button" class="btn ghost wide red" data-rm>Speicherort entfernen</button>'}`,
      async g => { const o = { id: t.id, type: t.type, on: g.on ? g.on.checked : true }; for (const k of ['name', 'url', 'host', 'port', 'share', 'path', 'user', 'pass']) if (g[k]) o[k] = g[k].value; await api('POST', '/admin/backup/targets', o, 90000); toast('Verbindung klappt, Speicherort gespeichert'); S.open.add('bt'); load(); }, 'Prüfen und speichern');
    if (!neu) $('[data-rm]', f).onclick = () => ask('Speicherort entfernen?', 'Die dort liegenden Backups bleiben erhalten.', 'Entfernen', async () => { await api('DELETE', '/admin/backup/targets/' + t.id); load(); });
  }
  const RESTORE = '<p>Alle Projekte, Benutzer und Einstellungen werden durch den Stand aus dem Backup ersetzt. Der jetzige Stand wird vorher gesichert.</p><p class="hint">Noch nicht übertragene Änderungen auf den Handys bleiben erhalten. Alle müssen sich eventuell neu anmelden.</p>';
  const restored = r => { cloud.takePin(r.pin); close(); toast('Backup eingespielt'); cloud.refresh().catch(() => {}); };
  /** Befehl für den Aufgabenplaner des NAS. Der Schlüssel des Servers wird mitgeprüft, sonst ginge der Abholschlüssel an jeden. */
  const pullCommand = key => { const { server, pin } = cloud.account, tls = pin ? `-k --pinnedpubkey "sha256//${btoa(String.fromCharCode(...pin.match(/../g).map(h => parseInt(h, 16))))}" ` : ''; return `cd /volume1/backup && curl ${tls}-fsS -OJ -H "Authorization: Bearer ${key}" ${server}/api/backup/latest`; };
  async function makePull() { const r = await api('POST', '/admin/backup/pull', {}), c = pullCommand(r.key); load(); win('NAS holt selbst ab', `<p>Lege auf dem NAS im Aufgabenplaner eine tägliche Aufgabe mit diesem Befehl an und passe den Ordner am Anfang an.</p><pre class="code">${esc(c)}</pre><p class="hint">Der Befehl wird nur jetzt angezeigt. Wähle eine Uhrzeit nach dem Backup. Alte Dateien löscht das NAS nicht von selbst.</p>`, () => { Br.shareText(c); return false; }, 'Teilen'); }

  // ---- Updates, Protokoll, Einstellungen ----
  PAGES.update = u => { const s = u.status; return (s?.failed ? note('red', 'alert', 'Das letzte Update ist fehlgeschlagen', 'Die vorherige Version läuft weiter. Diese Version wird übersprungen, die nächste wieder versucht.') : '') + (s?.error ? note('red', 'alert', 'Die Suche nach Updates hat nicht geklappt', 'Der Server versucht es in 15 Minuten wieder.') : '') + (u.updater ? '' : note('', 'alert', 'Der Update-Dienst meldet sich nicht', 'Starte auf dem Server den Container „updater“ neu.')) +
    `<div class="cd">${row(`Version ${esc(u.version)}`, s?.checked ? 'Zuletzt gesucht ' + ago(s.checked * 1000) : 'Noch nicht nach Updates gesucht', s?.available ? tag('or', 'Update da') : s?.checked && !s.error ? tag('grn', 'Aktuell') : '')}${toggle('auto', 'Automatisch aktualisieren', u.auto, 'Neue Versionen werden alle 15 Minuten gesucht und gleich eingespielt')}<div class="bs">${s?.available ? btn('install', 'Jetzt aktualisieren', 'save', 'pri') : ''}${btn('check', 'Jetzt suchen', 'refresh', '', u.updater ? '' : 'disabled')}</div></div><p class="hint">Vor jedem Update wird ein Backup angelegt. Startet die neue Version nicht richtig, kehrt der Server selbst zur alten zurück. Handys arbeiten währenddessen offline weiter. Updates der App findest du auf der Startseite in den Einstellungen.</p>`; };
  const NAMES = { off: 'Abstand', edge: 'Wand', z: 'Höhe', hz: 'Höhenart', sill: 'Brüstung', w: 'Breite', h: 'Höhe', d: 'Tiefe', x: 'x', y: 'y', rot: 'Drehung' };
  const val = o => esc(Object.entries(o ?? {}).map(([k, v]) => (typeof v === 'object' ? (k === 'pts' ? 'andere Form oder Lage' : 'andere Werte') : k === 'room' ? '' : `${NAMES[k] ?? ''} ${v}`.trim())).filter(Boolean).join(', ') || 'leer');
  PAGES.log = ({ log, conflicts }) => `<div class="seg wide" role="group"><button data-lt="conflicts" aria-pressed="${S.logTab !== 'log'}">Überschneidungen</button><button data-lt="log" aria-pressed="${S.logTab === 'log'}">Verwaltung</button></div>` + (S.logTab === 'log' ? (log.length ? `<div class="cd">${log.map(l => row(esc(l.text), `${esc(l.who)}, ${date(l.at)}`)).join('')}</div>` : '<div class="empty">Noch nichts passiert.</div>')
    : `<p class="hint">Haben zwei Personen dieselbe Angabe geändert, gilt die spätere Änderung. Der andere Wert steht hier.</p>${conflicts.map(c => fold('c' + c.id, 'scroll', `${esc(c.label)}: ${esc(c.field)}`, `${esc(c.pname)}, ${date(c.at)}`, row('Gilt: ' + val(c.kept), 'von ' + esc(c.winner)) + row('Verworfen: ' + val(c.lost), 'von ' + esc(c.loser)))).join('') || '<div class="empty">Bisher keine Überschneidungen.</div>'}`);
  PAGES.settings = s => { const a = cloud.account; return `<div class="cd">${row('Serveradresse', `${esc(host())}<br>Nur Admins sehen sie.`)}${row('Prüfcode', a.pin ? codeOf(a.pin) : 'Nicht nötig, das Zertifikat ist anerkannt')}<div class="bs">${btn('invite', 'Einladung teilen', 'share', 'pri')}</div>${toggle('registration', 'Zugang in der App beantragen', s.registration, 'Neue Konten schaltet trotzdem erst ein Admin frei')}${toggle('defaultCreate', 'Neue Benutzer dürfen Projekte online stellen', s.defaultCreate, 'Lässt sich je Benutzer ändern')}</div>`; };

  // ---- Aktionen ----
  const A = {
    back, reload: () => load(), mini: () => { const on = $('.ad').classList.toggle('mini'); try { localStorage[MINI] = on ? '1' : '0'; } catch { /* egal */ } },
    otp: () => konto.otp(load), konto: () => konto.menu(), invite: () => invite(),
    newuser: () => { const f = win('Benutzer anlegen', field('name', 'Name', '', '', 'placeholder="z. B. Anna Beispiel"') + field('user', 'Benutzername', '', '', 'autocapitalize="off" spellcheck="false"') + toggle('admin', 'Ist Admin', false, 'Darf alles, auch Benutzer und Backup') + '<p class="hint">Danach bekommst du eine Einladung mit Startpasswort zum Verschicken.</p>', async g => { const u = { name: g.name.value.trim(), user: g.user.value.trim() }, p = startPassword(), r = await api('POST', '/admin/users', { ...u, password: p, role: g.admin.checked ? 'admin' : 'user' }); S.open.add('u' + r.id); load(); invite(u, p); }, 'Anlegen'), g = f.elements; g.name.focus(); let own = false; g.user.oninput = () => (own = true); g.name.oninput = () => { if (!own) g.user.value = g.name.value.trim().split(/\s+/)[0].toLowerCase().replace(/[^\p{L}\p{N}._-]/gu, ''); }; },
    user: d => userMenu(user(d.u)), rights: d => { const p = project(d.p); rights(p, user(d.u), p.members.find(m => m.id === d.u)); },
    activate: async d => { const u = user(d.u); if (!(await act(() => api('PATCH', '/admin/users/' + d.u, { status: 'active' }), `${u.name} ist freigeschaltet`))) return; S.open.add('u' + d.u); await load(); if (S.data[1]?.projects.some(p => !p.deleted)) A.addproject(d); },
    deluser: d => { const u = user(d.u), w = u.status === 'pending'; ask(w ? 'Anfrage ablehnen?' : 'Benutzer löschen?', w ? `Das beantragte Konto von ${esc(u.name)} wird entfernt.` : `${esc(u.name)} kann sich danach nicht mehr anmelden. Die Arbeit in den Projekten bleibt erhalten.`, w ? 'Ablehnen' : 'Löschen', async () => { await api('DELETE', '/admin/users/' + d.u); load(); }); },
    addproject: d => { const u = user(d.u); pick(`Welches Projekt für ${u.name}?`, S.data[1].projects.filter(p => !p.deleted && !p.members.some(m => m.id === u.id)).map(p => ({ ...p, icon: 'folder' })), 'Es gibt kein weiteres Online-Projekt.', p => rights(p, u)); },
    addmember: d => { const p = project(d.p); pick(`Wen zu „${p.name}“?`, S.data[1].users.filter(u => u.status === 'active' && !p.members.some(m => m.id === u.id)), 'Alle freigeschalteten Benutzer sind schon zugeteilt.', u => rights(p, u)); },
    openp: d => konto.project(d.p), mine: d => rights(project(d.p), me()),
    export: d => { const p = project(d.p); act(async () => { if (await cloud.file(`/admin/projects/${p.id}/export`, { name: fileName(p.name) + '.raumader.json', mime: 'application/json' })) toast('Gespeichert'); }); },
    trash: d => { const p = project(d.p); ask('Projekt löschen?', `„${esc(p.name)}“ kommt für 30 Tage in den Papierkorb und ist für alle nicht mehr sichtbar.`, 'Löschen', async () => { await api('DELETE', '/projects/' + p.id); load(); cloud.refresh().catch(() => {}); }); },
    untrash: async d => { if (await act(() => api('POST', `/admin/projects/${d.p}/restore`, {}), 'Projekt zurückgeholt')) { load(); cloud.refresh().catch(() => {}); } },
    final: d => { const p = project(d.p); ask('Endgültig löschen?', `„${esc(p.name)}“ lässt sich danach nur noch aus einem Backup holen.`, 'Endgültig löschen', async () => { await api('DELETE', `/admin/projects/${p.id}/final`); load(); }); },
    run: async (d, b) => { b.disabled = true; toast('Backup läuft'); const r = await act(() => api('POST', '/admin/backup/run', {}, 600000)); if (r) toast(r.ok ? 'Backup fertig' : 'Backup nicht vollständig'); load(); },
    sched: () => schedule(S.data[0]), target: d => target(S.data[0].targets.find(t => t.id === d.t)), newtarget: () => pick('Wohin sichern?', Object.entries(TYPES).map(([type, [, name, icon]]) => ({ type, name, icon })), '', t => target({ type: t.type })),
    pull: () => { const on = S.data[0].pull, f = win('NAS holt selbst ab', `<p>Ein NAS zu Hause ist vom Internet aus meist nicht erreichbar. Dann holt es sich das neueste Backup selbst, zum Beispiel mit dem Aufgabenplaner von Synology oder QNAP. Am Router musst du nichts öffnen.</p>${on ? '<p class="hint">Mit einem neuen Befehl gilt der bisherige nicht mehr.</p><button type="button" class="btn ghost wide red" data-off>Abschalten</button>' : ''}`, async () => { await makePull(); }, on ? 'Neuen Befehl erzeugen' : 'Einrichten'); if (on) $('[data-off]', f).onclick = async () => { ui.closeDialog(); if (await act(() => api('DELETE', '/admin/backup/pull'), 'Abgeschaltet')) load(); }; },
    bkey: () => { const f = win('Wiederherstellungsschlüssel', `<p>Auf diesem Server spielst du Backups ohne Eingabe ein. Auf einem neuen Server brauchst du diesen Schlüssel. Ohne ihn sind die Backups verloren.</p>${pass('pw', 'Zur Sicherheit dein Passwort')}<button type="button" class="btn ghost wide" data-own>Eigenen Schlüssel festlegen</button>`, async g => {
      const r = await api('POST', '/admin/backup/key', { password: g.pw.value }); win('Wiederherstellungsschlüssel', `<p>Schreib ihn auf oder speichere ihn im Passwortmanager, nicht nur auf diesem Server.</p><pre class="code big">${esc(r.key)}</pre>`, async () => { await api('PUT', '/admin/backup/key/saved', {}); toast('Schlüssel gesichert'); load(); }, 'Ich habe ihn gesichert'); }, 'Anzeigen');
      $('[data-own]', f).onclick = () => win('Eigenen Schlüssel festlegen', `${pass('p1', 'Schlüssel oder Satz, mindestens 10 Zeichen', 'autocomplete="new-password"')}${pass('p2', 'Wiederholen', 'autocomplete="new-password"')}<p class="hint">Gilt ab dem nächsten Backup. Ältere Backups brauchen weiter den alten Schlüssel, bewahre beide auf.</p>`, async g => { if (g.p1.value !== g.p2.value) throw new Error('Die beiden Eingaben sind verschieden.'); await api('PUT', '/admin/backup/password', { password: g.p1.value }); toast('Schlüssel festgelegt'); load(); }); },
    bfile: d => act(async () => { if (await cloud.file('/admin/backup/files/' + d.f, { name: d.f, onStart: () => toast('Backup wird geladen') })) toast('Backup gespeichert'); }),
    restore: d => win('Backup einspielen?', RESTORE + pass('pw', 'Wiederherstellungsschlüssel (leer: der aktuelle)', 'autocomplete="off"'), async g => { restored(await api('POST', '/admin/backup/restore', { name: d.f, password: g.pw.value || undefined }, 600000)); }, 'Einspielen', true),
    upload: () => win('Backupdatei einspielen?', RESTORE + pass('pw', 'Wiederherstellungsschlüssel (leer: der dieses Servers)', 'autocomplete="off"'), async (g, say) => { say('Bitte die Backupdatei auswählen.'); const r = await cloud.file('/admin/backup/upload', { headers: { 'X-Backup-Password': encodeURIComponent(g.pw.value) }, onStart: () => say('Wird hochgeladen und eingespielt …') }); if (!r) return false; restored(r); }, 'Datei auswählen', true),
    check: async (d, b) => { b.disabled = true; if (await act(() => api('POST', '/admin/update/now', {}), 'Suche läuft')) setTimeout(() => S.on && S.tab === 'update' && load(), 12000); else b.disabled = false; },
    install: async (d, b) => { b.disabled = true; if (await act(() => api('POST', '/admin/update/now', { install: true }), 'Update startet, der Server ist gleich kurz weg')) setTimeout(() => S.on && S.tab === 'update' && load(), 45000); }
  };
  function click(e) {
    const b = e.target.closest('button'); if (!b || b.closest('#dlg')) return; const { tab, d, lt } = b.dataset;
    if (tab) go(tab); else if (lt) { S.logTab = lt; body(PAGES.log(...S.data)); } else if (d) A[d]?.(b.dataset, b);
  }
  async function change(e) {
    const t = e.target, v = t.checked, k = t.name; if (t.closest('#dlg')) return; const p = { canCreate: () => api('PATCH', '/admin/users/' + t.dataset.u, { canCreate: v }), auto: () => api('PUT', '/admin/update', { auto: v }), registration: () => api('PUT', '/admin/settings', { registration: v }), defaultCreate: () => api('PUT', '/admin/settings', { defaultCreate: v }) }[k];
    if (p && !(await act(p, 'Gespeichert'))) t.checked = !v;
  }
  // Von selbst auffrischen, aber nie unter einem offenen Fenster oder einer Eingabe
  setInterval(() => { if (S.on && !document.hidden && !$('#dlg') && (['start', 'users'].includes(S.tab) || S.data[0]?.running)) load(); }, 20000);
  addEventListener('resize', () => S.on && draw());

  return {
    open, entries, get on() { return S.on; }, load,
    /** Zahl der Wartenden oder ein Ausrufezeichen, wenn Backup oder Update fehlgeschlagen sind. */
    mark: () => { const o = cloud.overview; return o ? o.pending || ((o.backup.last && !o.backup.last.ok) || o.update.status?.failed ? '!' : '') : ''; }, left() { S.on = false; root.onchange = null; },
    /** Zurück-Taste; true, wenn die Verwaltung sie verbraucht hat. */
    back() { if (!S.on) return false; back(); return true; }
  };
}

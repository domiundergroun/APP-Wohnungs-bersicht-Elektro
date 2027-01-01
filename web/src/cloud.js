// Online-Projekte: Anmeldung, Projektliste, Abgleich und Offline-Kopien. Ohne Oberfläche, damit alles testbar bleibt.
// Ein Online-Projekt ist lokal ein Datensatz { project, state, hidden, keep, server, user, … }; die Rechenregeln stehen in abgleich.js.
import { newState, stamp, prepare, finish, diff, toFlat, fromFlat, setGroups, fullPerms, canEdit } from './abgleich.js';
import { FORMAT, VERSION, takeHidden, withHidden, allPhotos } from './model.js';
import { address, nonce, proof, serverUrl } from './vertrauen.js';
export { serverUrl };

export const WRAP = 'raumader-online';
export class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const OFFLINE = 'Keine Verbindung zum Server.', STRANGE = 'Unter dieser Adresse antwortet kein Raumader-Server.', OTHER = 'Dieser Server hat einen anderen Prüfcode als bisher. Die App hat deshalb nichts gesendet.';
const lost = e => (e instanceof ApiError ? e : e?.code === 'pin' ? new ApiError(0, 'pin', OTHER) : new ApiError(0, 'offline', OFFLINE));

/** Verschiebt jemand einen Raum, wandern hier auch Bauteile mit, die er nicht bearbeiten darf. Das rechnet der Server selbst nach, gesendet gäbe es nur eine Ablehnung. */
const own = (state, o) => o.del || o.k === 'meta' || canEdit(state.perms, o.k, o.neu ? o.set : state.shadow.find(s => s.id === o.id)?.d);

/** Fremde Änderungen auf einen gemerkten Stand (Rückgängig-Stapel) übertragen, damit Rückgängig nur die eigenen zurücknimmt. */
export function applyOps(project, ops) {
  const flat = toFlat(project);
  for (const o of ops) {
    if (o.del) { flat.delete(o.id); continue; }
    const t = flat.get(o.id); if (t) { t.d = setGroups(t.d, o.k, o.g, o.set); t.f = o.f; } else if (o.neu) flat.set(o.id, { id: o.id, k: o.k, f: o.f, d: structuredClone(o.set) });
  }
  const { floors, ...head } = project; return fromFlat(flat, head);
}

/** env: { save(id, json), remove(id), saveAccount(obj|null), fetch, probe, download, upload, pics } aus bridge.js, wants(id): von selbst eine Offline-Kopie anlegen?; on: { change(), foreign(rec, ops), note(text), idle() } */
export class Cloud {
  constructor(env, on) { Object.assign(this, { env, on, recs: new Map(), list: [], account: null, net: 'aus', current: null, creating: new Set(), getting: new Map(), patience: env.patience ?? 20000 }); }

  // ---- Laden und Speichern ----
  /** home: fest hinterlegter Server. Hat er eine neue Adresse, ziehen Anmeldung und Kopien mit um. Gesendet wird dort nur etwas, wenn sein Schlüssel noch derselbe ist, ohne gemerkten Schlüssel ist eine neue Anmeldung nötig. */
  restore(account, wraps, home = '') {
    const from = account?.server, moved = !!home && !!from && from !== home; if (moved) { account = { ...account, server: home, ...(account.pin ? {} : { token: '', expired: !!(account.token || account.expired) }) }; wraps = wraps.map(w => (w?.server === from ? { ...w, server: home } : w)); }
    this.account = account?.server ? account : null; this.list = this.account?.list || []; if (this.loggedIn) this.net = 'offline'; else if (this.account?.expired) this.net = 'login';
    for (const w of wraps) if (w?.project?.id && w.state) { const r = { ...w }; r.pending = this.count(r); this.recs.set(w.project.id, r); if (moved && r.server === home) this.store(r); }
    if (moved) this.saveAccount();
  }
  get loggedIn() { return !!this.account?.token; }
  /** Mit einem Startpasswort angemeldet: Bis zum eigenen Passwort lässt der Server nichts anderes zu. */
  get locked() { return this.loggedIn && !!this.account.user.mustChange; }
  get isAdmin() { return this.loggedIn && !this.locked && this.account.user.role === 'admin'; }
  saveAccount() { this.env.saveAccount(this.account ? { ...this.account, list: this.list } : null); }
  /** Gehört die Kopie zum angemeldeten Konto? Nur dann wird abgeglichen. */
  mine(rec) { return this.loggedIn && !this.locked && !rec.dead && this.ours(rec); }
  ours(rec) { return rec.server === this.account?.server && rec.user === this.account.user.id; }
  full(rec) { return withHidden(rec.project, rec.hidden); }
  /** Was noch nicht auf dem Server ist: Änderungen und Fotos (up), deren Bild noch fehlt. */
  count(rec) { const ids = rec.up?.length ? new Set(allPhotos(rec.project).map(o => o.id)) : null; return stamp(rec.state, withHidden(rec.project, rec.hidden || [])) + (ids ? rec.up.filter(i => ids.has(i)).length : 0); }
  /** Nach jeder Bearbeitung und nach jedem Abgleich. Ohne gewünschte Kopie bleibt nur liegen, was noch nicht übertragen ist. */
  store(rec) {
    rec.pending = this.count(rec); const id = rec.project.id;
    if (!rec.keep && !rec.pending && this.current !== rec) { this.env.remove(id); return true; }
    const { project, state, hidden, keep, server, user, lead, dead, at, up } = rec;
    return this.env.save(id, JSON.stringify({ format: WRAP, v: VERSION, id, project, state, hidden, keep, server, user, lead, dead, at, up: up?.length ? up : undefined }));
  }
  perms(rec) { return rec?.state.perms || fullPerms(); }

  // ---- Verbindung ----
  async api(method, path, body, { server = this.account?.server, token = this.account?.token, pin = server === this.account?.server ? this.account?.pin : '', ms = 20000, signal } = {}) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms), stop = () => c.abort(); signal?.addEventListener('abort', stop); let r;
    try {
      r = await this.env.fetch(`${server}/api${path}`, { method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body), signal: c.signal, pin: pin || '', ms });
      const j = await r.json().catch(() => null);
      if (r.ok && j) { if (token && server === this.account?.server) this.setNet('online'); return j; }
      if (!j?.error) throw new ApiError(0, 'offline', r.ok || r.status < 500 ? STRANGE : 'Der Server ist gerade nicht bereit.');
      const e = new ApiError(r.status, j.error, String(j.message || 'Der Server hat die Anfrage abgelehnt.')); throw e;
    } catch (e) {
      const x = lost(e);
      if (token && token === this.account?.token) { if (x.status === 401 && x.code === 'auth') { Object.assign(this.account, { token: '', expired: true }); this.saveAccount(); this.setNet('login'); } else if (x.code === 'change') { this.account.user = { ...this.account.user, mustChange: true }; this.saveAccount(); this.setNet('change'); } else if (!x.status && !signal?.aborted) this.setNet(x.code === 'pin' ? 'pin' : 'offline'); }
      throw x;
    } finally { clearTimeout(t); signal?.removeEventListener('abort', stop); }
  }
  /** online, offline, login: neu anmelden, change: erst eigenes Passwort, pin: fremder Schlüssel, aus: abgemeldet */
  setNet(n) { if (n === 'online' && this.locked) n = 'change'; if (this.net !== n) { this.net = n; this.on.change(); } }
  /**
   * Server unter der getippten Adresse oder Einladung finden und feststellen, ob es der richtige ist, bevor ein Passwort gesendet wird.
   * how: known (schon gemerkt), public (allgemein anerkanntes Zertifikat), code (Prüfcode passt), proof (Server kennt das Startpasswort),
   * ask (unbekannt: Prüfcode von einem Menschen vergleichen lassen; changed, wenn vorher ein anderer galt).
   */
  async reach(text, password) {
    const a = address(text); if (!a) throw new ApiError(0, 'input', 'Bitte die Adresse des Servers prüfen, z. B. die IP-Adresse.'); let err;
    for (const server of a.servers) {
      const old = this.account?.server === server ? this.account.pin || '' : ''; let changed = false;
      if (old && old.startsWith(a.code)) try { return { server, pin: old, how: 'known', info: await this.api('GET', '/info', null, { server, token: '', pin: old, ms: 12000 }) }; } catch (e) { if (e.code !== 'pin') { err ??= e; continue; } changed = true; }
      const n = nonce(), r = await this.env.probe(`${server}/api/info?n=${n}`).catch(() => null); if (!r) { err ??= new ApiError(0, 'offline', OFFLINE); continue; }
      let info = null; try { info = JSON.parse(r.body); } catch { /* kein Raumader-Server */ } if (r.status !== 200 || !info?.api) { err = new ApiError(0, 'offline', STRANGE); continue; }
      const found = { server, pin: r.trusted ? '' : r.pin, info };
      if (a.code) { if (r.pin.startsWith(a.code)) return { ...found, how: 'code' }; throw new ApiError(0, 'pin', 'Der Prüfcode aus der Einladung passt nicht zu diesem Server. Die App hat deshalb nichts gesendet. Frag den Admin nach einer neuen Einladung.'); }
      if (r.trusted) return { ...found, how: 'public' };
      if (info.proof) {
        for (const p of new Set([password, password?.trim()])) if (p && (await proof(p, n, r.pin)) === info.proof) return { ...found, how: 'proof', password: p };
        throw new ApiError(0, 'start', password ? 'Das Startpasswort passt nicht zu diesem Server. Gib es genau so ein, wie es in der Compose-Datei steht.' : 'Auf diesem Server hat sich der Admin noch nicht zum ersten Mal angemeldet.');
      }
      return { ...found, how: 'ask', changed };
    }
    throw err;
  }
  register(server, b, pin) { return this.api('POST', '/register', b, { server, token: '', pin }); }
  async login(server, user, password, device, otp, pin = '') {
    const r = await this.api('POST', '/login', { user, password, device, ...(otp ? { otp } : {}) }, { server, token: '', pin });
    if (this.account?.server !== server || this.account?.user?.id !== r.user.id) this.list = [];
    for (const rec of this.recs.values()) if (rec.user === r.user.id && rec.server !== server) { rec.server = server; this.store(rec); } // dasselbe Konto unter neuer Adresse, etwa nach einem Umzug des Servers
    this.account = { server, pin, token: r.token, user: r.user }; this.overview = null; this.net = this.locked ? 'change' : 'online'; this.saveAccount(); this.on.change(); await this.refresh();
  }
  async password(old, password) { await this.api('POST', '/password', { old, password }); this.account.user = { ...this.account.user, mustChange: false }; this.saveAccount(); this.setNet('online'); if (this.current) this.watch(this.current); this.refresh().catch(() => {}); }
  /** Nach dem Einspielen eines Backups von einem anderen Server gilt dessen Schlüssel. */
  takePin(pin) { if (this.account?.pin && /^[0-9a-f]{64}$/.test(pin || '')) { this.account.pin = pin; this.saveAccount(); } }
  /** Datei laden (name, mime) oder hochladen. null, wenn keine Datei gewählt wurde. */
  async file(path, { name, mime = 'application/octet-stream', headers = {}, onStart }) {
    const a = this.account, url = `${a.server}/api${path}`, h = { Authorization: 'Bearer ' + a.token, ...headers }; let r, j = null;
    try { r = await (name ? this.env.download(url, h, a.pin || '', name, mime, onStart) : this.env.upload(url, h, a.pin || '', onStart)); } catch (e) { if (e.code === 'cancel') return null; throw lost(e); }
    try { j = JSON.parse(r.body); } catch { /* Datei statt Antwort */ } if (r.status >= 200 && r.status < 300) return j ?? {}; throw new ApiError(r.status, j?.error || 'server', String(j?.message || 'Der Server hat die Anfrage abgelehnt.'));
  }
  async logout() { try { await this.api('POST', '/logout', {}, { ms: 5000 }); } catch { /* auch ohne Netz abmelden */ } this.stop(); this.account = { server: this.account.server, pin: this.account.pin, token: '', user: this.account.user }; this.list = []; this.net = 'aus'; this.saveAccount(); this.on.change(); }

  /** Projektliste holen, dann alle Offline-Kopien auf den neuesten Stand bringen und Liegengebliebenes senden. */
  async refresh() {
    if (!this.loggedIn) return; if (this.refreshing) return this.refreshing;
    return (this.refreshing = (async () => {
      try {
        const me = await this.api('GET', '/me'); this.account.user = me.user; if (this.locked) { this.saveAccount(); return this.setNet('change'); }
        const [l, o] = await Promise.all([this.api('GET', '/projects'), this.isAdmin ? this.api('GET', '/admin/overview').catch(() => null) : null]); this.list = await this.marked(l.projects); this.overview = o; this.saveAccount();
        for (const rec of [...this.recs.values()]) if (rec !== this.current && this.entry(rec.project.id)) { // wieder freigegeben, oder auch ein anderes Konto auf diesem Handy arbeitet daran: Dessen Kopie weicht der eigenen, sobald alles übertragen ist
          if (this.ours(rec)) rec.dead = undefined; else if (!rec.pending && !rec.sending) { this.recs.delete(rec.project.id); this.env.remove(rec.project.id); }
        }
        this.on.change();
        for (const rec of [...this.recs.values()]) if (rec !== this.current && this.mine(rec)) {
          if (this.net === 'offline') return; // gleich wieder abgerissen, beim nächsten Mal weiter
          const e = this.list.find(x => x.id === rec.project.id); if (e) rec.lead = e.lead;
          if (rec.pending || !e || e.rev !== rec.state.since || e.epoch !== rec.state.epoch) await this.sync(rec).catch(() => {}); else if (rec.keep && this.env.pics && !this.env.pics.metered()) this.fetchPhotos(rec).catch(() => {});
        }
        for (const rec of [...this.recs.values()]) if (rec !== this.current && this.mine(rec) && this.entry(rec.project.id)?.mine === false && !rec.pending && !rec.sending) { rec.keep = false; this.store(rec); this.recs.delete(rec.project.id); this.on.change(); } // Kopien fremder Projekte, die ein Admin früher von selbst bekam
        this.fill();
      } finally { this.refreshing = null; }
    })());
  }
  /** Admins bekommen vom Server alle Projekte. mine sagt, welche davon sie selbst angelegt haben oder ihnen zugeteilt sind. Server vor 2.3 liefern das nicht mit, dann steht es bei den Mitgliedern. */
  async marked(all) {
    if (!this.isAdmin || all.every(p => typeof p.mine === 'boolean')) return all;
    const id = this.account.user.id, m = await this.api('GET', '/admin/projects').then(r => new Map(r.projects.map(p => [p.id, p.members.some(x => x.id === id)])), () => new Map());
    return all.map(p => ({ ...p, mine: m.get(p.id) ?? this.entry(p.id)?.mine }));
  }
  /** Gehört die Kopie auf die Startseite? Nur eigene und zugeteilte Projekte des angemeldeten Kontos. Was noch nicht übertragen ist, bleibt sichtbar, auch wenn der Zugriff inzwischen entzogen wurde. */
  shows(rec) { const e = this.entry(rec.project.id); return this.ours(rec) ? !!rec.pending || (!rec.dead && e?.mine !== false) : !!e && e.mine !== false; }

  /** Zugeteilte Projekte von selbst aufs Handy holen, damit sie sich später auch ohne Verbindung öffnen. */
  async fill() {
    if (this.filling || !this.env.wants) return; this.filling = true; const open = e => this.net === 'online' && this.loggedIn && !this.recs.has(e.id) && e.mine !== false && !this.creating.has(e.id) && this.env.wants(e.id);
    try { for (const e of [...this.list].sort((a, b) => b.updated - a.updated).slice(0, 40)) if (open(e)) { await this.fetchProject(e.id, true); this.on.change(); } } catch { /* beim nächsten Mal weiter */ } finally { this.filling = false; }
  }

  // ---- Projekte ----
  entry(id) { return this.list.find(e => e.id === id); }
  /** Online-Projekt vom Server holen; keep: Offline-Kopie behalten. */
  fetchProject(id, keep) { // gleichzeitige Anfragen nach demselben Projekt ergeben einen Datensatz
    if (!this.getting.has(id)) this.getting.set(id, this.get(id, keep).finally(() => this.getting.delete(id)));
    return this.getting.get(id).then(rec => { if (keep && !rec.keep) { rec.keep = true; this.store(rec); } return rec; });
  }
  async get(id, keep) {
    const e = this.entry(id), project = { format: FORMAT, v: VERSION, id, name: e?.name || 'Projekt', created: Date.now(), updated: e?.updated || Date.now(), floors: [] };
    const rec = { project, state: newState(), hidden: [], keep, server: this.account.server, user: this.account.user.id, lead: !!e?.lead, fresh: true, pending: 0 };
    await this.sync(rec); if (this.recs.has(id)) return this.recs.get(id); this.recs.set(id, rec); this.store(rec); return rec;
  }
  /** Projekt vom Gerät online stellen. Bearbeitungen während des Hochladens bleiben erhalten. */
  async publish(project) {
    if (this.creating.has(project.id)) return null; this.creating.add(project.id);
    try {
      let made; try { made = await this.api('POST', '/projects', { project }, { ms: 180000 }); }
      catch (e) { // Antwort beim letzten Versuch verloren gegangen? Dann liegt das Projekt schon dort.
        if (e.code !== 'exists') throw e; this.list = (await this.api('GET', '/projects')).projects; if (!this.entry(project.id)?.lead) throw e; made = { id: project.id }; }
      const shell = { ...project, floors: [] }, rec = { project: shell, state: newState(), hidden: [], keep: true, server: this.account.server, user: this.account.user.id, lead: true, fresh: true, pending: 0, up: allPhotos(project).map(o => o.id).filter(i => this.env.pics?.has(i)) };
      await this.sync(rec); rec.project = project; rec.at = Date.now(); this.recs.set(made.id, rec); this.store(rec); this.refresh().catch(() => {}); return rec;
    } finally { this.creating.delete(project.id); }
  }
  /** Löst die Kopie vom Server: danach ein ganz normales Projekt auf dem Gerät. */
  detach(rec) { this.recs.delete(rec.project.id); rec.keep = false; return rec.project; }
  async removeOnline(rec) { await this.api('DELETE', `/projects/${rec.project.id}`); this.list = this.list.filter(e => e.id !== rec.project.id); this.saveAccount(); }

  // ---- Abgleich ----
  /** Meist reicht eine kurze Frist, danach ist die Verbindung tot. Ist sie nur langsam, wächst die Frist mit jedem Versuch. */
  sync(rec) {
    if (rec.busy) { rec.again = true; return rec.busy; }
    const stop = (rec.halt = new AbortController()), limit = () => Math.max(rec.wait ?? 0, this.patience * (rec.fresh ? 3 : 1));
    return (rec.busy = (async () => {
      let ms, t0;
      try {
        do {
          rec.again = false; const { sent, body } = prepare(rec.state, this.full(rec)); body.ops = rec.fresh ? [] : body.ops.filter(o => own(rec.state, o));
          ms = limit(); rec.sent = t0 = Date.now(); const res = await this.api('POST', `/projects/${rec.project.id}/sync`, body, { ms, signal: stop.signal }); rec.sent = 0; rec.wait = Math.min((Date.now() - t0) * 4, this.patience * 12);
          if (rec === this.current) await this.on.idle(); // nicht mitten in eine Ziehbewegung oder Eingabe hinein
          const now = this.full(rec), had = rec.state.can?.length ?? 0, before = toFlat(now), next = finish(rec.state, sent, now, res), ops = rec.fresh ? [] : diff(before, toFlat(next));
          if (rec.fresh || ops.length) { rec.hidden = takeHidden(next); if (ops.length) next.updated = Date.now(); rec.project = next; }
          Object.assign(rec, { fresh: false, lead: res.lead, online: res.online || [], at: Date.now(), dead: undefined, photos: !!res.kinds?.includes('photo') });
          if (rec.state.can.length > had && !rec.fresh && sent) rec.again = true; // der Server kann jetzt mehr: Zurückgehaltenes gleich hinterherschicken
          if (this.recs.get(next.id) === rec) this.store(rec);
          if (ops.length) this.on.foreign(rec, ops);
          const say = [...new Set((res.results || []).map(r => r.message).filter(Boolean))]; if (say.length) this.on.note(say.slice(0, 2).join(' ') + (say.length > 2 ? ` (${say.length - 2} weitere Hinweise)` : ''));
        } while (rec.again);
      } catch (e) {
        if (rec.sent && Date.now() - t0 >= ms) rec.wait = Math.min(ms * 3, this.patience * 12);
        if (this.recs.get(rec.project.id) === rec && (e.code === 'gone' || e.code === 'access')) { rec.dead = e.code; this.store(rec); }
        throw e;
      } finally { rec.busy = null; rec.sent = 0; this.on.change(); }
      this.sendPhotos(rec); if (rec.keep && !this.env.pics?.metered()) this.fetchPhotos(rec).catch(() => {});
    })());
  }

  // ---- Fotos der Wände: die Bilder gehen einzeln hinüber, nachdem der Abgleich das Foto angelegt hat ----
  async picture(rec, id, how) {
    const a = this.account; let r; try { r = await this.env.pics[how](id, `${a.server}/api/projects/${rec.project.id}/photos/${id}`, { Authorization: 'Bearer ' + a.token }, a.pin || ''); } catch (e) { throw lost(e); }
    if (r.status >= 200 && r.status < 300) return; let j = null; try { j = JSON.parse(r.body); } catch { /* keine Antwort von Raumader */ } throw new ApiError(r.status, j?.error || 'server', String(j?.message || 'Der Server hat das Foto abgelehnt.'));
  }
  async sendPhotos(rec) {
    const pics = this.env.pics; if (!pics || rec.sending || !rec.photos || !this.mine(rec)) return; rec.sending = true;
    try {
      const there = () => rec.state.shadow.filter(o => o.k === 'photo').map(o => o.id);
      // Einmal je Sitzung nachsehen, ob dem Server Bilder fehlen, die hier liegen, etwa nach einem eingespielten Backup
      if (!rec.looked && there().some(pics.has) && canEdit(rec.state.perms, 'photo')) { const { ids } = await this.api('GET', `/projects/${rec.project.id}/photos`), on = new Set(ids); rec.looked = true; rec.up = [...new Set([...(rec.up || []), ...there().filter(i => !on.has(i) && pics.has(i))])].filter(i => !on.has(i)); this.store(rec); }
      for (let id; (id = rec.up?.find(i => there().includes(i)));) {
        try { if (pics.has(id)) await this.picture(rec, id, 'send'); } catch (e) { if (e.code !== 'input' && e.code !== 'size') { if (e.code === 'full') this.on.note(e.message); throw e; } this.on.note(e.message); }
        rec.up = rec.up.filter(i => i !== id); this.store(rec); this.on.change();
      }
    } catch { /* beim nächsten Abgleich wieder */ } finally { rec.sending = false; if (!rec.keep && !rec.pending && this.current !== rec && this.recs.get(rec.project.id) === rec) this.recs.delete(rec.project.id); }
  }
  /** Ein Bild holen; gleichzeitige Anfragen nach demselben teilen sich eine Übertragung. */
  loadPhoto(rec, id) {
    const m = (this.loading ??= new Map()); if (this.env.pics.has(id)) return Promise.resolve(); if (!this.mine(rec)) return Promise.reject(new ApiError(0, 'offline', OFFLINE));
    if (!m.has(id)) m.set(id, this.picture(rec, id, 'load').finally(() => m.delete(id))); return m.get(id);
  }
  /** Alle fehlenden Bilder holen. Scheitert eines, kommen die übrigen trotzdem; danach wird der Fehler gemeldet. */
  async fetchPhotos(rec) {
    const pics = this.env.pics; if (!pics) return; let bad;
    for (const o of allPhotos(rec.project)) if (!pics.has(o.id)) try { await this.loadPhoto(rec, o.id); } catch (e) { bad ??= e; if (!e.status) break; }
    if (bad) throw bad;
  }

  /** Offenes Projekt: sofort abgleichen, dann auf Änderungen der anderen warten. Bei schlechtem Netz in wachsenden Abständen neu versuchen. */
  watch(rec) {
    this.stop(); this.current = rec; rec.stale = true; const run = (this.run = new AbortController());
    (async () => {
      let pause = 0;
      while (!run.signal.aborted && this.mine(rec)) {
        try {
          if (pause) { await new Promise(r => { this.wake = r; setTimeout(r, pause); }); this.wake = null; if (run.signal.aborted) return; }
          if (!rec.at || pause || rec.pending || rec.stale !== false) { await this.sync(rec); rec.stale = false; }
          if (run.signal.aborted) return; pause = 0; const s = rec.state;
          const w = await this.api('GET', `/projects/${rec.project.id}/wait?epoch=${encodeURIComponent(s.epoch)}&since=${s.since}&pv=${encodeURIComponent(s.pv)}`, null, { ms: 40000, signal: run.signal });
          if (JSON.stringify(rec.online || []) !== JSON.stringify(w.online || [])) { rec.online = w.online || []; this.on.change(); }
          if (w.changed && !run.signal.aborted) rec.stale = true;
        } catch { if (run.signal.aborted || !this.mine(rec)) return; pause = Math.min(30000, Math.max(1500, pause * 2)); rec.online = []; }
      }
    })();
  }
  /** Eigene Bearbeitung kurz sammeln, dann senden. */
  edited(rec) { clearTimeout(this.timer); if (this.mine(rec)) this.timer = setTimeout(() => this.sync(rec).catch(() => {}), 900); }
  /** Netz ist zurück oder die App kommt in den Vordergrund. Was noch auf einer alten Verbindung hängt, kommt nicht mehr an und wird abgebrochen. */
  nudge(old = 2000) { if (!this.loggedIn) return; for (const r of this.recs.values()) if (r.sent && Date.now() - r.sent > old) r.halt.abort(); if (this.current) this.watch(this.current); this.refresh().catch(() => {}); }
  awake() { this.nudge(10000); }
  /** App im Hintergrund: Offenes gleich senden, dann nicht weiter warten, das spart Akku. */
  sleep() { const r = this.current; this.run?.abort(); this.wake?.(); if (r && this.mine(r) && this.count(r)) { clearTimeout(this.timer); this.sync(r).catch(() => {}); } }
  stop() { const rec = this.current; this.run?.abort(); this.wake?.(); this.wake = null; this.run = null; this.current = null; clearTimeout(this.timer); if (rec) { rec.online = []; rec.stale = true; } return rec; }
  /** Projekt wird geschlossen: letzten Stand senden, nicht gewünschte Kopie danach entfernen. */
  leave() { const rec = this.stop(); if (!rec) return; this.store(rec); const done = () => { if (!rec.keep && !rec.pending && this.current !== rec) this.recs.delete(rec.project.id); this.on.change(); }; if (rec.pending && this.mine(rec)) this.sync(rec).then(done, () => {}); else done(); }
}

// Online-Projekte: Anmeldung, Projektliste, Abgleich und Offline-Kopien. Ohne Oberfläche, damit alles testbar bleibt.
// Ein Online-Projekt ist lokal ein Datensatz { project, state, hidden, keep, server, user, … }; die Rechenregeln stehen in abgleich.js.
import { newState, stamp, prepare, finish, diff, toFlat, fromFlat, setGroups, fullPerms, canEdit } from './abgleich.js';
import { FORMAT, VERSION, takeHidden, withHidden } from './model.js';

export const WRAP = 'raumader-online';
export class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const OFFLINE = 'Keine Verbindung zum Server.';

/** Adresse so annehmen, wie man sie tippt: IP oder Name, mit oder ohne https://, ohne Pfad. */
export function serverUrl(text) {
  let t = String(text).trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, ''); if (!t || /[\s@?#\\]/.test(t)) return null;
  if (/^[0-9a-f:]+$/i.test(t) && t.split(':').length > 2) t = `[${t}]`; // IPv6 ohne Klammern
  try { const u = new URL('https://' + t); return u.hostname ? u.origin : null; } catch { return null; }
}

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

/** env: { save(id, json), remove(id), saveAccount(obj|null), fetch, setTimeout … }; on: { change(), foreign(rec, ops), note(text), idle() } */
export class Cloud {
  constructor(env, on) { Object.assign(this, { env, on, recs: new Map(), list: [], account: null, net: 'aus', current: null, creating: new Set() }); }

  // ---- Laden und Speichern ----
  restore(account, wraps) {
    this.account = account?.server ? account : null; this.list = this.account?.list || []; if (this.loggedIn) this.net = 'offline';
    for (const w of wraps) if (w?.project?.id && w.state) this.recs.set(w.project.id, { ...w, pending: stamp(w.state, withHidden(w.project, w.hidden || [])) });
  }
  get loggedIn() { return !!this.account?.token; }
  saveAccount() { this.env.saveAccount(this.account ? { ...this.account, list: this.list } : null); }
  /** Gehört die Kopie zum angemeldeten Konto? Nur dann wird abgeglichen. */
  mine(rec) { return this.loggedIn && !rec.dead && rec.server === this.account.server && rec.user === this.account.user.id; }
  full(rec) { return withHidden(rec.project, rec.hidden); }
  /** Nach jeder Bearbeitung und nach jedem Abgleich. Ohne gewünschte Kopie bleibt nur liegen, was noch nicht übertragen ist. */
  store(rec) {
    rec.pending = stamp(rec.state, this.full(rec)); const id = rec.project.id;
    if (!rec.keep && !rec.pending && this.current !== rec) { this.env.remove(id); return true; }
    const { project, state, hidden, keep, server, user, lead, dead, at } = rec;
    return this.env.save(id, JSON.stringify({ format: WRAP, v: VERSION, id, project, state, hidden, keep, server, user, lead, dead, at }));
  }
  perms(rec) { return rec?.state.perms || fullPerms(); }

  // ---- Verbindung ----
  async api(method, path, body, { server = this.account?.server, token = this.account?.token, ms = 20000, signal } = {}) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms), stop = () => c.abort(); signal?.addEventListener('abort', stop); let r;
    try {
      r = await this.env.fetch(`${server}/api${path}`, { method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body), signal: c.signal, cache: 'no-store', credentials: 'omit' });
      const j = await r.json().catch(() => null);
      if (r.ok && j) { if (token && server === this.account?.server) this.setNet('online'); return j; }
      if (!j?.error) throw new ApiError(0, 'offline', r.ok || r.status < 500 ? 'Unter dieser Adresse antwortet kein Raumader-Server.' : 'Der Server ist gerade nicht bereit.');
      const e = new ApiError(r.status, j.error, String(j.message || 'Der Server hat die Anfrage abgelehnt.')); throw e;
    } catch (e) {
      const x = e instanceof ApiError ? e : new ApiError(0, 'offline', OFFLINE);
      if (token && token === this.account?.token) { if (x.status === 401 && x.code === 'auth') { this.account.token = ''; this.saveAccount(); this.setNet('login'); } else if (!x.status && !signal?.aborted) this.setNet('offline'); }
      throw x;
    } finally { clearTimeout(t); signal?.removeEventListener('abort', stop); }
  }
  setNet(n) { if (this.net !== n) { this.net = n; this.on.change(); } }
  info(server) { return this.api('GET', '/info', null, { server, token: '', ms: 12000 }); }
  register(server, b) { return this.api('POST', '/register', b, { server, token: '' }); }
  async login(server, user, password, device, otp) {
    const r = await this.api('POST', '/login', { user, password, device, ...(otp ? { otp } : {}) }, { server, token: '' });
    if (this.account?.server !== server || this.account?.user?.id !== r.user.id) this.list = [];
    this.account = { server, token: r.token, user: r.user }; this.net = 'online'; this.saveAccount(); this.on.change(); await this.refresh();
  }
  async logout() { try { await this.api('POST', '/logout', {}, { ms: 5000 }); } catch { /* auch ohne Netz abmelden */ } this.stop(); this.account = { server: this.account.server, token: '', user: this.account.user }; this.list = []; this.net = 'aus'; this.saveAccount(); this.on.change(); }

  /** Projektliste holen, dann alle Offline-Kopien auf den neuesten Stand bringen und Liegengebliebenes senden. */
  async refresh() {
    if (!this.loggedIn) return; if (this.refreshing) return this.refreshing;
    return (this.refreshing = (async () => {
      try {
        const [me, l] = await Promise.all([this.api('GET', '/me'), this.api('GET', '/projects')]); this.account.user = me.user; this.list = l.projects; this.saveAccount(); this.on.change();
        for (const rec of [...this.recs.values()]) if (rec !== this.current && this.mine(rec)) {
          const e = this.list.find(x => x.id === rec.project.id); if (e) rec.lead = e.lead;
          if (rec.pending || !e || e.rev !== rec.state.since || e.epoch !== rec.state.epoch) await this.sync(rec).catch(() => {});
        }
      } finally { this.refreshing = null; }
    })());
  }

  // ---- Projekte ----
  entry(id) { return this.list.find(e => e.id === id); }
  /** Online-Projekt vom Server holen; keep: Offline-Kopie behalten. */
  async fetchProject(id, keep) {
    const e = this.entry(id), project = { format: FORMAT, v: VERSION, id, name: e?.name || 'Projekt', created: Date.now(), updated: e?.updated || Date.now(), floors: [] };
    const rec = { project, state: newState(), hidden: [], keep, server: this.account.server, user: this.account.user.id, lead: !!e?.lead, fresh: true, pending: 0 };
    await this.sync(rec); this.recs.set(id, rec); this.store(rec); return rec;
  }
  /** Projekt vom Gerät online stellen. Bearbeitungen während des Hochladens bleiben erhalten. */
  async publish(project) {
    if (this.creating.has(project.id)) return null; this.creating.add(project.id);
    try {
      let made; try { made = await this.api('POST', '/projects', { project }, { ms: 60000 }); }
      catch (e) { // Antwort beim letzten Versuch verloren gegangen? Dann liegt das Projekt schon dort.
        if (e.code !== 'exists') throw e; this.list = (await this.api('GET', '/projects')).projects; if (!this.entry(project.id)?.lead) throw e; made = { id: project.id }; }
      const shell = { ...project, floors: [] }, rec = { project: shell, state: newState(), hidden: [], keep: true, server: this.account.server, user: this.account.user.id, lead: true, fresh: true, pending: 0 };
      await this.sync(rec); rec.project = project; rec.at = Date.now(); this.recs.set(made.id, rec); this.store(rec); this.refresh().catch(() => {}); return rec;
    } finally { this.creating.delete(project.id); }
  }
  /** Löst die Kopie vom Server: danach ein ganz normales Projekt auf dem Gerät. */
  detach(rec) { this.recs.delete(rec.project.id); rec.keep = false; return rec.project; }
  async removeOnline(rec) { await this.api('DELETE', `/projects/${rec.project.id}`); this.list = this.list.filter(e => e.id !== rec.project.id); this.saveAccount(); }

  // ---- Abgleich ----
  sync(rec) {
    if (rec.busy) { rec.again = true; return rec.busy; }
    return (rec.busy = (async () => {
      try {
        do {
          rec.again = false; const { sent, body } = prepare(rec.state, this.full(rec)); body.ops = rec.fresh ? [] : body.ops.filter(o => own(rec.state, o));
          const res = await this.api('POST', `/projects/${rec.project.id}/sync`, body, { ms: 60000 });
          if (rec === this.current) await this.on.idle(); // nicht mitten in eine Ziehbewegung oder Eingabe hinein
          const now = this.full(rec), before = toFlat(now), next = finish(rec.state, sent, now, res), ops = rec.fresh ? [] : diff(before, toFlat(next));
          if (rec.fresh || ops.length) { rec.hidden = takeHidden(next); if (ops.length) next.updated = Date.now(); rec.project = next; }
          Object.assign(rec, { fresh: false, lead: res.lead, online: res.online || [], at: Date.now(), dead: undefined });
          if (this.recs.get(next.id) === rec) this.store(rec);
          if (ops.length) this.on.foreign(rec, ops);
          const say = [...new Set((res.results || []).map(r => r.message).filter(Boolean))]; if (say.length) this.on.note(say.slice(0, 2).join(' ') + (say.length > 2 ? ` (${say.length - 2} weitere Hinweise)` : ''));
        } while (rec.again);
      } catch (e) {
        if (this.recs.get(rec.project.id) === rec && (e.code === 'gone' || e.code === 'access')) { rec.dead = e.code; this.store(rec); }
        throw e;
      } finally { rec.busy = null; this.on.change(); }
    })());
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
  /** Netz ist zurück oder die App kommt in den Vordergrund. */
  nudge() { if (!this.loggedIn) return; if (this.current) { this.current.stale = true; if (this.wake) this.wake(); else this.sync(this.current).catch(() => {}); } this.refresh().catch(() => {}); }
  /** App im Hintergrund: nicht weiter warten, das spart Akku. */
  sleep() { this.run?.abort(); this.wake?.(); }
  awake() { if (this.current) this.watch(this.current); this.refresh().catch(() => {}); }
  stop() { const rec = this.current; this.run?.abort(); this.wake?.(); this.wake = null; this.run = null; this.current = null; clearTimeout(this.timer); if (rec) { rec.online = []; rec.stale = true; } return rec; }
  /** Projekt wird geschlossen: letzten Stand senden, nicht gewünschte Kopie danach entfernen. */
  leave() { const rec = this.stop(); if (!rec) return; this.store(rec); const done = () => { if (!rec.keep && !rec.pending && this.current !== rec) this.recs.delete(rec.project.id); this.on.change(); }; if (rec.pending && this.mine(rec)) this.sync(rec).then(done, () => {}); else done(); }
}

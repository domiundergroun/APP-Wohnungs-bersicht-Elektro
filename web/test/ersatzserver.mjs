import { createHmac } from 'node:crypto'; import * as A from '../src/abgleich.js';

// Kleiner Ersatzserver mit denselben Regeln aus abgleich.js: Reihenfolge, Rechte, Löschen. Die echte Prüfung macht der Test im Ordner server/.
export function fakeServer() {
  const S = { projects: new Map(), down: false, lose: 0, calls: [], perms: A.fullPerms(), waiters: [], pin: '', start: '', mustChange: false };
  /** Erster Kontakt wie in bridge.js: S.pin gesetzt heißt selbst erzeugtes Zertifikat, S.start ist das noch gültige Startpasswort. */
  S.probe = async url => { if (S.down || (S.only && !url.startsWith(S.only))) throw new TypeError('net'); const n = new URL(url).searchParams.get('n'); return { status: 200, pin: S.pin, trusted: !S.pin, body: S.junk ?? JSON.stringify({ name: 'Raumader', version: '1', api: 1, registration: true, ...(S.start ? { proof: createHmac('sha256', S.start).update(`raumader-tls|${n}|${S.pin}`).digest('hex') } : {}) }) }; };
  const answer = (status, j) => ({ ok: status < 400, status, json: async () => j });
  S.fetch = async (url, o) => {
    await new Promise(r => setTimeout(r, 1)); if (S.down) throw new TypeError('net'); if ((o.pin || '') !== S.pin) throw Object.assign(new Error('pin'), { code: 'pin' }); if (o.signal.aborted) throw new Error('abort');
    const path = new URL(url).pathname.slice(4), b = o.body && JSON.parse(o.body); S.calls.push([o.method, path, b]); let m;
    const done = (st, j) => { if (S.lose > 0) { S.lose--; throw new TypeError('Antwort verloren'); } return answer(st, j); };
    if (path === '/info') return answer(200, { name: 'Raumader', version: '1', api: 1, registration: true, setup: false });
    if (path === '/login' && S.otp && b.password === 'geheim-geheim' && b.otp !== S.otp) return answer(403, b.otp ? { error: 'otp_wrong', message: 'Der Code stimmt nicht.' } : { error: 'otp', message: 'Bitte gib den Code aus deiner Code-App ein.' });
    if (path === '/login') return b.password === 'geheim-geheim' ? answer(200, { token: 'T', user: { id: 'u1', user: b.user, name: 'Test', role: S.role || 'user', canCreate: true, mustChange: S.mustChange } }) : answer(401, { error: 'login', message: 'Name oder Passwort stimmt nicht.' });
    if (o.headers.Authorization !== 'Bearer T') return answer(401, { error: 'auth', message: 'Bitte neu anmelden.' });
    if (path === '/me') return answer(200, { user: { id: 'u1', name: 'Test', role: S.role || 'user', canCreate: true, mustChange: S.mustChange } });
    if (path === '/logout') return answer(200, { ok: true });
    if (path === '/password') { if (b.old !== 'geheim-geheim') return answer(403, { error: 'login', message: 'Das bisherige Passwort stimmt nicht.' }); S.mustChange = false; return answer(200, { ok: true }); }
    if (S.mustChange) return answer(403, { error: 'change', message: 'Lege zuerst ein eigenes Passwort fest.' });
    if (path === '/projects' && o.method === 'GET') return answer(200, { projects: [...S.projects.values()].map(p => ({ id: p.id, name: p.flat.get('meta').d.name, rev: p.rev, epoch: 'e', updated: 1, perms: S.perms, lead: true, members: 1, online: [] })) });
    if (path === '/projects') { if (S.projects.has(b.project.id)) return answer(409, { error: 'exists', message: 'Gibt es schon.' }); const flat = A.toFlat(b.project); for (const x of flat.values()) x.rev = 1; S.projects.set(b.project.id, { id: b.project.id, rev: 1, flat, gone: new Map() }); return done(201, { id: b.project.id }); }
    if ((m = /^\/projects\/([^/]+)\/sync$/.exec(path))) {
      const p = S.projects.get(m[1]); if (!p) return answer(404, { error: 'gone', message: 'Projekt gelöscht.' }); const results = [], echo = new Set();
      for (const op of b.ops) {
        const t = p.flat.get(op.id); echo.add(op.id);
        if (!A.canEdit(S.perms, op.k, { ...t?.d, ...op.set }, op.g?.[0])) { results.push({ id: op.id, k: op.k, r: 'denied', message: 'Dafür fehlt dir das Recht.' }); continue; }
        p.rev++; if (op.del) { p.flat.delete(op.id); p.gone.set(op.id, p.rev); } else if (t) { t.d = A.setGroups(t.d, op.k, op.g, op.set); t.rev = p.rev; } else if (op.neu) p.flat.set(op.id, { id: op.id, k: op.k, f: op.f, d: op.set, rev: p.rev });
      }
      const full = b.epoch !== 'e', changes = [...p.flat.values()].filter(x => full || x.rev > b.since || echo.has(x.id)).map(({ id, k, f, d }) => ({ id, k, f, d })).concat([...p.gone].filter(([, r]) => !full && r > b.since).map(([id]) => ({ id, x: 1 })));
      return done(200, structuredClone({ epoch: 'e', rev: p.rev, pv: '1', perms: S.perms, lead: true, name: 'x', full, changes, results, online: [] }));
    }
    if ((m = /^\/projects\/([^/]+)\/wait$/.exec(path))) { const p = S.projects.get(m[1]), since = +new URL(url).searchParams.get('since'); for (let i = 0; i < 40 && p.rev === since; i++) { await new Promise(r => setTimeout(r, 5)); if (o.signal.aborted) throw new Error('abort'); if (S.down) throw new TypeError('net'); } return answer(200, { changed: p.rev !== since, rev: p.rev, online: ['Anna'] }); }
    return answer(404, { error: 'x', message: 'x' });
  };
  return S;
}

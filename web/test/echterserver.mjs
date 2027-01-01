// Der echte Server aus ../server und Handys dazu, für die Tests der App-Seite.
import assert from 'node:assert/strict'; import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import { Cloud, WRAP } from '../src/cloud.js'; import * as A from '../src/abgleich.js';
export const app = new URL('../../server/src/app.js', import.meta.url), skip = !fs.existsSync(app) && 'ohne Server', PW = 'geheim-genug-1', START = 'Xk7!mPq2wZr9Lt4v', wait = ms => new Promise(r => setTimeout(r, ms));
export const rnd = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296), log = process.env.RS_LOG ? console.log : () => {};

export async function boot() {
  const { createApp } = await import(app), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-')), s = createApp({ data: dir + '/d', backups: dir + '/b', control: dir + '/c', version: '1', admin: { user: 'chef', password: START }, log() {} });
  await new Promise(r => s.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${s.server.address().port}`;
  const call = async (m, p, b, t) => { const r = await fetch(base + '/api' + p, { method: m, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: b && JSON.stringify(b) }), j = await r.json().catch(() => null); assert.ok(r.ok, `${m} ${p} ${r.status} ${JSON.stringify(j)}`); return j; };
  const chef = (await call('POST', '/login', { user: 'chef', password: START })).token; await call('POST', '/password', { old: START, password: PW }, chef);
  const add = async user => { await call('POST', '/register', { user, name: user.toUpperCase(), password: PW }); const id = (await call('GET', '/admin/users', null, chef)).users.find(u => u.user === user).id; await call('PATCH', '/admin/users/' + id, { status: 'active', canCreate: true }, chef); return id; };
  return { base, call, chef, add, rights: (pid, uid, areas) => call('PUT', `/admin/projects/${pid}/members/${uid}`, { areas }, chef), close: () => s.close() };
}
/**
 * Ein Handy. net.p: Wahrscheinlichkeit, dass eine Anfrage oder ihre Antwort verloren geht; net.lag: Verzögerung bis zu so vielen ms;
 * net.hang: Die Verbindung ist tot, ohne dass es jemand merkt, die Anfrage endet erst mit ihrem Abbruch.
 */
export function phone(S, net = { p: 0, r: Math.random }, more = {}) {
  const disk = new Map(), P = { notes: [], ops: [], net }; let acc;
  const dead = s => new Promise((_, no) => { const end = () => no(new TypeError('weg')); s.aborted ? end() : s.addEventListener('abort', end); });
  const f = async (u, o) => { if (net.down || net.r() < net.p) throw new TypeError('weg'); if (net.hang) await dead(o.signal); if (net.lag) await wait(net.r() * net.lag); const r = await fetch(u.replace('https://s.test', S.base), { ...o, cache: undefined, credentials: undefined }); if (net.hang) await dead(o.signal); if (net.r() < net.p) throw new TypeError('Antwort weg'); return r; };
  const mk = () => new Cloud({ save: (i, j) => (disk.set(i, j), true), remove: i => disk.delete(i), saveAccount: a => (acc = JSON.stringify(a)), fetch: f, ...more }, { change() {}, foreign: (r, o) => P.ops.push([r, o]), note: t => P.notes.push(t), idle: async () => {} });
  P.c = mk(); P.disk = disk; P.login = u => P.c.login('https://s.test', u, PW, 'Test'); P.restart = () => { P.c.stop(); P.c = mk(); P.c.restore(JSON.parse(acc), [...disk.values()].map(t => JSON.parse(t)).filter(w => w.format === WRAP)); }; return P;
}
export const view = (p, perms) => [...A.toFlat(p).values()].filter(o => A.canSee(perms, o.k, o.d)).map(o => ({ ...o, d: o.k === 'line' ? { ...o.d, pts: o.d.pts.length } : o.d })).sort((a, b) => (a.id < b.id ? -1 : 1));

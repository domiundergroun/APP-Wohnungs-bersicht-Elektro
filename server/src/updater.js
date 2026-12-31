// Läuft im Dienst "updater". Sucht alle 15 Minuten nach einer neuen Version und tauscht den Server-Container aus.
// Startet die neue Version nicht, kommt die alte zurück. Braucht nur den Docker-Zugang, keine Compose-Datei und kein Netz.
// Absprache mit dem Server über /control: auto (1/0), request ("check …" oder "install …"), status.json
import * as fs from 'node:fs';
import http from 'node:http';
import { hostname } from 'node:os';

const E = process.env, C = E.CONTROL_DIR || '/control', EVERY = Number(E.EVERY || 900) * 1000, WAIT = Number(E.WAIT || 120) * 1000, ROLE = 'de.raumader.rolle';
const pause = ms => new Promise(r => setTimeout(r, ms)), read = f => { try { return fs.readFileSync(`${C}/${f}`, 'utf8').trim(); } catch { return ''; } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function docker(method, path, body) {
  return new Promise((ok, no) => {
    const q = http.request({ socketPath: '/var/run/docker.sock', method, path, headers: body ? { 'Content-Type': 'application/json' } : {} }, r => {
      let s = ''; r.setEncoding('utf8').on('data', d => (s += d)).on('error', no).on('end', () => {
        if (r.statusCode >= 400) return no(Object.assign(new Error(`${method} ${path.split('?')[0]}: ${s.slice(0, 300)}`), { status: r.statusCode }));
        try { ok(s ? JSON.parse(s) : null); } catch { ok(s); }
      });
    });
    q.setTimeout(10 * 60e3, () => q.destroy(new Error('Docker antwortet nicht'))); q.on('error', no); q.end(body && JSON.stringify(body));
  });
}
const inspect = id => docker('GET', `/containers/${id}/json`), image = async name => { try { return await docker('GET', `/images/${name}/json`); } catch (e) { if (e.status === 404) return null; throw e; } };
const find = async role => (await docker('GET', `/containers/json?all=1&filters=${encodeURIComponent(JSON.stringify({ label: [`${ROLE}=${role}`, `com.docker.compose.project=${project}`] }))}`));
const keep = (id, name) => docker('POST', `/images/${id}/tag?repo=${name}&tag=latest`).catch(e => console.log('Rückweg lässt sich nicht sichern:', e.message));
const drop = id => docker('DELETE', `/containers/${id}?force=1`).catch(e => { if (e.status !== 404) throw e; });
const nameOf = c => c.Name.slice(1);

/** Gleicher Container, neues Image: Was nur aus dem alten Image stammt, wird weggelassen und kommt dann aus dem neuen. */
async function copy(c, img, name) {
  const from = (await docker('GET', `/images/${c.Image}/json`)).Config, cfg = structuredClone(c.Config); delete cfg.Hostname; delete cfg.Domainname;
  for (const k of ['Cmd', 'Entrypoint', 'Healthcheck', 'WorkingDir', 'User', 'ExposedPorts', 'StopSignal', 'Volumes', 'Shell']) if (same(cfg[k], from[k])) delete cfg[k];
  cfg.Env = (cfg.Env ?? []).filter(e => !(from.Env ?? []).includes(e)); cfg.Labels = Object.fromEntries(Object.entries(cfg.Labels ?? {}).filter(([k, v]) => from.Labels?.[k] !== v)); if (cfg.Labels['com.docker.compose.image']) cfg.Labels['com.docker.compose.image'] = img.Id;
  const EndpointsConfig = {}; if (!['none', 'host'].includes(c.HostConfig.NetworkMode)) for (const [n, v] of Object.entries(c.NetworkSettings.Networks)) EndpointsConfig[n] = { Aliases: (v.Aliases ?? []).filter(a => !c.Id.startsWith(a)), IPAMConfig: v.IPAMConfig, DriverOpts: v.DriverOpts };
  return (await docker('POST', `/containers/create?name=${name}`, { ...cfg, HostConfig: c.HostConfig, NetworkingConfig: { EndpointsConfig } })).Id;
}
async function healthy(id) { for (const end = Date.now() + WAIT; Date.now() < end; await pause(2000)) { const s = (await inspect(id)).State; if (s.Health?.Status === 'healthy') return true; if (s.Status === 'exited' || s.RestartCount > 2) return false; } return false; }

/** Ein Update, das mittendrin abgebrochen ist (Stromausfall), ordentlich zu Ende bringen: Der alte Container heißt dann noch "…-alt". */
async function repair() {
  const all = await find('server'), old = all.find(c => c.Names[0].endsWith('-alt')); if (!old) return;
  const name = old.Names[0].slice(1, -4), now = all.find(c => c.Names[0] === '/' + name);
  if (now) { await docker('POST', `/containers/${now.Id}/start`); if (await healthy(now.Id)) { console.log('Abgebrochenes Update fertiggestellt'); return drop(old.Id); } await drop(now.Id); }
  console.log('Abgebrochenes Update rückgängig gemacht'); await docker('POST', `/containers/${old.Id}/rename?name=${name}`); await docker('POST', `/containers/${old.Id}/start`);
}
async function install(c, img) {
  if (!(await image(c.Image))) throw new Error('Kein Rückweg vorhanden, das Update wird verschoben');
  const name = nameOf(c); console.log(`Update auf ${img.Config.Labels?.['org.opencontainers.image.version'] ?? img.Id}`); let id;
  await docker('POST', `/containers/${c.Id}/rename?name=${name}-alt`);
  try {
    id = await copy(c, img, name); await docker('POST', `/containers/${c.Id}/stop?t=20`); await docker('POST', `/containers/${id}/start`);
    if (!(await healthy(id))) throw new Error('Die neue Version startet nicht'); await drop(c.Id); console.log('Update fertig'); return true;
  } catch (e) {
    console.log(`${e.message}, zurück zur alten Version`); if (id) await drop(id); await docker('POST', `/containers/${c.Id}/rename?name=${name}`); await docker('POST', `/containers/${c.Id}/start`); await healthy(c.Id); return false;
  }
}
/** Auch dieser Dienst erneuert sich: Er startet seinen Nachfolger, und der räumt den Vorgänger weg. */
async function renew(me, img) { console.log('Der Update-Dienst erneuert sich'); const id = await copy(me, img, nameOf(me) + '-neu'); await docker('POST', `/containers/${id}/start`); await pause(60e3); console.log('Der neue Update-Dienst startet nicht, es bleibt beim alten'); await drop(id); }

let project, last = read('request'), next = 0, bad = read('bad'), badMe = '';
const st = { checked: 0, available: false, failed: !!bad, error: false };
const status = () => { fs.writeFileSync(`${C}/status.tmp`, JSON.stringify({ beat: Math.floor(Date.now() / 1000), ...st }), { mode: 0o644 }); fs.renameSync(`${C}/status.tmp`, `${C}/status.json`); };

async function round(go) {
  const [e] = (await find('server')).filter(c => !c.Names[0].endsWith('-alt')); if (!e) throw new Error('Der Server-Container fehlt'); const c = await inspect(e.Id), name = c.Config.Image, cut = name.lastIndexOf(':');
  // Laufende Versionen vor dem Herunterladen benennen, sonst verwirft Docker sie und der Rückweg fehlt
  await keep(c.Image, 'raumader-aktuell'); await keep((await inspect(hostname())).Image, 'raumader-updater');
  try { const r = await docker('POST', `/images/create?fromImage=${encodeURIComponent(name.slice(0, cut))}&tag=${name.slice(cut + 1)}`); if (/"error"/.test(typeof r === 'string' ? r : JSON.stringify(r))) throw new Error(String(r).slice(-200)); st.error = false; }
  catch (x) { st.error = true; console.log('Suche nach Updates fehlgeschlagen:', x.message); }
  st.checked = Math.floor(Date.now() / 1000); const img = await image(name); st.available = !!img && img.Id !== c.Image && img.Id !== bad;
  if (st.available && (go || read('auto') === '1')) {
    status(); const beat = setInterval(status, 5000); let ok; try { ok = await install(c, img); } finally { clearInterval(beat); } st.available = false; st.failed = !ok; bad = ok ? '' : img.Id;
    if (ok) { fs.rmSync(`${C}/bad`, { force: true }); } else fs.writeFileSync(`${C}/bad`, bad);
  }
  // Nur wenn der Server mit der neuen Version läuft, zieht dieser Dienst nach
  const [now] = await find('server'), me = await inspect(hostname()); if (img && now?.ImageID === img.Id && me.Image !== img.Id && badMe !== img.Id) { status(); await renew(me, img); badMe = img.Id; }
  if (now?.ImageID === img?.Id && me.Image === img?.Id) for (const i of await docker('GET', `/images/json?filters=${encodeURIComponent(JSON.stringify({ label: ['org.opencontainers.image.title=Raumader-Server'], dangling: ['true'] }))}`)) await docker('DELETE', `/images/${i.Id}`).catch(() => {});
}

for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0));
const me = await inspect(hostname()); project = me.Config.Labels['com.docker.compose.project'];
for (const c of await find('updater')) if (c.Id !== me.Id) { if (c.Created <= Date.parse(me.Created) / 1000) await drop(c.Id); }
if (nameOf(me).endsWith('-neu')) await docker('POST', `/containers/${me.Id}/rename?name=${nameOf(me).slice(0, -4)}`);
await repair(); console.log('Update-Dienst läuft');
for (;; await pause(5000)) {
  const req = read('request'); let go = false; if (req !== last) { last = req; next = 0; go = req.startsWith('install'); }
  if (Date.now() >= next) { try { await round(go); } catch (e) { st.error = true; console.log('Fehler:', e.message); } next = Date.now() + EVERY; }
  status();
}

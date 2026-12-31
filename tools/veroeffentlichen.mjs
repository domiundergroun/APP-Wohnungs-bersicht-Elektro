// Legt eine fertige APK in den Zweig „download“, aus dem die App ihre Updates holt: node tools/veroeffentlichen.mjs <APK> <Datei mit Neuerungen>
// Dort liegen Raumader-<Version>.apk, Raumader.apk (immer die neueste, fester Link für Einladungen) und version.json. Eine schon abgelegte Version wird nie ersetzt.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { createHash } from 'node:crypto';
globalThis.__VERSION__ = '0'; const { newer, pick } = await import('../web/src/update.js');
const [apk, notes] = process.argv.slice(2), root = path.resolve(import.meta.dirname, '..'), run = (c, a, o = {}) => execFileSync(c, a, { encoding: 'utf8', cwd: root, maxBuffer: 1e8, ...o }).trim(), stop = t => { throw new Error(t); }; process.on('uncaughtException', e => { console.error(e.message); process.exit(1); });
if (!apk || !notes) stop('Aufruf: node tools/veroeffentlichen.mjs <APK> <Datei mit Neuerungen>');
const sdk = /^sdk\.dir=(.+)$/m.exec(fs.readFileSync(path.join(root, 'local.properties'), 'utf8'))[1], bt = path.join(sdk, 'build-tools', fs.readdirSync(path.join(sdk, 'build-tools')).sort().at(-1));
const file = path.resolve(apk), [, name, code, version] = /name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/.exec(run(bt + '/aapt2', ['dump', 'badging', file])), cert = f => /SHA-256 digest: (\w+)/.exec(run(bt + '/apksigner', ['verify', '--print-certs', f]))[1];
const buf = fs.readFileSync(file), info = { version, code: +code, size: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), notes: fs.readFileSync(path.resolve(notes), 'utf8').trim() };
if (name !== 'de.raumstrom.app' || !pick(info)) stop('Das ist keine Raumader-APK mit gültiger Versionsnummer.');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'download-')); run('git', ['fetch', '-q', 'origin', 'download']); run('git', ['worktree', 'add', '-q', '--detach', dir, 'FETCH_HEAD']);
try {
  const at = f => path.join(dir, f), old = fs.existsSync(at('version.json')) ? JSON.parse(fs.readFileSync(at('version.json'), 'utf8')) : null, last = fs.readdirSync(dir).find(f => f.endsWith('.apk'));
  if ((old && (!newer(version, old.version) || +code <= old.code)) || fs.existsSync(at(`Raumader-${version}.apk`))) stop(`Version ${version} ist nicht neuer als die abgelegte. versionName und versionCode in app/build.gradle.kts erhöhen.`);
  if (last && cert(at(last)) !== cert(file)) stop('Die APK ist mit einem anderen Schlüssel signiert. Handys würden das Update ablehnen.');
  fs.copyFileSync(file, at(`Raumader-${version}.apk`)); fs.copyFileSync(file, at('Raumader.apk')); fs.writeFileSync(at('version.json'), JSON.stringify(info, null, 2) + '\n');
  run('git', ['add', '-A'], { cwd: dir }); run('git', ['commit', '-q', '-m', `Raumader ${version} zum Herunterladen`, ...(process.env.ZUSATZ ? ['-m', process.env.ZUSATZ] : [])], { cwd: dir }); run('git', ['push', '-q', 'origin', 'HEAD:refs/heads/download'], { cwd: dir });
  console.log(`Raumader ${version} liegt im Zweig download, SHA-256 ${info.sha256}`);
} finally { run('git', ['worktree', 'remove', '--force', dir]); }

// Sucht neue Versionen in den GitHub-Veröffentlichungen. Laden, Prüfen und Installieren macht die Android-Hülle (Updater.kt).
// Die feste Nummer des Repositorys gilt auch dann noch, wenn es auf GitHub einmal umbenannt wird.
export const VERSION = __VERSION__, REPO = 1518139958, OWNER = 'domiundergroun';
const KEY = 'raumader.update', DAY = 864e5;
export const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

/** Neueste veröffentlichte APK oder null. Server-Veröffentlichungen im selben Repository haben keine APK und fallen heraus. */
export function pick(releases, owner = OWNER) {
  let best = null; const from = new RegExp(`^https://github\\.com/${owner}/[\\w.-]+/releases/download/[\\w.-]+/[\\w.-]+$`);
  for (const r of Array.isArray(releases) ? releases : []) if (r && !r.draft && !r.prerelease) for (const a of r.assets || []) {
    const v = /^Raumader-(\d+(?:\.\d+){0,3})\.apk$/.exec(a.name)?.[1]; if (!v || !from.test(a.browser_download_url) || (best && !newer(v, best.version))) continue;
    best = { version: v, url: a.browser_download_url, size: a.size || 0, sha256: /^sha256:([0-9a-f]{64})$/.exec(a.digest)?.[1] || '', notes: String(r.body || '').slice(0, 1500) };
  }
  return best;
}
export const settings = () => { try { return { auto: true, ...JSON.parse(localStorage[KEY] || '{}') }; } catch { return { auto: true }; } };
export const store = s => { try { localStorage[KEY] = JSON.stringify({ ...settings(), ...s }); } catch { /* egal */ } };
/** Schon gefundene neuere Version, ohne Netz. */
export const known = () => { const f = settings().found; return f && newer(f.version, VERSION) ? f : null; };
export const due = () => { const s = settings(); return s.auto && !(Date.now() - (s.at || 0) < DAY / 2); };
export async function check() {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 15000);
  try {
    const r = await fetch(`https://api.github.com/repositories/${REPO}/releases?per_page=20`, { headers: { Accept: 'application/vnd.github+json' }, signal: c.signal, cache: 'no-store' });
    if (!r.ok && r.status !== 404) throw new Error(r.status === 403 || r.status === 429 ? 'GitHub nimmt gerade zu viele Anfragen an. Bitte später noch einmal versuchen.' : `GitHub antwortet mit Fehler ${r.status}.`);
    const f = r.ok ? pick(await r.json()) : null; store({ at: Date.now(), found: f }); return known();
  } catch (e) { throw e.name === 'AbortError' || e instanceof TypeError ? new Error('Keine Verbindung. Bitte später noch einmal versuchen.') : e; } finally { clearTimeout(t); }
}

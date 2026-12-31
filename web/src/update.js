// Sucht neue Versionen im Zweig „download“ des Repositorys: Dort liegt neben den APKs eine version.json (siehe tools/veroeffentlichen.mjs). Laden, Prüfen und Installieren macht die Android-Hülle (Updater.kt).
export const VERSION = __VERSION__, OWNER = 'domiundergroun', NAME = 'APP-Wohnungs-bersicht-Elektro', BASE = `https://github.com/${OWNER}/${NAME}/raw/download/`;
// Die zweite Adresse geht über die feste Nummer des Repositorys und gilt auch dann noch, wenn es auf GitHub einmal umbenannt wird
const INFO = [`https://raw.githubusercontent.com/${OWNER}/${NAME}/download/version.json`, 'https://api.github.com/repositories/1518139958/contents/version.json?ref=download'];
const KEY = 'raumader.update', HOUR = 36e5;
export const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

/** Inhalt der version.json → { version, url, sha256, size, notes }, null bei unbrauchbaren Angaben. Die Adresse kommt nie aus der Datei. */
export function pick(j) {
  const v = j?.version; if (typeof v !== 'string' || !/^\d+(\.\d+){1,3}$/.test(v) || !/^[0-9a-f]{64}$/.test(j.sha256)) return null;
  return { version: v, url: `${BASE}Raumader-${v}.apk`, sha256: j.sha256, size: +j.size || 0, notes: String(j.notes || '').slice(0, 1500) };
}
export const settings = () => { try { return { auto: true, ...JSON.parse(localStorage[KEY] || '{}') }; } catch { return { auto: true }; } };
export const store = s => { try { localStorage[KEY] = JSON.stringify({ ...settings(), ...s }); } catch { /* egal */ } };
/** Schon gefundene neuere Version, ohne Netz. */
export const known = () => { const f = settings().found; return f && newer(f.version, VERSION) ? f : null; };
export const due = () => { const s = settings(); return s.auto && !(Date.now() - (s.at || 0) < HOUR); };
export async function check() {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 15000);
  try {
    let r; for (const u of INFO) { r = await fetch(u, { headers: { Accept: 'application/vnd.github.raw+json' }, signal: c.signal, cache: 'no-store' }); if (r.status !== 404) break; }
    if (!r.ok && r.status !== 404) throw new Error(r.status === 403 || r.status === 429 ? 'GitHub nimmt gerade zu viele Anfragen an. Bitte später noch einmal versuchen.' : `GitHub antwortet mit Fehler ${r.status}.`);
    const f = r.ok ? pick(await r.json().catch(() => null)) : null; store({ at: Date.now(), found: f }); return known();
  } catch (e) { throw e.name === 'AbortError' || e instanceof TypeError ? new Error('Keine Verbindung. Bitte später noch einmal versuchen.') : e; } finally { clearTimeout(t); }
}

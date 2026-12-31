import * as fs from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const E = process.env, here = path.dirname(fileURLToPath(import.meta.url)), data = E.DATA_DIR || './data', port = Number(E.PORT || 8443);
fs.mkdirSync(data, { recursive: true });
let app; try {
  app = createApp({ data, backups: E.BACKUP_DIR || path.join(data, 'backups'), control: E.CONTROL_DIR || path.join(data, 'control'), version: E.VERSION || JSON.parse(fs.readFileSync(path.join(here, '../package.json'))).version,
    keyFile: E.KEY_FILE, tls: true, admin: { user: E.ADMIN_BENUTZER || 'admin', password: E.ADMIN_PASSWORT } });
} catch (e) { console.error('Start nicht möglich:', e.message); process.exit(1); }
app.server.listen(port, E.HOST || '0.0.0.0', () => console.log(`Raumader-Server läuft auf Port ${port}, Prüfcode ${app.pin.slice(0, 32).match(/.{4}/g).join('-')}`));
// Nur im Container erreichbar, für die Lebenszeichen-Prüfung von Docker
const health = http.createServer((q, s) => { let ok = true; try { app.db.get('SELECT 1'); } catch { ok = false; } s.writeHead(ok && app.server.listening ? 200 : 503); s.end(ok ? 'ok' : 'fehler'); }).listen(8080, '127.0.0.1');
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { setTimeout(() => process.exit(0), 5000).unref(); health.close(); app.close().then(() => process.exit(0)); });

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomInt } from 'node:crypto';
import { createApp } from './app.js';

const E = process.env, here = path.dirname(fileURLToPath(import.meta.url)), data = E.DATA_DIR || './data', codeFile = path.join(data, 'einrichtungscode');
const setupCode = () => fs.readFileSync(codeFile, 'utf8').trim();
fs.mkdirSync(data, { recursive: true });
if (!fs.existsSync(codeFile)) fs.writeFileSync(codeFile, Array.from({ length: 12 }, (_, i) => (i && i % 4 === 0 ? '-' : '') + 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(31)]).join(''), { mode: 0o600 });

const app = createApp({ data, backups: E.BACKUP_DIR || path.join(data, 'backups'), control: E.CONTROL_DIR || path.join(data, 'control'), version: E.VERSION || JSON.parse(fs.readFileSync(path.join(here, '../package.json'))).version, trustProxy: E.TRUST_PROXY === '1', adminDir: path.join(here, '../admin'), setupCode });
app.server.listen(Number(E.PORT || 8080), E.HOST || '0.0.0.0', () => { console.log(`Raumader-Server läuft auf Port ${E.PORT || 8080}`); if (app.needSetup()) console.log(`Ersteinrichtung: /admin öffnen, Einrichtungscode ${setupCode()}`); });
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { setTimeout(() => process.exit(0), 5000).unref(); app.close().then(() => process.exit(0)); });

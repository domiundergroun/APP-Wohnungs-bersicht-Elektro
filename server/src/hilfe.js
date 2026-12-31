// Notfallhilfe auf dem Server, wenn sich niemand mehr anmelden kann:
//   docker compose exec raumader node server/src/hilfe.js passwort <Benutzername>
//   docker compose exec raumader node server/src/hilfe.js zweischritt-aus <Benutzername>
import * as path from 'node:path';
import { openDb } from './db.js';
import { hashPass, niceKey } from './crypto.js';
const [what, name] = process.argv.slice(2), db = openDb(path.join(process.env.DATA_DIR || './data', 'raumader.sqlite')), u = name && db.get('SELECT * FROM users WHERE user=?', name);
if (!['passwort', 'zweischritt-aus'].includes(what) || !u) { console.log(u || !name ? 'Aufruf: hilfe.js passwort|zweischritt-aus <Benutzername>' : `Den Benutzer „${name}“ gibt es nicht.`); process.exit(1); }
if (what === 'passwort') { const p = niceKey(4); db.run('UPDATE users SET pass=?, must_change=1 WHERE id=?', await hashPass(p), u.id); db.run('DELETE FROM sessions WHERE user=?', u.id); console.log(`Neues Passwort für ${u.user}: ${p}\nDie App fragt bei der Anmeldung nach einem neuen.`); }
else { db.run('UPDATE users SET otp=NULL, otp_new=NULL WHERE id=?', u.id); console.log(`Anmeldung in zwei Schritten ist für ${u.user} ausgeschaltet.`); }

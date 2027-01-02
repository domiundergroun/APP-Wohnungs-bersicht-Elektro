# Raumader-Server: Schnittstelle (API 1)

Basis: `https://<server>:8443/api`. Der Server hat ein eigenes, dauerhaftes Zertifikat. `pin` = SHA-256 (hex) über den öffentlichen Schlüssel (SPKI, DER), nur dieser zählt. Alles JSON. Anmeldung per `Authorization: Bearer <token>`. CORS ist für alle Ursprünge ohne Cookies offen, der App-Ursprung `https://appassets.androidplatform.net` funktioniert also.
Fehler: HTTP-Status plus `{ "error": "kennung", "message": "Text auf Deutsch zum Anzeigen" }`.

## Konto
| Aufruf | Inhalt | Antwort |
|---|---|---|
| `GET /info?n=<32 Hex>` | ohne Anmeldung | `{ name:"Raumader", version, api:1, registration:true, pin, proof? }`. `proof` nur, solange das Startpasswort gilt: HMAC-SHA256 hex, Schlüssel = Startpasswort (UTF-8), Text = `raumader-tls\|<n>\|<pin>` |
| `POST /register` | `{ user, name, password }` | 201 `{ status:"pending" }`. Ein Admin muss freischalten. Passwort mindestens 10 Zeichen |
| `POST /login` | `{ user, password, device }` | `{ token, user:{ id, user, name, role, canCreate, otp, mustChange } }`; 403 `pending` / `blocked`, 401 `login`, 429 `wait`. Bei Anmeldung in zwei Schritten 403 `otp`: noch einmal mit `otp:"123456"` senden, falscher Code 403 `otp_wrong` |
| `GET /me` | | `{ user }` |
| `POST /password` | `{ old, password }` | `{ ok }`, andere Geräte werden abgemeldet. Bei `mustChange:true` gehen bis dahin nur `/me`, `/password` und `/logout`, sonst 403 `change` |
| `POST /logout` | | `{ ok }` |

401 `auth` heißt immer: Token ungültig, neu anmelden, Offline-Kopien behalten.

## Projekte
| Aufruf | Inhalt | Antwort |
|---|---|---|
| `GET /projects` | | `{ projects:[{ id, name, rev, epoch, updated, perms, lead, mine, members, online:[Namen] }] }`. Admins bekommen alle Projekte, `mine` (ab 2.3.0) heißt: selbst angelegt oder ausdrücklich freigeschaltet |
| `POST /projects` | `{ project: <ganze Projektdatei> }` | 201 `{ id }`. Lokales Projekt online stellen. 409 `exists`: dem Projekt eine neue `id` geben. 403 `create`: darf keine anlegen |
| `DELETE /projects/:id` | | nur mit `lead:true`; landet im Papierkorb des Admins |
| `POST /projects/:id/sync` | siehe unten | siehe unten |
| `GET /projects/:id/wait?epoch=&since=&pv=` | | wartet bis 25 s: `{ changed:true/false, rev, online:[Namen] }`. Bei `changed` einmal `sync` aufrufen |

`perms` je Bereich: 0 ausgeblendet, 1 ansehen, 2 bearbeiten. Bereiche: `raeume, oeffnungen, strom, licht, daten, wasser, heizung, geraet`. Räume sind immer mindestens sichtbar.
403 `access` oder 404 `gone` bei einem Projekt heißt: kein Zugriff mehr oder gelöscht. Vorschlag: Projekt als „nicht mehr geteilt“ kennzeichnen, nicht gesendete Änderungen nicht stillschweigend wegwerfen.

## Abgleich
Die Rechenregeln stehen fertig in `web/src/abgleich.js` und werden von App und Server gemeinsam benutzt. Die App braucht nur vier Funktionen und führt keine eigene Änderungsliste: Sie merkt sich den letzten Serverstand (`state.shadow`) und berechnet die Änderungen daraus. Das übersteht Abstürze und doppeltes Senden.

```js
import { newState, stamp, prepare, finish, canEdit, canSee, AREAS } from './abgleich.js';

// Online-Projekt zum ersten Mal laden (Offline-Kopie anlegen)
let state = newState();
let project = { format, v, id, name, created, updated, std, floors: [] };   // leere Hülle
let { sent, body } = prepare(state, project); body.ops = [];                // beim ersten Laden nichts senden
project = finish(state, sent, project, await post(`/projects/${id}/sync`, body));

// nach jeder Bearbeitung, zusammen mit dem normalen Speichern
const offen = stamp(state, project);     // Anzahl noch nicht übertragener Änderungen
speichere(project, state);               // state ist reines JSON

// Abgleich: beim Öffnen, etwa 1 s nach einer Änderung, wenn wait „changed“ meldet, wenn das Netz zurückkommt
const { sent, body } = prepare(state, project);
const res = await post(`/projects/${id}/sync`, body);      // bei Netzfehler einfach später neu mit prepare beginnen
project = finish(state, sent, project, res);               // project ist der Stand JETZT, zwischenzeitliche Eingaben bleiben erhalten
speichere(project, state);
```
Regeln: je Projekt immer nur einen `sync` gleichzeitig. Während einer Ziehbewegung `finish` erst nach dem Loslassen übernehmen. Rückgängig-Stapel: gespeicherte Ganzstände würden fremde Änderungen zurückdrehen. Nach einer Antwort mit fremden Änderungen den Stapel leeren oder die Stände mitführen.

Ein Projekt, das gerade per `POST /projects` online gestellt wurde, wird danach genauso geladen: `newState()`, `ops = []`, `sync`, `finish`.

### Anfrage
`{ api:1, epoch, since, pv, kinds:[Arten], now, ops:[…] }`, Änderung: `{ id, k, f, neu?, g:[Gruppen], set:{Felder}, at }` oder `{ id, k, f, del:1, at }`.

### Antwort
```
{ epoch, rev, pv, kinds, perms, lead, name, full,
  changes: [ { id, k, f, d } | { id, x:1 } ],   // x = weg oder nicht sichtbar
  results: [ { id, k, r, message } ],            // nur Besonderheiten, r siehe unten
  online: [Namen] }
```
| `r` | Bedeutung |
|---|---|
| `denied` | keine Berechtigung, der Serverstand gilt |
| `kept` | nicht gelöscht, weil jemand anders es inzwischen geändert hat oder noch Bauteile im Raum liegen |
| `restored` | jemand hatte es gelöscht, durch die Bearbeitung ist es wieder da |
| `older` | jemand anders hat dasselbe Feld später geändert, dessen Wert gilt |
| `gone` | der zugehörige Raum oder die Etage wurde gelöscht |
| `invalid` | ungültige Werte |

`message` ist ein fertiger deutscher Satz für einen Hinweis.

### Was bei gleichzeitigem Arbeiten gilt
- Verschiedene Objekte oder verschiedene Angaben am selben Objekt: beide Änderungen bleiben.
- Dieselbe Angabe: die später gemachte Änderung gilt, auch wenn sie erst nach einer Offline-Phase ankommt. Der andere Wert steht im Protokoll des Adminbereichs.
- Löschen gegen Bearbeiten: Bearbeiten gewinnt.
- Verschiebt oder dreht jemand einen Raum, wandern Bauteile mit, die er nicht bearbeiten oder nicht sehen darf. Das rechnet der Server.

### Verteiler (ab Server 2.1.0)
Alles gehört zum Bereich `strom`. Das Bauteil (`verteiler`, `zaehler`) hat zusätzlich `rows` und `te`. Der Inhalt liegt in `floors[].parts` und `floors[].wires`, die Felder stehen in `abgleich.js`. `row` und `x` zählen ab 0, `x` in Schritten von 0,5 TE. In `wires` ist `p:"@"` die Klemme des Verteilers selbst.
- Unbekannte `type` werden gespeichert und weitergegeben, nie verworfen.
- Wird der Verteiler gelöscht, löscht der Server den Inhalt mit, bei einem Bauteil die Verdrahtung daran. Hat jemand anders inzwischen darin gearbeitet, bleibt alles (`kept`) oder kommt vollständig zurück (`restored`).
- `kinds` nennt die Arten, die die App kennt. Fehlt `part`, schickt der Server Verteilerinhalte nicht, damit eine ältere App sie nicht für gelöscht hält. Nach dem App-Update kommt von selbst einmal der ganze Stand.
- Messwerte des Prüfprotokolls sind die Art `test` in `floors[].tests` (ab Server 2.2.0): `panel` nennt den Verteiler, `part` das Bauteil oder `@` für die Angaben zur Prüfung. Die `id` ist `t-` plus Kennung des Bauteils, damit zwei Geräte offline im selben Eintrag landen. Löscht jemand das Bauteil, gehen die Messwerte mit. Ein Server ohne `test` in `kinds` lässt sie auf dem Handy, sie gehen nach seinem Update hinüber.
- Fehlt `kinds` in der Antwort, ist der Server älter: `finish` behält den Verteilerinhalt in der App und überträgt ihn später.

### Bestand und Umbau (ab Server 2.4.0)
Die Antwort enthält `can: ["umbau"]`. Erst dann sendet die App diese Angaben:
| Wo | Feld | Werte |
|---|---|---|
| Öffnung, Bauteil, Leitung | `bau` | `"alt"` Bestand, `"weg"` kommt weg, fehlt = neu |
| Bauteil | `blind` | `1` = Verlauf der Leitung unbekannt |
| Projekt | `umbau` | `1` = Bestand und Umbau unterscheiden |
| Öffnung | `type: "wand"` | entferntes (`bau: "weg"`) oder neues Wandstück, Bereich `raeume` |

Fehlt `can`, ist der Server älter: `finish` behält die Angaben in der App und zählt sie als nicht übertragen. Nach dem Update des Servers gleicht die App sofort ein zweites Mal ab und sendet sie. Ältere Apps lassen die Felder unverändert, sie zeigen ein Teil mit `bau` nur ohne Kennzeichnung.

### Möbel und Küchenzeilen (ab Server 2.5.0)
Die Antwort enthält in `can` auch `"moebel"`. Alle Felder gehören zum Bauteil und sind freiwillig: `teile` (1 bis 24 Schränke von links nach rechts, je `{ k, w }`, wird als Ganzes übertragen), `farbe` (`#rrggbb`), `platte` und `griff` (Kürzel, unbekannte bleiben erhalten). Passt die Summe der Breiten nicht zu `w`, rechnet die App um. Für jeden Eintrag in `can` gilt einzeln, was unter „Bestand und Umbau“ steht.

### Treppen (ab Server 2.5.0)
`can` enthält `"treppe"`. Das Bauteil `treppe` hat das Feld `stair`: ein flaches Objekt, das immer als Ganzes ersetzt wird. Der Server prüft nur die Form (1 bis 20 Schlüssel aus Kleinbuchstaben, Werte Zahlen von 0 bis 5000 oder Texte bis 20 Zeichen). Was die Schlüssel bedeuten, legt die App fest. Die Außenmaße stehen in `w`, `d` und `h`.

### Stockwerke (ab Server 2.5.0)
`can` enthält `"etagen"`.
| Wo | Feld | Bedeutung |
|---|---|---|
| Etage | `ord` | Ganze Zahl von 0 bis 999, kleinste zuerst. `fromFlat` sortiert danach, Etagen ohne `ord` kommen ans Ende |
| Bauteil | `steig` | Kennung. Zwei Bauteile auf verschiedenen Etagen mit demselben Wert sind ein Deckendurchbruch |
| Leitung | `kabel` | Kennung. Leitungsstücke auf verschiedenen Etagen mit demselben Wert sind ein Kabel |

Jedes Stück gehört weiter zu genau einer Etage, `pts[].dev` zeigt nur auf Bauteile derselben Etage. Der Server prüft nicht, ob es das Gegenstück gibt: Wird eine Etage, ein Durchbruch oder ein Leitungsstück gelöscht, bleibt das andere Ende stehen. Die App muss damit umgehen, auch weil jemand vielleicht nur eine der beiden Seiten bearbeiten darf.

### Verlegeart (ab Server 2.6.0)
`can` enthält `"verlegung"`. Die Felder gehören zur Leitung:
| Feld | Werte |
|---|---|
| `lage` | `"ap"` auf Putz, `"kanal"` im Kabelkanal, fehlt = unter Putz |
| `rohr` | `1` = Kabel liegt im Rohr |
| `schlitz` | `1` = Kabelschlitz nötig |

Der Server prüft nur die einzelnen Werte. Passen sie nach gleichzeitigem Bearbeiten nicht zusammen, zählt `lage`: Im Kanal gelten `rohr` und `schlitz` nicht, auf Putz gilt `schlitz` nicht.

### Garten und Außenbereich (ab Server 2.6.0)
`can` enthält `"garten"`. Flächen wie Rasen, Terrasse und Beet haben das freiwillige Feld `form`: die Ecken als `[{ x, y }]` in cm um die Mitte, vor der Drehung. Es wird immer als Ganzes ersetzt. Fehlt es, ist die Fläche ein Rechteck aus `w` und `d`. Gartenteile gehören zum Bereich `geraet` und haben `room: null`. Dazu kommen die Leitungsarten `nyy315`, `nyy325` und `nyy525`. Der Server braucht den neuen `catalog.js`, bevor eine App diese Bauarten sendet.

### Fotos (ab Server 2.2.0)
Das Foto ist ein Objekt der Art `photo` in `floors[].photos` (`room`, `edge`, `note`, `at`, `w`, `h`) und läuft über den Abgleich. Es gehört zum Raum wie eine Tür. Sehen dürfen es alle im Projekt, bearbeiten alle mit mindestens einem Bereich auf „bearbeiten“: `canEdit(perms, 'photo')`. Kennt eine App `photo` nicht, kann sie einen Raum mit Fotos nicht löschen und bekommt einen Hinweis.

Die Bilddaten gehen getrennt hinüber, Schlüssel ist die Foto-ID. Sie ändern sich nie, ein neues Bild braucht eine neue ID.
| Aufruf | Antwort |
|---|---|
| `GET /projects/:id/photos` | `{ ids:[…] }`: Fotos, deren Bilddaten da sind |
| `PUT /projects/:id/photos/:pid` | Inhalt roh als `image/jpeg`, höchstens 8 MB, erst nach dem `sync`, der das Objekt anlegt. `{ ok:true }`, auch wenn es die Daten schon gibt. 404 `gone`, 403 `access`, 400 `input` (kein JPEG), 413 `size`, 507 `full` (Speicher auf dem Server knapp) |
| `GET /projects/:id/photos/:pid` | `image/jpeg`. 404 `pending`: Objekt da, Daten noch nicht. 404 `gone`: Objekt gibt es nicht |

Sind Bilddaten angekommen, steigt `rev`: `wait` meldet `changed`, und das Foto steht im nächsten `sync` unter `changes`. Dann lohnt ein neuer Versuch nach `pending`.
Daten gelöschter Fotos bleiben 60 Tage. Fehlen Daten danach oder nach dem Einspielen eines Backups, steht die ID nicht in `ids`: Geräte, die das Bild noch haben, sollten es dann erneut senden.

### Rechte in der Oberfläche
`canEdit(perms, 'device', { type })`, `canEdit(perms, 'line', { type })`, `canEdit(perms, 'opening')`, `canEdit(perms, 'room')`; Projektname `canEdit(perms,'meta',null,'name')`, Standardmaße `canEdit(perms,'meta',null,'std')`. Ausgeblendetes schickt der Server gar nicht erst. Verboten ist verboten, auch wenn die App es zuließe.

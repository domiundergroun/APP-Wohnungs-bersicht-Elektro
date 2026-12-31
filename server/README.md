# Raumader-Server

Online-Projekte für die Raumader-App: Benutzer mit Freischaltung, Rechte je Bereich, gemeinsames Arbeiten auch nach Offline-Phasen, Backup und Selbst-Update. Läuft mit Docker auf Linux.

## Installieren
Voraussetzungen: Linux-Server mit öffentlicher IPv4-Adresse, Port 80 und 443 in der Firewall des Anbieters geöffnet. Ein Domainname ist nicht nötig.

**Port 80 oder 443 ist schon belegt?** Das Installationsskript erkennt das und richtet Raumader daneben ein:

- Ist Port 443 belegt, läuft Raumader auf Port 8443 (oder dem nächsten freien). Dieser Port muss in der Firewall des Anbieters zusätzlich offen sein. In App und Browser gehört er zur Adresse, also `adresse:8443`.
- Sind beide belegt, reicht der vorhandene Webserver die Zertifikatsprüfung von Let's Encrypt weiter. Das Skript fragt vorher, legt dafür eine einzelne Datei `zzz-raumader.conf` an und entfernt sie wieder, falls der Webserver sie nicht annimmt. Das geht mit nginx, Apache und Nginx Proxy Manager (dort in `/data/nginx/custom/http.conf`).
- `http://<Adresse>` führt danach zu Raumader. Seiten unter anderen Namen und alles auf Port 443 bleiben unverändert.

```sh
curl -fsSL https://raw.githubusercontent.com/domiundergroun/APP-Wohnungs-bersicht-Elektro/main/server/installieren.sh -o installieren.sh
sudo sh installieren.sh
```

Das Skript installiert Docker, falls es fehlt, fragt nach der Adresse und zeigt am Ende die Adresse der Verwaltung und einen Einrichtungscode. Damit legst du im Browser das erste Admin-Konto an. Alles liegt unter `/opt/raumader`.

### Ohne Skript, nur mit Docker Compose
[docker-compose.yml](docker-compose.yml) reicht allein. Sie gehört nach `/opt/raumader`, daneben eine Datei `.env` mit der Zeile `ADRESSE=<IP oder Domainname>`. Dann dort `docker compose up -d` ausführen. Den Einrichtungscode zeigt `docker compose exec raumader cat /data/einrichtungscode`.

Neben einem vorhandenen Webserver kommen in `.env` dazu: `HTTP_PORT=8081`, `HTTPS_PORT=8443`, `ACME=disable_tlsalpn_challenge`, `PROTOKOLLE="h1 h2"` und `HSTS=`. Der Webserver muss dann `http://<Adresse>/.well-known/acme-challenge/` an `http://127.0.0.1:8081` weiterreichen. Bei freiem Port 80 stattdessen `HTTP_PORT=80`.

## Danach
1. Unter **Backup** Zeitplan und Speicherorte einstellen. Ein NAS zu Hause hinter dem Router holt sich das Backup am besten selbst ab, der fertige Befehl dafür steht in der Verwaltung.
2. In der App die Serveradresse eintragen und ein Konto beantragen.
3. Unter **Benutzer** freischalten, Projekt zuteilen und Rechte vergeben.

## Updates
Der Dienst `updater` sucht alle 15 Minuten nach einer neuen Version und spielt sie ein. Vorher wird ein Backup angelegt. Startet die neue Version nicht, läuft automatisch die alte weiter. In der Verwaltung lässt sich das abschalten. Der Dienst hat dafür Zugriff auf Docker, ist aber aus keinem Netz erreichbar.
`docker-compose.yml` selbst aktualisiert ein erneuter Aufruf von `installieren.sh`. `Caddyfile` und `updater.sh` stecken im Image und werden bei `docker compose up -d` in den Ordner `start` gelegt.

## Nützlich
```sh
cd /opt/raumader
docker compose ps                    # läuft alles?
docker compose logs --tail 50 raumader
docker compose exec raumader cat /data/einrichtungscode
```
Umzug auf einen neuen Server: dort installieren, ersten Admin anlegen, unter **Backup** die Backupdatei hochladen und den Wiederherstellungsschlüssel eingeben.

Niemand kommt mehr in die Verwaltung?
```sh
docker compose exec raumader node server/src/hilfe.js passwort <Benutzername>
docker compose exec raumader node server/src/hilfe.js zweischritt-aus <Benutzername>
```

## Sicherheit
- **Übertragung:** nur HTTPS ab TLS 1.2, das Zertifikat erneuert sich selbst.
- **Gespeicherte Daten:** Projektinhalte, Projektnamen, Protokoll und Zugangsdaten zu Backupzielen liegen mit AES-256-GCM verschlüsselt in der Datenbank. Der Hauptschlüssel `/opt/raumader/geheim/schluessel` liegt getrennt davon und ist in keinem Backup enthalten. Wer vollen Zugriff auf den laufenden Server hat, kann beides lesen. Benutzernamen, Rechte, Gerätenamen und Zeitangaben stehen unverschlüsselt in der Datenbank, Passwörter nur als scrypt-Prüfwert.
- **Backups:** immer verschlüsselt. Den Wiederherstellungsschlüssel zeigt die Verwaltung unter **Backup**. Ohne ihn lässt sich ein Backup auf keinem anderen Server einspielen. Bitte getrennt vom Server aufbewahren.
- **Anmeldung:** Freischaltung durch Admins, Bremse gegen Durchprobieren, wahlweise Anmeldung in zwei Schritten. Die Verwaltung meldet nach 12 Stunden ohne Nutzung ab.
- **Rechte:** prüft der Server bei jeder Änderung. Ausgeblendete Bereiche verlassen den Server nicht.
- **Container:** ohne Root-Rechte, schreibgeschützt und nur mit den nötigsten Fähigkeiten. Nur Caddy ist von außen erreichbar.
- **Updates:** kommen aus dem GitHub-Konto des Projekts. Dieses Konto unbedingt mit Zwei-Faktor-Anmeldung schützen, denn wer dort schreiben darf, bestimmt, was auf dem Server läuft.

## Für Entwickler
- Node ab 22.13, keine Abhängigkeiten. `node --test server/test/*.test.mjs`, starten mit `DATA_DIR=/tmp/rm node server/src/index.js`
- `src/sync.js` Abgleich und Rechte, `src/app.js` Schnittstelle, `src/backup.js` Backup, `admin/` Verwaltung. Die gemeinsamen Regeln mit der App stehen in `web/src/abgleich.js`.
- Schnittstelle: [docs/SCHNITTSTELLE.md](docs/SCHNITTSTELLE.md)
- Neue Version veröffentlichen: `version` in `server/package.json` erhöhen und auf `main` bringen. Der Workflow testet, baut das Image für amd64 und arm64 und legt es unter `ghcr.io` ab, die Server holen es sich dann selbst. Datenbankänderungen in `src/db.js` nur anhängen, nie bestehende Spalten entfernen.

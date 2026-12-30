# Raumader-Server

Online-Projekte für die Raumader-App: Benutzer mit Freischaltung, Rechte je Bereich, gemeinsames Arbeiten auch nach Offline-Phasen, Backup und Selbst-Update. Läuft mit Docker auf Linux.

## Installieren
Voraussetzungen: Linux-Server mit öffentlicher IPv4-Adresse, Port 80 und 443 frei und in der Firewall des Anbieters geöffnet. Ein Domainname ist nicht nötig.

```sh
curl -fsSL https://raw.githubusercontent.com/domiundergroun/APP-Wohnungs-bersicht-Elektro/main/server/installieren.sh -o installieren.sh
sudo sh installieren.sh
```

Das Skript installiert Docker, falls es fehlt, fragt nach der Adresse und zeigt am Ende die Adresse der Verwaltung und einen Einrichtungscode. Damit legst du im Browser das erste Admin-Konto an. Alles liegt unter `/opt/raumader`.

## Danach
1. Unter **Backup** Zeitplan und Speicherorte einstellen. Ein NAS zu Hause hinter dem Router holt sich das Backup am besten selbst ab, der fertige Befehl dafür steht in der Verwaltung.
2. In der App die Serveradresse eintragen und ein Konto beantragen.
3. Unter **Benutzer** freischalten, Projekt zuteilen und Rechte vergeben.

## Updates
Der Dienst `updater` sucht alle 15 Minuten nach einer neuen Version und spielt sie ein. Vorher wird ein Backup angelegt. Startet die neue Version nicht, läuft automatisch die alte weiter. In der Verwaltung lässt sich das abschalten. Der Dienst hat dafür Zugriff auf Docker, ist aber aus keinem Netz erreichbar.
Die Startdateien selbst (`docker-compose.yml`, `Caddyfile`, `updater.sh`) aktualisiert ein erneuter Aufruf von `installieren.sh`.

## Nützlich
```sh
cd /opt/raumader
docker compose ps                    # läuft alles?
docker compose logs --tail 50 raumader
docker compose exec raumader cat /data/einrichtungscode
```
Umzug auf einen neuen Server: dort installieren, ersten Admin anlegen, unter **Backup** die Backupdatei hochladen.
Backups enthalten alle Projekte und Benutzer. Zugangsdaten zu NAS und Server sind darin nur verschlüsselt und müssen nach einem Umzug neu eingegeben werden.

## Für Entwickler
- Node ab 22.13, keine Abhängigkeiten. `node --test server/test/*.test.mjs`, starten mit `DATA_DIR=/tmp/rm node server/src/index.js`
- `src/sync.js` Abgleich und Rechte, `src/app.js` Schnittstelle, `src/backup.js` Backup, `admin/` Verwaltung. Die gemeinsamen Regeln mit der App stehen in `web/src/abgleich.js`.
- Schnittstelle: [docs/SCHNITTSTELLE.md](docs/SCHNITTSTELLE.md)
- Neue Version veröffentlichen: `version` in `server/package.json` erhöhen und auf `main` bringen. Der Workflow testet, baut das Image für amd64 und arm64 und legt es unter `ghcr.io` ab, die Server holen es sich dann selbst. Datenbankänderungen in `src/db.js` nur anhängen, nie bestehende Spalten entfernen.

# Raumader-Server

Online-Projekte für die Raumader-App: Benutzer mit Freischaltung, Rechte je Bereich, gemeinsames Arbeiten auch nach Offline-Phasen, Backup und Selbst-Update. Läuft mit Docker auf Linux. Der Server hat keine Webseite, eingerichtet und verwaltet wird er in der App.

## Installieren
1. [docker-compose.yml](docker-compose.yml) kopieren und bei `ADMIN_PASSWORT` ein zufälliges Startpasswort eintragen, mindestens 16 Zeichen (`openssl rand -base64 18` erzeugt eins). Mit einem leeren oder einfachen Passwort startet der Server nicht.
2. In Portainer unter **Stacks** einfügen oder neben der Datei `docker compose up -d` ausführen.
3. In der Firewall Port 8443 (TCP) öffnen. Ist er belegt, in der Datei die linke Zahl bei `ports` ändern.
4. In der App `<IP oder Name>:8443` eintragen, mit `admin` und dem Startpasswort anmelden und ein eigenes Passwort festlegen. Erst danach funktioniert das Konto.

Port 80 und 443, eine Domain und ein vorhandener Webserver spielen keine Rolle.

## Updates
Der Dienst `updater` sucht alle 15 Minuten nach einer neuen Version und tauscht den Container aus, danach auch sich selbst. Vorher wird ein Backup angelegt. Startet die neue Version nicht, läuft automatisch die alte weiter. In der App lässt sich das abschalten. Der Dienst hat dafür Zugriff auf Docker, hängt aber an keinem Netz.

## Nützlich
```sh
docker logs --tail 50 raumader-raumader-1      # Meldungen und Prüfcode
docker exec raumader-raumader-1 node server/src/hilfe.js passwort <Benutzername>
docker exec raumader-raumader-1 node server/src/hilfe.js zweischritt-aus <Benutzername>
```
Fotos ändern sich nie und liegen deshalb im Backupordner und auf jedem Ziel nur einmal, im Unterordner `fotos`. Die Backups daneben bleiben klein. Ein Foto verschwindet dort erst, wenn kein aufbewahrtes Backup es mehr braucht. Lädst du ein Backup in der App herunter oder holt dein NAS es selbst ab, stecken alle Fotos mit in der Datei. Spielst du dagegen eine Datei direkt vom Ziel ein, holt der Server die Fotos danach selbst von dort.

Umzug auf einen neuen Server: dort installieren, als Admin anmelden, in der App unter **Backup** die Backupdatei hochladen und den Wiederherstellungsschlüssel eingeben. Das Zertifikat zieht mit um.

`docker compose down -v` und das Löschen der Volumes entfernen alle Daten samt Schlüssel.

## Sicherheit
- **Übertragung:** nur HTTPS ab TLS 1.2, mit einem eigenen, dauerhaften Zertifikat. Die App nimmt genau diesen Schlüssel an und keinen anderen. Beim ersten Kontakt beweist der Server mit dem Startpasswort, dass er der echte ist, bevor die App es sendet. Weitere Personen bekommen eine Einladung mit Adresse und Prüfcode. Ein normaler Browser warnt vor dem Zertifikat.
- **Startpasswort:** gilt nur bis zur ersten Anmeldung. Dasselbe gilt für Passwörter, die ein Admin vergibt.
- **Gespeicherte Daten:** Projektinhalte, Projektnamen, Protokoll und Zugangsdaten zu Backupzielen liegen mit AES-256-GCM verschlüsselt in der Datenbank. Der Hauptschlüssel liegt getrennt davon im Volume `schluessel` und ist in keinem Backup enthalten. Wer vollen Zugriff auf den laufenden Server hat, kann beides lesen. Benutzernamen, Rechte, Gerätenamen und Zeitangaben stehen unverschlüsselt in der Datenbank, Passwörter nur als scrypt-Prüfwert.
- **Backups:** immer verschlüsselt. Den Wiederherstellungsschlüssel zeigt die App unter **Backup**. Ohne ihn lässt sich ein Backup auf keinem anderen Server einspielen. Bitte getrennt vom Server aufbewahren.
- **Anmeldung:** Freischaltung durch Admins, Bremse gegen Durchprobieren, wahlweise Anmeldung in zwei Schritten.
- **Rechte:** prüft der Server bei jeder Änderung. Ausgeblendete Bereiche verlassen den Server nicht.
- **Container:** der Server läuft ohne Root-Rechte, schreibgeschützt und ohne Sonderrechte.
- **Updates:** kommen aus dem GitHub-Konto des Projekts. Dieses Konto unbedingt mit Zwei-Faktor-Anmeldung schützen, denn wer dort schreiben darf, bestimmt, was auf dem Server läuft.

## Für Entwickler
- Node ab 22.13, keine Abhängigkeiten. `node --test server/test/*.test.mjs`, starten mit `ADMIN_PASSWORT=<zufällig> DATA_DIR=/tmp/rm node server/src/index.js`
- `src/sync.js` Abgleich und Rechte, `src/app.js` Schnittstelle, `src/backup.js` Backup, `src/fotos.js` Bilddaten der Fotos, `src/tls.js` Zertifikat, `src/updater.js` Updates. Die gemeinsamen Regeln mit der App stehen in `web/src/abgleich.js`.
- Schnittstelle: [docs/SCHNITTSTELLE.md](docs/SCHNITTSTELLE.md)
- Neue Version veröffentlichen: `version` in `server/package.json` erhöhen und auf `main` bringen. Der Workflow testet, baut das Image für amd64 und arm64 und legt es unter `ghcr.io` ab, die Server holen es sich dann selbst. Datenbankänderungen in `src/db.js` nur anhängen, nie bestehende Spalten entfernen.

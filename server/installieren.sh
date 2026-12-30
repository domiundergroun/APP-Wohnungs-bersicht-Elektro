#!/bin/sh
# Richtet den Raumader-Server ein. Erneutes Ausführen aktualisiert die Startdateien, Daten und Einstellungen bleiben.
set -eu
DIR=${DIR:-/opt/raumader}
QUELLE=${QUELLE:-https://raw.githubusercontent.com/domiundergroun/APP-Wohnungs-bersicht-Elektro/main/server}
sag() { printf '\n\033[1m%s\033[0m\n' "$*"; }
ende() { printf '\n\033[31m%s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || ende "Bitte als root ausführen oder sudo davor schreiben."
command -v curl >/dev/null || ende "Das Programm curl fehlt. Bitte zuerst installieren."
if ! command -v docker >/dev/null; then sag "Docker wird installiert"; curl -fsSL https://get.docker.com | sh; fi
docker compose version >/dev/null 2>&1 || ende "Docker Compose fehlt. Bitte das Paket docker-compose-plugin installieren."

mkdir -p "$DIR/backups"; cd "$DIR"; chown 1000:1000 backups; chmod 700 backups
touch .env; chmod 600 .env
# Hauptschlüssel für die Datenbank. Er liegt bewusst nicht bei den Daten und wird nie überschrieben.
[ -s schluessel ] || { rm -rf schluessel; (umask 077; head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > schluessel); }
chown 1000:1000 schluessel; chmod 400 schluessel
grep -q '^SCHLUESSEL=' .env || printf 'SCHLUESSEL=%s/schluessel\n' "$DIR" >> .env
if ! grep -q '^ADRESSE=' .env; then
  vorschlag=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -n1)
  if [ -z "${ADRESSE:-}" ]; then
    printf '\nUnter welcher Adresse soll der Server erreichbar sein?\nEnter übernimmt %s, oder einen Domainnamen eingeben: ' "$vorschlag"
    read -r ADRESSE < /dev/tty || ADRESSE=
  fi
  ADRESSE=${ADRESSE:-$vorschlag}
  case "$ADRESSE" in ''|*[!A-Za-z0-9.-]*) ende "Diese Adresse ist ungültig.";; esac
  printf 'ADRESSE=%s\nBACKUP_DIR=%s/backups\n' "$ADRESSE" "$DIR" >> .env
fi
ADRESSE=$(sed -n 's/^ADRESSE=//p' .env | tail -n1)

if [ -z "$(docker ps -q --filter label=com.docker.compose.project=raumader --filter label=com.docker.compose.service=caddy)" ] && command -v ss >/dev/null; then
  belegt=$(ss -Hltnp '( sport = :80 or sport = :443 )' || true)
  [ -z "$belegt" ] || ende "Port 80 oder 443 ist schon belegt. Raumader braucht beide für das HTTPS-Zertifikat:
$belegt"
fi

sag "Dateien werden geladen"
for f in docker-compose.yml Caddyfile updater.sh; do curl -fsSL "$QUELLE/$f" -o "$f.neu"; mv "$f.neu" "$f"; done
sag "Raumader startet"
docker compose pull --quiet
docker compose up -d --remove-orphans --wait raumader || { docker compose logs --tail 30 raumader; ende "Der Server startet nicht. Die Meldungen stehen oben."; }
docker compose up -d --remove-orphans

printf '\nDas HTTPS-Zertifikat wird geholt '
ok=; i=0; while [ $i -lt ${VERSUCHE:-30} ]; do if curl -fsS -m 5 "https://$ADRESSE/api/health" >/dev/null 2>&1; then ok=1; break; fi; printf '.'; sleep 3; i=$((i+1)); done; echo
[ -n "$ok" ] || { printf '\nNoch kein gültiges Zertifikat. Meist sperrt die Firewall des Anbieters Port 80 oder 443.\nRaumader versucht es von selbst weiter. Meldungen: cd %s && docker compose logs caddy\n' "$DIR"; }
sag "Fertig. Verwaltung: https://$ADRESSE/admin/"
if docker compose exec -T raumader wget -qO- http://127.0.0.1:8080/api/info | grep -q '"setup":true'; then printf 'Einrichtungscode für das erste Admin-Konto: %s\n' "$(docker compose exec -T raumader cat /data/einrichtungscode)"; fi

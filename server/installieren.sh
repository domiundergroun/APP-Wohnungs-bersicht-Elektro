#!/bin/sh
# Richtet den Raumader-Server ein. Erneutes Ausführen aktualisiert die Startdateien, Daten und Einstellungen bleiben.
set -eu
DIR=${DIR:-/opt/raumader}
QUELLE=${QUELLE:-https://raw.githubusercontent.com/domiundergroun/APP-Wohnungs-bersicht-Elektro/main/server}
sag() { printf '\n\033[1m%s\033[0m\n' "$*"; }
ende() { printf '\n\033[31m%s\033[0m\n' "$*" >&2; exit 1; }

# Reicht im vorhandenen Webserver nur die Zertifikatsprüfung für unsere Adresse weiter. Klappt etwas nicht, wird die Datei wieder entfernt.
webserver() {
  innen=$1; case "$innen" in *:*) ;; *) innen=127.0.0.1:$innen;; esac
  nginxblock() { printf '# Raumader: Zertifikatsprüfung weiterreichen, sonst zur Verwaltung leiten\nserver {\n    listen %s80;\n    server_name %s;\n    location /.well-known/acme-challenge/ { proxy_pass http://%s; proxy_set_header Host $host; }\n    location / { return 302 https://$host:%s$request_uri; }\n}\n' "$1" "$ADRESSE" "$2" "$3"; }
  case "$WEB" in
    nginx)
      # Ganz ans Ende, damit unser Eintrag nie zur Standardseite für fremde Namen wird
      f=/etc/nginx/conf.d/zzz-raumader.conf; nginx -T 2>/dev/null | grep -q '^[[:space:]]*include.*/etc/nginx/sites-enabled/\*;' && f=/etc/nginx/sites-enabled/zzz-raumader.conf
      ip=; nginx -T 2>/dev/null | grep -Eq "^[[:space:]]*listen[[:space:]]+$ADRESSE:80" && ip=$ADRESSE:
      nginxblock "$ip" "$innen" "$2" > "$f"
      if ! nginx -t 2>"$DIR/webserver.log" || ! nginx -T 2>/dev/null | grep -q "Raumader: Zertifikat"; then rm -f "$f" .env.ports; cat "$DIR/webserver.log"; ende "nginx nimmt die Datei nicht an. Sie wurde wieder entfernt, deine Seiten laufen unverändert weiter."; fi
      nginx -s reload;;
    apache)
      ctl=$(command -v apache2ctl || command -v apachectl); ip='*'; "$ctl" -S 2>/dev/null | grep -Eq "^$ADRESSE:80" && ip=$ADRESSE
      if [ -d /etc/apache2/sites-enabled ]; then f=/etc/apache2/sites-enabled/zzz-raumader.conf; a2enmod -q proxy proxy_http alias >/dev/null; else f=/etc/httpd/conf.d/zzz-raumader.conf; fi
      printf '# Raumader: Zertifikatsprüfung weiterreichen, sonst zur Verwaltung leiten\n<VirtualHost %s:80>\n    ServerName %s\n    ProxyPreserveHost On\n    ProxyPass /.well-known/acme-challenge/ http://%s/.well-known/acme-challenge/\n    RedirectMatch 302 ^/(?!\\.well-known/acme-challenge/)(.*)$ https://%s:%s/$1\n</VirtualHost>\n' "$ip" "$ADRESSE" "$innen" "$ADRESSE" "$2" > "$f"
      if ! "$ctl" configtest 2>"$DIR/webserver.log"; then rm -f "$f" .env.ports; cat "$DIR/webserver.log"; ende "Apache nimmt die Datei nicht an. Sie wurde wieder entfernt, deine Seiten laufen unverändert weiter."; fi
      # Neu geladene Module brauchen bei Apache nur ein sanftes Neuladen, offene Verbindungen bleiben
      "$ctl" graceful;;
    npm)
      gw=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.Gateway}} {{end}}' "$NAME" | tr ' ' '\n' | grep . | head -n1); d=/data/nginx/custom
      docker exec "$NAME" sh -c "mkdir -p $d; touch $d/http.conf; cp $d/http.conf $d/http.conf.vor-raumader"
      nginxblock "" "${gw:-172.17.0.1}:$1" "$2" | docker exec -i "$NAME" sh -c "cat >> $d/http.conf"
      if ! docker exec "$NAME" nginx -t 2>"$DIR/webserver.log"; then docker exec "$NAME" mv $d/http.conf.vor-raumader $d/http.conf; rm -f .env.ports; cat "$DIR/webserver.log"; ende "Der Nginx Proxy Manager nimmt den Eintrag nicht an. Er wurde wieder entfernt."; fi
      docker exec "$NAME" nginx -s reload;;
  esac
}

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

# ---- Port 80 oder 443 schon belegt? Dann läuft Raumader daneben auf einem eigenen Port. ----
frei() { [ -z "$(ss -Hltn "( sport = :$1 )")" ]; }
naechster() { p=$1; while ! frei "$p"; do p=$((p+1)); done; echo "$p"; }
wer() { # Programm oder Container an einem Port
  c=$(docker ps --filter "publish=$1" --format '{{.Names}} {{.Image}}' | head -n1); [ -n "$c" ] && { echo "container $c"; return; }
  ss -Hltnp "( sport = :$1 )" | sed -n 's/.*users:(("\([^"]*\)".*/\1/p' | head -n1
}
fragen() { [ -n "${JA:-}" ] && return 0; printf '\n%s [j/n] ' "$1"; read -r antwort < /dev/tty || antwort=n; case "$antwort" in j|J|ja|Ja|y) return 0;; esac; return 1; }
WEB=; NAME=
if ! grep -q '^HTTPS_PORT=' .env && command -v ss >/dev/null && [ -z "$(docker ps -q --filter label=com.docker.compose.project=raumader --filter label=com.docker.compose.service=caddy)" ]; then
  p80=80; p443=443; acme=; proto='h1 h2 h3'
  if ! frei 443; then p443=$(naechster 8443); proto='h1 h2'; acme=disable_tlsalpn_challenge; fi
  if ! frei 80; then
    p80=$(naechster 8081)
    if [ "$p443" = 443 ]; then p80=127.0.0.1:$p80; acme=disable_http_challenge
    else
      set -- $(wer 80); WEB=${1:-unbekannt}; NAME=${2:-}
      case "$WEB ${3:-}" in container*nginx-proxy-manager*) WEB=npm;; container*) WEB="Container $NAME ($3)";; nginx*) WEB=nginx; p80=127.0.0.1:$p80;; apache2*|httpd*) WEB=apache; p80=127.0.0.1:$p80;; esac
    fi
  fi
  case "$WEB" in ''|nginx|apache|npm) ;; *) ende "Port 80 gehört zu: $WEB. Dafür gibt es noch keine automatische Einrichtung. Bitte schick diese Meldung, dann bekommst du eine passende.";; esac
  if [ "$p443$p80" != 44380 ]; then
    sag "Port 80 oder 443 nutzt schon: $(wer 80) $(wer 443)"
    echo "Kein Problem: Raumader läuft daneben und ist unter https://$ADRESSE$([ "$p443" = 443 ] || echo ":$p443") erreichbar."
    [ "$p443" = 443 ] || echo "Bitte in der Firewall des Anbieters zusätzlich Port $p443 (TCP) öffnen."
  fi
  if [ -n "$WEB" ]; then
    echo "Let's Encrypt prüft über Port 80, dass dir der Server gehört. Dafür bekommt dein Webserver ($WEB) eine kleine zusätzliche Datei, die nur für $ADRESSE gilt."
    echo "Danach führt http://$ADRESSE zu Raumader. Seiten unter anderen Namen und alles auf Port 443 bleiben, wie sie sind."
    fragen "Darf ich diese Datei anlegen und den Webserver neu laden?" || ende "Abgebrochen, am Webserver wurde nichts verändert. Raumader läuft noch nicht."
  fi
  printf 'HTTP_PORT=%s\nHTTPS_PORT=%s\nACME=%s\nPROTOKOLLE="%s"\n' "$p80" "$p443" "$acme" "$proto" > .env.ports
  [ "$p443" = 443 ] || echo 'HSTS=' >> .env.ports
  [ -z "$WEB" ] || webserver "$p80" "$p443"
  cat .env.ports >> .env; rm -f .env.ports
fi
HTTPS_PORT=$(sed -n 's/^HTTPS_PORT=//p' .env | tail -n1); ZIEL=$ADRESSE; [ "${HTTPS_PORT:-443}" = 443 ] || ZIEL=$ADRESSE:$HTTPS_PORT

sag "Dateien werden geladen"
for f in docker-compose.yml Caddyfile updater.sh; do curl -fsSL "$QUELLE/$f" -o "$f.neu"; mv "$f.neu" "$f"; done
sag "Raumader startet"
docker compose pull --quiet
docker compose up -d --remove-orphans --wait raumader || { docker compose logs --tail 30 raumader; ende "Der Server startet nicht. Die Meldungen stehen oben."; }
docker compose up -d --remove-orphans

printf '\nDas HTTPS-Zertifikat wird geholt '
ok=; i=0; while [ $i -lt ${VERSUCHE:-30} ]; do if curl -fsS -m 5 "https://$ZIEL/api/health" >/dev/null 2>&1; then ok=1; break; fi; printf '.'; sleep 3; i=$((i+1)); done; echo
[ -n "$ok" ] || { printf '\nNoch kein gültiges Zertifikat. Meist sperrt die Firewall des Anbieters Port 80 oder %s.\nRaumader versucht es von selbst weiter. Meldungen: cd %s && docker compose logs caddy\n' "${HTTPS_PORT:-443}" "$DIR"; }
sag "Fertig. Verwaltung: https://$ZIEL/admin/"
if docker compose exec -T raumader wget -qO- http://127.0.0.1:8080/api/info | grep -q '"setup":true'; then printf 'Einrichtungscode für das erste Admin-Konto: %s\n' "$(docker compose exec -T raumader cat /data/einrichtungscode)"; fi

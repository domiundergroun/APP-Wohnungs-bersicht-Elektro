#!/bin/sh
# Läuft im Dienst "updater". Sucht alle 15 Minuten nach einer neuen Version und spielt sie ein.
# Absprache mit dem Server über /control: auto (1/0), request ("check …" oder "install …"), status.json
C=/control; cd "$STACK" || exit 1
EVERY=${EVERY:-900}; WAIT=${WAIT:-120}
dc() { docker compose --project-directory "$STACK" -f "$STACK/docker-compose.yml" "$@"; }
IMAGE=$(dc config --images raumader 2>/dev/null | head -n1)
[ -n "$IMAGE" ] || { echo "Konfiguration nicht lesbar"; dc config --images; sleep 60; exit 1; }
checked=0; available=false; failed=false; error=false; bad=$(cat $C/bad 2>/dev/null); [ -n "$bad" ] && failed=true
status() { printf '{"beat":%s,"checked":%s,"available":%s,"failed":%s,"error":%s}' "$(date +%s)" "$checked" "$available" "$failed" "$error" > $C/status.tmp && chmod 644 $C/status.tmp && mv $C/status.tmp $C/status.json; }
running() { docker inspect -f '{{.Image}}' "$(dc ps -q raumader)" 2>/dev/null; }
wanted() { docker image inspect -f '{{.Id}}' "$IMAGE" 2>/dev/null; }
healthy() { i=0; while [ $i -lt "$WAIT" ]; do [ "$(docker inspect -f '{{.State.Health.Status}}' "$(dc ps -q raumader)" 2>/dev/null)" = healthy ] && return 0; sleep 2; i=$((i+2)); done; return 1; }
search() {
  # Die laufende Version vor dem Herunterladen benennen, damit sie für den Rückweg sicher erhalten bleibt
  cur=$(running); [ -n "$cur" ] && docker tag "$cur" raumader-aktuell:latest
  if [ -n "$NO_PULL" ] || docker pull -q "$IMAGE" >/dev/null 2>&1; then error=false; else error=true; echo "Suche nach Updates fehlgeschlagen"; fi
  checked=$(date +%s); new=$(wanted); available=false
  [ -n "$cur" ] && [ -n "$new" ] && [ "$cur" != "$new" ] && [ "$new" != "$bad" ] && available=true
}
install() {
  new=$(wanted); echo "Update auf $new"
  docker image inspect raumader-aktuell:latest >/dev/null || { echo "Kein Rückweg vorhanden, Update wird verschoben"; error=true; return; }
  if dc up -d --no-deps --pull never raumader && healthy; then echo "Update fertig"; docker tag "$IMAGE" raumader-aktuell:latest; bad=; rm -f $C/bad; failed=false; docker image prune -f --filter label=org.opencontainers.image.title=Raumader-Server >/dev/null 2>&1
  else echo "Neue Version startet nicht, zurück zur alten"; bad=$new; echo "$bad" > $C/bad; failed=true; docker tag raumader-aktuell:latest "$IMAGE"; dc up -d --no-deps --pull never raumader; healthy; fi
  available=false
}
trap 'exit 0' TERM INT
last=$(cat $C/request 2>/dev/null); next=0
while :; do
  req=$(cat $C/request 2>/dev/null); go=
  [ "$req" != "$last" ] && { last=$req; next=0; case "$req" in install*) go=1;; esac; }
  if [ "$(date +%s)" -ge "$next" ]; then
    search; [ "$(cat $C/auto 2>/dev/null)" = 1 ] && go=1; status
    [ "$available" = true ] && [ -n "$go" ] && { install; status; }
    next=$(( $(date +%s) + EVERY ))
  fi
  status; sleep 5 & wait $!
done

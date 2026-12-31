#!/bin/sh
# Läuft im Dienst "vorbereiten" vor jedem Start. /ordner ist /opt/raumader auf dem Server.
set -eu
cd /ordner; mkdir -p geheim start
cp /app/server/Caddyfile /app/server/updater.sh start/; chmod 755 start; chmod 644 start/*
if [ ! -s geheim/schluessel ]; then
  # Bis 1.1 lag der Hauptschlüssel direkt im Ordner
  if [ -s schluessel ] && [ -f schluessel ]; then cp schluessel geheim/schluessel
  elif [ -f /data/raumader.sqlite ]; then echo "Der Hauptschlüssel fehlt: geheim/schluessel. Ohne ihn sind die vorhandenen Daten nicht lesbar."; exit 1
  else (umask 077; head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > geheim/neu; mv geheim/neu geheim/schluessel); fi
fi
chown 1000:1000 geheim geheim/schluessel; chmod 700 geheim; chmod 400 geheim/schluessel
# Liegt der Backupordner auf einem Netzlaufwerk, sind Rechte dort oft nicht änderbar
chown 1000:1000 /backups && chmod 700 /backups || echo "Rechte am Backupordner lassen sich nicht setzen."

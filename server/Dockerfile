# Bauen aus dem Hauptverzeichnis: docker build -f server/Dockerfile .
FROM docker:cli AS ssh
FROM rclone/rclone:1 AS rclone
FROM node:24-alpine
# rclone kopiert Backups auf NAS und Server, ssh-keyscan merkt sich beim Einrichten den Schlüssel des Zielservers
COPY --from=rclone /usr/local/bin/rclone /usr/bin/rclone
COPY --from=ssh /usr/bin/ssh-keyscan /usr/bin/ssh-keyscan
RUN rclone version >/dev/null && ldd /usr/bin/ssh-keyscan >/dev/null \
 && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* \
 && mkdir -p /data /backups /control && chown node:node /data /backups /control
WORKDIR /app
COPY web/src/abgleich.js web/src/catalog.js web/src/
RUN echo '{"type":"module"}' > web/package.json
COPY server/package.json server/
COPY server/src server/src
COPY server/admin server/admin
# Startdateien, die der Dienst „vorbereiten“ auf den Server legt
COPY server/vorbereiten.sh server/updater.sh server/Caddyfile server/
ARG VERSION=0.0.0-lokal
ENV VERSION=$VERSION NODE_ENV=production NODE_NO_WARNINGS=1 DATA_DIR=/data BACKUP_DIR=/backups CONTROL_DIR=/control PORT=8080
LABEL org.opencontainers.image.title="Raumader-Server" org.opencontainers.image.version=$VERSION
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --start-interval=2s CMD wget -qO- http://127.0.0.1:8080/api/health || exit 1
CMD ["node","server/src/index.js"]

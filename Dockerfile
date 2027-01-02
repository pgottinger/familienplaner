# syntax=docker/dockerfile:1

# Basis: Debian slim (glibc) statt Alpine (musl). better-sqlite3 bringt Binaries für
# linux-arm64/x64 (glibc) mit; glibc ist der Standardfall, Alpine spart nur ca. 50 MB
# und bringt musl-Eigenheiten mit. Kein Compiler im Image nötig.
ARG NODE_IMAGE=node:24-slim

# Install-Skripte werden in beiden npm-ci-Schritten übersprungen (--ignore-scripts):
# better-sqlite3 bringt fertige Binaries mit (prebuilds/) und braucht kein Skript, aber
# npm 11 startet wegen binding.gyp ein implizites `node-gyp rebuild`, das ohne
# Python/Compiler scheitert. esbuild funktioniert über sein Plattform-Paket auch ohne Skript.

# --- Abhängigkeiten (alle, für den Build) ---
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --ignore-scripts

# --- Build ---
FROM deps AS build
COPY . .
RUN npm run build

# --- Nur Produktions-Abhängigkeiten ---
FROM ${NODE_IMAGE} AS prod-deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# --- Laufzeit ---
FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
# Stand des Codes im Image (setzt scripts/update.sh), für scripts/status.sh und „Über die App“.
ARG APP_REVISION=unbekannt
LABEL org.opencontainers.image.revision=$APP_REVISION
ENV APP_REVISION=$APP_REVISION
# BODY_SIZE_LIMIT: Fotos an Todos und Terminen bis 5 MB (Issue #67); Standard wären 512 KB.
ENV NODE_ENV=production \
	PORT=3000 \
	HOST=0.0.0.0 \
	DATABASE_URL=/data/familienplaner.db \
	MIGRATIONS_DIR=/app/drizzle \
	BODY_SIZE_LIMIT=6M

COPY --from=prod-deps --chown=root:root /app/node_modules ./node_modules
COPY --from=build --chown=root:root /app/build ./build
COPY --chown=root:root drizzle ./drizzle
COPY --chown=root:root package.json ./

# Datenordner gehört dem Nutzer "node" (UID/GID 1000); Code bleibt root-eigen und schreibgeschützt.
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
	CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

CMD ["node", "build"]

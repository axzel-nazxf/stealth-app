# syntax=docker/dockerfile:1

# --- Frontend assets -------------------------------------------------------
FROM node:26-bookworm-slim AS frontend
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build:ssr

# --- Inertia SSR server -----------------------------------------------------
FROM node:26-bookworm-slim AS ssr
WORKDIR /app
ENV NODE_ENV=production
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev && chown -R node:node /app
COPY --from=frontend --chown=node:node /src/bootstrap/ssr ./bootstrap/ssr
USER node
EXPOSE 13714
ENTRYPOINT ["node", "bootstrap/ssr/app.js"]

# --- Go binary --------------------------------------------------------------
FROM golang:1.27-bookworm AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
COPY --from=frontend /src/public/build ./public/build
RUN --mount=type=cache,id=stealth-go-build,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/stealth . \
    && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/stealth-sites ./cmd/site-server

FROM debian:bookworm-slim AS runtime-base
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --uid 10001 --create-home stealth

# --- Published sites -------------------------------------------------------
FROM scratch AS site-server
COPY --from=runtime-base /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=build /out/stealth-sites /stealth-sites
USER 10001:10001
EXPOSE 8143
ENTRYPOINT ["/stealth-sites"]

# --- Application runtime ---------------------------------------------------
FROM runtime-base AS runtime
WORKDIR /app
COPY --from=build --chown=stealth:stealth /out/stealth ./stealth
COPY --from=build --chown=stealth:stealth /src/public ./public
RUN mkdir -p storage/app/private storage/app/public storage/framework/cache storage/framework/sessions storage/framework/views storage/logs \
    && chown -R stealth:stealth /app
USER stealth
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8000/up || exit 1
ENTRYPOINT ["/app/stealth"]

#!/usr/bin/env bash
# Rebuild and publish the app to https://nazxf.my.id.
#
# Usage: ./scripts/deploy.sh
#
# Rebuilds the "app" and "ssr" images from the current working tree (committed
# or not), runs pending migrations, recreates only the app, ssr and worker
# containers, then verifies that the public site answers 200 and serves a
# freshly built CSS asset. Traefik, Postgres and Redis are left untouched.
set -euo pipefail

cd "$(dirname "$0")/.."

compose=(docker compose --env-file deploy/.env)
site_service=()
if [[ "${STEALTH_DEPLOY_STATIC:-0}" == 1 ]]; then
    compose+=(--profile static-hosting)
    site_service=(site-server)
fi
public_url="${PUBLIC_URL:-https://nazxf.my.id}"
public_curl=(curl)
if [[ -n "${PUBLIC_VERIFY_RESOLVE:-}" ]]; then
    public_curl+=(--resolve "$PUBLIC_VERIFY_RESOLVE")
fi
"${compose[@]}" config --quiet

echo '==> Building app + ssr images'
"${compose[@]}" build app ssr "${site_service[@]}"

echo '==> Checking the private MySQL server'
"${compose[@]}" up -d --wait --wait-timeout 100 --no-deps mysql

echo '==> Running database migrations'
"${compose[@]}" run --rm --no-deps app migrate --force

if (( ${#site_service[@]} )); then
    bash scripts/setup-site-reader.sh
    "${compose[@]}" up -d --no-deps site-server
fi

echo '==> Recreating app + ssr containers'
"${compose[@]}" up -d --no-deps app ssr

echo '==> Recreating worker container'
"${compose[@]}" up -d --no-deps --force-recreate worker

echo '==> Waiting for the app container to become healthy'
healthy=''
for _ in $(seq 1 30); do
    if curl -fsS -o /dev/null 'http://127.0.0.1:8000/up'; then
        healthy='yes'
        break
    fi
    sleep 2
done
if [ -z "$healthy" ]; then
    echo '!! /up did not return 200 within 60s' >&2
    "${compose[@]}" logs --tail=40 app >&2 || true
    exit 1
fi

if (( ${#site_service[@]} )); then
    "${compose[@]}" exec -T app sh -ec '
        origin="${STEALTH_SITES_URL#*://}"
        origin="${origin%/}"
        curl -fsS --retry 5 -H "Host: ${origin%%:*}" http://site-server:8143/up
    '
fi

echo '==> Verifying the public site'
cache_bust="$(date +%s)"
html=''
for _ in $(seq 1 15); do
    if html="$("${public_curl[@]}" -fsS "${public_url}/?deploy=${cache_bust}")"; then
        break
    fi
    html=''
    sleep 2
done
if [ -z "$html" ]; then
    echo "!! ${public_url} did not answer" >&2
    exit 1
fi
if [[ ! $html =~ (/build/assets/app-[A-Za-z0-9_-]+\.css) ]]; then
    echo '!! The build CSS asset is missing from the public page' >&2
    exit 1
fi
css="${BASH_REMATCH[1]}"
"${public_curl[@]}" -fsS -o /dev/null "${public_url}${css}"
status="$("${public_curl[@]}" -fsS -o /dev/null -w '%{http_code}' "${public_url}/?deploy=${cache_bust}")"

printf '    url:    %s\n' "$public_url"
printf '    status: %s\n' "$status"
printf '    css:    %s\n' "${css:-<not found>}"
printf '    app:    %s\n' "$("${compose[@]}" ps --format '{{.Status}}' app 2>/dev/null || echo unknown)"
printf '    worker: %s\n' "$("${compose[@]}" ps --format '{{.Status}}' worker 2>/dev/null || echo unknown)"

echo '==> Deploy complete'

#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

compose=(docker compose --env-file deploy/.env)
reader=deploy/site-reader.env
if [[ ! -e "$reader" ]]; then
    database="$("${compose[@]}" exec -T postgres printenv POSTGRES_DB | tr -d '\r')"
    [[ "$database" =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ ]] || { echo 'The database name must use letters, numbers and underscores.' >&2; exit 1; }
    password="$(openssl rand -hex 32)"
    (set -o noclobber; printf 'STEALTH_SITE_DATABASE_URL=postgres://stealth_site_reader:%s@postgres:5432/%s?sslmode=disable\n' "$password" "$database" > "$reader")
fi

[[ -f "$reader" && ! -L "$reader" && "$(stat -c %a "$reader")" == 600 ]] || { echo 'The reader env file must be a regular file with mode 600.' >&2; exit 1; }
line="$(cat "$reader")"
if [[ "$line" =~ ^STEALTH_SITE_DATABASE_URL=postgres://stealth_site_reader:([0-9a-f]{64})@postgres:5432/([a-zA-Z_][a-zA-Z0-9_]*)\?sslmode=disable$ ]]; then
    password="${BASH_REMATCH[1]}"
else
    echo 'The existing reader env file must use the generated reader DSN format.' >&2
    exit 1
fi

{
    cat <<'SQL'
SET log_statement = 'none';
SET log_min_error_statement = 'panic';
BEGIN;
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'stealth_site_reader') THEN
        CREATE ROLE stealth_site_reader LOGIN NOINHERIT;
    END IF;
END
$$;
SQL
    printf "ALTER ROLE stealth_site_reader LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '%s';\n" "$password"
    cat <<'SQL'
GRANT USAGE ON SCHEMA public TO stealth_site_reader;
GRANT SELECT ON public.published_site_assets TO stealth_site_reader;
GRANT SELECT ON public.published_domain_routes TO stealth_site_reader;
GRANT SELECT ON public.published_managed_subdomains TO stealth_site_reader;
COMMIT;
SQL
} | "${compose[@]}" exec -T postgres sh -c 'exec psql -Xq -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null
echo 'Published-site reader role is configured.'

#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# != 3 || ( "$1" != database && "$1" != mysql && "$1" != runner ) ]]; then
    echo "Usage: $0 database|mysql|runner AGE_RECIPIENT_FILE /absolute/offsite/backup.age" >&2
    exit 2
fi
if [[ "$3" != /* || "$3" != *.age || -e "$3" ]]; then
    echo 'Use a new absolute .age path on the off-site destination.' >&2
    exit 2
fi
recipients="$(realpath "$2")"
output="$3"
temporary="$(mktemp "${output}.XXXXXX")"
trap 'rm -f -- "$temporary"' EXIT

case "$1" in
    database)
        cd "$(dirname "$0")/.."
        postgres=(docker compose --env-file deploy/.env exec -T postgres)
        if [[ -n "${STEALTH_BACKUP_POSTGRES_CONTAINER:-}" ]]; then
            postgres=(docker exec "$STEALTH_BACKUP_POSTGRES_CONTAINER")
        fi
        "${postgres[@]}" sh -c \
            'exec pg_dump --format=custom --no-owner --no-acl -U "$POSTGRES_USER" -d "$POSTGRES_DB"' |
            age -R "$recipients" -o "$temporary"
        ;;
    mysql)
        server=(docker exec -u mysql "${STEALTH_BACKUP_MYSQL_CONTAINER:-stealth-mysql-1}")
        client=("${server[@]}" mysql -umysql --socket=/run/mysqld/mysql.sock --batch --skip-column-names)
        revision='SELECT COALESCE(SUM(revision),0) FROM stealth.workspaces'
        before="$("${client[@]}" -e "$revision")"
        schemas="$("${client[@]}" -e "SHOW DATABASES LIKE 'stealth%'")"
        mapfile -t names <<< "$schemas"
        [[ "$before" =~ ^[0-9]+$ && " ${names[*]} " == *" stealth "* ]]
        for name in "${names[@]}"; do
            [[ "$name" == stealth || "$name" =~ ^stealthdb[0-9a-f]{32}$ ]] || exit 1
        done
        "${server[@]}" mysqldump -umysql --socket=/run/mysqld/mysql.sock \
            --init-command="DO GET_LOCK('stealth.catalog', -1)" --no-tablespaces --hex-blob \
            --set-gtid-purged=OFF --single-transaction --databases "${names[@]}" |
            age -R "$recipients" -o "$temporary"
        # Fail closed if the catalog changed between enumeration and the dump.
        [[ "$before" == "$("${client[@]}" -e "$revision")" ]]
        ;;
    runner)
        state="${STEALTH_RUNNER_STATE:-/var/lib/stealth-runner}"
        age -R "$recipients" -o "$temporary" "$state/applications.json"
        ;;
esac
ln -- "$temporary" "$output"
printf 'Encrypted backup written to %s\n' "$output"

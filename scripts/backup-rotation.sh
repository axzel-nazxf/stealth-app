#!/usr/bin/env bash
# Keep recent PostgreSQL, MySQL and runner snapshots together. A failed set is never published.
set -euo pipefail
umask 077

destination="${STEALTH_BACKUP_DIR:-/var/backups/stealth/daily}"
recipients="${STEALTH_BACKUP_RECIPIENTS:-/root/.stealth-secrets/backup-recipients}"
[[ "$destination" == /* && -s "$recipients" ]] || exit 1
mkdir -p -- "$destination"
exec 9>"$destination/.lock"
flock -n 9
available=$(df -PB1 "$destination" | awk 'END {print $4}')
(( available > 10 * 1024 * 1024 * 1024 )) || { echo 'Less than 10 GiB of free space for snapshots' >&2; exit 1; }
stamp=$(date -u +%Y%m%dT%H%M%SZ)
stage=$(mktemp -d "$destination/.pending.XXXXXXXX")
trap 'rm -f -- "$stage/database.age" "$stage/runner.age" "$stage/mysql.age"; rmdir -- "$stage" 2>/dev/null || true' EXIT
for part in mysql database runner; do
    for attempt in 1 2 3; do
        if bash "$(dirname "$0")/backup-hosting.sh" "$part" "$recipients" "$stage/$part.age"; then
            break
        fi
        sleep "$attempt"
    done
    test -s "$stage/$part.age"
done
mv -T -- "$stage" "$destination/$stamp"
trap - EXIT
printf 'Encrypted snapshot ready at %s/%s\n' "$destination" "$stamp"

# Only prune complete, dated sets made by this job.
mapfile -t snapshots < <(find "$destination" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | grep -E '^[0-9]{8}T[0-9]{6}Z$' | sort -r)
saved=0
for name in "${snapshots[@]}"; do
    path="$destination/$name"
    [[ -s "$path/database.age" && -s "$path/runner.age" ]] || continue
    (( ++saved <= 7 )) && continue
    rm -f -- "$path/database.age" "$path/runner.age" "$path/mysql.age"
    rmdir -- "$path"
done

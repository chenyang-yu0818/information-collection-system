#!/bin/sh
set -eu

timestamp=$(date +%Y%m%d-%H%M%S)
backup_dir="$(pwd)/backups/$timestamp"
mkdir -p "$backup_dir"

docker compose exec -T db pg_dump -U ics -d ics > "$backup_dir/database.sql"
docker compose exec -T app tar -czf - -C /app/data uploads > "$backup_dir/uploads.tar.gz"

echo "Backup created: $backup_dir"

#!/bin/bash
# Isolated fixture-only restore rehearsal. No live credentials or exposed network ports.
set -eu
umask 077
fixture=$(mktemp -d)
cleanup() {
  mongod --shutdown --dbpath "$fixture/mongo" >/dev/null 2>&1 || true
  rm -rf "$fixture"
}
trap cleanup EXIT
mkdir -p "$fixture/mongo" "$fixture/data/photos" "$fixture/source"
mongod --dbpath "$fixture/mongo" --bind_ip 127.0.0.1 --port 27027 --fork --logpath "$fixture/mongod.log" >/dev/null
mongosh --quiet mongodb://127.0.0.1:27027/fixture --eval 'db.equipment.insertOne({id:"trailer-test", kit_contents:["Spare wheel"], reference_photos:["kit.jpg"]}); db.equipment.createIndex({id:1},{unique:true})' >/dev/null
printf '{"uri":"mongodb://127.0.0.1:27027"}' > "$fixture/connection.yml"
mongodump --config="$fixture/connection.yml" --db=fixture --gzip --archive="$fixture/data/database.archive.gz" >/dev/null 2>&1
printf 'fixture photo bytes' > "$fixture/source/kit.jpg"
rclone copy "$fixture/source" "$fixture/data/photos" --quiet
rclone check "$fixture/source" "$fixture/data/photos" --one-way --download --quiet
python3 - "$fixture/data" <<'PY'
import sys
from pathlib import Path
from run import create_manifest
create_manifest(Path(sys.argv[1]), {'BACKUP_DB_NAME':'fixture'}, 'fixture')
PY
export RESTIC_REPOSITORY="$fixture/repository"
export RESTIC_PASSWORD=fixture-only-password-not-for-production
restic init >/dev/null
restic backup "$fixture/data" --host sis-companion --tag sis-companion >/dev/null
restic check --read-data >/dev/null
restic restore latest --target "$fixture/restored" >/dev/null
python3 verify.py "$fixture/restored$fixture/data"
mongorestore --uri=mongodb://127.0.0.1:27027 --archive="$fixture/restored$fixture/data/database.archive.gz" --gzip --nsFrom='fixture.*' --nsTo='restored.*' >/dev/null 2>&1
mongosh --quiet mongodb://127.0.0.1:27027/restored --eval 'if(db.equipment.countDocuments({id:"trailer-test"})!==1)throw new Error("Document restore failed"); if(!db.equipment.getIndexes().some(i=>i.unique))throw new Error("Index restore failed")' >/dev/null
restic forget --host sis-companion --tag sis-companion --group-by host,tags --keep-within 15d --keep-last 1 --prune >/dev/null
restic check >/dev/null
printf 'Fixture MongoDB dump, encrypted snapshot, photo checksums, database/index restore and retention passed.\n'

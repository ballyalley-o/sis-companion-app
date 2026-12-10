# Nightly database and photo backup

Status: implementation prepared locally. No live backup bucket, credentials,
workflow publication or successful production backup has been verified.

## Policy

- Scheduled at 02:00 Australia/Brisbane nightly (16:00 UTC the previous day).
- Retain successful snapshots within 15 days of the newest snapshot. Preserve the
  most recent snapshot if backups stop; never expire the only recovery copy.
- Full selected MongoDB database archive, including collections and indexes, plus
  every object in the live photo bucket (reference, condition, profile photos and
  any other files stored there).
- Encrypted, deduplicated Restic repository in a **separate private bucket**.
- Read-only access to live MongoDB and live photo storage. No live bucket sync,
  deletion, public URL, app-admin endpoint or dependency on a running Mac.
- Source-photo checks, encrypted repository integrity check and a restore checksum
  manifest. Retention runs only after the new backup and integrity check succeed.
- Credentials never enter build arguments or logs; no database/photo artifacts
  are uploaded to GitHub. Plaintext staging stays in private, temporary memory
  inside the runner container and is removed afterward.

These are live logical backups, not atomic point-in-time snapshots. Records and
photos can change between collection reads, the database dump and the bucket copy.
For a guaranteed consistent recovery point, pause app writes and external writers
for the whole run or use a provider-supported snapshot/recovery arrangement.
This workflow does not claim to pause or lock your production application.
See [MongoDB's consistency guidance](https://www.mongodb.com/docs/database-tools/mongodump/).

## Activate on GitHub

1. Create a separate private S3-compatible backup bucket, for example
   `sis-companion-backup`. Keep public access disabled. Do **not** add an object
   lifecycle rule that deletes individual Restic repository objects after 15 days:
   unchanged photo chunks can be shared across snapshots. Restic manages retention.
2. Create two separately scoped storage credentials:
   - **Source:** list/read objects in the live photo bucket only.
   - **Backup:** list/read/write/delete objects in the backup bucket only.
   R2 uses S3 access keys and its account API endpoint, not a generic bearer token.
   [R2 instructions](https://developers.cloudflare.com/r2/get-started/s3/).
3. Create a MongoDB account with read access to the app database. The runner must
   reach MongoDB under your network access rules. GitHub-hosted runner IPs are not
   fixed; use an approved fixed-egress runner if needed. This setup does not widen
   Atlas IP access rules or expose MongoDB publicly.
4. In GitHub **Settings > Environments**, create `backup`. Add these environment
   secrets (the names match `backup.env.example`):

   | Secret | Value |
   |---|---|
   | `BACKUP_MONGO_URL` | Read-only connection URI, including required `authSource` |
   | `BACKUP_DB_NAME` | Actual production app database name |
   | `BACKUP_SOURCE_BUCKET` | Existing live photo bucket |
   | `BACKUP_SOURCE_ENDPOINT` | Source S3 API HTTPS origin |
   | `BACKUP_SOURCE_ACCESS_KEY_ID` | Source read/list key |
   | `BACKUP_SOURCE_SECRET_ACCESS_KEY` | Source secret |
   | `BACKUP_BUCKET` | Separate private backup bucket |
   | `BACKUP_ENDPOINT` | Backup S3 API HTTPS origin |
   | `BACKUP_ACCESS_KEY_ID` | Backup-only read/write/delete key |
   | `BACKUP_SECRET_ACCESS_KEY` | Backup secret |
   | `RESTIC_PASSWORD` | Strong random encryption password, at least 24 characters |

   Store a recovery copy of `RESTIC_PASSWORD` in the organization's password
   manager/offline recovery store. Losing it makes encrypted backups unreadable.
   Preserve deployment secrets such as `ZOHO_TOKEN_KEY` separately too; deployment
   environment variables are not included in the database/photo backup.
5. Publish `.github/workflows/backup.yml` on the default branch. In **Actions >
   Database and photo backup > Run workflow**, select `initialize` **once** to
   initialize the encrypted repository. Do not auto-initialize after a connection
   or password error.
6. Run `backup` manually. Confirm success in Actions, then perform the restore
   rehearsal below against a disposable target before relying on these backups.
7. Set the **repository Actions variable** `BACKUP_ENABLED` to `true` under
   **Settings > Secrets and variables > Actions > Variables**. Scheduled jobs stay
   disabled until this variable is set. Environment reviewer gates must not block
   unattended nightly runs. Set the variable to `false` to pause scheduling.
8. Enable GitHub Actions failure notifications in the responsible operator's
   notification settings and check the Actions run history. The workflow publishes
   an operational summary; it does not send app/email/Slack notifications itself.

GitHub schedules run only from the default branch and can be delayed. Monitor the
last successful run; 02:00 is the intended time, not a guaranteed execution SLA.
[GitHub scheduling guidance](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

## Local or managed-runner operation

```sh
cp ops/backup/backup.env.example ops/backup/backup.env
# Fill the ignored file privately; never paste credentials into chat.
docker build -f ops/backup/Dockerfile -t sis-backup ops/backup
docker run --rm --env-file ops/backup/backup.env --tmpfs /work:rw,noexec,nosuid,size=4g --tmpfs /tmp:rw,noexec,nosuid,size=64m sis-backup initialize
# Run initialize only once. Normal nightly operation:
docker run --rm --env-file ops/backup/backup.env --tmpfs /work:rw,noexec,nosuid,size=4g --tmpfs /tmp:rw,noexec,nosuid,size=64m sis-backup backup
```

The GitHub job uses these same tools, with secrets supplied by the environment.
The 4 GiB staging limit and 120-minute timeout suit a small initial installation;
increase runner capacity before the database and photos outgrow them. Deduplication
reduces stored copies of unchanged photos, but full source reads and integrity
checks still consume runtime, storage/API operations and potentially provider
charges. It is not a promise of free backup hosting.

## Restore rehearsal (never overwrite production first)

1. Keep the exact snapshot ID from `restic snapshots`. Restore into an empty private
   directory and a **disposable database/bucket**. Use a MongoDB restore target
   compatible with your production database version.
2. To use the container tools interactively:

```sh
mkdir -p .backup-restore
chmod 700 .backup-restore
docker run --rm -it --env-file ops/backup/backup.env \
  -v "$PWD/.backup-restore:/restore" --entrypoint bash sis-backup
# Inside the container, do not enable shell tracing:
export RESTIC_REPOSITORY="s3:${BACKUP_ENDPOINT}/${BACKUP_BUCKET}/sis-companion"
export AWS_ACCESS_KEY_ID="$BACKUP_ACCESS_KEY_ID"
export AWS_SECRET_ACCESS_KEY="$BACKUP_SECRET_ACCESS_KEY"
export AWS_DEFAULT_REGION=auto
restic snapshots --host sis-companion --tag sis-companion
# Replace SNAPSHOT_ID with the snapshot to rehearse:
restic restore SNAPSHOT_ID --target /restore
python3 /opt/backup/verify.py /restore/work/sis-companion
```

3. Write a private `/tmp/restore.yml` containing the disposable MongoDB target URI,
   with mode 600. Replace `SOURCE_DB` below with `database` from the restored
   manifest; `sis_restore_check` is a new disposable database. Do not add `--drop`.

```sh
mongorestore --config=/tmp/restore.yml --gzip \
  --archive=/restore/work/sis-companion/database.archive.gz \
  --nsInclude='SOURCE_DB.*' --nsFrom='SOURCE_DB.*' --nsTo='sis_restore_check.*'
```

4. Verify users, equipment, loan/handover links, orders, stock balances and indexes
   in the disposable database. The checksum script verifies archive/photo bytes,
   not application-level correctness or a database import.
5. Configure a separate `rclone` remote with write credentials scoped to a **new,
   empty restore bucket**, then copy (not sync) `/restore/work/sis-companion/photos/`
   there, preserving object paths. Do not point the backup read-only source token
   at a writable production restore operation.
6. Start an isolated SIS instance against these disposable targets and the required
   deployment secrets. Verify photo previews, login and loan/stock history.
7. Only plan a production cutover after the rehearsal succeeds. Stop writes during
   an actual recovery/cutover. Keep the old data until the recovery is reviewed.

## Fixture tests

```sh
python3 -m unittest discover -s ops/backup -p 'test_*.py'
docker build -f ops/backup/Dockerfile -t sis-backup ops/backup
docker run --rm --network none --entrypoint bash sis-backup /opt/backup/integration.sh
```

The isolated container test runs a temporary MongoDB with fake equipment, takes an
actual compressed dump, encrypts it with Restic, restores it, checks photo bytes,
imports the database into a new namespace and checks the unique index. It never
loads production credentials or touches the application database.

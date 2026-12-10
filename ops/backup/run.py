"""Encrypted nightly MongoDB + photo backups; never writes to the live data source."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from datetime import datetime, timezone
from urllib.parse import urlparse

TAG = "sis-companion"
RETENTION = "15d"


def required(env, name):
    value = env.get(name, "").strip()
    if not value:
        raise ValueError(f"Configure {name}")
    return value


def configuration(env):
    values = {name: required(env, name) for name in (
        "BACKUP_MONGO_URL", "BACKUP_DB_NAME", "BACKUP_SOURCE_BUCKET", "BACKUP_SOURCE_ENDPOINT",
        "BACKUP_SOURCE_ACCESS_KEY_ID", "BACKUP_SOURCE_SECRET_ACCESS_KEY", "BACKUP_BUCKET",
        "BACKUP_ENDPOINT", "BACKUP_ACCESS_KEY_ID", "BACKUP_SECRET_ACCESS_KEY", "RESTIC_PASSWORD",
    )}
    for name in ("BACKUP_SOURCE_ENDPOINT", "BACKUP_ENDPOINT"):
        parsed = urlparse(values[name])
        if parsed.scheme != "https" or not parsed.netloc or parsed.username or parsed.query or parsed.fragment or parsed.path not in ("", "/"):
            raise ValueError(f"{name} must be a private S3 API HTTPS origin")
        values[name] = values[name].rstrip("/")
    if values['BACKUP_SOURCE_ENDPOINT'].lower() == values['BACKUP_ENDPOINT'].lower() and values['BACKUP_SOURCE_BUCKET'] == values['BACKUP_BUCKET']:
        raise ValueError("Use a separate backup bucket from the live photo bucket")
    for name in ("BACKUP_BUCKET", "BACKUP_SOURCE_BUCKET"):
        if not re.fullmatch(r"[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]", values[name]):
            raise ValueError(f"Invalid {name}")
    if not re.fullmatch(r"[A-Za-z0-9_-]+", values['BACKUP_DB_NAME']):
        raise ValueError("Invalid BACKUP_DB_NAME")
    if not values['BACKUP_MONGO_URL'].startswith(('mongodb://', 'mongodb+srv://')):
        raise ValueError("BACKUP_MONGO_URL must be a MongoDB connection URI")
    if len(values['RESTIC_PASSWORD']) < 24:
        raise ValueError("Use a RESTIC_PASSWORD of at least 24 characters and store a recovery copy")
    return values


def child_environment(config):
    env = dict(os.environ)
    env.update({
        'RESTIC_REPOSITORY': f"s3:{config['BACKUP_ENDPOINT']}/{config['BACKUP_BUCKET']}/{TAG}",
        'RESTIC_PASSWORD': config['RESTIC_PASSWORD'],
        'RESTIC_CACHE_DIR': '/work/cache',
        'AWS_ACCESS_KEY_ID': config['BACKUP_ACCESS_KEY_ID'],
        'AWS_SECRET_ACCESS_KEY': config['BACKUP_SECRET_ACCESS_KEY'],
        'AWS_DEFAULT_REGION': 'auto',
        'RCLONE_CONFIG_LIVE_TYPE': 's3', 'RCLONE_CONFIG_LIVE_PROVIDER': 'Other',
        'RCLONE_CONFIG_LIVE_REGION': 'auto',
        'RCLONE_CONFIG_LIVE_ENDPOINT': config['BACKUP_SOURCE_ENDPOINT'],
        'RCLONE_CONFIG_LIVE_ACCESS_KEY_ID': config['BACKUP_SOURCE_ACCESS_KEY_ID'],
        'RCLONE_CONFIG_LIVE_SECRET_ACCESS_KEY': config['BACKUP_SOURCE_SECRET_ACCESS_KEY'],
    })
    # Never let a user's local config redirect either storage client.
    env.pop('RESTIC_REPOSITORY_FILE', None)
    env.pop('AWS_PROFILE', None)
    env['RCLONE_CONFIG'] = '/dev/null'
    return env


def command(args, env):
    # Tools can print connection strings or object paths on failure. Do not relay raw output.
    with tempfile.TemporaryFile() as output:
        result = subprocess.run(args, env=env, stdout=output, stderr=output, check=False)
    if result.returncode:
        raise RuntimeError(f"{args[0]} {args[1]} failed (exit {result.returncode}); inspect the job result before retrying")


def digest(path):
    value = hashlib.sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            value.update(chunk)
    return value.hexdigest()


def create_manifest(root, config, started):
    rows = []
    for path in sorted(root.rglob('*')):
        if path.is_symlink():
            raise RuntimeError("Backup staging must not contain symlinks")
        if path.is_file() and path.name != 'manifest.json':
            rows.append({'path': path.relative_to(root).as_posix(), 'bytes': path.stat().st_size, 'sha256': digest(path)})
    manifest = {'format': 1, 'started_at': started, 'completed_at': datetime.now(timezone.utc).isoformat(),
                'database': config['BACKUP_DB_NAME'], 'consistency': 'live-logical-not-point-in-time',
                'retention_days': 15, 'files': rows}
    (root / 'manifest.json').write_text(json.dumps(manifest, indent=2))
    return manifest


def backup(config, env, root, runner=command):
    started = datetime.now(timezone.utc).isoformat()
    # Fail before staging if the repository is absent or the recovery password is wrong.
    runner(['restic', 'snapshots', '--tag', TAG, '--host', TAG], env)
    root.mkdir(parents=True, mode=0o700)
    (root / 'photos').mkdir(mode=0o700)
    with tempfile.TemporaryDirectory(prefix='sis-mongo-config-') as private:
        connection = Path(private) / 'connection.yml'
        connection.write_text(json.dumps({'uri': config['BACKUP_MONGO_URL']}))
        connection.chmod(0o600)
        runner(['mongodump', f'--config={connection}', f"--db={config['BACKUP_DB_NAME']}", '--gzip', f'--archive={root / "database.archive.gz"}'], env)
    archive = root / 'database.archive.gz'
    if not archive.is_file() or archive.stat().st_size == 0:
        raise RuntimeError("Database dump is empty or missing; existing backups retained")
    source = f"live:{config['BACKUP_SOURCE_BUCKET']}"
    runner(['rclone', 'copy', source, str(root / 'photos'), '--quiet'], env)
    runner(['rclone', 'check', source, str(root / 'photos'), '--one-way', '--download', '--quiet'], env)
    manifest = create_manifest(root, config, started)
    runner(['restic', 'backup', str(root), '--host', TAG, '--tag', TAG], env)
    runner(['restic', 'check', '--read-data'], env)
    # Only verified successful runs may apply retention. Never delete from the source bucket.
    runner(['restic', 'forget', '--tag', TAG, '--host', TAG, '--group-by', 'host,tags', '--keep-within', RETENTION, '--keep-last', '1', '--prune'], env)
    runner(['restic', 'check'], env)
    return {'ok': True, 'retention_days': 15, 'photos': sum(row['path'].startswith('photos/') for row in manifest['files'])}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['initialize', 'backup', 'check'])
    args = parser.parse_args()
    os.umask(0o077)
    try:
        config = configuration(os.environ)
        env = child_environment(config)
        if args.action == 'initialize':
            command(['restic', 'init'], env)
            print('Encrypted backup repository initialized. Keep the password recovery copy offline.')
        elif args.action == 'check':
            command(['restic', 'check', '--read-data'], env)
            print('Encrypted repository integrity check passed.')
        else:
            root = Path('/work/sis-companion')
            if root.exists():
                raise ValueError('Use a fresh private /work directory for each run')
            try:
                print(json.dumps(backup(config, env, root)))
            finally:
                shutil.rmtree(root, ignore_errors=True)
    except (ValueError, RuntimeError) as error:
        raise SystemExit(str(error))

if __name__ == '__main__':
    main()

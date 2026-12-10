"""Offline verification of a restored backup; never connects to the production database."""
import argparse
import json
from pathlib import Path
from run import digest


def verify(root):
    root = root.resolve()
    manifest = json.loads((root / 'manifest.json').read_text())
    if manifest.get('format') != 1:
        raise ValueError('Unsupported backup format')
    expected = set()
    for row in manifest['files']:
        path = (root / row['path']).resolve()
        if not path.is_relative_to(root) or row['path'] in expected:
            raise ValueError('Unsafe or duplicate manifest path')
        expected.add(row['path'])
        if not path.is_file() or path.stat().st_size != row['bytes'] or digest(path) != row['sha256']:
            raise ValueError('Restored file missing or checksum mismatch')
    if 'database.archive.gz' not in expected:
        raise ValueError('Database archive missing from manifest')
    actual = {path.relative_to(root).as_posix() for path in root.rglob('*') if path.is_file() and path != root / 'manifest.json'}
    if actual != expected:
        raise ValueError('Restored file inventory differs from manifest')
    return len(expected)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('path', type=Path)
    args = parser.parse_args()
    print(f'Verified {verify(args.path)} restored files. Database restore testing is still required.')

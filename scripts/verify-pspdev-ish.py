#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Validate a checked-in PSPDEV SDK payload or an iOS PspDevIsh.bundle."""
import argparse
import hashlib
import json
import pathlib
import re
import sys
import tempfile


def check_archive(path, count, expected_hash):
    if path.is_symlink() or not path.is_file() or path.stat().st_size != count:
        raise ValueError('Missing SDK archive or byte-count mismatch.')
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    if digest.hexdigest() != expected_hash:
        raise ValueError('SDK archive SHA256 mismatch.')


def verify(directory, assemble=False):
    manifest_path = directory / 'manifest.json'
    if manifest_path.is_symlink() or not manifest_path.is_file() or manifest_path.stat().st_size > 65536:
        raise ValueError('Missing or oversized SDK manifest.')
    manifest = json.loads(manifest_path.read_text())
    if not isinstance(manifest, dict):
        raise ValueError('SDK manifest must be an object.')
    required = {'formatVersion': 1, 'architecture': 'x86', 'libc': 'musl',
                'archive': 'alpine-pspdev-x86.tar.gz'}
    for key, value in required.items():
        if manifest.get(key) != value:
            raise ValueError('Invalid SDK manifest field: ' + key)
    expected_hash = manifest.get('sha256', '')
    if not isinstance(expected_hash, str) or not re.fullmatch('[0-9a-f]{64}', expected_hash):
        raise ValueError('Invalid archive SHA256.')
    count = manifest.get('archiveBytes')
    if type(count) is not int or not 0 < count <= 9_007_199_254_740_991:
        raise ValueError('Invalid SDK archive byte count.')
    verification = manifest.get('verification', {})
    if not isinstance(verification, dict) or verification.get('qemu') is not True or verification.get('ishCli') is not True:
        raise ValueError('SDK compile/link verification is incomplete.')
    if verification.get('iosApp') is not False:
        raise ValueError('Manifest must distinguish CLI validation from the untested iOS app.')
    archive = directory / manifest['archive']
    try:
        check_archive(archive, count, expected_hash)
    except ValueError:
        if not assemble:
            raise
        chunks = manifest.get('chunks', [])
        if not isinstance(chunks, list) or not 1 <= len(chunks) <= 99:
            raise ValueError('Missing or invalid SDK chunk list.')
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(mode='wb', prefix=archive.name + '.assembling-',
                                             dir=directory, delete=False) as target:
                temporary = pathlib.Path(target.name)
                for index, chunk in enumerate(chunks):
                    expected_name = archive.name + f'.part{index:02d}'
                    if not isinstance(chunk, dict) or chunk.get('file') != expected_name:
                        raise ValueError('Unsafe or out-of-order SDK chunk filename.')
                    part = directory / expected_name
                    part_count = chunk.get('bytes')
                    if type(part_count) is not int or not 0 < part_count <= 75 * 1024 * 1024:
                        raise ValueError('Invalid SDK chunk size.')
                    if part.is_symlink() or not part.is_file() or part.stat().st_size != part_count:
                        raise ValueError('Missing SDK chunk: ' + expected_name)
                    checksum = hashlib.sha256()
                    with part.open('rb') as source:
                        for block in iter(lambda: source.read(1024 * 1024), b''):
                            checksum.update(block)
                            target.write(block)
                    if checksum.hexdigest() != chunk.get('sha256'):
                        raise ValueError('SDK chunk SHA256 mismatch: ' + expected_name)
            # Never publish an invalid canonical archive. Preserve any old file
            # until the staging archive has passed all size/hash checks.
            check_archive(temporary, count, expected_hash)
            temporary.replace(archive)
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)
    print('PSPDEV_SDK_BUNDLE_OK', archive, count, expected_hash)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', nargs='?', type=pathlib.Path,
                        default=pathlib.Path(__file__).resolve().parents[1] / 'sdk/ish')
    parser.add_argument('--assemble', action='store_true',
                        help='Reassemble checked-in chunks if the archive is absent or invalid.')
    args = parser.parse_args()
    try:
        verify(args.directory, args.assemble)
    except (ValueError, OSError, json.JSONDecodeError) as error:
        print(str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())

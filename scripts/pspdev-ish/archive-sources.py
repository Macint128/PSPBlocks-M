#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Capture corresponding PSPDEV source snapshots, local patches and source downloads."""
import argparse
import hashlib
import json
import os
import pathlib
import shutil
import subprocess
import tempfile


def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def git(path, *args):
    return subprocess.check_output(['git', '-C', str(path), *args], text=True).strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('build_root', type=pathlib.Path)
    parser.add_argument('output', type=pathlib.Path)
    args = parser.parse_args()
    source_root = args.build_root.resolve() / 'src'
    project = pathlib.Path(__file__).resolve().parents[2]
    repositories = []
    downloads = []
    for directory, dirs, files in os.walk(source_root):
        dirs[:] = [name for name in dirs if name != '.git']
        directory = pathlib.Path(directory)
        if (directory / '.git').exists():
            repositories.append(directory)
        for name in files:
            if name.endswith(('.tar.gz', '.tar.xz', '.tar.bz2', '.zip', '.tgz')):
                if '.pkg.tar.' not in name and not name.startswith('psp-'):
                    downloads.append(directory / name)
    args.output.resolve().parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='pspdev-source-') as tmp:
        work = pathlib.Path(tmp)
        (work / 'git-snapshots').mkdir()
        (work / 'source-downloads').mkdir()
        sources = []
        for index, repo in enumerate(sorted(repositories)):
            name = f'{index:03d}-{repo.name}'
            snapshot = work / 'git-snapshots' / (name + '.tar')
            with snapshot.open('wb') as stream:
                subprocess.run(['git', '-C', str(repo), 'archive', '--format=tar', 'HEAD'],
                               stdout=stream, check=True)
            patch = work / 'git-snapshots' / (name + '.patch')
            with patch.open('wb') as stream:
                subprocess.run(['git', '-C', str(repo), 'diff', '--binary', 'HEAD'],
                               stdout=stream, check=True)
            sources.append({'path': str(repo.relative_to(source_root)),
                            'repository': git(repo, 'remote', 'get-url', 'origin'),
                            'commit': git(repo, 'rev-parse', 'HEAD'),
                            'snapshot': str(snapshot.relative_to(work)),
                            'sha256': digest(snapshot),
                            'patch': str(patch.relative_to(work))})
            print('Captured', repo.name, flush=True)
        seen = set()
        for index, source in enumerate(sorted(downloads)):
            checksum = digest(source)
            if checksum in seen:
                continue
            seen.add(checksum)
            target = work / 'source-downloads' / f'{index:03d}-{source.name}'
            shutil.copy2(source, target)
            sources.append({'download': str(source.relative_to(source_root)),
                            'file': str(target.relative_to(work)), 'sha256': checksum})
        shutil.copytree(project / 'scripts/pspdev-ish', work / 'build-scripts')
        shutil.copy2(project / 'scripts/package-pspdev-ish.py', work / 'package-pspdev-ish.py')
        shutil.copy2(project / 'sdk/ish/SOURCES.json', work / 'REVIEWED-SOURCES.json')
        (work / 'SOURCES.json').write_text(json.dumps(sources, indent=2) + '\n')
        (work / 'README.txt').write_text(
            'Git snapshots contain tracked source at the exact built revision.\n'
            'Apply each matching .patch with git apply or patch before rebuilding.\n'
            'source-downloads contains retained upstream source archives.\n'
            'Build wrappers and packaging code are included.\n'
            'Alpine runtime package sources and APKBUILD recipes must also accompany\n'
            'a complete distribution; see the runtime package/source inventory.\n')
        subprocess.run(['tar', '-cJf', str(args.output.resolve()), '-C', str(work), '.'], check=True)
    print(args.output, digest(args.output))


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Package a completed, tested PSPDEV build with an Alpine x86 runtime.
Run on a Linux build host (not in the iOS app). Never packages a partial build.
"""
import argparse
import hashlib
import json
import os
import pathlib
import shutil
import stat
import subprocess

REQUIRED_STAGES = ('binutils', 'gcc-stage1', 'newlib', 'pthread', 'gcc-stage2',
                   'extra', 'sdk', 'libraries', 'psplinkusb', 'ebootsigner')
RUNTIME_PACKAGES = ('make', 'bash', 'pkgconf', 'cmake', 'git', 'perl', 'python3',
                    'libusb', 'readline', 'gmp', 'mpfr4', 'mpc1', 'libstdc++',
                    'libarchive', 'gpgme', 'curl', 'ucl', 'ncurses-libs', 'zlib')


def sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def run(*args):
    subprocess.run([str(arg) for arg in args], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build-root', type=pathlib.Path, required=True)
    parser.add_argument('--runtime-root', type=pathlib.Path, required=True,
                        help='Fresh Alpine 3.14 x86 root; must not contain /src.')
    parser.add_argument('--verification', type=pathlib.Path, required=True)
    parser.add_argument('--output', type=pathlib.Path,
                        default=pathlib.Path(__file__).resolve().parents[1] / 'sdk/ish')
    args = parser.parse_args()
    build = args.build_root.resolve()
    runtime = args.runtime_root.resolve()
    if build == runtime or (runtime / 'src').exists():
        parser.error('Runtime root must be separate from the build environment.')
    for stage in REQUIRED_STAGES:
        if not (build / 'src/state' / (stage + '.done')).is_file():
            parser.error('Incomplete SDK build: stage ' + stage)
    gpgme_marker = build / 'src/state/host-gpgme.done'
    if not gpgme_marker.is_file() or gpgme_marker.read_text().strip() != '1.18.0':
        parser.error('Alpine 3.14 requires the source-built GPGME 1.18.0 override.')
    verification = json.loads(args.verification.read_text())
    if verification.get('qemu') is not True or verification.get('ishCli') is not True:
        parser.error('Both QEMU and iSH CLI compile/link tests must pass first.')
    if verification.get('iosApp') is not False:
        parser.error('This packaging flow does not establish iOS app validation.')
    if not (runtime / 'etc/alpine-release').is_file():
        parser.error('An extracted Alpine minirootfs is required.')
    shutil.copy2('/etc/resolv.conf', runtime / 'etc/resolv.conf')
    run('chroot', runtime, '/sbin/apk', 'add', '--no-cache', '--no-progress', *RUNTIME_PACKAGES)
    sdk_src = build / 'usr/local/pspdev'
    sdk_dst = runtime / 'usr/local/pspdev'
    if sdk_dst.exists():
        parser.error('Runtime already contains a SDK; use a fresh runtime root.')
    shutil.copytree(sdk_src, sdk_dst, symlinks=True)
    # Alpine's installed-package inventory still records GPGME 1.15.1. Preserve
    # the explicit override separately; its full corresponding source is shipped.
    gpgme_files = sorted((build / 'usr/lib').glob('libgpgme.so*'))
    if not gpgme_files or not any(path.is_file() and not path.is_symlink() for path in gpgme_files):
        parser.error('Source-built GPGME shared library is missing.')
    for source in gpgme_files:
        target = runtime / 'usr/lib' / source.name
        if target.exists() or target.is_symlink():
            target.unlink()
        shutil.copy2(source, target, follow_symlinks=False)
    (runtime / 'etc/profile.d').mkdir(parents=True, exist_ok=True)
    (runtime / 'etc/profile.d/pspdev.sh').write_text(
        'export PSPDEV=/usr/local/pspdev\nexport PATH="$PSPDEV/bin:$PATH"\n')
    (runtime / 'root').mkdir(exist_ok=True)
    (runtime / 'dev').mkdir(exist_ok=True)
    for name, minor in (('null', 3), ('zero', 5), ('random', 8), ('urandom', 9)):
        device = runtime / 'dev' / name
        if device.is_symlink() or (device.exists() and not stat.S_ISCHR(device.stat().st_mode)):
            device.unlink()
        if not device.exists():
            os.mknod(device, stat.S_IFCHR | 0o666, os.makedev(1, minor))
    # The fixed prefix is retained so binutils, GCC specs and PSP package paths agree.
    run('chroot', runtime, '/bin/sh', '-c',
        '. /etc/profile.d/pspdev.sh && psp-gcc --version && '
        'psp-config --pspsdk-path && psp-pacman --version')
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    archive = output / 'alpine-pspdev-x86.tar.gz'
    # GNU tar preserves Unix modes, symbolic links and device nodes for iSH import.
    run('tar', '--numeric-owner', '--owner=0', '--group=0', '--use-compress-program=gzip -9', '-cf', archive,
        '-C', runtime, '.')
    chunks = []
    with archive.open('rb') as source:
        index = 0
        while True:
            first = source.read(1024 * 1024)
            if not first:
                break
            part = output / (archive.name + f'.part{index:02d}')
            count = 0
            checksum = hashlib.sha256()
            with part.open('wb') as target:
                block = first
                while block:
                    target.write(block)
                    checksum.update(block)
                    count += len(block)
                    if count >= 75 * 1024 * 1024:
                        break
                    block = source.read(1024 * 1024)
            chunks.append({'file': part.name, 'bytes': count, 'sha256': checksum.hexdigest()})
            index += 1
    manifest = {
        'formatVersion': 1,
        'architecture': 'x86',
        'libc': 'musl',
        'alpine': (runtime / 'etc/alpine-release').read_text().strip(),
        'prefix': '/usr/local/pspdev',
        'archive': archive.name,
        'sha256': sha256(archive),
        'archiveBytes': archive.stat().st_size,
        'chunks': chunks,
        'versions': {'gcc': '15.2.0', 'binutils': '2.44', 'newlib': '4.6.0'},
        'runtimeOverrides': [{'package': 'gpgme', 'version': '1.18.0',
                              'reason': 'pacman 7.1 requires GPGME >=1.18',
                              'sourceSha256': '361d4eae47ce925dba0ea569af40e7b52c645c4ae2e65e5621bf1b6cdd8b0e9e'}],
        'verification': verification,
    }
    (output / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    (output / 'SHA256SUMS').write_text(manifest['sha256'] + '  ' + archive.name + '\n')
    print(json.dumps(manifest, indent=2))


if __name__ == '__main__':
    main()

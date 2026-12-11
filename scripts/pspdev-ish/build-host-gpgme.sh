#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# pacman 7.1 requires GPGME >=1.18; Alpine 3.14 provides 1.15.
# Build the C library with full OpenPGP support; only optional language bindings
# are omitted. Install in /usr so existing PSPDEV build scripts find it.
set -Eeuo pipefail
version=1.18.0
checksum=361d4eae47ce925dba0ea569af40e7b52c645c4ae2e65e5621bf1b6cdd8b0e9e
mkdir -p /src/support /src/state /src/logs
if [[ -f /src/state/host-gpgme.done ]] && [[ "$(pkg-config --modversion gpgme)" == "$version" ]]; then
  echo "SKIP host-gpgme $version"; exit 0
fi
cd /src/support
archive="gpgme-$version.tar.bz2"
[[ -f "$archive" ]] || curl --fail --location --retry 3 \
  "https://gnupg.org/ftp/gcrypt/gpgme/$archive" -o "$archive"
printf '%s  %s\n' "$checksum" "$archive" | sha256sum -c -
[[ -d "gpgme-$version" ]] || tar -xjf "$archive"
mkdir -p gpgme-build
cd gpgme-build
export CC=/usr/bin/gcc CXX=/usr/bin/g++
[[ ! -x /opt/ish-host/bin/native-gcc ]] || export CC=/opt/ish-host/bin/native-gcc
[[ ! -x /opt/ish-host/bin/native-g++ ]] || export CXX=/opt/ish-host/bin/native-g++
export CFLAGS='-O2 -march=i486 -mtune=generic -mno-mmx -mno-sse -mno-sse2'
export CXXFLAGS="$CFLAGS"
../"gpgme-$version"/configure --prefix=/usr --libdir=/usr/lib --enable-languages=no \
  --disable-gpg-test --disable-gpgsm-test --disable-g13-test --disable-gpgconf-test
make -j"${PSPDEV_JOBS:-2}"
make install
[[ "$(pkg-config --modversion gpgme)" == "$version" ]]
# This is an explicit override of Alpine's package files. Preserve its source,
# and copy the shared library into the separate distribution runtime too.
find /usr/lib -maxdepth 1 -name 'libgpgme.so*' -print > /src/state/host-gpgme-files.txt
printf '%s\n' "$version" > /src/state/host-gpgme.done
printf 'GPGME_SOURCE_BUILD_COMPLETED %s\n' "$version"

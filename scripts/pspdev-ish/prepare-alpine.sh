#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -Eeuo pipefail
if [[ "${1:-}" == --help ]]; then
  echo 'Usage: bash prepare-alpine.sh (inside a dedicated Alpine 3.14 x86 build environment as root)'
  exit 0
fi
[[ -f /etc/alpine-release ]] || { echo 'Alpine Linux is required.' >&2; exit 2; }
[[ "$(apk --print-arch)" == x86 ]] || { echo 'x86 (32-bit) Alpine is required, not aarch64 or x86_64.' >&2; exit 2; }
[[ "$(id -u)" == 0 ]] || { echo 'Run as root inside a dedicated build container.' >&2; exit 2; }
apk add --no-progress build-base bash git patch wget curl ca-certificates texinfo \
  flex bison gettext gmp-dev mpfr-dev mpc1-dev libusb-dev readline-dev \
  libarchive-dev curl-dev openssl-dev gpgme-dev libtool autoconf automake cmake pkgconf \
  ncurses-dev zlib-dev ucl-dev meson ninja file python3 py3-pip linux-headers \
  xz tar libarchive-tools diffutils gawk perl which coreutils pax-utils
# Alpine 3.14 ships Meson 0.58, but PSPDEV's pacman 7.1 requires >= 0.61.
python3 -m pip install --no-deps 'meson==1.3.2'
mkdir -p /src /src/logs /src/state /usr/local/pspdev
fetch() {
  local name=$1 ref=$2
  if [[ ! -d "/src/$name/.git" ]]; then
    git clone --depth 1 "https://github.com/pspdev/$name.git" "/src/$name"
  fi
  git -C "/src/$name" fetch --depth 1 origin "$ref"
  git -C "/src/$name" checkout --detach "$ref"
}
fetch pspdev c7242430ae440f9be6b0cbe2fe2f467cca0b62d0
fetch psptoolchain-allegrex f1729ffa96dedcb05a3ecc4c00d1b794131cd6f2
fetch psptoolchain-extra b5f01b00e428a604832e0dfb4bfbb991d1397e3f
fetch pspsdk 0fe4b31721d402ac9e83ee0699829a0ea7d84c4b
bash "$(dirname "$0")/build-host-gpgme.sh" 2>&1 | tee /src/logs/host-gpgme.log
printf '\nPrepared. Run the checked-in build-in-alpine.sh next.\n'
printf 'Default concurrency: PSPDEV_JOBS=4. Use PSPDEV_JOBS=1 for iSH.\n'
printf 'Source rebuild on iSH can be very slow and needs substantial storage.\n'

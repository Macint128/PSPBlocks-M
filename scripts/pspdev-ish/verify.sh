#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Run inside Alpine x86 under QEMU, iSH CLI, or the actual iSH iOS app.
set -Eeuo pipefail
export PSPDEV=${PSPDEV:-/usr/local/pspdev}
export PATH="$PSPDEV/bin:$PATH"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORK=$(mktemp -d /tmp/pspdev-verify.XXXXXX)
trap 'rm -rf "$WORK"' EXIT
for tool in psp-gcc psp-g++ psp-as psp-ld psp-ar psp-config psp-pacman; do
  command -v "$tool"
done
psp-gcc --version
psp-g++ --version
psp-as --version
psp-ld --version
psp-config --pspsdk-path
psp-pacman --version
printf 'int square(int x) { return x * x; }\n' > "$WORK/probe.c"
printf '#include <vector>\nint probe() { std::vector<int> v{1,2,3}; return v.at(1); }\n' > "$WORK/probe.cpp"
for optimization in 0 2; do
  psp-gcc -O"$optimization" -c "$WORK/probe.c" -o "$WORK/c-$optimization.o"
  psp-g++ -std=c++17 -O"$optimization" -c "$WORK/probe.cpp" -o "$WORK/cpp-$optimization.o"
done
psp-gcc -O2 -flto -c "$WORK/probe.c" -o "$WORK/lto.o"
psp-ar rcs "$WORK/probe.a" "$WORK/c-2.o"
cp "$ROOT/smoke/Makefile" "$ROOT/smoke/main.cpp" "$WORK/"
make -C "$WORK" -j1
[[ -s "$WORK/EBOOT.PBP" && -s "$WORK/ish-pspdev-test.elf" ]]
printf '\nPSPDEV_VERIFY_OK: C/C++ -O0/-O2, LTO object, archive, SDK link, EBOOT.PBP\n'
# This verifies generation of PSP binaries; it does not run them on the PSP.

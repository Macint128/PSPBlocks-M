#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ISH_URL="https://github.com/ish-app/ish.git"
ISH_COMMIT="35bf43d137364ebbbc155be7d1d7aa980b49333d"
ISH_SOURCE="${ROOT_DIR}/.native-deps/ish-${ISH_COMMIT:0:12}"
BUILD_ROOT="${ROOT_DIR}/.native-build/ish"
TARGETS=(libish libish_emu libfakefs)

usage() {
  cat <<'USAGE'
Usage: scripts/build-ish-ios-core.sh

On macOS with Xcode, Meson, Ninja, Python 3, and network access, fetches the
pinned iSH source and builds its Linux-user emulation, emulator, and fakefs
static libraries for iPhone arm64 and Apple Silicon iOS Simulator. Each static
library is packaged as an XCFramework under .native-build/ish/.

This is only the native core. It does not boot a shell or import an Alpine
root filesystem. The app still needs an iSH session/TTY bridge and rootfs
initialization before a Linux environment is usable.
USAGE
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage
  exit 0
fi

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "error: iSH iOS core builds require macOS with Xcode; this host is $(uname -s)." >&2
  exit 2
fi

for tool in git xcodebuild xcrun meson ninja python3; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "error: required tool not found: $tool" >&2
    exit 2
  fi
done

mkdir -p "$(dirname "$ISH_SOURCE")" "$BUILD_ROOT"
if [[ ! -d "$ISH_SOURCE/.git" ]]; then
  git init "$ISH_SOURCE"
  git -C "$ISH_SOURCE" remote add origin "$ISH_URL"
  git -C "$ISH_SOURCE" fetch --depth 1 origin "$ISH_COMMIT"
  git -C "$ISH_SOURCE" checkout --detach FETCH_HEAD
fi
actual_commit="$(git -C "$ISH_SOURCE" rev-parse HEAD)"
if [[ "$actual_commit" != "$ISH_COMMIT" ]]; then
  echo "error: iSH source is at $actual_commit; expected pinned commit $ISH_COMMIT." >&2
  echo "Remove the generated checkout and rerun to use the reviewed source revision." >&2
  exit 2
fi
git -C "$ISH_SOURCE" submodule update --init --recursive

build_library() {
  local target="$1"
  local sdk="$2"
  local derived="$3"
  local platform_suffix="$4"
  xcodebuild \
    -project "$ISH_SOURCE/iSH.xcodeproj" \
    -target "$target" \
    -configuration Release \
    -sdk "$sdk" \
    -arch arm64 \
    SYMROOT="${derived}/Build/Products" \
    OBJROOT="${derived}/Build/Intermediates" \
    CODE_SIGNING_ALLOWED=NO \
    build >&2

  local archive="${derived}/Build/Products/Release-${platform_suffix}/${target}.a"
  if [[ ! -f "$archive" ]]; then
    echo "error: expected iSH archive was not produced: $archive" >&2
    exit 1
  fi
  printf '%s\n' "$archive"
}

for target in "${TARGETS[@]}"; do
  device_archive="$(build_library "$target" iphoneos "${BUILD_ROOT}/device" iphoneos)"
  simulator_archive="$(build_library "$target" iphonesimulator "${BUILD_ROOT}/simulator" iphonesimulator)"
  output="${BUILD_ROOT}/${target}.xcframework"
  rm -rf "$output"
  xcodebuild -create-xcframework \
    -library "$device_archive" \
    -library "$simulator_archive" \
    -output "$output"
  echo "Created: $output"
done

echo "iSH core archives are packaged. A rootfs and native session/TTY bridge are still required to boot Linux."

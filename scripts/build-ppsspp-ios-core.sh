#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PPSSPP_URL="https://github.com/hrydgard/ppsspp.git"
PPSSPP_COMMIT="fa50bb1976065c4f8b1b47af227d367fe9771555" # v1.20.4
DEPS_DIR="${ROOT_DIR}/.native-deps"
BUILD_ROOT="${ROOT_DIR}/.native-build/ppsspp"
SOURCE_DIR="${DEPS_DIR}/ppsspp-v1.20.4"
OUTPUT_DIR="${BUILD_ROOT}/PPSSPPCore.xcframework"

usage() {
  cat <<'USAGE'
Usage: scripts/build-ppsspp-ios-core.sh

On macOS with Xcode, CMake, Git, and Apple's iOS SDKs, this script checks out
PPSSPP v1.20.4, builds its official libretro core for iPhone arm64 and the
Apple Silicon iOS simulator, and packages the frameworks as an XCFramework.

Output: .native-build/ppsspp/PPSSPPCore.xcframework
This builds/links only the emulator core. It does not implement a libretro
frontend or enable game rendering, audio, input, or execution in the app.
USAGE
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage
  exit 0
fi

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "error: iOS PPSSPP core builds require macOS with Xcode; this host is $(uname -s)." >&2
  exit 2
fi

for tool in git cmake xcodebuild xcrun python3; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "error: required tool not found: $tool" >&2
    exit 2
  fi
done

mkdir -p "$DEPS_DIR" "$BUILD_ROOT"
if [[ ! -d "$SOURCE_DIR/.git" ]]; then
  git clone "$PPSSPP_URL" "$SOURCE_DIR"
  git -C "$SOURCE_DIR" checkout --detach "$PPSSPP_COMMIT"
fi

actual_commit="$(git -C "$SOURCE_DIR" rev-parse HEAD)"
if [[ "$actual_commit" != "$PPSSPP_COMMIT" ]]; then
  echo "error: $SOURCE_DIR is at $actual_commit; expected pinned PPSSPP commit $PPSSPP_COMMIT." >&2
  echo "Remove that generated checkout and rerun to use the reviewed upstream revision." >&2
  exit 2
fi

git -C "$SOURCE_DIR" submodule update --init --recursive

# The upstream CMake target is a shared library. Mark it as an Apple framework
# so CocoaPods can link/embed it as a normal iOS XCFramework dependency.
python3 - "$SOURCE_DIR/libretro/CMakeLists.txt" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
text = path.read_text()
needle = "add_library(ppsspp_libretro SHARED ${LIBRETRO_SRCS})"
replacement = needle + "\nset_target_properties(ppsspp_libretro PROPERTIES FRAMEWORK TRUE FRAMEWORK_VERSION A MACOSX_FRAMEWORK_IDENTIFIER org.pspblocks.ppsspp.libretro)"
if replacement not in text:
    if needle not in text:
        raise SystemExit(f"error: expected upstream CMake target was not found in {path}")
    path.write_text(text.replace(needle, replacement, 1))
PY

configure_and_build() {
  local platform="$1"
  local build_dir="$2"
  cmake -S "$SOURCE_DIR" -B "$build_dir" -G Xcode \
    -DCMAKE_TOOLCHAIN_FILE="$SOURCE_DIR/cmake/Toolchains/ios.cmake" \
    -DIOS_PLATFORM="$platform" \
    -DLIBRETRO=ON \
    -DMOBILE_DEVICE=ON \
    -DUSE_FFMPEG=OFF \
    -DUSE_DISCORD=OFF \
    -DUSE_MINIUPNPC=OFF \
    -DUSE_SYSTEM_LIBPNG=OFF \
    -DCMAKE_XCODE_ATTRIBUTE_CODE_SIGNING_ALLOWED=NO
  cmake --build "$build_dir" --config Release --target ppsspp_libretro
  local sdk_suffix="iphoneos"
  if [[ "$platform" == "SIMULATOR" ]]; then
    sdk_suffix="iphonesimulator"
  fi
  FRAMEWORK_PATH="$(find "$build_dir" -type d -name 'ppsspp_libretro.framework' -path "*/Release-${sdk_suffix}/*" -print -quit)"
  if [[ -z "$FRAMEWORK_PATH" ]]; then
    echo "error: CMake did not produce ppsspp_libretro.framework for $platform." >&2
    exit 1
  fi
}

configure_and_build OS "${BUILD_ROOT}/device"
DEVICE_FRAMEWORK="$FRAMEWORK_PATH"
configure_and_build SIMULATOR "${BUILD_ROOT}/simulator"
SIMULATOR_FRAMEWORK="$FRAMEWORK_PATH"

rm -rf "$OUTPUT_DIR"
xcodebuild -create-xcframework \
  -framework "$DEVICE_FRAMEWORK" \
  -framework "$SIMULATOR_FRAMEWORK" \
  -output "$OUTPUT_DIR"

echo "Created: $OUTPUT_DIR"
echo "This core is not a runnable app by itself; a libretro frontend is still required."

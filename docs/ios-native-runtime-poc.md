# iOS native runtime PoC

The local Expo module at `modules/psp-native-runtime` establishes the iOS boundary for future PSP compiler and emulator integration.

## Implemented

- `getRuntimeStatus()` reports native bridge availability, optional PPSSPP and iSH core bundles, and whether the iSH shell can boot. The shell currently reports `not_bootable` in every build.
- `stagePbp(fileUri)` validates the 40-byte minimum header and PBP signature, then copies the file to the app's `Documents/PSPBlocks/Games` directory.
- The Build screen reports that the compiler remains on the Debian ARM64 runner. It does not claim that a bundled emulator core is running.
- `scripts/build-ppsspp-ios-core.sh` provides an optional macOS/Xcode build path for PPSSPP's libretro core.
- `scripts/build-ish-ios-core.sh` pins the reviewed iSH source revision and packages `libish`, `libish_emu`, and `libfakefs` as device and Apple Silicon Simulator XCFrameworks. CocoaPods links the iSH artifacts only when all three exist.

## Linux environment status

The intended iSH architecture uses x86 user-mode emulation and Linux syscall translation. Its sample root filesystem is Alpine i386. iSH also provides fakefs support, which converts a tarball into its virtual filesystem store. See the [iSH project](https://github.com/ish-app/ish).

The new build script packages libraries only. It does not currently package an Alpine root filesystem, call iSH's fakefs importer, start a process, or connect a TTY to the React Native app. The iSH source has a complete iOS application layer, but reusing its core libraries alone does not produce a bootable shell. PSPDEV binaries are outside this scope and remain unlinked. The existing build action still compiles through the configured Debian ARM64 runner.

`pnpm ish:ios` requires macOS, Xcode, Meson, Ninja, Python 3, and network access. It creates `.native-build/ish/{libish,libish_emu,libfakefs}.xcframework`. The script fails immediately on this Linux host; no iOS build or device validation has been performed here. After a successful build, run `pnpm ios:prebuild`, then `cd ios && pod install` before building in Xcode.

## PPSSPP status

The selected component is PPSSPP's official libretro core, the same plugin interface used by RetroArch—not the RetroArch application or its frontend. The existing `scripts/build-ppsspp-ios-core.sh` pins PPSSPP v1.20.4 and packages the device and Apple Silicon Simulator slices. Its XCFramework has not been built in this Linux sandbox. Even when linked, the app still needs a libretro frontend for rendering, audio, input, lifecycle, and game loading before it can run a PBP.

## PSPDEV integration path

PSPDEV is a hosted compiler toolchain, not an iOS runtime library. The user's chosen scope is to prepare the Linux runtime only; PSPDEV and PSPSDK will be supplied separately. The proposed compatibility target remains iSH's Alpine i386 Linux environment. A Debian ARM64 host build is not interchangeable with binaries for that emulated ABI. See the [PSPDEV project](https://github.com/pspdev/pspdev).

## Licensing and source delivery

iSH is GPL-3.0-or-later with the additional terms in `modules/psp-native-runtime/THIRD_PARTY_LICENSES.md` and `modules/psp-native-runtime/licenses/ISH_LICENSE_IOS.txt`. When distributing an app containing iSH-derived binaries, publish the corresponding source, license text, notices, and build modifications as required by the applicable GPL terms. The build script pins the iSH source commit so the source can be reconstructed.

## Next technical gates

1. Build all iSH XCFrameworks on macOS and verify their slices and CocoaPods linkage.
2. Add an app-owned rootfs preparation/import flow using iSH fakefs APIs, with clear download, storage, and upgrade behavior.
3. Implement a native iSH session and PTY/TTY bridge with safe start, stop, input, output, and lifecycle handling.
4. Run a shell on an iPhone and validate filesystem persistence and project-file transfer.
5. Once the user supplies PSPDEV, verify a real `psp-gcc` compile/link and EBOOT.PBP packaging inside that iSH environment.
6. Separately implement a libretro frontend before claiming PPSSPP game execution.

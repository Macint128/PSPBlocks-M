# iOS native runtime PoC

The local Expo module at `modules/psp-native-runtime` establishes the iOS boundary for future PSP compiler and emulator integration.

## Implemented

- `getRuntimeStatus()` reports native bridge availability, optional PPSSPP and iSH core bundles, and whether the iSH shell can boot. The shell currently reports `not_bootable` in every build.
- `getSdkBundle()` validates the optional `PspDevIsh.bundle` manifest, archive byte count, and streaming SHA256, then returns local archive and manifest URIs. `archive_bundled` means packaged data, not a booted or working compiler session.
- `stagePbp(fileUri)` validates the 40-byte minimum header and PBP signature, then copies the file to the app's `Documents/PSPBlocks/Games` directory.
- The Build screen reports that the compiler remains on the Debian ARM64 runner. It does not claim that a bundled emulator core is running.
- `scripts/build-ppsspp-ios-core.sh` provides an optional macOS/Xcode build path for PPSSPP's libretro core.
- `scripts/build-ish-ios-core.sh` pins the reviewed iSH source revision and packages `libish`, `libish_emu`, and `libfakefs` as device and Apple Silicon Simulator XCFrameworks. CocoaPods links the iSH artifacts only when all three exist.

## Linux environment status

The intended iSH architecture uses x86 user-mode emulation and Linux syscall translation. Its sample root filesystem is Alpine i386. iSH also provides fakefs support, which converts a tarball into its virtual filesystem store. See the [iSH project](https://github.com/ish-app/ish).

The iSH core script packages libraries only. The separate SDK packaging path at `scripts/package-pspdev-ish.py` creates an Alpine x86 root filesystem with PSPDEV after the source build and QEMU/iSH CLI compile tests pass. CocoaPods includes the SDK archive and manifest only when both files exist in `sdk/ish`. The native module does not call iSH's fakefs importer, start a process, or connect a TTY to React Native. Reusing the core libraries and including a rootfs archive does not by itself produce a bootable shell. The existing build action still compiles through the configured Debian ARM64 runner.

`pnpm ish:ios` requires macOS, Xcode, Meson, Ninja, Python 3, and network access. It creates `.native-build/ish/{libish,libish_emu,libfakefs}.xcframework`. The script fails immediately on this Linux host; no iOS build or device validation has been performed here. After a successful build, run `pnpm ios:prebuild`, then `cd ios && pod install` before building in Xcode.

## PPSSPP status

The selected component is PPSSPP's official libretro core, the same plugin interface used by RetroArch—not the RetroArch application or its frontend. The existing `scripts/build-ppsspp-ios-core.sh` pins PPSSPP v1.20.4 and packages the device and Apple Silicon Simulator slices. Its XCFramework has not been built in this Linux sandbox. Even when linked, the app still needs a libretro frontend for rendering, audio, input, lifecycle, and game loading before it can run a PBP.

## PSPDEV integration path

PSPDEV is a hosted compiler toolchain, not an iOS runtime library. The SDK build and bundle path now targets iSH's Alpine x86 musl environment. Host compiler wrappers apply conservative x86 CPU flags without leaking them into PSP MIPS builds. The full source path uses `LOCAL_PACKAGE_BUILD=1` rather than downloading prebuilt PSP libraries. A Debian ARM64 host build is not interchangeable with binaries for the emulated ABI. Build, packaging, source and licensing details are in [`sdk/ish/README.md`](../sdk/ish/README.md).

## Licensing and source delivery

iSH is GPL-3.0-or-later with the additional terms in `modules/psp-native-runtime/THIRD_PARTY_LICENSES.md` and `modules/psp-native-runtime/licenses/ISH_LICENSE_IOS.txt`. When distributing an app containing iSH-derived binaries, publish the corresponding source, license text, notices, and build modifications as required by the applicable GPL terms. The build script pins the iSH source commit so the source can be reconstructed.

## Next technical gates

1. Build all iSH XCFrameworks on macOS and verify their slices and CocoaPods linkage.
2. Add an app-owned rootfs preparation/import flow using iSH fakefs APIs, with clear download, storage, and upgrade behavior.
3. Implement a native iSH session and PTY/TTY bridge with safe start, stop, input, output, and lifecycle handling.
4. Run a shell on an iPhone and validate filesystem persistence and project-file transfer.
5. Run the bundled SDK's C/C++ and EBOOT.PBP verification on the actual iPhone; QEMU and Linux iSH CLI results are separate validation gates.
6. Separately implement a libretro frontend before claiming PPSSPP game execution.

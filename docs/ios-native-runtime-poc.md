# iOS native runtime PoC

The local Expo module at `modules/psp-native-runtime` establishes a native iOS boundary for future PSP compiler and emulator integration.

## Implemented in this PoC

- `getRuntimeStatus()` reports that the iOS bridge is present and explicitly reports `pspdevCompiler: not_linked`. It reports `ppssppCore: framework_bundled` only when the optional XCFramework is present at CocoaPods install time; otherwise it reports `not_linked`.
- `stagePbp(fileUri)` accepts a local file URL, checks the 40-byte minimum header and `00 50 42 50` PBP signature, then copies the file to the app's `Documents/PSPBlocks/Games` directory.
- The iOS Build screen runs the native validation/staging step after downloading a PBP. It then retains the existing system share-sheet handoff.
- Web and Expo Go fall back safely. A custom native iOS build is required to exercise the Swift module.
- `scripts/build-ppsspp-ios-core.sh` pins official PPSSPP v1.20.4 and provides a macOS/Xcode build path for its libretro core as a device + Apple Silicon simulator XCFramework. The CocoaPods spec optionally links/embeds that artifact when it exists.

## Not implemented

The XCFramework build script has not been run in this Linux sandbox because Xcode and the iOS SDK are unavailable. Even after the framework is built and bundled, the libretro core is not yet initialized: the app has no libretro frontend for video/Metal or OpenGL ES rendering, audio callbacks, input, lifecycle, or game loading. Therefore no PBP executes in the app yet. The app does not compile C on the iPhone, contain iSH, or include PSPDEV binaries. The existing build button still sends source to the configured Debian ARM64 runner. Never treat `framework_bundled` as “emulator running.”

## PPSSPP libretro core build (macOS only)

The selected component is PPSSPP's official libretro core, the same plugin interface used by RetroArch—not the RetroArch application or its full frontend. On a Mac with Xcode/Command Line Tools, CMake, Git, and network access, run:

```sh
pnpm ppsspp:ios
pnpm ios:prebuild
cd ios && pod install && cd ..
```

The first command checks out the pinned upstream source under `.native-deps/`, builds device and Apple Silicon simulator frameworks, and writes `.native-build/ppsspp/PPSSPPCore.xcframework`. The podspec includes it only if that directory is present when Pods are installed. Re-run `pod install` after generating the artifact. These source/build directories are ignored by Git; preserve the upstream GPL notices and publish corresponding source plus local build changes when distributing binaries.

The current build step adapts the upstream CMake shared-library target into an Apple framework bundle. It is an experimental packaging bridge and requires validation on macOS/Xcode before use. It does not by itself provide the libretro callbacks that a frontend must implement.

## PSPDEV integration path

PSPDEV is a hosted compiler toolchain, not a runtime library that can be linked into the Expo module. The official [PSPDEV meta-repository](https://github.com/pspdev/pspdev) builds the compiler toolchain, PSPSDK, packages, and host tools. Its documented build requires a host GCC/Clang and common build utilities. Those host executables cannot be started directly by a normal iOS app.

The proposed on-device route is to embed an iSH-derived Linux runtime, then build or install PSPDEV for the runtime's Linux ABI. iSH describes itself as an iOS app using x86 user-mode emulation and Linux syscall translation. Its command-line test filesystem is Alpine i386, so the PSPDEV host binaries must match that ABI; an ARM64 macOS or Debian Linux toolchain build is not interchangeable. See the [iSH project](https://github.com/ish-app/ish) and [PSPDEV build instructions](https://github.com/pspdev/pspdev).

That route still requires an iOS-native iSH integration, a compatible Alpine filesystem, an i386-host PSPDEV build, and a bridge between the app's project files and the emulated filesystem. None of those pieces is in this PoC. `pspdevCompiler` therefore stays `not_linked`, and the Build screen continues to identify the Debian runner as its actual compiler path.

## Generate the native project

Run `pnpm ios:prebuild` on a machine with Node.js. Expo generates the iOS project and autolinks the local module. Then install pods and build the app using Xcode on macOS. `ios/` is generated and ignored by Git; the module source is committed under `modules/`.

## Next technical gates

1. Run `pnpm ppsspp:ios` on macOS; verify both XCFramework slices, CocoaPods linkage, code signing, and a custom iOS device build.
2. Implement a libretro frontend with iOS lifecycle, GLES/Metal-compatible rendering, audio, input, and file loading; only then test real game execution and report emulator readiness.
3. Verify PBP rejection, duplicate naming, and app-container persistence with real EBOOT.PBP files.
4. Integrate an iSH-derived runtime with app-owned project-file access, then build and test PSPDEV plus PSPSDK for its i386 Linux ABI. Verify an actual `psp-gcc` compile/link and EBOOT.PBP packaging on a device.
5. Revisit App Store distribution and source delivery for the combined GPL components before shipping.

# iOS native runtime PoC

The local Expo module at `modules/psp-native-runtime` establishes a native iOS boundary for future PSP compiler and emulator integration.

## Implemented in this PoC

- `getRuntimeStatus()` reports that the iOS bridge is present and explicitly reports `pspdevCompiler: not_linked` and `ppssppCore: not_linked`.
- `stagePbp(fileUri)` accepts a local file URL, checks the 40-byte minimum header and `00 50 42 50` PBP signature, then copies the file to the app's `Documents/PSPBlocks/Games` directory.
- The iOS Build screen runs the native validation/staging step after downloading a PBP. It then retains the existing system share-sheet handoff.
- Web and Expo Go fall back safely. A custom native iOS build is required to exercise the Swift module.

## Not implemented

This PoC does not compile C on the iPhone, contain iSH, include PSPDEV binaries, or execute a PBP with PPSSPP. The existing build button still sends source to the configured Debian ARM64 runner. The status panel must remain explicit about this until those components are built and tested.

## Generate the native project

Run `pnpm ios:prebuild` on a machine with Node.js. Expo generates the iOS project and autolinks the local module. Then install pods and build the app using Xcode on macOS. `ios/` is generated and ignored by Git; the module source is committed under `modules/`.

## Next technical gates

1. Build and test the Swift module in a custom iOS development build on a physical device.
2. Verify PBP rejection, duplicate naming, and app-container persistence with real EBOOT.PBP files.
3. Select and build a PPSSPP/libretro iOS target, then implement a native render/audio/input frontend before claiming in-app emulation.
4. Prototype the smallest PSPDEV compile/link/package path that can run within iOS constraints. iSH itself is not an embedded PSP compiler.
5. Revisit App Store distribution and source delivery for the combined GPL components before shipping.

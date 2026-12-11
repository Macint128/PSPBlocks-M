// SPDX-License-Identifier: GPL-3.0-or-later
export type NativeRuntimeStatus = {
  platform: string;
  nativeBridge: "ready" | "unavailable";
  // An archive is not an imported rootfs or a runnable compiler.
  pspdevCompiler: "not_linked" | "archive_bundled";
  ppssppCore: "not_linked" | "framework_bundled";
  ishLinuxCore: "not_linked" | "framework_bundled";
  ishLinuxShell: "not_bootable";
};

export type SdkBundle = {
  archiveUri: string;
  manifestUri: string;
  sha256: string;
  archiveBytes: number;
  architecture: "x86";
  libc: "musl";
};

export type StagedPbp = {
  uri: string;
  fileName: string;
  byteCount: number;
};

export interface PspNativeRuntimeApi {
  getRuntimeStatus(): NativeRuntimeStatus;
  /** Validates bundled metadata and streamed SHA-256; does not extract or boot Linux. */
  getSdkBundle(): Promise<SdkBundle>;
  stagePbp(sourceUri: string): Promise<StagedPbp>;
}

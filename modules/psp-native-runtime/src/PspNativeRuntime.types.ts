// SPDX-License-Identifier: GPL-3.0-or-later
export type NativeRuntimeStatus = {
  platform: string;
  nativeBridge: "ready" | "unavailable";
  pspdevCompiler: "not_linked";
  ppssppCore: "not_linked" | "framework_bundled";
  ishLinuxCore: "not_linked" | "framework_bundled";
  ishLinuxShell: "not_bootable";
};

export type StagedPbp = {
  uri: string;
  fileName: string;
  byteCount: number;
};

export interface PspNativeRuntimeApi {
  getRuntimeStatus(): NativeRuntimeStatus;
  stagePbp(sourceUri: string): Promise<StagedPbp>;
}

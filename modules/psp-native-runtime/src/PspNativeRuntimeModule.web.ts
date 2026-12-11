// SPDX-License-Identifier: GPL-3.0-or-later
import { NativeModule, registerWebModule } from "expo";
import type { NativeRuntimeStatus, StagedPbp } from "./PspNativeRuntime.types";

class PspNativeRuntimeWebModule extends NativeModule<{}> {
  getRuntimeStatus(): NativeRuntimeStatus {
    return {
      platform: "web",
      nativeBridge: "unavailable",
      pspdevCompiler: "not_linked",
      ppssppCore: "not_linked",
      ishLinuxCore: "not_linked",
      ishLinuxShell: "not_bootable",
    };
  }

  async stagePbp(_sourceUri: string): Promise<StagedPbp> {
    throw new Error("PBP staging requires the native iOS build.");
  }
}

export default registerWebModule(PspNativeRuntimeWebModule, "PspNativeRuntime");

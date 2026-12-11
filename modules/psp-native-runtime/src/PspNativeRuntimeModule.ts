// SPDX-License-Identifier: GPL-3.0-or-later
import { NativeModule, requireOptionalNativeModule } from "expo";
import type { NativeRuntimeStatus, PspNativeRuntimeApi, SdkBundle, StagedPbp } from "./PspNativeRuntime.types";

class PspNativeRuntimeNativeModule extends NativeModule<{}> implements PspNativeRuntimeApi {
  getRuntimeStatus!: () => NativeRuntimeStatus;
  getSdkBundle!: () => Promise<SdkBundle>;
  stagePbp!: (sourceUri: string) => Promise<StagedPbp>;
}

const PspNativeRuntimeModule = requireOptionalNativeModule<PspNativeRuntimeNativeModule>("PspNativeRuntime");

export default PspNativeRuntimeModule;

// SPDX-License-Identifier: GPL-3.0-or-later
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { NativeRuntimeStatus, SdkBundle } from "../modules/psp-native-runtime/src/PspNativeRuntime.types";

const root = new URL("../", import.meta.url);
const source = (path: string) => readFileSync(new URL(path, root), "utf8");
const podspec = source("modules/psp-native-runtime/ios/PspNativeRuntime.podspec");
const swift = source("modules/psp-native-runtime/ios/PspNativeRuntimeModule.swift");
const native = source("modules/psp-native-runtime/src/PspNativeRuntimeModule.ts");
const web = source("modules/psp-native-runtime/src/PspNativeRuntimeModule.web.ts");
const types = source("modules/psp-native-runtime/src/PspNativeRuntime.types.ts");

// Source-contract checks do not claim that Swift, CocoaPods, or iSH ran on this host.
describe("optional PSPDEV SDK resource contract", () => {
  it("packages exactly the archive and manifest only when both are regular files", () => {
    expect(podspec).toContain("sdk_resource_paths = %w[alpine-pspdev-x86.tar.gz manifest.json]");
    expect(podspec).toContain('File.expand_path("../../../sdk/ish/#{name}", __dir__)');
    expect(podspec).toMatch(/if sdk_resource_paths\.all\? \{ \|path\| File\.file\?\(path\) \}\s+s\.resource_bundles = \{ 'PspDevIsh' => sdk_resource_paths \}\s+end/);
    expect(swift).toContain('container.url(forResource: "PspDevIsh", withExtension: "bundle")');
    expect(swift).toContain('bundle.url(forResource: "manifest", withExtension: "json")');
    expect(swift).toContain("FileManager.default.fileExists(atPath: archive.path)");
    expect(swift).toContain("FileManager.default.fileExists(atPath: manifest.path)");
  });

  it("reports archive presence without claiming compiler or shell readiness", () => {
    const status: NativeRuntimeStatus = {
      platform: "ios",
      nativeBridge: "ready",
      pspdevCompiler: "archive_bundled",
      ppssppCore: "not_linked",
      ishLinuxCore: "not_linked",
      ishLinuxShell: "not_bootable",
    };
    expect(status.pspdevCompiler).toBe("archive_bundled");
    expect(swift).toContain('"pspdevCompiler": self.sdkFiles() == nil ? "not_linked" : "archive_bundled"');
    expect(swift).toContain('"ishLinuxShell": "not_bootable"');
    expect(types).toContain('pspdevCompiler: "not_linked" | "archive_bundled";');
    expect(types).toContain('ishLinuxShell: "not_bootable";');
  });

  it("exposes the same async API and explicitly rejects access on web", () => {
    expect(types).toContain("getSdkBundle(): Promise<SdkBundle>;");
    expect(native).toContain("getSdkBundle!: () => Promise<SdkBundle>;");
    expect(swift).toContain('AsyncFunction("getSdkBundle")');
    expect(web).toContain("implements PspNativeRuntimeApi");
    expect(web).toContain("async getSdkBundle(): Promise<SdkBundle>");
    expect(web).toContain("throw new Error(\"SdkBundleUnavailable:");
    expect(web).toContain('pspdevCompiler: "not_linked"');
    expect(source("modules/psp-native-runtime/src/index.ts")).toContain("SdkBundle");
  });

  it("validates the manifest ABI, fixed filename, size and SHA-256 before returning URIs", () => {
    for (const guard of [
      "manifest.formatVersion == 1",
      'manifest.architecture == "x86"',
      'manifest.libc == "musl"',
      "manifest.archive == Self.sdkArchiveName",
      "manifest.archiveBytes > 0",
      "manifest.archiveBytes <= 9_007_199_254_740_991",
      '"^[0-9a-fA-F]{64}$"',
      "bytesRead == manifest.archiveBytes",
      "actualHash == expectedHash",
    ]) expect(swift).toContain(guard);
    expect(swift).toContain("import CryptoKit");
    expect(swift).toContain("var hasher = SHA256()");
    expect(swift).toContain("handle.read(upToCount: 1_048_576)");
    expect(swift).toContain("hasher.update(data: chunk)");
    expect(swift).not.toContain("Data(contentsOf: files.archive)");
    for (const error of ["SdkBundleUnavailable", "SdkManifestInvalid", "SdkArchiveInvalid", "SdkArchiveReadError", "SdkArchiveHashMismatch"]) {
      expect(swift).toContain(`name: "${error}"`);
    }
    expect(swift.indexOf("actualHash == expectedHash")).toBeLessThan(swift.indexOf('"archiveUri":'));
  });

  it("returns local immutable bundle locations, retaining PBP staging but no Linux boot API", () => {
    const resultKeys: (keyof SdkBundle)[] = ["archiveUri", "manifestUri", "sha256", "archiveBytes", "architecture", "libc"];
    for (const key of resultKeys) expect(swift).toContain(`"${key}":`);
    expect(swift).toContain("files.archive.absoluteString");
    expect(swift).toContain("files.manifest.absoluteString");
    expect(swift).toContain('AsyncFunction("stagePbp")');
    expect(swift).not.toMatch(/(?:AsyncFunction|Function)\("(?:bootLinux|importRootfs|startShell|compilePsp)"\)/);
  });
});

const archiveUrl = new URL("sdk/ish/alpine-pspdev-x86.tar.gz", root);
const manifestUrl = new URL("sdk/ish/manifest.json", root);
const hasPayload = existsSync(archiveUrl) && existsSync(manifestUrl);

describe("built SDK payload (optional until the separate build completes)", () => {
  it.skipIf(!hasPayload)("matches the shipping manifest and streamed SHA-256", async () => {
    const manifest = JSON.parse(readFileSync(manifestUrl, "utf8"));
    expect(manifest).toMatchObject({
      formatVersion: 1,
      architecture: "x86",
      libc: "musl",
      archive: "alpine-pspdev-x86.tar.gz",
      verification: { qemu: true, ishCli: true, iosApp: false },
    });
    expect(manifest.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(Number.isSafeInteger(manifest.archiveBytes)).toBe(true);
    expect(manifest.archiveBytes).toBeGreaterThan(0);
    expect(statSync(archiveUrl).size).toBe(manifest.archiveBytes);
    for (const version of ["gcc", "binutils", "newlib"]) {
      expect(manifest.versions[version]).toEqual(expect.any(String));
      expect(manifest.versions[version].length).toBeGreaterThan(0);
    }
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(fileURLToPath(archiveUrl))) hash.update(chunk);
    expect(hash.digest("hex")).toBe(manifest.sha256);
  });
});

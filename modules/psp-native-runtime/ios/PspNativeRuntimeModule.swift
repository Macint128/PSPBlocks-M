// SPDX-License-Identifier: GPL-3.0-or-later
import ExpoModulesCore
import Foundation
import CryptoKit

private struct PspDevSdkManifest: Decodable {
  let formatVersion: Int
  let architecture: String
  let libc: String
  let archive: String
  let sha256: String
  let archiveBytes: Int64
}

public class PspNativeRuntimeModule: Module {
  private static let sdkArchiveName = "alpine-pspdev-x86.tar.gz"

  // CocoaPods resource bundles can live in the app or the containing framework.
  // Presence alone does not establish integrity, an imported rootfs, or a runnable SDK.
  private func sdkFiles() -> (archive: URL, manifest: URL)? {
    for container in [Bundle.main, Bundle(for: PspNativeRuntimeModule.self)] {
      guard let bundleURL = container.url(forResource: "PspDevIsh", withExtension: "bundle"),
        let bundle = Bundle(url: bundleURL),
        let archive = bundle.url(forResource: Self.sdkArchiveName, withExtension: nil),
        let manifest = bundle.url(forResource: "manifest", withExtension: "json"),
        FileManager.default.fileExists(atPath: archive.path),
        FileManager.default.fileExists(atPath: manifest.path) else {
        continue
      }
      return (archive, manifest)
    }
    return nil
  }

  private func validatedSdkBundle() throws -> [String: Any] {
    guard let files = sdkFiles() else {
      throw Exception(name: "SdkBundleUnavailable", description: "The native app does not contain both PSPDEV SDK resource files.")
    }

    let manifest: PspDevSdkManifest
    do {
      let attributes = try FileManager.default.attributesOfItem(atPath: files.manifest.path)
      let byteCount = (attributes[.size] as? NSNumber)?.int64Value ?? 0
      guard byteCount > 0 && byteCount <= 65_536 else {
        throw Exception(name: "SdkManifestInvalid", description: "The SDK manifest must be a non-empty JSON file under 64 KiB.")
      }
      manifest = try JSONDecoder().decode(PspDevSdkManifest.self, from: Data(contentsOf: files.manifest))
    } catch {
      throw Exception(name: "SdkManifestInvalid", description: "Cannot read or decode the SDK manifest: \(error.localizedDescription)")
    }

    guard manifest.formatVersion == 1,
      manifest.architecture == "x86",
      manifest.libc == "musl",
      manifest.archive == Self.sdkArchiveName,
      manifest.archiveBytes > 0,
      manifest.archiveBytes <= 9_007_199_254_740_991,
      manifest.sha256.range(of: "^[0-9a-fA-F]{64}$", options: .regularExpression) != nil else {
      throw Exception(name: "SdkManifestInvalid", description: "Unsupported SDK format, ABI, archive name, byte count, or SHA-256 metadata.")
    }

    let expectedHash = manifest.sha256.lowercased()
    let attributes = try FileManager.default.attributesOfItem(atPath: files.archive.path)
    guard attributes[.type] as? FileAttributeType == .typeRegular,
      (attributes[.size] as? NSNumber)?.int64Value == manifest.archiveBytes else {
      throw Exception(name: "SdkArchiveInvalid", description: "SDK archive is not a regular file with the manifest's byte count.")
    }

    // Hash incrementally: never load the potentially large toolchain archive into Data.
    var hasher = SHA256()
    var bytesRead: Int64 = 0
    do {
      let handle = try FileHandle(forReadingFrom: files.archive)
      defer { try? handle.close() }
      while let chunk = try handle.read(upToCount: 1_048_576), !chunk.isEmpty {
        bytesRead += Int64(chunk.count)
        guard bytesRead <= manifest.archiveBytes else {
          throw Exception(name: "SdkArchiveInvalid", description: "SDK archive changed size during validation.")
        }
        hasher.update(data: chunk)
      }
    } catch {
      throw Exception(name: "SdkArchiveReadError", description: "Cannot stream the SDK archive: \(error.localizedDescription)")
    }
    guard bytesRead == manifest.archiveBytes else {
      throw Exception(name: "SdkArchiveInvalid", description: "SDK archive ended before the manifest's byte count.")
    }
    let actualHash = hasher.finalize().map { String(format: "%02x", $0) }.joined()
    guard actualHash == expectedHash else {
      throw Exception(name: "SdkArchiveHashMismatch", description: "SDK archive SHA-256 does not match the manifest.")
    }

    // Return immutable bundle locations only. Importing fakefs and booting iSH are not implemented.
    return [
      "archiveUri": files.archive.absoluteString,
      "manifestUri": files.manifest.absoluteString,
      "sha256": actualHash,
      "archiveBytes": manifest.archiveBytes,
      "architecture": manifest.architecture,
      "libc": manifest.libc,
    ]
  }

  public func definition() -> ModuleDefinition {
    Name("PspNativeRuntime")

    Function("getRuntimeStatus") { () -> [String: String] in
      #if PSPBLOCKS_HAS_PPSSPP_CORE
      let ppssppCoreStatus = "framework_bundled"
      #else
      let ppssppCoreStatus = "not_linked"
      #endif

      #if PSPBLOCKS_HAS_ISH_LINUX_CORE
      let ishLinuxCoreStatus = "framework_bundled"
      #else
      let ishLinuxCoreStatus = "not_linked"
      #endif

      return [
        "platform": "ios",
        "nativeBridge": "ready",
        "pspdevCompiler": self.sdkFiles() == nil ? "not_linked" : "archive_bundled",
        "ppssppCore": ppssppCoreStatus,
        "ishLinuxCore": ishLinuxCoreStatus,
        "ishLinuxShell": "not_bootable",
      ]
    }

    AsyncFunction("getSdkBundle") { () throws -> [String: Any] in
      return try self.validatedSdkBundle()
    }

    AsyncFunction("stagePbp") { (sourceUri: String) throws -> [String: Any] in
      guard let sourceURL = URL(string: sourceUri), sourceURL.isFileURL else {
        throw Exception(name: "InvalidPbpUri", description: "PBP source must be a local file URL.")
      }

      let fileManager = FileManager.default
      guard fileManager.fileExists(atPath: sourceURL.path) else {
        throw Exception(name: "PbpFileMissing", description: "The selected PBP file does not exist.")
      }

      let attributes = try fileManager.attributesOfItem(atPath: sourceURL.path)
      let byteCount = (attributes[.size] as? NSNumber)?.intValue ?? 0
      guard byteCount >= 40 else {
        throw Exception(name: "InvalidPbpFile", description: "The file is too small to contain a PBP header.")
      }

      let handle = try FileHandle(forReadingFrom: sourceURL)
      defer { try? handle.close() }
      let header = try handle.read(upToCount: 4) ?? Data()
      guard header == Data([0x00, 0x50, 0x42, 0x50]) else {
        throw Exception(name: "InvalidPbpFile", description: "The file does not have a valid PBP signature.")
      }

      let documents = try fileManager.url(
        for: .documentDirectory,
        in: .userDomainMask,
        appropriateFor: nil,
        create: true
      )
      let libraryURL = documents.appendingPathComponent("PSPBlocks/Games", isDirectory: true)
      try fileManager.createDirectory(at: libraryURL, withIntermediateDirectories: true)

      let sourceName = sourceURL.deletingPathExtension().lastPathComponent
      let safeName = sourceName.isEmpty ? "ImportedGame" : sourceName
      var destinationURL = libraryURL.appendingPathComponent(safeName).appendingPathExtension("PBP")
      if fileManager.fileExists(atPath: destinationURL.path) {
        let suffix = String(UUID().uuidString.prefix(8))
        destinationURL = libraryURL.appendingPathComponent("\(safeName)-\(suffix)").appendingPathExtension("PBP")
      }
      try fileManager.copyItem(at: sourceURL, to: destinationURL)

      return [
        "uri": destinationURL.absoluteString,
        "fileName": destinationURL.lastPathComponent,
        "byteCount": byteCount,
      ]
    }
  }
}

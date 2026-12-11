// SPDX-License-Identifier: GPL-3.0-or-later
import ExpoModulesCore
import Foundation

public class PspNativeRuntimeModule: Module {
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
        "pspdevCompiler": "not_linked",
        "ppssppCore": ppssppCoreStatus,
        "ishLinuxCore": ishLinuxCoreStatus,
        "ishLinuxShell": "not_bootable",
      ]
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

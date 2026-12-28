import CryptoKit
import Foundation

enum ThemeUpdate {
    private static let shippedSingleFileThemes: Set<String> = [
        "aa7fec4ec36337f1747a9ffad7d790f0d87ef2f37af7af5c7109e55cc1b85cd1",
        "fc3d8f030a5c774568a09d8351ed8474c2fdb05dffec42b7b92331407f632634",
        "563ed955d2d2d8e3d2adfd476232cac6834c3f02195b7c4d0c0a9e805ccd1da1",
        "490474f962df7383449a282f5166383ab0e332ef59f4383c72234dc4345c4aff",
        "729973641e7026726236989ad56b1d2b0aea7ddaf09ddb78d1f8cc793db9540a",
        "f5291a873978a2af6bb41f37e59249b53505615f3b79075cf84d5f12acf7b395",
        "c28ed183a6ad4e03140c1b510559986bae654647181d4e63f573204ce9b4c870",
    ]

    private static let v043ShippedThemes: Set<String> = [
        "float",
        "home",
        "taskbar",
        "workspace-dock",
    ]

    private static let shippedFolderDigests: [String: Set<String>] = [
        "float": [
            "d112c1bfaf25ec3f3a07c5d023167c942e75b7743fb63b6a3d959e4555ed75b4",
            "fc7c5441ce817a293c48a5ea2270c43fbea4f5b641e3d7b5de25e10f48e541b1",
            "d08e8eb905164b8e21a4b1ca43e28170d719537056556146003132a7e1c1bea4",
        ],
        "home": [
            "c1b92e3efca0f3aacc386180cd66b119f1dd90732ba89a6f970e10a7b31dca75",
            "03ea85243350a993eccb572e2c69ddb911fe74ac6f7ce700317a68fac6b23ddd",
            "689e40e036f1c282447524f3cb3f1fcc9bd0161a4bc0be91541845265a710c6c",
        ],
        "taskbar": [
            "71402933a5ee072b0e242d014c7c867519572b640846cb1d3e05299b1f964bb6",
            "c5446c50fb6981a396c6cdfd85ce584a78c0dbb0ed6260eb21c12c390a83a979",
            "81e735ab08a3b6f49dd05ad7bde3ee4768aca6363071d3ec75f9ecbbf8478cd7",
        ],
        "winter-2017": [
            "96b97e33dffa1d47efa38eea934bc9b274fa55e26c76ef4949a1117437994016",
            "3a620b72b14e5a50f63d7af1bd8acf04c45718b8cc707b16379097f461f47844",
        ],
        "workspace-dock": [
            "5abecb767360da23355f8788be2c998989f112824548ae88d2d4e1c0803b82ac",
            "1af23a1360c7241ec025874412e79786fb28e2d7acc9a82737d7524f0f1c5d38",
            "ecb533f470c7badbec0cae75976c01f2bd75448fcf175e79622d597501b90119",
            "241229ea9d6af097d8e7c66ddc3c0ad76247c86bff28f53f96f46b07ff67994e",
        ],
    ]

    static var shippedThemesURL: URL {
        URL(fileURLWithPath: RuntimeBridge.resolveRuntimeDir())
            .deletingLastPathComponent()
            .appendingPathComponent("examples/themes")
    }

    static var defaultConfigDir: URL {
        FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent(".config/quickzsh")
            .resolvingSymlinksInPath()
            .standardizedFileURL
    }

    static var defaultManifestURL: URL {
        FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/quickzsh/shipped-themes.json")
    }

    static func manifestURL(for configDir: URL) -> URL? {
        let resolved = configDir.resolvingSymlinksInPath().standardizedFileURL
        return resolved == defaultConfigDir ? defaultManifestURL : nil
    }

    static func recordInstalled(shippedThemes: URL, manifestURL: URL = defaultManifestURL) throws {
        var manifest = loadManifest(at: manifestURL) ?? [:]
        for name in try shippedThemeNames(in: shippedThemes) {
            manifest[name] = try folderDigest(of: shippedThemes.appendingPathComponent(name))
        }
        try saveManifest(manifest, to: manifestURL)
    }

    @discardableResult
    static func syncOnAppStart(
        shippedThemes: URL,
        configDir: URL,
        manifestURL: URL? = defaultManifestURL
    ) throws -> [String] {
        let themesDir = configDir.appendingPathComponent("themes")
        guard isDirectory(shippedThemes), isDirectory(themesDir) else {
            return []
        }
        return try run(
            shippedThemes: shippedThemes,
            configDir: configDir,
            manifestURL: manifestURL,
            restoreDeleted: false
        )
    }

    static func run(
        shippedThemes: URL,
        configDir: URL,
        manifestURL: URL? = defaultManifestURL,
        restoreDeleted: Bool = true
    ) throws -> [String] {
        let fm = FileManager.default
        let themesDir = configDir.appendingPathComponent("themes")
        let oldThemesDir = configDir.appendingPathComponent("old-themes")
        guard themesDir.resolvingSymlinksInPath().standardizedFileURL != shippedThemes.resolvingSymlinksInPath().standardizedFileURL else {
            return []
        }
        try fm.createDirectory(at: themesDir, withIntermediateDirectories: true)
        let existing = try fm.contentsOfDirectory(atPath: themesDir.path).filter { !$0.hasPrefix(".") }
        let manifestFileExists = manifestURL.map { fm.fileExists(atPath: $0.path) } ?? false
        let savedManifest = manifestURL.flatMap { loadManifest(at: $0) }
        let manifestCorrupt = manifestFileExists && savedManifest == nil
        var manifest = savedManifest ?? [:]
        let initialManifest = manifest
        let hasLegacySingleFile = existing.contains { entry in
            guard entry.lowercased().hasSuffix(".tsx") else { return false }
            let id = (entry as NSString).deletingPathExtension.lowercased()
            return v043ShippedThemes.contains(id) || (id.hasPrefix("_") && v043ShippedThemes.contains(String(id.dropFirst())))
        }
        let preManifestThemes = hasLegacySingleFile ? v043ShippedThemes : Set(shippedFolderDigests.keys)
        let names = try shippedThemeNames(in: shippedThemes)

        defer {
            if let manifestURL, !manifest.isEmpty, manifest != initialManifest {
                try? saveManifest(manifest, to: manifestURL)
            }
        }

        return names.map { name -> String in
            do {
                let shipped = shippedThemes.appendingPathComponent(name)
                let folder = themesDir.appendingPathComponent(name)
                let shippedDigest = try folderDigest(of: shipped)
                let lowerName = name.lowercased()
                let versions = existing.filter { entry in
                    let id = (entry as NSString).deletingPathExtension.lowercased()
                    return id == lowerName || id == "_\(lowerName)"
                }

                if versions.isEmpty {
                    let previouslyInstalled = manifestCorrupt
                        || manifest[name] != nil
                        || (!manifestFileExists && preManifestThemes.contains(name))
                    if !restoreDeleted && previouslyInstalled {
                        manifest[name] = manifest[name] ?? shippedDigest
                        return "Skipped deleted \(name)"
                    }
                    try copyFolderAtomically(from: shipped, to: folder, in: themesDir)
                    manifest[name] = shippedDigest
                    return "Added \(name)"
                }

                if versions.count == 1, versions[0].lowercased() == "\(lowerName).tsx" {
                    let singleFileName = versions[0]
                    let singleFile = themesDir.appendingPathComponent(singleFileName)
                    guard !isSymbolicLink(singleFile), try isUneditedSingleFile(singleFile) else {
                        manifest[name] = manifest[name] ?? shippedDigest
                        return "Kept your \(name)"
                    }
                    let oldFile = oldThemesDir.appendingPathComponent(singleFileName)
                    try fm.createDirectory(at: oldThemesDir, withIntermediateDirectories: true)
                    if fm.fileExists(atPath: oldFile.path) {
                        try fm.removeItem(at: oldFile)
                    }
                    try copyFolderAtomically(from: shipped, to: folder, in: themesDir)
                    try fm.moveItem(at: singleFile, to: oldFile)
                    manifest[name] = shippedDigest
                    return "Updated \(name) to a folder. The old file is in old-themes"
                }

                if versions.count == 1, versions[0].lowercased() == lowerName {
                    let existingFolder = themesDir.appendingPathComponent(versions[0])
                    guard !isSymbolicLink(existingFolder), isDirectory(existingFolder) else {
                        manifest[name] = manifest[name] ?? shippedDigest
                        return "Kept your \(name)"
                    }
                    let installedDigest = try folderDigest(of: existingFolder)
                    if installedDigest == shippedDigest {
                        manifest[name] = shippedDigest
                        return "Up to date \(name)"
                    }
                    let matchesRecorded = manifest[name] == installedDigest
                    let matchesLegacyFolder = shippedFolderDigests[name]?.contains(installedDigest) == true
                    if matchesRecorded || matchesLegacyFolder {
                        try replaceFolder(existingFolder, with: shipped, in: themesDir)
                        manifest[name] = shippedDigest
                        return "Updated \(name)"
                    }
                    manifest[name] = manifest[name] ?? shippedDigest
                    return "Kept your \(name)"
                }

                manifest[name] = manifest[name] ?? shippedDigest
                return "Kept your \(name)"
            } catch {
                fputs("[quickzsh:warn] theme sync skipped \(name): \(error.localizedDescription)\n", stderr)
                return "Skipped \(name): \(error.localizedDescription)"
            }
        }
    }

    static func folderDigest(of directory: URL) throws -> String {
        let fm = FileManager.default
        let root = directory.resolvingSymlinksInPath().standardizedFileURL
        var enumerationError: Error?
        guard let enumerator = fm.enumerator(
            at: root,
            includingPropertiesForKeys: [.isRegularFileKey, .isSymbolicLinkKey],
            options: [],
            errorHandler: { _, error in
                if enumerationError == nil { enumerationError = error }
                return false
            }
        ) else {
            throw CocoaError(.fileReadUnknown)
        }

        enum Entry {
            case file(URL)
            case symlink(String)
        }

        var entries: [(String, Entry)] = []
        let prefix = root.path.hasSuffix("/") ? root.path : root.path + "/"
        for case let fileURL as URL in enumerator {
            if fileURL.lastPathComponent == ".DS_Store" { continue }
            let values = try fileURL.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
            let normalizedParent = fileURL.deletingLastPathComponent().resolvingSymlinksInPath().standardizedFileURL
            let entryPath = normalizedParent.appendingPathComponent(fileURL.lastPathComponent).path
            let relPath = entryPath.hasPrefix(prefix) ? String(entryPath.dropFirst(prefix.count)) : fileURL.lastPathComponent
            if values.isSymbolicLink == true {
                let destination = try fm.destinationOfSymbolicLink(atPath: fileURL.path)
                entries.append((relPath, .symlink(destination)))
            } else if values.isRegularFile == true {
                entries.append((relPath, .file(fileURL)))
            }
        }
        if let enumerationError {
            throw enumerationError
        }

        entries.sort { $0.0 < $1.0 }
        var hasher = SHA256()
        for (relPath, entry) in entries {
            switch entry {
            case .file(let fileURL):
                hasher.update(data: Data(relPath.utf8))
                hasher.update(data: Data([0]))
                hasher.update(data: try Data(contentsOf: fileURL))
                hasher.update(data: Data([0]))
            case .symlink(let destination):
                hasher.update(data: Data("symlink".utf8))
                hasher.update(data: Data([0]))
                hasher.update(data: Data(relPath.utf8))
                hasher.update(data: Data([0]))
                hasher.update(data: Data(destination.utf8))
                hasher.update(data: Data([0]))
            }
        }
        return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    }

    private static func shippedThemeNames(in shippedThemes: URL) throws -> [String] {
        try FileManager.default.contentsOfDirectory(atPath: shippedThemes.path)
            .filter { !$0.hasPrefix(".") }
            .filter { isDirectory(shippedThemes.appendingPathComponent($0)) }
            .sorted()
    }

    private static func copyFolderAtomically(from source: URL, to target: URL, in parent: URL) throws {
        let fm = FileManager.default
        let staged = parent.appendingPathComponent(".quickzsh-update-\(target.lastPathComponent)-\(UUID().uuidString)")
        defer { try? fm.removeItem(at: staged) }
        try fm.copyItem(at: source, to: staged)
        try fm.moveItem(at: staged, to: target)
    }

    private static func replaceFolder(_ target: URL, with source: URL, in parent: URL) throws {
        let fm = FileManager.default
        let staged = parent.appendingPathComponent(".quickzsh-update-\(target.lastPathComponent)-\(UUID().uuidString)")
        defer { try? fm.removeItem(at: staged) }
        try fm.copyItem(at: source, to: staged)
        _ = try fm.replaceItemAt(target, withItemAt: staged)
    }

    private static func isSymbolicLink(_ url: URL) -> Bool {
        (try? url.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink) == true
    }

    private static func isDirectory(_ url: URL) -> Bool {
        var isDir: ObjCBool = false
        return FileManager.default.fileExists(atPath: url.path, isDirectory: &isDir) && isDir.boolValue
    }

    private static func isUneditedSingleFile(_ file: URL) throws -> Bool {
        let hash = SHA256.hash(data: try Data(contentsOf: file)).map { String(format: "%02x", $0) }.joined()
        return shippedSingleFileThemes.contains(hash)
    }

    private static func loadManifest(at url: URL) -> [String: String]? {
        guard let data = try? Data(contentsOf: url),
              let decoded = try? JSONDecoder().decode([String: String].self, from: data) else {
            return nil
        }
        return decoded
    }

    private static func saveManifest(_ manifest: [String: String], to url: URL) throws {
        let fm = FileManager.default
        try fm.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        let data = try encoder.encode(manifest)
        try data.write(to: url, options: .atomic)
    }
}

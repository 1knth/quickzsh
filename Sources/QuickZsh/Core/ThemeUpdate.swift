import CryptoKit
import Foundation

enum ThemeUpdate {
    private static let shippedSingleFileThemes: Set<String> = [
        "aa7fec4ec36337f1747a9ffad7d790f0d87ef2f37af7af5c7109e55cc1b85cd1",
        "fc3d8f030a5c774568a09d8351ed8474c2fdb05dffec42b7b92331407f632634",
        "563ed955d2d2d8e3d2adfd476232cac6834c3f02195b7c4d0c0a9e805ccd1da1",
        "490474f962df7383449a282f5166383ab0e332ef59f4383c72234dc4345c4aff",
        "729973641e7026726236989ad56b1d2b0aea7ddaf09ddb78d1f8cc793db9540a",
        "f5291a873978a2af6bb41f37e59249b53505615f3b79075cf84d5f12acf7b995",
        "c28ed183a6ad4e03140c1b510559986bae654647181d4e63f573204ce9b4c870",
    ]

    private static let v043ShippedThemes: Set<String> = [
        "float",
        "home",
        "taskbar",
        "workspace-dock",
    ]

    private static let shippedFolderDigests: [String: Set<String>] = [
        "float": ["d08e8eb905164b8e21a4b1ca43e28170d719537056556146003132a7e1c1bea4"],
        "home": ["689e40e036f1c282447524f3cb3f1fcc9bd0161a4bc0be91541845265a710c6c"],
        "taskbar": ["81e735ab08a3b6f49dd05ad7bde3ee4768aca6363071d3ec75f9ecbbf8478cd7"],
        "winter-2017": ["3a620b72b14e5a50f63d7af1bd8acf04c45718b8cc707b16379097f461f47844"],
        "workspace-dock": [
            "ecb533f470c7badbec0cae75976c01f2bd75448fcf175e79622d597501b90119",
            "241229ea9d6af097d8e7c66ddc3c0ad76247c86bff28f53f96f46b07ff67994e",
        ],
    ]

    static var shippedThemesURL: URL {
        URL(fileURLWithPath: RuntimeBridge.resolveRuntimeDir())
            .deletingLastPathComponent()
            .appendingPathComponent("examples/themes")
    }

    static var defaultManifestURL: URL {
        FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/quickzsh/shipped-themes.json")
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
        manifestURL: URL = defaultManifestURL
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
        manifestURL: URL = defaultManifestURL,
        restoreDeleted: Bool = true
    ) throws -> [String] {
        let fm = FileManager.default
        let themesDir = configDir.appendingPathComponent("themes")
        let oldThemesDir = configDir.appendingPathComponent("old-themes")
        try fm.createDirectory(at: themesDir, withIntermediateDirectories: true)
        let existing = try fm.contentsOfDirectory(atPath: themesDir.path).filter { !$0.hasPrefix(".") }
        let savedManifest = loadManifest(at: manifestURL)
        let manifestExisted = savedManifest != nil
        var manifest = savedManifest ?? [:]
        let initialManifest = manifest
        let hasLegacySingleFile = existing.contains { $0.hasSuffix(".tsx") }
        let preManifestThemes = hasLegacySingleFile ? v043ShippedThemes : Set(shippedFolderDigests.keys)

        let report = try shippedThemeNames(in: shippedThemes).map { name -> String in
            let shipped = shippedThemes.appendingPathComponent(name)
            let folder = themesDir.appendingPathComponent(name)
            let shippedDigest = try folderDigest(of: shipped)
            let versions = existing.filter { entry in
                let id = (entry as NSString).deletingPathExtension
                return id == name || id == "_\(name)"
            }

            if versions.isEmpty {
                let previouslyInstalled = manifest[name] != nil || (!manifestExisted && preManifestThemes.contains(name))
                if !restoreDeleted && previouslyInstalled {
                    manifest[name] = manifest[name] ?? shippedDigest
                    return "Skipped deleted \(name)"
                }
                try fm.copyItem(at: shipped, to: folder)
                manifest[name] = shippedDigest
                return "Added \(name)"
            }

            if versions == ["\(name).tsx"] {
                let singleFile = themesDir.appendingPathComponent("\(name).tsx")
                guard try isUneditedSingleFile(singleFile) else {
                    manifest[name] = manifest[name] ?? shippedDigest
                    return "Kept your \(name)"
                }
                let oldFile = oldThemesDir.appendingPathComponent("\(name).tsx")
                try fm.createDirectory(at: oldThemesDir, withIntermediateDirectories: true)
                if fm.fileExists(atPath: oldFile.path) {
                    try fm.removeItem(at: oldFile)
                }
                try fm.copyItem(at: shipped, to: folder)
                try fm.moveItem(at: singleFile, to: oldFile)
                manifest[name] = shippedDigest
                return "Updated \(name) to a folder. The old file is in old-themes"
            }

            if versions == [name], isDirectory(folder) {
                let installedDigest = try folderDigest(of: folder)
                if installedDigest == shippedDigest {
                    manifest[name] = shippedDigest
                    return "Up to date \(name)"
                }
                let matchesRecorded = manifest[name] == installedDigest
                let matchesLegacyFolder = shippedFolderDigests[name]?.contains(installedDigest) == true
                if matchesRecorded || matchesLegacyFolder {
                    try replaceFolder(folder, with: shipped, in: themesDir)
                    manifest[name] = shippedDigest
                    return "Updated \(name)"
                }
                manifest[name] = manifest[name] ?? shippedDigest
                return "Kept your \(name)"
            }

            manifest[name] = manifest[name] ?? shippedDigest
            return "Kept your \(name)"
        }

        if !manifestExisted || manifest != initialManifest {
            try saveManifest(manifest, to: manifestURL)
        }
        return report
    }

    static func folderDigest(of directory: URL) throws -> String {
        let fm = FileManager.default
        let root = directory.standardizedFileURL
        guard let enumerator = fm.enumerator(
            at: root,
            includingPropertiesForKeys: [.isRegularFileKey, .isSymbolicLinkKey],
            options: []
        ) else {
            return ""
        }
        var files: [(String, URL)] = []
        let prefix = root.path.hasSuffix("/") ? root.path : root.path + "/"
        for case let fileURL as URL in enumerator {
            if fileURL.lastPathComponent == ".DS_Store" { continue }
            let values = try fileURL.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
            guard values.isRegularFile == true, values.isSymbolicLink != true else { continue }
            let fullPath = fileURL.standardizedFileURL.path
            let relPath = fullPath.hasPrefix(prefix) ? String(fullPath.dropFirst(prefix.count)) : fileURL.lastPathComponent
            files.append((relPath, fileURL))
        }
        files.sort { $0.0 < $1.0 }
        var hasher = SHA256()
        for (relPath, fileURL) in files {
            hasher.update(data: Data(relPath.utf8))
            hasher.update(data: Data([0]))
            hasher.update(data: try Data(contentsOf: fileURL))
            hasher.update(data: Data([0]))
        }
        return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    }

    private static func shippedThemeNames(in shippedThemes: URL) throws -> [String] {
        try FileManager.default.contentsOfDirectory(atPath: shippedThemes.path)
            .filter { !$0.hasPrefix(".") }
            .filter { isDirectory(shippedThemes.appendingPathComponent($0)) }
            .sorted()
    }

    private static func replaceFolder(_ target: URL, with source: URL, in parent: URL) throws {
        let fm = FileManager.default
        let staged = parent.appendingPathComponent(".quickzsh-update-\(target.lastPathComponent)-\(UUID().uuidString)")
        defer { try? fm.removeItem(at: staged) }
        try fm.copyItem(at: source, to: staged)
        _ = try fm.replaceItemAt(target, withItemAt: staged)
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

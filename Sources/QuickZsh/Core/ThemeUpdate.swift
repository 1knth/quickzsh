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

    static func run(shippedThemes: URL, configDir: URL) throws -> [String] {
        let fm = FileManager.default
        let themesDir = configDir.appendingPathComponent("themes")
        let oldThemesDir = configDir.appendingPathComponent("old-themes")
        try fm.createDirectory(at: themesDir, withIntermediateDirectories: true)
        let existing = try fm.contentsOfDirectory(atPath: themesDir.path)

        return try fm.contentsOfDirectory(atPath: shippedThemes.path).sorted().map { name in
            let shipped = shippedThemes.appendingPathComponent(name)
            let folder = themesDir.appendingPathComponent(name)
            let versions = existing.filter { entry in
                let id = (entry as NSString).deletingPathExtension
                return id == name || id == "_\(name)"
            }
            if versions.isEmpty {
                try fm.copyItem(at: shipped, to: folder)
                return "Added \(name)"
            }

            let singleFile = themesDir.appendingPathComponent("\(name).tsx")
            guard versions == ["\(name).tsx"], try isUnedited(singleFile) else {
                return "Kept your \(name)"
            }
            let oldFile = oldThemesDir.appendingPathComponent("\(name).tsx")
            try fm.createDirectory(at: oldThemesDir, withIntermediateDirectories: true)
            if fm.fileExists(atPath: oldFile.path) {
                try fm.removeItem(at: oldFile)
            }
            try fm.copyItem(at: shipped, to: folder)
            try fm.moveItem(at: singleFile, to: oldFile)
            return "Updated \(name) to a folder. The old file is in old-themes"
        }
    }

    private static func isUnedited(_ file: URL) throws -> Bool {
        let hash = SHA256.hash(data: try Data(contentsOf: file)).map { String(format: "%02x", $0) }.joined()
        return shippedSingleFileThemes.contains(hash)
    }
}

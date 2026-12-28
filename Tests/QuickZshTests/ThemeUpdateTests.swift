import Foundation
import Testing
@testable import QuickZsh

@Suite("ThemeUpdate")
struct ThemeUpdateTests {
    private let uneditedTaskbar = """
    import { Taskbar, TaskbarPreview } from "quickzsh/parts";

    const colors = {
      bar: "#17181cf5",
      menus: "#1d1f24fa",
      text: "#f3f4f6",
      mutedText: "#a3a8b3",
      hover: "#ffffff14",
      selected: "#ffffff24",
      lines: "#ffffff1f",
      warning: "#ff8f7d",
    };

    export const summary = "App buttons with window control";
    export const preview = <TaskbarPreview colors={colors} />;

    export default function TaskbarTheme() {
      return <Taskbar height={44} hideDock={false} colors={colors} />;
    }

    """

    @Test func replacesOnlyUneditedShippedThemesAndAddsMissingOnes() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at: root) }
        let shipped = root.appendingPathComponent("shipped")
        let config = root.appendingPathComponent("config")
        let themes = config.appendingPathComponent("themes")
        let manifest = root.appendingPathComponent("shipped-themes.json")
        for name in ["float", "home", "taskbar", "winter-2017", "workspace-dock"] {
            try write("new", to: shipped.appendingPathComponent("\(name)/index.tsx"))
        }
        let editedFloat = uneditedTaskbar.replacingOccurrences(of: "#17181cf5", with: "#2b1d3a")
        try write(uneditedTaskbar, to: themes.appendingPathComponent("taskbar.tsx"))
        try write(editedFloat, to: themes.appendingPathComponent("float.tsx"))
        try write("my home", to: themes.appendingPathComponent("home/index.tsx"))
        try write("turned off", to: themes.appendingPathComponent("_winter-2017.tsx"))
        try write("my own", to: themes.appendingPathComponent("mybar.tsx"))

        let report = try ThemeUpdate.run(shippedThemes: shipped, configDir: config, manifestURL: manifest)

        #expect(report == [
            "Kept your float",
            "Kept your home",
            "Updated taskbar to a folder. The old file is in old-themes",
            "Kept your winter-2017",
            "Added workspace-dock",
        ])
        #expect(try fm.contentsOfDirectory(atPath: themes.path).sorted() == [
            "_winter-2017.tsx", "float.tsx", "home", "mybar.tsx", "taskbar", "workspace-dock",
        ])
        #expect(try read(themes.appendingPathComponent("float.tsx")) == editedFloat)
        #expect(try read(themes.appendingPathComponent("home/index.tsx")) == "my home")
        #expect(try read(themes.appendingPathComponent("mybar.tsx")) == "my own")
        #expect(try read(themes.appendingPathComponent("taskbar/index.tsx")) == "new")
        #expect(try read(config.appendingPathComponent("old-themes/taskbar.tsx")) == uneditedTaskbar)

        let secondReport = try ThemeUpdate.run(shippedThemes: shipped, configDir: config, manifestURL: manifest)
        #expect(secondReport == [
            "Kept your float",
            "Kept your home",
            "Up to date taskbar",
            "Kept your winter-2017",
            "Up to date workspace-dock",
        ])
    }

    @Test func syncOnAppStartUpdatesUneditedFoldersKeepsEditedAndSkipsDeleted() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at: root) }
        let shipped = root.appendingPathComponent("shipped")
        let config = root.appendingPathComponent("config")
        let themes = config.appendingPathComponent("themes")
        let manifest = root.appendingPathComponent("shipped-themes.json")

        for name in ["float", "home", "workspace-dock"] {
            try write("v1 \(name)", to: shipped.appendingPathComponent("\(name)/index.tsx"))
            try write("v1 \(name)", to: themes.appendingPathComponent("\(name)/index.tsx"))
        }
        try ThemeUpdate.recordInstalled(shippedThemes: shipped, manifestURL: manifest)

        try fm.removeItem(at: themes.appendingPathComponent("float"))
        try write("custom home", to: themes.appendingPathComponent("home/index.tsx"))
        try write("finder", to: themes.appendingPathComponent("workspace-dock/.DS_Store"))

        for name in ["float", "home", "workspace-dock", "aurora"] {
            try write("v2 \(name)", to: shipped.appendingPathComponent("\(name)/index.tsx"))
        }

        let report = try ThemeUpdate.syncOnAppStart(shippedThemes: shipped, configDir: config, manifestURL: manifest)
        #expect(report == [
            "Added aurora",
            "Skipped deleted float",
            "Kept your home",
            "Updated workspace-dock",
        ])
        #expect(!fm.fileExists(atPath: themes.appendingPathComponent("float").path))
        #expect(try read(themes.appendingPathComponent("home/index.tsx")) == "custom home")
        #expect(try read(themes.appendingPathComponent("workspace-dock/index.tsx")) == "v2 workspace-dock")
        #expect(try read(themes.appendingPathComponent("aurora/index.tsx")) == "v2 aurora")

        try fm.removeItem(at: themes.appendingPathComponent("aurora"))
        try write("v3 workspace-dock", to: shipped.appendingPathComponent("workspace-dock/index.tsx"))

        let nextReport = try ThemeUpdate.syncOnAppStart(shippedThemes: shipped, configDir: config, manifestURL: manifest)
        #expect(nextReport == [
            "Skipped deleted aurora",
            "Skipped deleted float",
            "Kept your home",
            "Updated workspace-dock",
        ])
        #expect(!fm.fileExists(atPath: themes.appendingPathComponent("aurora").path))
        #expect(try read(themes.appendingPathComponent("workspace-dock/index.tsx")) == "v3 workspace-dock")

        let manualReport = try ThemeUpdate.run(shippedThemes: shipped, configDir: config, manifestURL: manifest)
        #expect(manualReport == [
            "Added aurora",
            "Added float",
            "Kept your home",
            "Up to date workspace-dock",
        ])
        #expect(try read(themes.appendingPathComponent("float/index.tsx")) == "v2 float")
    }

    @Test func syncOnAppStartUpgradesPreManifestLegacySetupWithoutRestoringDeletedThemes() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at: root) }
        let shipped = root.appendingPathComponent("shipped")
        let config = root.appendingPathComponent("config")
        let themes = config.appendingPathComponent("themes")
        let manifest = root.appendingPathComponent("shipped-themes.json")

        for name in ["float", "home", "taskbar", "winter-2017", "workspace-dock"] {
            try write("v2 \(name)", to: shipped.appendingPathComponent("\(name)/index.tsx"))
        }
        try write(uneditedTaskbar, to: themes.appendingPathComponent("taskbar.tsx"))

        let report = try ThemeUpdate.syncOnAppStart(shippedThemes: shipped, configDir: config, manifestURL: manifest)
        #expect(report == [
            "Skipped deleted float",
            "Skipped deleted home",
            "Updated taskbar to a folder. The old file is in old-themes",
            "Added winter-2017",
            "Skipped deleted workspace-dock",
        ])
        #expect(!fm.fileExists(atPath: themes.appendingPathComponent("float").path))
        #expect(!fm.fileExists(atPath: themes.appendingPathComponent("home").path))
        #expect(!fm.fileExists(atPath: themes.appendingPathComponent("workspace-dock").path))
        #expect(try read(themes.appendingPathComponent("taskbar/index.tsx")) == "v2 taskbar")
        #expect(try read(themes.appendingPathComponent("winter-2017/index.tsx")) == "v2 winter-2017")
    }

    @Test func syncOnAppStartSkipsUninitializedConfigWithoutThemesFolder() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at: root) }
        let shipped = root.appendingPathComponent("shipped")
        let config = root.appendingPathComponent("config")
        let manifest = root.appendingPathComponent("shipped-themes.json")
        try write("v1", to: shipped.appendingPathComponent("home/index.tsx"))
        try fm.createDirectory(at: config, withIntermediateDirectories: true)

        let report = try ThemeUpdate.syncOnAppStart(shippedThemes: shipped, configDir: config, manifestURL: manifest)
        #expect(report.isEmpty)
        #expect(!fm.fileExists(atPath: config.appendingPathComponent("themes").path))
        #expect(!fm.fileExists(atPath: manifest.path))
    }

    @Test func handlesSymlinkedConfigDirAndPreservesUserSymlinks() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at: root) }
        let shipped = root.appendingPathComponent("shipped")
        let realConfig = root.appendingPathComponent("dotfiles/quickzsh")
        let linkedConfig = root.appendingPathComponent("config-link")
        let themes = realConfig.appendingPathComponent("themes")
        let manifest = root.appendingPathComponent("shipped-themes.json")
        let externalFile = root.appendingPathComponent("shared.ts")
        let externalHome = root.appendingPathComponent("my-home")

        try write("export const x = 1;", to: externalFile)
        try write("external home", to: externalHome.appendingPathComponent("index.tsx"))

        for name in ["float", "home", "workspace-dock"] {
            try write("v1 \(name)", to: shipped.appendingPathComponent("\(name)/components/Bar.tsx"))
        }
        try write("v1 float", to: themes.appendingPathComponent("float/components/Bar.tsx"))
        try write("v1 workspace-dock", to: themes.appendingPathComponent("workspace-dock/components/Bar.tsx"))
        try fm.createSymbolicLink(at: themes.appendingPathComponent("home"), withDestinationURL: externalHome)
        try fm.createSymbolicLink(at: linkedConfig, withDestinationURL: realConfig)
        try ThemeUpdate.recordInstalled(shippedThemes: shipped, manifestURL: manifest)

        try fm.createSymbolicLink(
            at: themes.appendingPathComponent("float/components/shared.ts"),
            withDestinationURL: externalFile
        )

        for name in ["float", "home", "workspace-dock"] {
            try write("v2 \(name)", to: shipped.appendingPathComponent("\(name)/components/Bar.tsx"))
        }

        let report = try ThemeUpdate.syncOnAppStart(shippedThemes: shipped, configDir: linkedConfig, manifestURL: manifest)
        #expect(report == [
            "Kept your float",
            "Kept your home",
            "Updated workspace-dock",
        ])
        #expect(try fm.destinationOfSymbolicLink(atPath: themes.appendingPathComponent("home").path) == externalHome.path)
        #expect(try fm.destinationOfSymbolicLink(atPath: themes.appendingPathComponent("float/components/shared.ts").path) == externalFile.path)
        #expect(try read(themes.appendingPathComponent("workspace-dock/components/Bar.tsx")) == "v2 workspace-dock")
    }

    @Test func preManifestFolderSetupWithCustomTsxDoesNotRestoreDeletedWinterTheme() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at: root) }
        let shipped = root.appendingPathComponent("shipped")
        let config = root.appendingPathComponent("config")
        let themes = config.appendingPathComponent("themes")
        let manifest = root.appendingPathComponent("shipped-themes.json")

        for name in ["float", "home", "taskbar", "winter-2017", "workspace-dock"] {
            try write("v2 \(name)", to: shipped.appendingPathComponent("\(name)/index.tsx"))
        }
        try write("custom", to: themes.appendingPathComponent("mybar.tsx"))
        try write("disabled home", to: themes.appendingPathComponent("_home/index.tsx"))
        try write("my dock", to: themes.appendingPathComponent("workspace-dock/index.tsx"))

        let report = try ThemeUpdate.syncOnAppStart(shippedThemes: shipped, configDir: config, manifestURL: manifest)
        #expect(report == [
            "Skipped deleted float",
            "Kept your home",
            "Skipped deleted taskbar",
            "Skipped deleted winter-2017",
            "Kept your workspace-dock",
        ])
        #expect(!fm.fileExists(atPath: themes.appendingPathComponent("winter-2017").path))
    }

    @Test func corruptManifestHealsWithoutResurrectingDeletedThemesAndGuardsSelfSync() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at: root) }
        let shipped = root.appendingPathComponent("shipped")
        let config = root.appendingPathComponent("config")
        let themes = config.appendingPathComponent("themes")
        let manifest = root.appendingPathComponent("shipped-themes.json")

        try write("v2 aurora", to: shipped.appendingPathComponent("aurora/index.tsx"))
        try write("v2 home", to: shipped.appendingPathComponent("home/index.tsx"))
        try write("my home", to: themes.appendingPathComponent("home/index.tsx"))
        try write("{corrupt", to: manifest)

        let report = try ThemeUpdate.syncOnAppStart(shippedThemes: shipped, configDir: config, manifestURL: manifest)
        #expect(report == [
            "Skipped deleted aurora",
            "Kept your home",
        ])
        #expect(!fm.fileExists(atPath: themes.appendingPathComponent("aurora").path))
        let healed = try JSONDecoder().decode([String: String].self, from: Data(contentsOf: manifest))
        #expect(healed["aurora"] != nil)
        #expect(healed["home"] != nil)

        #expect(try ThemeUpdate.run(shippedThemes: themes, configDir: config, manifestURL: manifest).isEmpty)
        #expect(ThemeUpdate.manifestURL(for: config) == nil)
    }

    @Test func missingShippedDirDoesNotWriteEmptyManifestAndMatchesCaseInsensitively() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at: root) }
        let missingShipped = root.appendingPathComponent("missing")
        let shipped = root.appendingPathComponent("shipped")
        let config = root.appendingPathComponent("config")
        let themes = config.appendingPathComponent("themes")
        let manifest = root.appendingPathComponent("shipped-themes.json")

        try fm.createDirectory(at: themes, withIntermediateDirectories: true)
        #expect(throws: Error.self) {
            _ = try ThemeUpdate.run(shippedThemes: missingShipped, configDir: config, manifestURL: manifest)
        }
        #expect(!fm.fileExists(atPath: manifest.path))

        try write("v2 home", to: shipped.appendingPathComponent("home/index.tsx"))
        try write("v2 taskbar", to: shipped.appendingPathComponent("taskbar/index.tsx"))
        try write("custom home", to: themes.appendingPathComponent("Home/index.tsx"))
        try write(uneditedTaskbar, to: themes.appendingPathComponent("Taskbar.TSX"))

        let report = try ThemeUpdate.run(shippedThemes: shipped, configDir: config, manifestURL: manifest)
        #expect(report == [
            "Kept your home",
            "Updated taskbar to a folder. The old file is in old-themes",
        ])
    }

    private func write(_ text: String, to file: URL) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try text.write(to: file, atomically: true, encoding: .utf8)
    }

    private func read(_ file: URL) throws -> String {
        try String(contentsOf: file, encoding: .utf8)
    }
}

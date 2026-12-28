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

    private func write(_ text: String, to file: URL) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try text.write(to: file, atomically: true, encoding: .utf8)
    }

    private func read(_ file: URL) throws -> String {
        try String(contentsOf: file, encoding: .utf8)
    }
}

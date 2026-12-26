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
        for name in ["float", "home", "taskbar", "winter-2017", "workspace-dock"] {
            try write("new", to: shipped.appendingPathComponent("\(name)/index.tsx"))
        }
        let editedFloat = uneditedTaskbar.replacingOccurrences(of: "#17181cf5", with: "#2b1d3a")
        try write(uneditedTaskbar, to: themes.appendingPathComponent("taskbar.tsx"))
        try write(editedFloat, to: themes.appendingPathComponent("float.tsx"))
        try write("my home", to: themes.appendingPathComponent("home/index.tsx"))
        try write("turned off", to: themes.appendingPathComponent("_winter-2017.tsx"))
        try write("my own", to: themes.appendingPathComponent("mybar.tsx"))

        let report = try ThemeUpdate.run(shippedThemes: shipped, configDir: config)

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

        let secondReport = try ThemeUpdate.run(shippedThemes: shipped, configDir: config)
        #expect(secondReport.allSatisfy { $0.hasPrefix("Kept your") })
    }

    private func write(_ text: String, to file: URL) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try text.write(to: file, atomically: true, encoding: .utf8)
    }

    private func read(_ file: URL) throws -> String {
        try String(contentsOf: file, encoding: .utf8)
    }
}

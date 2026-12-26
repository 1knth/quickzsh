import AppKit
import CoreGraphics
import Foundation
import QuartzCore
import Testing
@testable import QuickZsh

@Suite("ThemePreviewCapture")
struct ThemePreviewCaptureTests {
    @Test func rejectsUnsafeThemeIds() {
        let dir = URL(fileURLWithPath: "/tmp/previews")
        #expect(ThemePreviewCapture.previewURL(for: "", directory: dir) == nil)
        #expect(ThemePreviewCapture.previewURL(for: "..", directory: dir) == nil)
        #expect(ThemePreviewCapture.previewURL(for: "../escape", directory: dir) == nil)
        #expect(ThemePreviewCapture.previewURL(for: "a/b", directory: dir) == nil)
        #expect(ThemePreviewCapture.previewURL(for: "workspace-dock", directory: dir)?.lastPathComponent == "workspace-dock.png")
    }

    @Test func rendersFlippedBottomBarLayerIntoRightSideUpPNG() throws {
        let dir = FileManager.default.temporaryDirectory
            .appendingPathComponent("quickzsh-preview-test-\(UUID().uuidString)", isDirectory: true)
        defer { try? FileManager.default.removeItem(at: dir) }

        let screen = CGRect(x: 0, y: 0, width: 1512, height: 982)
        let barLayer = CALayer()
        barLayer.isGeometryFlipped = true
        barLayer.bounds = CGRect(x: 0, y: 0, width: 1512, height: 120)
        barLayer.backgroundColor = CGColor(srgbRed: 0.95, green: 0.20, blue: 0.25, alpha: 1.0)

        let output = ThemePreviewCapture.capture(
            themeId: "redbar",
            screenFrame: screen,
            hasNotch: true,
            surfaces: [.init(frame: CGRect(x: 0, y: 0, width: 1512, height: 120), layer: barLayer)],
            directory: dir
        )

        let url = try #require(output)
        let data = try Data(contentsOf: url)
        let rep = try #require(NSBitmapImageRep(data: data))
        #expect(rep.pixelsWide == ThemePreviewCapture.pixelWidth)
        #expect(rep.pixelsHigh == ThemePreviewCapture.pixelHeight)

        let bottomColor = try #require(rep.colorAt(x: 200, y: ThemePreviewCapture.pixelHeight - 6))
        let topColor = try #require(rep.colorAt(x: 20, y: 10))
        #expect(bottomColor.redComponent > 0.8)
        #expect(bottomColor.blueComponent < 0.35)
        #expect(topColor.redComponent < 0.3)

        #expect(
            ThemePreviewCapture.capture(
                themeId: "redbar",
                screenFrame: screen,
                hasNotch: false,
                surfaces: [],
                directory: dir
            ) == nil
        )
        #expect(FileManager.default.fileExists(atPath: url.path))
    }
}

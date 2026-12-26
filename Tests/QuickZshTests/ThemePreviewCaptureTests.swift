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

    @Test func zoomsWideBarsOnBothEdgesAndMagnifiesCompactSurfaces() throws {
        let screen = CGRect(x: 0, y: 0, width: 1512, height: 982)

        let wideBar = CALayer()
        wideBar.isGeometryFlipped = true
        wideBar.bounds = CGRect(x: 0, y: 0, width: 1512, height: 40)
        let leftAccent = CALayer()
        leftAccent.frame = CGRect(x: 0, y: 0, width: 80, height: 40)
        leftAccent.backgroundColor = CGColor(srgbRed: 0.95, green: 0.15, blue: 0.15, alpha: 1)
        let rightAccent = CALayer()
        rightAccent.frame = CGRect(x: 1432, y: 0, width: 80, height: 40)
        rightAccent.backgroundColor = CGColor(srgbRed: 0.15, green: 0.90, blue: 0.25, alpha: 1)
        wideBar.addSublayer(leftAccent)
        wideBar.addSublayer(rightAccent)

        let wideImage = try #require(
            ThemePreviewCapture.renderImage(
                screenFrame: screen,
                hasNotch: false,
                surfaces: [.init(frame: CGRect(x: 0, y: 0, width: 1512, height: 40), layer: wideBar)]
            )
        )
        let wideRep = NSBitmapImageRep(cgImage: wideImage)
        let leftPixel = try #require(wideRep.colorAt(x: 12, y: ThemePreviewCapture.pixelHeight - 10))
        let rightPixel = try #require(wideRep.colorAt(x: ThemePreviewCapture.pixelWidth - 12, y: ThemePreviewCapture.pixelHeight - 10))
        #expect(leftPixel.redComponent > 0.8)
        #expect(rightPixel.greenComponent > 0.75)

        let dock = CALayer()
        dock.isGeometryFlipped = true
        dock.bounds = CGRect(x: 0, y: 0, width: 400, height: 68)
        dock.backgroundColor = CGColor(srgbRed: 0.95, green: 0.55, blue: 0.1, alpha: 1)
        let dockImage = try #require(
            ThemePreviewCapture.renderImage(
                screenFrame: screen,
                hasNotch: false,
                surfaces: [.init(frame: CGRect(x: 556, y: 12, width: 400, height: 68), layer: dock)]
            )
        )
        let dockRep = NSBitmapImageRep(cgImage: dockImage)
        let dockCenter = try #require(dockRep.colorAt(x: ThemePreviewCapture.pixelWidth / 2, y: ThemePreviewCapture.pixelHeight - 36))
        #expect(dockCenter.redComponent > 0.8)
    }
}

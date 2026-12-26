import AppKit
import Foundation
import QuartzCore

enum ThemePreviewCapture {
    static let pixelWidth = 432
    static let pixelHeight = 244

    struct SurfaceLayer {
        let frame: CGRect
        let layer: CALayer
    }

    static var previewsDir: URL {
        FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/quickzsh/previews", isDirectory: true)
    }

    static func previewURL(for themeId: String, directory: URL = previewsDir) -> URL? {
        let safe = themeId.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !safe.isEmpty, !safe.contains("/"), !safe.contains("\\"), safe != ".", safe != ".." else {
            return nil
        }
        return directory.appendingPathComponent("\(safe).png")
    }

    @discardableResult
    static func capture(
        themeId: String,
        screenFrame: CGRect,
        hasNotch: Bool,
        surfaces: [SurfaceLayer],
        directory: URL = previewsDir
    ) -> URL? {
        guard !surfaces.isEmpty,
              screenFrame.width > 0,
              screenFrame.height > 0,
              let destination = previewURL(for: themeId, directory: directory),
              let image = renderImage(screenFrame: screenFrame, hasNotch: hasNotch, surfaces: surfaces),
              let png = encodePNG(image) else {
            return nil
        }

        let fm = FileManager.default
        do {
            try fm.createDirectory(at: directory, withIntermediateDirectories: true)
            let tempURL = destination.appendingPathExtension("tmp")
            try png.write(to: tempURL, options: .atomic)
            if fm.fileExists(atPath: destination.path) {
                try fm.removeItem(at: destination)
            }
            try fm.moveItem(at: tempURL, to: destination)
            return destination
        } catch {
            return nil
        }
    }

    static func renderImage(
        screenFrame: CGRect,
        hasNotch: Bool,
        surfaces: [SurfaceLayer]
    ) -> CGImage? {
        guard let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
              let ctx = CGContext(
                  data: nil,
                  width: pixelWidth,
                  height: pixelHeight,
                  bitsPerComponent: 8,
                  bytesPerRow: 0,
                  space: colorSpace,
                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
              ) else {
            return nil
        }

        let width = CGFloat(pixelWidth)
        let height = CGFloat(pixelHeight)
        let colors = [
            CGColor(srgbRed: 0.11, green: 0.14, blue: 0.20, alpha: 1.0),
            CGColor(srgbRed: 0.18, green: 0.23, blue: 0.31, alpha: 1.0),
        ] as CFArray
        if let gradient = CGGradient(colorsSpace: colorSpace, colors: colors, locations: [0, 1]) {
            ctx.drawLinearGradient(
                gradient,
                start: CGPoint(x: 0, y: height),
                end: CGPoint(x: width, y: 0),
                options: []
            )
        }

        if hasNotch {
            let notchW = width * 0.13
            let notchH: CGFloat = 12
            let notchRect = CGRect(x: (width - notchW) / 2, y: height - notchH, width: notchW, height: notchH + 6)
            ctx.setFillColor(CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 0.85))
            let path = CGPath(roundedRect: notchRect, cornerWidth: 5, cornerHeight: 5, transform: nil)
            ctx.addPath(path)
            ctx.fillPath()
        }

        let scaleX = width / screenFrame.width
        let scaleY = height / screenFrame.height

        for item in surfaces {
            let destX = (item.frame.minX - screenFrame.minX) * scaleX
            let destY = (item.frame.minY - screenFrame.minY) * scaleY
            let destH = item.frame.height * scaleY
            ctx.saveGState()
            ctx.translateBy(x: destX, y: destY + destH)
            ctx.scaleBy(x: scaleX, y: -scaleY)
            item.layer.render(in: ctx)
            ctx.restoreGState()
        }

        return ctx.makeImage()
    }

    private static func encodePNG(_ image: CGImage) -> Data? {
        let rep = NSBitmapImageRep(cgImage: image)
        return rep.representation(using: .png, properties: [:])
    }
}

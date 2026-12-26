import AppKit
import Foundation
import QuartzCore

enum ThemePreviewCapture {
    static let pixelWidth = 520
    static let pixelHeight = 300
    private static let fullWidthBarZoom: CGFloat = 1.65
    private static let compactSurfaceZoom: CGFloat = 2.15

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
            let notchH: CGFloat = 16
            let notchRect = CGRect(x: (width - notchW) / 2, y: height - notchH, width: notchW, height: notchH + 6)
            ctx.setFillColor(CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 0.85))
            let path = CGPath(roundedRect: notchRect, cornerWidth: 6, cornerHeight: 6, transform: nil)
            ctx.addPath(path)
            ctx.fillPath()
        }

        let baseScale = width / screenFrame.width

        for item in surfaces where item.frame.width > 0 && item.frame.height > 0 {
            let isCompact = item.frame.width < screenFrame.width * 0.8
            let isWideBar = !isCompact && item.frame.height < screenFrame.height * 0.35
            let scale: CGFloat
            if isWideBar {
                scale = min(baseScale * fullWidthBarZoom, (height * 0.32) / item.frame.height)
            } else if isCompact {
                scale = min(baseScale * compactSurfaceZoom, width / item.frame.width, height / item.frame.height)
            } else {
                scale = min(width / screenFrame.width, height / screenFrame.height)
            }
            let destW = item.frame.width * scale
            let destH = item.frame.height * scale
            let destY = anchoredCoord(
                min: item.frame.minY,
                size: item.frame.height,
                screenMin: screenFrame.minY,
                screenSize: screenFrame.height,
                canvasSize: height,
                destSize: destH
            )
            if isWideBar && destW > width {
                let midX = width / 2
                render(item.layer, in: ctx, atX: 0, y: destY, destH: destH, scale: scale, clip: CGRect(x: 0, y: 0, width: midX, height: height))
                render(item.layer, in: ctx, atX: width - destW, y: destY, destH: destH, scale: scale, clip: CGRect(x: midX, y: 0, width: width - midX, height: height))
            } else {
                let destX = anchoredCoord(
                    min: item.frame.minX,
                    size: item.frame.width,
                    screenMin: screenFrame.minX,
                    screenSize: screenFrame.width,
                    canvasSize: width,
                    destSize: destW
                )
                render(item.layer, in: ctx, atX: destX, y: destY, destH: destH, scale: scale)
            }
        }

        return ctx.makeImage()
    }

    private static func anchoredCoord(
        min: CGFloat,
        size: CGFloat,
        screenMin: CGFloat,
        screenSize: CGFloat,
        canvasSize: CGFloat,
        destSize: CGFloat
    ) -> CGFloat {
        let availableScreen = screenSize - size
        guard availableScreen > 1 else { return (canvasSize - destSize) / 2 }
        let ratio = Swift.min(1, Swift.max(0, (min - screenMin) / availableScreen))
        return ratio * (canvasSize - destSize)
    }

    private static func render(
        _ layer: CALayer,
        in ctx: CGContext,
        atX x: CGFloat,
        y: CGFloat,
        destH: CGFloat,
        scale: CGFloat,
        clip: CGRect? = nil
    ) {
        ctx.saveGState()
        if let clip {
            ctx.clip(to: clip)
        }
        ctx.translateBy(x: x, y: y + destH)
        ctx.scaleBy(x: scale, y: -scale)
        layer.render(in: ctx)
        ctx.restoreGState()
    }

    private static func encodePNG(_ image: CGImage) -> Data? {
        let rep = NSBitmapImageRep(cgImage: image)
        return rep.representation(using: .png, properties: [:])
    }
}

import AppKit
import CoreGraphics
import CoreText

enum IslandExpansion: Int, CaseIterable {
    case idle
    case peek
    case panel
}

enum IslandMode: String, CaseIterable {
    case music
    case weather
    case timer
    case off

    var index: Int {
        switch self {
        case .music: return 0
        case .weather: return 1
        case .timer: return 2
        case .off: return 3
        }
    }

    var symbolName: String {
        switch self {
        case .music: return "music.note"
        case .weather: return "cloud.sun.fill"
        case .timer: return "timer"
        case .off: return "minus.circle"
        }
    }
}

enum ContentKind: Equatable {
    case music
    case none
    case weather
    case timer
}

struct NotchMetrics {
    var screenFrame: CGRect
    var displayID: CGDirectDisplayID
    var scale: CGFloat
    var notchWidth: CGFloat
    var notchHeight: CGFloat
    var notchCenterX: CGFloat

    static func current() -> NotchMetrics {
        let screens = NSScreen.screens
        let target = screens.first(where: { screen in
            guard let num = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber else { return false }
            return CGDisplayIsBuiltin(CGDirectDisplayID(num.uint32Value)) != 0
        }) ?? NSScreen.main ?? screens.first

        guard let screen = target else {
            return NotchMetrics(
                screenFrame: CGRect(x: 0, y: 0, width: 1470, height: 956),
                displayID: CGMainDisplayID(),
                scale: 2,
                notchWidth: 179,
                notchHeight: 32,
                notchCenterX: 735
            )
        }

        let did = (screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber).map {
            CGDirectDisplayID($0.uint32Value)
        } ?? CGMainDisplayID()

        let frame = screen.frame
        let safeTop = screen.safeAreaInsets.top
        let notchH = safeTop > 0 ? safeTop : 32

        let notchW: CGFloat
        let notchCX: CGFloat
        if let left = screen.auxiliaryTopLeftArea, let right = screen.auxiliaryTopRightArea, right.minX > left.maxX {
            notchW = right.minX - left.maxX
            notchCX = (left.maxX + right.minX) / 2
        } else {
            notchW = 179
            notchCX = frame.midX
        }

        return NotchMetrics(
            screenFrame: frame,
            displayID: did,
            scale: max(screen.backingScaleFactor, 1),
            notchWidth: notchW,
            notchHeight: notchH,
            notchCenterX: notchCX
        )
    }
}

enum IslandPalette {
    static let notchBlack = NSColor(srgbRed: 0, green: 0, blue: 0, alpha: 1)
    static let primary = NSColor(srgbRed: 0.949, green: 0.937, blue: 0.918, alpha: 1.0)
    static let dim = NSColor(srgbRed: 0.949, green: 0.937, blue: 0.918, alpha: 0.56)
    static let faint = NSColor(srgbRed: 0.949, green: 0.937, blue: 0.918, alpha: 0.30)
    static let ink = NSColor(srgbRed: 0.047, green: 0.047, blue: 0.055, alpha: 1.0)
    static let surface = NSColor(srgbRed: 1, green: 1, blue: 1, alpha: 0.10)
    static let track = NSColor(srgbRed: 1, green: 1, blue: 1, alpha: 0.18)
    static let rim = NSColor(srgbRed: 1, green: 1, blue: 1, alpha: 0.11)
    static let spotifyGreen = NSColor(srgbRed: 0.118, green: 0.843, blue: 0.376, alpha: 1.0)
}

enum IslandFont {
    static func make(size: CGFloat, weight: NSFont.Weight, tabular: Bool = false) -> NSFont {
        let base = NSFont.systemFont(ofSize: size, weight: weight)
        guard tabular else { return base }
        let desc = base.fontDescriptor.addingAttributes([
            .featureSettings: [[
                NSFontDescriptor.FeatureKey.typeIdentifier: kNumberSpacingType,
                NSFontDescriptor.FeatureKey.selectorIdentifier: kMonospacedNumbersSelector
            ]]
        ])
        return NSFont(descriptor: desc, size: size) ?? base
    }

    static func measure(_ text: String, font: NSFont) -> CGSize {
        guard !text.isEmpty else { return .zero }
        let attr = NSAttributedString(string: text, attributes: [.font: font])
        let line = CTLineCreateWithAttributedString(attr)
        let bounds = CTLineGetBoundsWithOptions(line, .useGlyphPathBounds)
        return CGSize(width: ceil(bounds.width) + 2, height: ceil(font.ascender - font.descender))
    }

    static func symbolImage(_ name: String, pointSize: CGFloat, weight: NSFont.Weight, color: NSColor, scale: CGFloat) -> CGImage? {
        let cfg = NSImage.SymbolConfiguration(pointSize: pointSize, weight: weight)
        guard let sym = NSImage(systemSymbolName: name, accessibilityDescription: nil)?.withSymbolConfiguration(cfg) else {
            return nil
        }
        let size = sym.size
        guard size.width > 0, size.height > 0 else { return nil }
        let pxW = Int(ceil(size.width * scale))
        let pxH = Int(ceil(size.height * scale))
        guard let ctx = CGContext(
            data: nil,
            width: pxW,
            height: pxH,
            bitsPerComponent: 8,
            bytesPerRow: 0,
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ) else { return nil }

        ctx.scaleBy(x: scale, y: scale)
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
        let rect = CGRect(origin: .zero, size: size)
        sym.draw(in: rect)
        NSGraphicsContext.restoreGraphicsState()

        ctx.setBlendMode(.sourceIn)
        ctx.setFillColor(color.cgColor)
        ctx.fill(rect)
        return ctx.makeImage()
    }
}

enum PillShape {
    static func path(centerX: CGFloat, width: CGFloat, height: CGFloat, bottomRadius: CGFloat, earRadius: CGFloat) -> CGPath {
        let w = max(width, 20)
        let h = max(height, 10)
        let r = min(bottomRadius, w / 2, h / 2)
        let e = min(earRadius, h * 0.35, 14)
        let x0 = centerX - w / 2
        let x1 = centerX + w / 2

        let k: CGFloat = 0.58
        let p = CGMutablePath()
        p.move(to: CGPoint(x: x0 - e, y: 0))
        if e > 0.25 {
            p.addCurve(
                to: CGPoint(x: x0, y: e),
                control1: CGPoint(x: x0 - e * (1 - k), y: 0),
                control2: CGPoint(x: x0, y: e * (1 - k))
            )
        } else {
            p.addLine(to: CGPoint(x: x0, y: 0))
        }
        p.addLine(to: CGPoint(x: x0, y: h - r))
        p.addCurve(
            to: CGPoint(x: x0 + r, y: h),
            control1: CGPoint(x: x0, y: h - r * (1 - k)),
            control2: CGPoint(x: x0 + r * (1 - k), y: h)
        )
        p.addLine(to: CGPoint(x: x1 - r, y: h))
        p.addCurve(
            to: CGPoint(x: x1, y: h - r),
            control1: CGPoint(x: x1 - r * (1 - k), y: h),
            control2: CGPoint(x: x1, y: h - r * (1 - k))
        )
        p.addLine(to: CGPoint(x: x1, y: e))
        if e > 0.25 {
            p.addCurve(
                to: CGPoint(x: x1 + e, y: 0),
                control1: CGPoint(x: x1, y: e * (1 - k)),
                control2: CGPoint(x: x1 + e * (1 - k), y: 0)
            )
        } else {
            p.addLine(to: CGPoint(x: x1, y: 0))
        }
        p.closeSubpath()
        return p
    }
}

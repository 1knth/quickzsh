import AppKit
import CoreGraphics
import CoreText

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

    static func displayID(for screen: NSScreen) -> CGDirectDisplayID {
        (screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber).map {
            CGDirectDisplayID($0.uint32Value)
        } ?? CGMainDisplayID()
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

    static func parseColor(_ raw: String?, fallback: NSColor = primary) -> NSColor {
        guard let raw else { return fallback }
        let s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        switch s.lowercased() {
        case "primary": return primary
        case "dim": return dim
        case "faint": return faint
        case "ink": return ink
        case "surface": return surface
        case "track": return track
        case "rim": return rim
        case "notch", "black": return notchBlack
        case "accent", "green": return spotifyGreen
        case "white": return .white
        case "clear", "transparent": return .clear
        default: break
        }
        if s.hasPrefix("#") {
            let hex = String(s.dropFirst())
            var val: UInt64 = 0
            guard Scanner(string: hex).scanHexInt64(&val) else { return fallback }
            switch hex.count {
            case 6:
                let r = CGFloat((val >> 16) & 0xFF) / 255
                let g = CGFloat((val >> 8) & 0xFF) / 255
                let b = CGFloat(val & 0xFF) / 255
                return NSColor(srgbRed: r, green: g, blue: b, alpha: 1)
            case 8:
                let r = CGFloat((val >> 24) & 0xFF) / 255
                let g = CGFloat((val >> 16) & 0xFF) / 255
                let b = CGFloat((val >> 8) & 0xFF) / 255
                let a = CGFloat(val & 0xFF) / 255
                return NSColor(srgbRed: r, green: g, blue: b, alpha: a)
            case 3:
                let r = CGFloat(((val >> 8) & 0xF) * 17) / 255
                let g = CGFloat(((val >> 4) & 0xF) * 17) / 255
                let b = CGFloat((val & 0xF) * 17) / 255
                return NSColor(srgbRed: r, green: g, blue: b, alpha: 1)
            default:
                return fallback
            }
        }
        if s.lowercased().hasPrefix("rgba("), s.hasSuffix(")") {
            let inner = s.dropFirst(5).dropLast()
            let parts = inner.split(separator: ",").compactMap { Double($0.trimmingCharacters(in: .whitespaces)) }
            if parts.count == 4 {
                return NSColor(
                    srgbRed: CGFloat(parts[0] / 255),
                    green: CGFloat(parts[1] / 255),
                    blue: CGFloat(parts[2] / 255),
                    alpha: CGFloat(parts[3])
                )
            }
        }
        return fallback
    }
}

enum IslandFont {
    static func weight(_ name: String?) -> NSFont.Weight {
        switch name?.lowercased() {
        case "ultralight": return .ultraLight
        case "thin": return .thin
        case "light": return .light
        case "regular": return .regular
        case "medium": return .medium
        case "semibold": return .semibold
        case "bold": return .bold
        case "heavy": return .heavy
        default: return .regular
        }
    }

    static func make(size: CGFloat, weight: NSFont.Weight, tabular: Bool = false, monospace: Bool = false, family: String? = nil) -> NSFont {
        let base: NSFont
        if let family, !family.isEmpty, let custom = NSFont(name: family, size: size) {
            base = custom
        } else if let family, !family.isEmpty {
            let desc = NSFontDescriptor(fontAttributes: [
                .family: family,
                .traits: [NSFontDescriptor.TraitKey.weight: weight]
            ])
            base = NSFont(descriptor: desc, size: size) ?? NSFont.systemFont(ofSize: size, weight: weight)
        } else {
            base = monospace
                ? NSFont.monospacedSystemFont(ofSize: size, weight: weight)
                : NSFont.systemFont(ofSize: size, weight: weight)
        }
        guard tabular && !monospace else { return base }
        let desc = base.fontDescriptor.addingAttributes([
            .featureSettings: [[
                NSFontDescriptor.FeatureKey.typeIdentifier: kNumberSpacingType,
                NSFontDescriptor.FeatureKey.selectorIdentifier: kMonospacedNumbersSelector
            ]]
        ])
        return NSFont(descriptor: desc, size: size) ?? base
    }

    static func measure(_ text: String, font: NSFont, letterSpacing: CGFloat = 0) -> CGSize {
        guard !text.isEmpty else { return .zero }
        var attrs: [NSAttributedString.Key: Any] = [.font: font]
        if letterSpacing != 0 {
            attrs[.kern] = letterSpacing
        }
        let attr = NSAttributedString(string: text, attributes: attrs)
        let line = CTLineCreateWithAttributedString(attr)
        let bounds = CTLineGetBoundsWithOptions(line, .useGlyphPathBounds)
        let typographicWidth = CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil))
        return CGSize(width: ceil(max(bounds.width, typographicWidth)) + 2, height: ceil(font.ascender - font.descender))
    }

    private struct SymbolKey: Hashable {
        let name: String
        let pointSize: Int
        let weight: Int
        let r: UInt8
        let g: UInt8
        let b: UInt8
        let a: UInt8
        let scale: Int
    }

    private static var symbolCache: [SymbolKey: CGImage] = [:]
    private static var symbolCacheOrder: [SymbolKey] = []
    private static let maxSymbolCacheEntries = 256

    static func symbolImage(_ name: String, pointSize: CGFloat, weight: NSFont.Weight, color: NSColor, scale: CGFloat) -> CGImage? {
        let cacheKey = color.usingColorSpace(.sRGB).map { srgb in
            SymbolKey(
                name: name,
                pointSize: Int((pointSize * 100).rounded()),
                weight: Int((weight.rawValue * 1000).rounded()),
                r: UInt8((max(0, min(1, srgb.redComponent)) * 255).rounded()),
                g: UInt8((max(0, min(1, srgb.greenComponent)) * 255).rounded()),
                b: UInt8((max(0, min(1, srgb.blueComponent)) * 255).rounded()),
                a: UInt8((max(0, min(1, srgb.alphaComponent)) * 255).rounded()),
                scale: Int((scale * 100).rounded())
            )
        }
        if let cacheKey, let cached = symbolCache[cacheKey] {
            return cached
        }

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
        guard let image = ctx.makeImage() else { return nil }
        if let cacheKey {
            symbolCache[cacheKey] = image
            symbolCacheOrder.append(cacheKey)
            if symbolCacheOrder.count > maxSymbolCacheEntries {
                let evicted = symbolCacheOrder.removeFirst()
                symbolCache.removeValue(forKey: evicted)
            }
        }
        return image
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

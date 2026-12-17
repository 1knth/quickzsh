import AppKit
import QuartzCore

final class CrispTextLayer: CATextLayer {
    private var currentText = ""
    private var currentFont: NSFont = IslandFont.make(size: 12, weight: .semibold)
    private var currentColor: NSColor = IslandPalette.primary
    private var currentAlignment: NSTextAlignment = .left
    private var currentMaxLines: Int = 1
    private var currentLetterSpacing: CGFloat = 0

    override init() {
        super.init()
        isWrapped = false
        truncationMode = .end
        allowsFontSubpixelQuantization = true
    }

    override init(layer: Any) {
        super.init(layer: layer)
    }

    required init?(coder: NSCoder) {
        fatalError()
    }

    func configure(
        text: String,
        font: NSFont,
        color: NSColor,
        alignment: NSTextAlignment = .left,
        maxLines: Int = 1,
        letterSpacing: CGFloat = 0,
        scale: CGFloat
    ) {
        contentsScale = scale
        let changed = text != currentText
            || font != currentFont
            || color != currentColor
            || alignment != currentAlignment
            || maxLines != currentMaxLines
            || letterSpacing != currentLetterSpacing
        guard changed else { return }

        currentText = text
        currentFont = font
        currentColor = color
        currentAlignment = alignment
        currentMaxLines = maxLines
        currentLetterSpacing = letterSpacing
        isWrapped = maxLines > 1
        switch alignment {
        case .center: alignmentMode = .center
        case .right: alignmentMode = .right
        default: alignmentMode = .left
        }

        let para = NSMutableParagraphStyle()
        para.alignment = alignment
        para.lineBreakMode = maxLines > 1 ? .byWordWrapping : .byTruncatingTail
        para.lineHeightMultiple = 1.05

        var attrs: [NSAttributedString.Key: Any] = [
            .font: font,
            .foregroundColor: color,
            .paragraphStyle: para
        ]
        if letterSpacing != 0 {
            attrs[.kern] = letterSpacing
        }
        string = NSAttributedString(string: text, attributes: attrs)
    }
}

final class MarqueeTextLayer: CALayer {
    private let first = CrispTextLayer()
    private let second = CrispTextLayer()
    private let maskGrad = CAGradientLayer()

    private var text = ""
    private var font: NSFont = IslandFont.make(size: 12, weight: .semibold)
    private var color: NSColor = IslandPalette.primary
    private var textWidth: CGFloat = 0
    private var textHeight: CGFloat = 16
    private var scrollPhase: CGFloat = 0
    private var needsScroll = false
    private let gap: CGFloat = 40
    private let pauseDuration: CGFloat = 1.4
    private let scrollSpeed: CGFloat = 26
    private let rampDuration: CGFloat = 0.45

    override init() {
        super.init()
        masksToBounds = true
        first.truncationMode = .none
        second.truncationMode = .none
        addSublayer(first)
        addSublayer(second)
        second.isHidden = true

        maskGrad.startPoint = CGPoint(x: 0, y: 0.5)
        maskGrad.endPoint = CGPoint(x: 1, y: 0.5)
    }

    override init(layer: Any) {
        super.init(layer: layer)
    }

    required init?(coder: NSCoder) {
        fatalError()
    }

    func configure(text: String, font: NSFont, color: NSColor, letterSpacing: CGFloat = 0, scale: CGFloat) {
        let changed = text != self.text || font != self.font
        self.text = text
        self.font = font
        self.color = color

        let sz = IslandFont.measure(text, font: font, letterSpacing: letterSpacing)
        textWidth = sz.width + 4
        textHeight = sz.height
        first.configure(text: text, font: font, color: color, letterSpacing: letterSpacing, scale: scale)
        second.configure(text: text, font: font, color: color, letterSpacing: letterSpacing, scale: scale)
        if changed {
            scrollPhase = 0
        }
        updateLayout(scrollOffset: currentOffset())
    }

    func resetScroll() {
        scrollPhase = 0
        updateLayout(scrollOffset: 0)
    }

    func setLayout(position: CGPoint, unscaledSize: CGSize, scale: CGFloat) {
        if anchorPoint != .zero { anchorPoint = .zero }
        let newBounds = CGRect(origin: .zero, size: unscaledSize)
        let sizeChanged = bounds.size != newBounds.size
        bounds = newBounds
        self.position = position
        transform = CATransform3DMakeScale(scale, scale, 1)
        if sizeChanged {
            updateLayout(scrollOffset: currentOffset())
        }
    }

    func tick(dt: CGFloat, active: Bool) -> Bool {
        guard active else {
            if scrollPhase != 0 {
                scrollPhase = 0
                updateLayout(scrollOffset: 0)
            }
            return false
        }
        needsScroll = textWidth > bounds.width + 1 && bounds.width > 20
        guard needsScroll else {
            if mask != nil {
                mask = nil
                second.isHidden = true
                updateLayout(scrollOffset: 0)
            }
            return false
        }

        let totalCycle = pauseDuration + moveDuration()
        scrollPhase += dt
        if scrollPhase >= totalCycle {
            scrollPhase -= totalCycle
        }
        updateLayout(scrollOffset: currentOffset())
        return true
    }

    private func moveDuration() -> CGFloat {
        let dist = textWidth + gap
        let cruise = max(0, dist - scrollSpeed * rampDuration)
        return rampDuration * 2 + cruise / scrollSpeed
    }

    private func currentOffset() -> CGFloat {
        guard needsScroll, scrollPhase > pauseDuration else { return 0 }
        let dist = textWidth + gap
        let t = scrollPhase - pauseDuration
        let totalMove = moveDuration()
        if t >= totalMove { return 0 }

        let ramp = min(rampDuration, totalMove / 2)
        let cruiseTime = max(0, totalMove - 2 * ramp)
        let peakSpeed = dist / (ramp + cruiseTime)

        if t < ramp {
            let u = t / ramp
            return peakSpeed * ramp * (u * u * 0.5)
        } else if t < ramp + cruiseTime {
            return peakSpeed * ramp * 0.5 + peakSpeed * (t - ramp)
        } else {
            let u = (totalMove - t) / ramp
            return dist - peakSpeed * ramp * (u * u * 0.5)
        }
    }

    private func updateLayout(scrollOffset: CGFloat) {
        needsScroll = textWidth > bounds.width + 1 && bounds.width > 20
        let y = (bounds.height - textHeight) / 2
        if !needsScroll {
            first.frame = CGRect(x: 0, y: y, width: max(bounds.width, textWidth + 12), height: textHeight + 2)
            second.isHidden = true
            mask = nil
            return
        }

        let w = textWidth + 24
        first.frame = CGRect(x: -scrollOffset, y: y, width: w, height: textHeight + 2)
        second.isHidden = false
        second.frame = CGRect(x: -scrollOffset + textWidth + gap, y: y, width: w, height: textHeight + 2)

        let bw = max(bounds.width, 1)
        let fadeW = min(14, bw * 0.18) / bw
        let rightStart = NSNumber(value: Double(max(0.5, 1.0 - fadeW)))
        let cycleDist = textWidth + gap
        let distFromRest = min(scrollOffset, max(0, cycleDist - scrollOffset))
        let leftStrength = min(1, distFromRest / 18.0)
        let leftEdge = NSColor(white: 1, alpha: 1 - leftStrength).cgColor

        maskGrad.frame = bounds
        maskGrad.colors = [
            leftEdge,
            NSColor.white.cgColor,
            NSColor.white.cgColor,
            NSColor.clear.cgColor
        ]
        maskGrad.locations = [0, NSNumber(value: Double(fadeW)), rightStart, 1]
        if mask !== maskGrad {
            mask = maskGrad
        }
    }
}

final class SymbolButtonLayer: CALayer {
    private let bgLayer = CALayer()
    private let iconLayer = CALayer()
    private var hoverSpring = SpringValue(0, config: .snappy)
    private var pressSpring = SpringValue(0, config: .crisp)
    private var symbolName = ""
    private var pointSize: CGFloat = 14
    private var weight: NSFont.Weight = .semibold
    private var tint: NSColor = IslandPalette.primary
    private var scale: CGFloat = 2

    var isHovered = false {
        didSet { hoverSpring.set(isHovered ? 1 : 0, config: .snappy) }
    }
    var isPressed = false {
        didSet { pressSpring.set(isPressed ? 1 : 0, config: .crisp) }
    }

    override init() {
        super.init()
        bgLayer.cornerCurve = .continuous
        addSublayer(bgLayer)
        iconLayer.contentsGravity = .center
        addSublayer(iconLayer)
    }

    override init(layer: Any) {
        super.init(layer: layer)
    }

    required init?(coder: NSCoder) {
        fatalError()
    }

    func configure(symbol: String, pointSize: CGFloat, weight: NSFont.Weight = .semibold, tint: NSColor = IslandPalette.primary, scale: CGFloat) {
        let changed = symbol != symbolName || pointSize != self.pointSize || weight != self.weight || tint != self.tint || scale != self.scale
        guard changed else { return }
        symbolName = symbol
        self.pointSize = pointSize
        self.weight = weight
        self.tint = tint
        self.scale = scale
        iconLayer.contentsScale = scale
        iconLayer.contents = IslandFont.symbolImage(symbol, pointSize: pointSize, weight: weight, color: tint, scale: scale)
    }

    func setCenter(_ center: CGPoint, diameter: CGFloat) {
        let d = diameter
        frame = CGRect(x: center.x - d / 2, y: center.y - d / 2, width: d, height: d)
        bgLayer.frame = bounds
        bgLayer.cornerRadius = d / 2
        iconLayer.frame = bounds
    }

    func step(dt: CGFloat) -> Bool {
        let a = hoverSpring.step(dt: dt)
        let b = pressSpring.step(dt: dt)
        let h = max(0, min(1, hoverSpring.value))
        let p = max(0, min(1, pressSpring.value))

        let alpha = 0.16 * h + 0.16 * p
        bgLayer.backgroundColor = NSColor(white: 1, alpha: alpha).cgColor
        let bgScale = 1.0 - 0.08 * p
        bgLayer.transform = CATransform3DMakeScale(bgScale, bgScale, 1)
        let iconScale = 1.0 + 0.04 * h - 0.11 * p
        iconLayer.transform = CATransform3DMakeScale(iconScale, iconScale, 1)
        return a || b
    }

    func contains(point: CGPoint) -> Bool {
        let cx = frame.midX
        let cy = frame.midY
        let r = frame.width / 2
        let dx = point.x - cx
        let dy = point.y - cy
        return dx * dx + dy * dy <= r * r
    }
}

final class PresetPillLayer: CALayer {
    private let bgLayer = CALayer()
    private let iconLayer = CALayer()
    private let labelLayer = CrispTextLayer()
    private var hoverSpring = SpringValue(0, config: .snappy)
    private var pressSpring = SpringValue(0, config: .crisp)
    private var activeSpring = SpringValue(0, config: .snappy)

    var isActive = false {
        didSet { activeSpring.set(isActive ? 1 : 0, config: .snappy) }
    }
    var isHovered = false {
        didSet { hoverSpring.set(isHovered ? 1 : 0, config: .snappy) }
    }
    var isPressed = false {
        didSet { pressSpring.set(isPressed ? 1 : 0, config: .crisp) }
    }

    override init() {
        super.init()
        bgLayer.cornerCurve = .continuous
        addSublayer(bgLayer)
        iconLayer.contentsGravity = .center
        iconLayer.isHidden = true
        addSublayer(iconLayer)
        addSublayer(labelLayer)
    }

    override init(layer: Any) {
        super.init(layer: layer)
    }

    required init?(coder: NSCoder) {
        fatalError()
    }

    private var labelSize: CGSize = CGSize(width: 0, height: 14)
    private var iconSize: CGFloat = 0
    private var hasIcon = false
    private var currentTitle = ""
    private var currentActive: Bool?
    private var currentScale: CGFloat = 0
    private var currentFontSize: CGFloat = 0
    private var currentIcon: String?
    private var currentTint: NSColor?
    private var currentBackground: NSColor?

    func configure(
        title: String,
        active: Bool,
        scale: CGFloat,
        fontSize: CGFloat = 11.5,
        icon: String? = nil,
        tint: NSColor? = nil,
        background: NSColor? = nil
    ) {
        let changed = currentActive == nil
            || title != currentTitle
            || active != currentActive
            || scale != currentScale
            || fontSize != currentFontSize
            || icon != currentIcon
            || tint != currentTint
            || background != currentBackground
        guard changed else { return }

        currentTitle = title
        currentActive = active
        currentScale = scale
        currentFontSize = fontSize
        currentIcon = icon
        currentTint = tint
        currentBackground = background
        self.isActive = active
        let font = IslandFont.make(size: fontSize, weight: .semibold)
        labelSize = IslandFont.measure(title, font: font)
        let color = active ? IslandPalette.ink : (tint ?? IslandPalette.primary)
        labelLayer.configure(text: title, font: font, color: color, alignment: icon == nil ? .center : .left, scale: scale)

        if let icon, !icon.isEmpty {
            hasIcon = true
            iconSize = fontSize + 1
            iconLayer.isHidden = false
            iconLayer.contentsScale = scale
            iconLayer.contents = IslandFont.symbolImage(icon, pointSize: fontSize, weight: .semibold, color: color, scale: scale)
        } else {
            hasIcon = false
            iconSize = 0
            iconLayer.isHidden = true
            iconLayer.contents = nil
        }
    }

    func setRect(_ rect: CGRect, cornerRadius: CGFloat? = nil) {
        if anchorPoint != CGPoint(x: 0.5, y: 0.5) { anchorPoint = CGPoint(x: 0.5, y: 0.5) }
        bounds = CGRect(origin: .zero, size: rect.size)
        position = CGPoint(x: rect.midX, y: rect.midY)
        bgLayer.frame = bounds
        bgLayer.cornerRadius = cornerRadius ?? rect.height / 2

        let labelH = labelSize.height
        if hasIcon {
            let gap: CGFloat = 5
            let contentW = iconSize + gap + labelSize.width
            let startX = max(8, (rect.width - contentW) / 2)
            iconLayer.frame = CGRect(x: startX, y: (rect.height - iconSize) / 2, width: iconSize, height: iconSize)
            let labelX = startX + iconSize + gap
            labelLayer.frame = CGRect(
                x: labelX,
                y: (rect.height - labelH) / 2,
                width: max(0, rect.width - labelX - 6),
                height: labelH + 2
            )
        } else {
            labelLayer.frame = CGRect(x: 0, y: (rect.height - labelH) / 2, width: rect.width, height: labelH + 2)
        }
    }

    func step(dt: CGFloat) -> Bool {
        let a = hoverSpring.step(dt: dt)
        let b = pressSpring.step(dt: dt)
        let c = activeSpring.step(dt: dt)

        let act = max(0, min(1, activeSpring.value))
        let hov = max(0, min(1, hoverSpring.value))
        let prs = max(0, min(1, pressSpring.value))

        if let customBg = currentBackground, !isActive {
            let boost = min(1, customBg.alphaComponent + 0.12 * hov + 0.14 * prs)
            bgLayer.backgroundColor = customBg.withAlphaComponent(boost).cgColor
        } else {
            let bgAlpha = act * 0.94 + (1 - act) * (0.12 + 0.10 * hov + 0.10 * prs)
            bgLayer.backgroundColor = NSColor(srgbRed: 0.949, green: 0.937, blue: 0.918, alpha: bgAlpha).cgColor
        }
        let s = 1.0 - 0.06 * prs
        transform = CATransform3DMakeScale(s, s, 1)
        return a || b || c
    }
}

final class EqualizerLayer: CALayer {
    private var bars: [CALayer] = []
    private var levels: [CGFloat] = [3, 3, 3, 3]
    private var phase: CFTimeInterval = 0
    private var activeBlend = SpringValue(0, config: .soft)

    var isPlaying = false {
        didSet { activeBlend.set(isPlaying ? 1 : 0, config: .soft) }
    }

    var accentColor: NSColor = IslandPalette.spotifyGreen

    override init() {
        super.init()
        for _ in 0..<4 {
            let bar = CALayer()
            bar.cornerRadius = 1.5
            bar.cornerCurve = .continuous
            bar.backgroundColor = IslandPalette.faint.cgColor
            addSublayer(bar)
            bars.append(bar)
        }
    }

    override init(layer: Any) {
        super.init(layer: layer)
    }

    required init?(coder: NSCoder) {
        fatalError()
    }

    func tick(dt: CGFloat, visible: Bool) -> Bool {
        let blendChanged = activeBlend.step(dt: dt)
        let blend = max(0, min(1, activeBlend.value))
        let needAnim = visible && (isPlaying || blend > 0.01)

        if needAnim {
            phase += Double(dt)
            let freqs: [Double] = [4.7, 6.3, 5.4, 4.1]
            let offsets: [Double] = [0.0, 1.3, 2.7, 4.2]
            let highs: [CGFloat] = [10.5, 13.5, 12.5, 9.5]
            for i in 0..<4 {
                let wave = 0.5 + 0.34 * sin(phase * freqs[i] + offsets[i]) + 0.16 * sin(phase * freqs[i] * 1.73 + offsets[i] * 0.6)
                let targetH = 3.0 + (highs[i] - 3.0) * CGFloat(max(0, min(1, wave)))
                levels[i] = 3.0 + (targetH - 3.0) * blend
            }
        } else {
            for i in 0..<4 { levels[i] = 3.0 }
        }

        let totalH: CGFloat = bounds.height > 0 ? bounds.height : 14
        let color = isPlaying ? accentColor.cgColor : IslandPalette.faint.cgColor
        for i in 0..<4 {
            let h = levels[i]
            bars[i].frame = CGRect(x: CGFloat(i) * 5, y: totalH - h, width: 3, height: h)
            bars[i].backgroundColor = color
        }
        return needAnim || blendChanged
    }
}

final class SliderLayer: CALayer {
    private let trackLayer = CALayer()
    private let fillLayer = CALayer()
    private let knobLayer = CALayer()

    private var hoverSpring = SpringValue(0, config: .snappy)
    private var dragSpring = SpringValue(0, config: .crisp)
    private var fillSpring = SpringValue(0, config: .snappy)

    var baseHeight: CGFloat = 4
    var hoverHeight: CGFloat = 6
    var knobSize: CGFloat = 10
    var knobDragSize: CGFloat = 13
    var showKnobOnHover = true

    var trackColor: NSColor = IslandPalette.track {
        didSet { trackLayer.backgroundColor = trackColor.cgColor }
    }
    var fillColor: NSColor = IslandPalette.primary {
        didSet {
            fillLayer.backgroundColor = fillColor.cgColor
            knobLayer.backgroundColor = fillColor.cgColor
        }
    }

    var isHovered = false {
        didSet { hoverSpring.set(isHovered ? 1 : 0, config: .snappy) }
    }
    var isDragging = false {
        didSet { dragSpring.set(isDragging ? 1 : 0, config: .crisp) }
    }

    var fraction: CGFloat {
        get { fillSpring.target }
        set {
            let clamped = max(0, min(1, newValue))
            if isDragging {
                fillSpring.snap(clamped)
            } else {
                fillSpring.set(clamped, config: .snappy)
            }
        }
    }

    func snapFraction(_ value: CGFloat) {
        fillSpring.snap(max(0, min(1, value)))
    }

    override init() {
        super.init()
        trackLayer.backgroundColor = trackColor.cgColor
        trackLayer.cornerCurve = .continuous
        fillLayer.backgroundColor = fillColor.cgColor
        fillLayer.cornerCurve = .continuous
        knobLayer.backgroundColor = fillColor.cgColor
        knobLayer.shadowColor = NSColor.black.cgColor
        knobLayer.shadowOpacity = 0.35
        knobLayer.shadowRadius = 2.5
        knobLayer.shadowOffset = .zero

        addSublayer(trackLayer)
        addSublayer(fillLayer)
        addSublayer(knobLayer)
    }

    override init(layer: Any) {
        super.init(layer: layer)
    }

    required init?(coder: NSCoder) {
        fatalError()
    }

    func step(dt: CGFloat) -> Bool {
        let a = hoverSpring.step(dt: dt)
        let b = dragSpring.step(dt: dt)
        let c = fillSpring.step(dt: dt)
        layoutParts()
        return a || b || c
    }

    func layoutParts() {
        let h = max(0, min(1, hoverSpring.value))
        let d = max(0, min(1, dragSpring.value))
        let active = max(h, d)
        let th = baseHeight + (hoverHeight - baseHeight) * active
        let midY = bounds.height / 2
        let w = bounds.width

        trackLayer.frame = CGRect(x: 0, y: midY - th / 2, width: w, height: th)
        trackLayer.cornerRadius = th / 2

        let frac = max(0, min(1, fillSpring.value))
        let fw = w * frac
        fillLayer.frame = CGRect(x: 0, y: midY - th / 2, width: max(fw, fw > 0.1 ? th : 0), height: th)
        fillLayer.cornerRadius = th / 2

        let kAlpha = showKnobOnHover ? active : 0
        let kd = knobSize + (knobDragSize - knobSize) * d
        let kx = max(kd / 2, min(w - kd / 2, fw))
        knobLayer.frame = CGRect(x: kx - kd / 2, y: midY - kd / 2, width: kd, height: kd)
        knobLayer.cornerRadius = kd / 2
        knobLayer.opacity = Float(kAlpha)
    }

    func fractionFor(pointInParent p: CGPoint) -> CGFloat {
        guard frame.width > 0 else { return 0 }
        return max(0, min(1, (p.x - frame.minX) / frame.width))
    }

    func hitRect(verticalPad: CGFloat = 7) -> CGRect {
        CGRect(x: frame.minX - 4, y: frame.midY - verticalPad, width: frame.width + 8, height: verticalPad * 2)
    }
}

struct SwitcherItem: Equatable {
    var id: String
    var symbolName: String
}

final class ModeSwitcherLayer: CALayer {
    private let bgLayer = CALayer()
    private let hoverLayer = CALayer()
    private let indicatorLayer = CALayer()
    private var iconLayers: [CALayer] = []

    private var indicatorX = SpringValue(2, config: .snappy)
    private var hoverAlpha = SpringValue(0, config: .snappy)
    private var hoverX = SpringValue(2, config: .crisp)
    private var pressScale = SpringValue(1, config: .crisp)

    private var items: [SwitcherItem] = []
    private var selectedID: String = ""
    private var hoveredIndex: Int?
    private var scale: CGFloat = 2

    let segWidth: CGFloat = 30
    let totalHeight: CGFloat = 24
    var totalWidth: CGFloat {
        max(34, 4 + CGFloat(items.count) * segWidth)
    }

    override init() {
        super.init()
        bgLayer.backgroundColor = NSColor(white: 1, alpha: 0.09).cgColor
        bgLayer.cornerRadius = 12
        bgLayer.cornerCurve = .continuous
        addSublayer(bgLayer)

        hoverLayer.backgroundColor = NSColor(white: 1, alpha: 0.14).cgColor
        hoverLayer.cornerRadius = 10
        hoverLayer.cornerCurve = .continuous
        hoverLayer.opacity = 0
        addSublayer(hoverLayer)

        indicatorLayer.backgroundColor = IslandPalette.primary.cgColor
        indicatorLayer.cornerRadius = 10
        indicatorLayer.cornerCurve = .continuous
        addSublayer(indicatorLayer)
    }

    override init(layer: Any) {
        super.init(layer: layer)
    }

    required init?(coder: NSCoder) {
        fatalError()
    }

    func configure(items: [SwitcherItem], selectedID: String, scale: CGFloat, animated: Bool) {
        let countChanged = items.count != self.items.count
        self.items = items
        self.selectedID = selectedID
        self.scale = scale

        if countChanged {
            for layer in iconLayers { layer.removeFromSuperlayer() }
            iconLayers = []
            for _ in items {
                let l = CALayer()
                l.contentsGravity = .center
                addSublayer(l)
                iconLayers.append(l)
            }
            if let hoveredIndex, hoveredIndex >= items.count {
                self.hoveredIndex = nil
            }
        }

        let selIdx = items.firstIndex(where: { $0.id == selectedID }) ?? 0
        let tx = 2 + CGFloat(selIdx) * segWidth
        if animated && !countChanged {
            indicatorX.set(tx, config: .snappy)
        } else {
            indicatorX.snap(tx)
        }
        refreshIcons()
        layoutNow()
    }

    func setHover(id: String?, pressed: Bool) {
        let index = id.flatMap { target in items.firstIndex(where: { $0.id == target }) }
        let changed = index != hoveredIndex
        hoveredIndex = index
        let selIdx = items.firstIndex(where: { $0.id == selectedID })
        if let idx = index, idx != selIdx {
            let tx = 2 + CGFloat(idx) * segWidth
            if hoverAlpha.value < 0.05 {
                hoverX.snap(tx)
            } else {
                hoverX.set(tx, config: .crisp)
            }
            hoverAlpha.set(pressed ? 1.5 : 1.0, config: .snappy)
            pressScale.set(pressed ? 0.92 : 1.0, config: .crisp)
        } else {
            hoverAlpha.set(0, config: .snappy)
            pressScale.set(1.0, config: .crisp)
        }
        if changed { refreshIcons() }
    }

    func refreshIcons() {
        for (idx, item) in items.enumerated() where idx < iconLayers.count {
            let isSel = item.id == selectedID
            let isHov = hoveredIndex == idx && !isSel
            let tint = isSel ? IslandPalette.ink : (isHov ? IslandPalette.primary : IslandPalette.dim)
            iconLayers[idx].contentsScale = scale
            iconLayers[idx].contents = IslandFont.symbolImage(item.symbolName, pointSize: 11.5, weight: .semibold, color: tint, scale: scale)
        }
    }

    func step(dt: CGFloat) -> Bool {
        let a = indicatorX.step(dt: dt)
        let b = hoverAlpha.step(dt: dt)
        let c = hoverX.step(dt: dt)
        let d = pressScale.step(dt: dt)
        layoutNow()
        return a || b || c || d
    }

    func layoutNow() {
        bgLayer.frame = CGRect(x: 0, y: 0, width: totalWidth, height: totalHeight)
        hoverLayer.frame = CGRect(x: hoverX.value, y: 2, width: segWidth, height: totalHeight - 4)
        hoverLayer.opacity = Float(max(0, min(1, hoverAlpha.value)))
        let s = pressScale.value
        hoverLayer.transform = CATransform3DMakeScale(s, s, 1)

        indicatorLayer.frame = CGRect(x: indicatorX.value, y: 2, width: segWidth, height: totalHeight - 4)
        indicatorLayer.isHidden = items.isEmpty
        for i in 0..<iconLayers.count {
            iconLayers[i].frame = CGRect(x: 2 + CGFloat(i) * segWidth, y: 0, width: segWidth, height: totalHeight)
        }
    }

    func segmentAt(pointInParent p: CGPoint) -> String? {
        guard frame.contains(p), !items.isEmpty else { return nil }
        let localX = p.x - frame.minX - 2
        let idx = Int(floor(localX / segWidth))
        guard idx >= 0, idx < items.count else { return nil }
        return items[idx].id
    }
}

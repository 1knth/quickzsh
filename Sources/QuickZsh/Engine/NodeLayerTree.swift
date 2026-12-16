import AppKit
import QuartzCore

final class NodeLayerTree {
    let rootLayer = CALayer()
    var scale: CGFloat
    var onEvent: ((_ handlerId: String, _ value: Double?) -> Void)?
    var onNeedAnimation: (() -> Void)?

    private final class Entry {
        let pathKey: String
        let layer: CALayer
        var node: UINode
        var configuredScale: CGFloat = 0
        var frame = CGRect.zero
        var localFrame = CGRect.zero
        var opacitySpring: SpringValue?
        var frameSprings: [SpringValue]?
        var desiredImageSource: String?

        init(pathKey: String, layer: CALayer, node: UINode) {
            self.pathKey = pathKey
            self.layer = layer
            self.node = node
        }
    }

    private var entries: [String: Entry] = [:]
    private var ordered: [Entry] = []
    private weak var hoveredEntry: Entry?
    private weak var pressedEntry: Entry?
    private weak var draggedSlider: Entry?
    private var imageCache: [String: CGImage] = [:]
    private var imageCacheOrder: [String] = []
    private var inFlightImages: Set<String> = []
    private var bounds = CGRect.zero
    private let maxImageCacheEntries = 64

    var isDragging: Bool { draggedSlider != nil }

    init(scale: CGFloat = 2) {
        self.scale = scale
    }

    func update(node: UINode?, in bounds: CGRect, animated: Bool) {
        self.bounds = bounds
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        rootLayer.frame = CGRect(origin: .zero, size: bounds.size)
        guard let node else {
            rootLayer.sublayers?.forEach { $0.removeFromSuperlayer() }
            entries.removeAll()
            ordered.removeAll()
            hoveredEntry = nil
            pressedEntry = nil
            draggedSlider = nil
            CATransaction.commit()
            return
        }
        let layout = FlexLayout.layout(node: node, in: CGRect(origin: .zero, size: bounds.size), scale: scale)
        var live = Set<String>()
        ordered = []
        reconcile(node, box: layout, path: "root", parent: rootLayer, parentOrigin: .zero, animated: animated, live: &live)
        for (key, entry) in entries where !live.contains(key) {
            if hoveredEntry === entry { hoveredEntry = nil }
            if pressedEntry === entry { pressedEntry = nil }
            if draggedSlider === entry { draggedSlider = nil }
            entry.layer.removeFromSuperlayer()
            entries.removeValue(forKey: key)
        }
        CATransaction.commit()
    }

    func step(dt: CGFloat) -> Bool {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }

        var active = false
        for entry in ordered {
            if var springs = entry.frameSprings {
                var moved = false
                for index in springs.indices {
                    if springs[index].step(dt: dt) { moved = true }
                }
                entry.frameSprings = springs
                if moved {
                    active = true
                    let rect = CGRect(x: springs[0].value, y: springs[1].value, width: springs[2].value, height: springs[3].value)
                    applyGeometry(rect, to: entry)
                }
            }
            if var spring = entry.opacitySpring {
                if spring.step(dt: dt) { active = true }
                entry.opacitySpring = spring
                entry.layer.opacity = Float(max(0, min(1, spring.value)))
            }
            if let marquee = entry.layer as? MarqueeTextLayer {
                if marquee.tick(dt: dt, active: entry.frame.intersects(bounds)) { active = true }
            }
            if let slider = entry.layer as? SliderLayer {
                if slider.step(dt: dt) { active = true }
            }
            if let button = entry.layer as? SymbolButtonLayer {
                if button.step(dt: dt) { active = true }
            }
            if let button = entry.layer as? PresetPillLayer {
                if button.step(dt: dt) { active = true }
            }
            if let equalizer = entry.layer as? EqualizerLayer {
                if equalizer.tick(dt: dt, visible: entry.frame.intersects(bounds)) { active = true }
            }
        }
        return active
    }

    func handleHover(at point: CGPoint?) {
        let next = point.flatMap(hoverHit)
        if next !== hoveredEntry {
            if let old = hoveredEntry {
                fire(old.node.onHoverEnd)
                setHoverState(old, hovered: false)
            }
            hoveredEntry = next
            if let next {
                fire(next.node.onHoverStart)
                setHoverState(next, hovered: true)
            }
            onNeedAnimation?()
        }
    }

    func handleMouseDown(at point: CGPoint) -> Bool {
        guard let entry = clickHit(point) else { return false }
        pressedEntry = entry
        if let slider = entry.layer as? SliderLayer {
            draggedSlider = entry
            slider.isDragging = true
            updateSlider(slider, entry: entry, point: point, commit: false)
        }
        (entry.layer as? SymbolButtonLayer)?.isPressed = true
        (entry.layer as? PresetPillLayer)?.isPressed = true
        onNeedAnimation?()
        return true
    }

    func handleMouseDragged(at point: CGPoint) {
        guard let entry = draggedSlider, let slider = entry.layer as? SliderLayer else { return }
        updateSlider(slider, entry: entry, point: point, commit: false)
    }

    func handleMouseUp(at point: CGPoint) -> Bool {
        guard let entry = pressedEntry else { return false }
        pressedEntry = nil
        if let slider = entry.layer as? SliderLayer {
            updateSlider(slider, entry: entry, point: point, commit: true)
            slider.isDragging = false
            draggedSlider = nil
        } else if clickHit(point) === entry {
            fire(entry.node.onClick)
        }
        (entry.layer as? SymbolButtonLayer)?.isPressed = false
        (entry.layer as? PresetPillLayer)?.isPressed = false
        onNeedAnimation?()
        return true
    }

    private func reconcile(
        _ node: UINode,
        box: LayoutBox,
        path: String,
        parent: CALayer,
        parentOrigin: CGPoint,
        animated: Bool,
        live: inout Set<String>
    ) {
        let segment = node.key ?? node.id ?? node.type.rawValue
        let scopedKey = "\(path)/\(segment)"
        live.insert(scopedKey)

        let entry: Entry
        let isNew: Bool
        let previousNode: UINode?
        if let current = entries[scopedKey], layerMatches(current.layer, node: node) {
            entry = current
            isNew = false
            previousNode = current.node
            entry.node = node
        } else {
            entries[scopedKey]?.layer.removeFromSuperlayer()
            entry = Entry(pathKey: scopedKey, layer: makeLayer(node), node: node)
            entries[scopedKey] = entry
            isNew = true
            previousNode = nil
        }

        if entry.layer.superlayer !== parent {
            parent.addSublayer(entry.layer)
        }
        entry.frame = box.frame
        let local = box.frame.offsetBy(dx: -parentOrigin.x, dy: -parentOrigin.y)
        entry.localFrame = local

        let targetOpacity = CGFloat(node.opacity ?? 1)
        let config = SpringConfig.named(node.spring)
        if animated, let config {
            if entry.frameSprings == nil {
                entry.frameSprings = [
                    SpringValue(local.minX, config: config),
                    SpringValue(local.minY, config: config),
                    SpringValue(local.width, config: config),
                    SpringValue(local.height, config: config)
                ]
                applyGeometry(local, to: entry)
            }
            for (index, target) in [local.minX, local.minY, local.width, local.height].enumerated() {
                entry.frameSprings?[index].set(target, config: config)
            }
            if entry.opacitySpring == nil {
                entry.opacitySpring = SpringValue(CGFloat(entry.layer.opacity), config: config)
            }
            entry.opacitySpring?.set(targetOpacity, config: config)
            onNeedAnimation?()
        } else {
            entry.frameSprings = nil
            entry.opacitySpring = nil
            applyGeometry(local, to: entry)
            entry.layer.opacity = Float(targetOpacity)
        }

        if node.type != .button {
            entry.layer.backgroundColor = node.background.map { IslandPalette.parseColor($0).cgColor }
            entry.layer.borderColor = node.borderColor.map { IslandPalette.parseColor($0).cgColor }
            entry.layer.borderWidth = CGFloat(node.borderWidth ?? 0)
            entry.layer.cornerRadius = CGFloat(node.radius ?? 0)
            entry.layer.cornerCurve = .continuous
            entry.layer.masksToBounds = node.clip ?? (node.type == .image && (node.radius ?? 0) > 0)
        }

        if isNew || entry.configuredScale != scale || previousNode != node || node.type == .slider {
            configure(entry, node: node)
            entry.configuredScale = scale
        }
        if entry.frameSprings == nil {
            applyGeometry(local, to: entry)
        }
        ordered.append(entry)

        for (index, childBox) in box.children.enumerated() {
            guard let child = node.children?[index] else { continue }
            reconcile(
                child,
                box: childBox,
                path: "\(scopedKey).\(index)",
                parent: entry.layer,
                parentOrigin: box.frame.origin,
                animated: animated,
                live: &live
            )
        }
    }

    private func applyGeometry(_ rect: CGRect, to entry: Entry) {
        if let button = entry.layer as? SymbolButtonLayer {
            let d = min(rect.width, rect.height)
            button.setCenter(CGPoint(x: rect.midX, y: rect.midY), diameter: max(1, d))
        } else if let pill = entry.layer as? PresetPillLayer {
            pill.setRect(rect, cornerRadius: entry.node.radius.map { CGFloat($0) })
        } else if let marquee = entry.layer as? MarqueeTextLayer {
            marquee.setLayout(position: rect.origin, unscaledSize: rect.size, scale: 1)
        } else if let slider = entry.layer as? SliderLayer {
            slider.frame = rect
            slider.layoutParts()
        } else {
            entry.layer.frame = rect
        }
    }

    private func makeLayer(_ node: UINode) -> CALayer {
        switch node.type {
        case .text: return CrispTextLayer()
        case .marquee: return MarqueeTextLayer()
        case .icon:
            let l = CALayer()
            l.contentsGravity = .center
            return l
        case .button:
            return (node.label?.isEmpty == false) ? PresetPillLayer() : SymbolButtonLayer()
        case .slider: return SliderLayer()
        case .equalizer: return EqualizerLayer()
        default: return CALayer()
        }
    }

    private func layerMatches(_ layer: CALayer, node: UINode) -> Bool {
        switch node.type {
        case .text: return layer is CrispTextLayer
        case .marquee: return layer is MarqueeTextLayer
        case .button:
            return (node.label?.isEmpty == false) ? layer is PresetPillLayer : layer is SymbolButtonLayer
        case .slider: return layer is SliderLayer
        case .equalizer: return layer is EqualizerLayer
        default: return type(of: layer) == CALayer.self
        }
    }

    private func configure(_ entry: Entry, node: UINode) {
        switch node.type {
        case .text, .marquee:
            let color = IslandPalette.parseColor(node.color ?? node.tint)
            let font = IslandFont.make(
                size: CGFloat(node.size ?? 12),
                weight: IslandFont.weight(node.weight),
                tabular: node.tabular ?? false,
                monospace: node.monospace ?? false
            )
            if node.type == .text {
                (entry.layer as? CrispTextLayer)?.configure(
                    text: node.text ?? "",
                    font: font,
                    color: color,
                    alignment: alignment(node.textAlign),
                    maxLines: node.maxLines ?? 1,
                    scale: scale
                )
            } else {
                (entry.layer as? MarqueeTextLayer)?.configure(
                    text: node.text ?? "",
                    font: font,
                    color: color,
                    scale: scale
                )
            }
        case .icon:
            let color = IslandPalette.parseColor(node.color ?? node.tint)
            entry.layer.contentsScale = scale
            entry.layer.contents = IslandFont.symbolImage(
                node.name ?? node.icon ?? "questionmark",
                pointSize: CGFloat(node.size ?? 14),
                weight: IslandFont.weight(node.weight ?? "medium"),
                color: color,
                scale: scale
            )
        case .button:
            if let pill = entry.layer as? PresetPillLayer {
                pill.configure(
                    title: node.label ?? "",
                    active: node.active ?? false,
                    scale: scale,
                    fontSize: CGFloat(node.size ?? 11.5),
                    icon: node.icon,
                    tint: node.tint.map { IslandPalette.parseColor($0) }
                )
            } else if let button = entry.layer as? SymbolButtonLayer {
                let color = IslandPalette.parseColor(node.color ?? node.tint)
                button.configure(
                    symbol: node.icon ?? node.name ?? "circle",
                    pointSize: CGFloat(node.size ?? 14),
                    weight: IslandFont.weight(node.weight ?? "semibold"),
                    tint: color,
                    scale: scale
                )
            }
        case .slider:
            if let slider = entry.layer as? SliderLayer {
                slider.baseHeight = CGFloat(node.baseHeight ?? 4)
                slider.hoverHeight = CGFloat(node.hoverHeight ?? 6)
                slider.knobSize = CGFloat(node.knobSize ?? 10)
                slider.showKnobOnHover = node.showKnobOnHover ?? true
                slider.trackColor = IslandPalette.parseColor(node.trackColor, fallback: IslandPalette.track)
                slider.fillColor = IslandPalette.parseColor(node.fillColor, fallback: IslandPalette.primary)
                if let value = node.value, draggedSlider !== entry {
                    slider.fraction = CGFloat(value)
                }
                slider.layoutParts()
            }
        case .equalizer:
            if let eq = entry.layer as? EqualizerLayer {
                eq.isPlaying = node.playing ?? false
                eq.accentColor = IslandPalette.parseColor(node.color ?? node.tint)
            }
        case .image:
            configureImage(entry, source: node.src)
        default:
            break
        }
    }

    private func configureImage(_ entry: Entry, source: String?) {
        let previous = entry.desiredImageSource
        entry.desiredImageSource = source
        guard let source, !source.isEmpty else {
            entry.layer.contents = nil
            return
        }
        if let cached = imageCache[source] {
            entry.layer.contentsScale = scale
            entry.layer.contentsGravity = .resizeAspectFill
            entry.layer.contents = cached
            return
        }
        if previous != source {
            entry.layer.contents = nil
        }
        guard !inFlightImages.contains(source) else { return }
        inFlightImages.insert(source)

        let resolved: URL
        if let parsed = URL(string: source), parsed.scheme == "http" || parsed.scheme == "https" {
            resolved = parsed
        } else {
            let expanded = source.hasPrefix("~/")
                ? FileManager.default.homeDirectoryForCurrentUser.path + String(source.dropFirst())
                : source
            resolved = URL(fileURLWithPath: expanded)
        }

        DispatchQueue.global(qos: .utility).async { [weak self] in
            let cgImage: CGImage?
            if let data = try? Data(contentsOf: resolved),
               let image = NSImage(data: data) {
                cgImage = image.cgImage(forProposedRect: nil, context: nil, hints: nil)
            } else {
                cgImage = nil
            }
            DispatchQueue.main.async {
                guard let self else { return }
                self.inFlightImages.remove(source)
                guard let cgImage else { return }
                self.cacheImage(cgImage, for: source)
                for candidate in self.ordered where candidate.desiredImageSource == source {
                    candidate.layer.contentsScale = self.scale
                    candidate.layer.contentsGravity = .resizeAspectFill
                    candidate.layer.contents = cgImage
                }
            }
        }
    }

    private func cacheImage(_ image: CGImage, for key: String) {
        if imageCache[key] == nil {
            imageCacheOrder.append(key)
            while imageCacheOrder.count > maxImageCacheEntries {
                let evicted = imageCacheOrder.removeFirst()
                imageCache.removeValue(forKey: evicted)
            }
        }
        imageCache[key] = image
    }

    private func setHoverState(_ entry: Entry, hovered: Bool) {
        (entry.layer as? SymbolButtonLayer)?.isHovered = hovered
        (entry.layer as? PresetPillLayer)?.isHovered = hovered
        (entry.layer as? SliderLayer)?.isHovered = hovered
    }

    private func clickHit(_ point: CGPoint) -> Entry? {
        ordered.reversed().first { entry in
            guard entry.frame.contains(point) else { return false }
            return entry.node.onClick != nil || entry.node.onChange != nil || entry.node.onCommit != nil
        }
    }

    private func hoverHit(_ point: CGPoint) -> Entry? {
        ordered.reversed().first { entry in
            guard entry.frame.contains(point) else { return false }
            return entry.node.onHoverStart != nil
                || entry.node.onHoverEnd != nil
                || entry.node.onClick != nil
                || entry.node.type == .button
                || entry.node.type == .slider
        }
    }

    private func fire(_ handler: String?) {
        if let handler { onEvent?(handler, nil) }
    }

    private func updateSlider(_ slider: SliderLayer, entry: Entry, point: CGPoint, commit: Bool) {
        let width = max(1, entry.frame.width)
        let frac = max(0, min(1, (point.x - entry.frame.minX) / width))
        slider.snapFraction(frac)
        if let handler = commit ? entry.node.onCommit : entry.node.onChange {
            onEvent?(handler, Double(frac))
        }
    }

    private func alignment(_ value: String?) -> NSTextAlignment {
        value == "center" ? .center : value == "right" ? .right : .left
    }
}

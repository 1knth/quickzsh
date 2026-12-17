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
        var scaleSpring: SpringValue?
        var rotationSpring: SpringValue?
        var offsetXSpring: SpringValue?
        var offsetYSpring: SpringValue?
        var radiusSpring: SpringValue?
        var backgroundSpring: SpringColor?
        var borderColorSpring: SpringColor?
        var strokeEndSpring: SpringValue?
        var delayRemaining: CGFloat = 0
        var animPhase: CGFloat = 0
        var desiredImageSource: String?

        init(pathKey: String, layer: CALayer, node: UINode) {
            self.pathKey = pathKey
            self.layer = layer
            self.node = node
        }
    }

    private var entries: [String: Entry] = [:]
    private var exitingEntries: [String: Entry] = [:]
    private var ordered: [Entry] = []
    private weak var hoveredEntry: Entry?
    private weak var pressedEntry: Entry?
    private weak var draggedSlider: Entry?
    private var showingPointerCursor = false
    private var imageCache: [String: CGImage] = [:]
    private var imageCacheOrder: [String] = []
    private var inFlightImages: Set<String> = []
    private var bounds = CGRect.zero
    private let maxImageCacheEntries = 64
    private static let imageSession: URLSession = {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = 10
        cfg.timeoutIntervalForResource = 15
        return URLSession(configuration: cfg)
    }()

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
            exitingEntries.removeAll()
            ordered.removeAll()
            hoveredEntry = nil
            pressedEntry = nil
            draggedSlider = nil
            updateCursor(for: nil)
            CATransaction.commit()
            return
        }
        let layout = FlexLayout.layout(node: node, in: CGRect(origin: .zero, size: bounds.size), scale: scale)
        var live = Set<String>()
        ordered = []
        reconcile(node, box: layout, path: "root", parent: rootLayer, parentOrigin: .zero, animated: animated, live: &live)
        for (key, entry) in entries where !live.contains(key) {
            if hoveredEntry === entry {
                hoveredEntry = nil
                updateCursor(for: nil)
            }
            if pressedEntry === entry { pressedEntry = nil }
            if draggedSlider === entry { draggedSlider = nil }
            entries.removeValue(forKey: key)
            if animated, let exitPatch = entry.node.exit?.resolved {
                beginExit(entry, patch: exitPatch)
                exitingEntries[key] = entry
                onNeedAnimation?()
            } else {
                entry.layer.removeFromSuperlayer()
            }
        }
        CATransaction.commit()
    }

    func step(dt: CGFloat) -> Bool {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }

        var active = false
        for entry in ordered {
            if stepEntry(entry, dt: dt, isExiting: false) {
                active = true
            }
        }
        if !exitingEntries.isEmpty {
            var finishedKeys: [String] = []
            for (key, entry) in exitingEntries {
                if stepEntry(entry, dt: dt, isExiting: true) {
                    active = true
                } else {
                    finishedKeys.append(key)
                }
            }
            for key in finishedKeys {
                exitingEntries.removeValue(forKey: key)?.layer.removeFromSuperlayer()
            }
        }
        return active
    }

    private func stepEntry(_ entry: Entry, dt: CGFloat, isExiting: Bool) -> Bool {
        if entry.delayRemaining > 0 {
            entry.delayRemaining = max(0, entry.delayRemaining - dt)
            return true
        }

        var active = false
        var transformChanged = false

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
        }
        if var s = entry.scaleSpring {
            if s.step(dt: dt) {
                active = true
                transformChanged = true
            }
            entry.scaleSpring = s
        }
        if var r = entry.rotationSpring {
            if r.step(dt: dt) {
                active = true
                transformChanged = true
            }
            entry.rotationSpring = r
        }
        if var ox = entry.offsetXSpring {
            if ox.step(dt: dt) {
                active = true
                transformChanged = true
            }
            entry.offsetXSpring = ox
        }
        if var oy = entry.offsetYSpring {
            if oy.step(dt: dt) {
                active = true
                transformChanged = true
            }
            entry.offsetYSpring = oy
        }
        if var rad = entry.radiusSpring {
            if rad.step(dt: dt) { active = true }
            entry.radiusSpring = rad
            entry.layer.cornerRadius = max(0, rad.value)
        }
        if var bg = entry.backgroundSpring {
            if bg.step(dt: dt) { active = true }
            entry.backgroundSpring = bg
            entry.layer.backgroundColor = bg.cgColor
        }
        if var bc = entry.borderColorSpring {
            if bc.step(dt: dt) { active = true }
            entry.borderColorSpring = bc
            entry.layer.borderColor = bc.cgColor
        }
        if var strokeSpring = entry.strokeEndSpring, let shape = entry.layer as? CAShapeLayer {
            if strokeSpring.step(dt: dt) { active = true }
            entry.strokeEndSpring = strokeSpring
            shape.strokeEnd = max(0, min(1, strokeSpring.value))
        }

        var loopOpacity: CGFloat = 1
        var loopScale: CGFloat = 1
        var loopRot: CGFloat = 0
        var loopOffsetY: CGFloat = 0
        if !isExiting, let mode = entry.node.animate?.lowercased(), entry.frame.intersects(bounds) {
            let duration = CGFloat(max(0.2, entry.node.animateDuration ?? defaultLoopDuration(mode)))
            entry.animPhase += dt
            let t = (entry.animPhase / duration).truncatingRemainder(dividingBy: 1.0)
            let wave = sin(t * 2.0 * .pi)
            switch mode {
            case "pulse":
                let p = 0.5 + 0.5 * wave
                loopOpacity = 0.45 + 0.55 * p
                loopScale = 0.94 + 0.06 * p
                active = true
                transformChanged = true
            case "breathe":
                let p = 0.5 + 0.5 * wave
                loopOpacity = 0.82 + 0.18 * p
                loopScale = 0.97 + 0.06 * p
                active = true
                transformChanged = true
            case "spin":
                loopRot = t * 360.0
                active = true
                transformChanged = true
            case "float":
                loopOffsetY = wave * 3.0
                active = true
                transformChanged = true
            case "wiggle":
                loopRot = wave * 6.0
                active = true
                transformChanged = true
            default:
                break
            }
        }

        let baseOpacity = entry.opacitySpring?.value ?? CGFloat(effectiveOpacity(for: entry))
        entry.layer.opacity = Float(max(0, min(1, baseOpacity * loopOpacity)))

        if transformChanged || entry.node.animate != nil {
            let s = (entry.scaleSpring?.value ?? CGFloat(effectiveScale(for: entry))) * loopScale
            let r = (entry.rotationSpring?.value ?? CGFloat(effectiveRotation(for: entry))) + loopRot
            let ox = entry.offsetXSpring?.value ?? CGFloat(effectiveOffsetX(for: entry))
            let oy = (entry.offsetYSpring?.value ?? CGFloat(effectiveOffsetY(for: entry))) + loopOffsetY
            applyTransform(scale: s, rotationDeg: r, offsetX: ox, offsetY: oy, to: entry)
        }

        if !isExiting {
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
            if let circle = entry.layer as? ShapeCircleLayer {
                if circle.step(dt: dt) { active = true }
            }
        }
        return active
    }

    private func defaultLoopDuration(_ mode: String) -> Double {
        switch mode {
        case "pulse": return 1.8
        case "breathe": return 3.2
        case "spin": return 1.2
        case "float": return 2.8
        case "wiggle": return 0.9
        default: return 2.0
        }
    }

    func handleHover(at point: CGPoint?) {
        let next = point.flatMap(hoverHit)
        if next !== hoveredEntry {
            if let old = hoveredEntry {
                fire(old.node.onHoverEnd)
                setHoverState(old, hovered: false)
                hoveredEntry = next
                updateInteractiveSprings(for: old)
            } else {
                hoveredEntry = next
            }
            if let next {
                fire(next.node.onHoverStart)
                setHoverState(next, hovered: true)
                updateInteractiveSprings(for: next)
            }
            updateCursor(for: next)
            onNeedAnimation?()
        }
    }

    private func updateCursor(for entry: Entry?) {
        let interactive = entry.map {
            $0.node.onClick != nil
                || $0.node.onChange != nil
                || $0.node.onCommit != nil
                || $0.node.type == .button
                || $0.node.type == .slider
        } ?? false
        if interactive && !showingPointerCursor {
            NSCursor.pointingHand.push()
            showingPointerCursor = true
        } else if !interactive && showingPointerCursor {
            NSCursor.pop()
            showingPointerCursor = false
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
        updateInteractiveSprings(for: entry)
        onNeedAnimation?()
        return true
    }

    func handleRightMouseDown(at point: CGPoint) -> Bool {
        guard let entry = ordered.reversed().first(where: { $0.frame.contains(point) && $0.node.onRightClick != nil }) else {
            return false
        }
        fire(entry.node.onRightClick)
        return true
    }

    func handleScroll(at point: CGPoint, deltaY: CGFloat) -> Bool {
        guard let entry = ordered.reversed().first(where: { $0.frame.contains(point) && $0.node.onScroll != nil }),
              let handler = entry.node.onScroll else {
            return false
        }
        onEvent?(handler, Double(deltaY))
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
        updateInteractiveSprings(for: entry)
        onNeedAnimation?()
        return true
    }

    private func activePatch(for entry: Entry) -> VisualPatch? {
        let h = entry === hoveredEntry ? entry.node.hover : nil
        let p = entry === pressedEntry ? entry.node.press : nil
        if h == nil && p == nil { return nil }
        return VisualPatch(
            opacity: p?.opacity ?? h?.opacity,
            scale: p?.scale ?? h?.scale,
            rotation: p?.rotation ?? h?.rotation,
            offsetX: p?.offsetX ?? h?.offsetX,
            offsetY: p?.offsetY ?? h?.offsetY,
            background: p?.background ?? h?.background,
            borderColor: p?.borderColor ?? h?.borderColor,
            radius: p?.radius ?? h?.radius
        )
    }

    private func effectiveOpacity(for entry: Entry) -> Double {
        activePatch(for: entry)?.opacity ?? entry.node.opacity ?? 1
    }

    private func effectiveScale(for entry: Entry) -> Double {
        activePatch(for: entry)?.scale ?? entry.node.scale ?? 1
    }

    private func effectiveRotation(for entry: Entry) -> Double {
        activePatch(for: entry)?.rotation ?? entry.node.rotation ?? 0
    }

    private func effectiveOffsetX(for entry: Entry) -> Double {
        activePatch(for: entry)?.offsetX ?? 0
    }

    private func effectiveOffsetY(for entry: Entry) -> Double {
        activePatch(for: entry)?.offsetY ?? 0
    }

    private func effectiveBackground(for entry: Entry) -> String? {
        activePatch(for: entry)?.background ?? entry.node.background
    }

    private func effectiveBorderColor(for entry: Entry) -> String? {
        activePatch(for: entry)?.borderColor ?? entry.node.borderColor
    }

    private func effectiveRadius(for entry: Entry) -> Double {
        activePatch(for: entry)?.radius ?? entry.node.radius ?? 0
    }

    private func updateInteractiveSprings(for entry: Entry) {
        guard entry.node.hover != nil || entry.node.press != nil else { return }
        let config = SpringConfig.resolve(entry.node.spring) ?? .snappy

        let targetOpacity = CGFloat(effectiveOpacity(for: entry))
        if entry.opacitySpring == nil { entry.opacitySpring = SpringValue(CGFloat(entry.layer.opacity), config: config) }
        entry.opacitySpring?.set(targetOpacity, config: config)

        let targetScale = CGFloat(effectiveScale(for: entry))
        if entry.scaleSpring == nil { entry.scaleSpring = SpringValue(CGFloat(entry.node.scale ?? 1), config: config) }
        entry.scaleSpring?.set(targetScale, config: config)

        let targetRot = CGFloat(effectiveRotation(for: entry))
        if entry.rotationSpring == nil { entry.rotationSpring = SpringValue(CGFloat(entry.node.rotation ?? 0), config: config) }
        entry.rotationSpring?.set(targetRot, config: config)

        let targetOX = CGFloat(effectiveOffsetX(for: entry))
        if entry.offsetXSpring == nil { entry.offsetXSpring = SpringValue(0, config: config) }
        entry.offsetXSpring?.set(targetOX, config: config)

        let targetOY = CGFloat(effectiveOffsetY(for: entry))
        if entry.offsetYSpring == nil { entry.offsetYSpring = SpringValue(0, config: config) }
        entry.offsetYSpring?.set(targetOY, config: config)

        let targetRadius = CGFloat(effectiveRadius(for: entry))
        if entry.radiusSpring == nil { entry.radiusSpring = SpringValue(entry.layer.cornerRadius, config: config) }
        entry.radiusSpring?.set(targetRadius, config: config)

        if isVisualContainer(entry.node), entry.node.gradient == nil {
            if let bgStr = effectiveBackground(for: entry) {
                let targetColor = IslandPalette.parseColor(bgStr)
                if entry.backgroundSpring == nil {
                    let current = entry.layer.backgroundColor.flatMap { NSColor(cgColor: $0) } ?? .clear
                    entry.backgroundSpring = SpringColor(current, config: config)
                }
                entry.backgroundSpring?.set(targetColor, config: config)
            }
            if let bcStr = effectiveBorderColor(for: entry) {
                let targetColor = IslandPalette.parseColor(bcStr)
                if entry.borderColorSpring == nil {
                    let current = entry.layer.borderColor.flatMap { NSColor(cgColor: $0) } ?? .clear
                    entry.borderColorSpring = SpringColor(current, config: config)
                }
                entry.borderColorSpring?.set(targetColor, config: config)
            }
        }
    }

    private func beginExit(_ entry: Entry, patch: VisualPatch) {
        let config = SpringConfig.resolve(entry.node.spring) ?? .close
        entry.delayRemaining = 0

        if let op = patch.opacity {
            if entry.opacitySpring == nil { entry.opacitySpring = SpringValue(CGFloat(entry.layer.opacity), config: config) }
            entry.opacitySpring?.set(CGFloat(op), config: config)
        }
        if let sc = patch.scale {
            if entry.scaleSpring == nil { entry.scaleSpring = SpringValue(CGFloat(entry.node.scale ?? 1), config: config) }
            entry.scaleSpring?.set(CGFloat(sc), config: config)
        }
        if let rot = patch.rotation {
            if entry.rotationSpring == nil { entry.rotationSpring = SpringValue(CGFloat(entry.node.rotation ?? 0), config: config) }
            entry.rotationSpring?.set(CGFloat(rot), config: config)
        }
        if let ox = patch.offsetX {
            if entry.offsetXSpring == nil { entry.offsetXSpring = SpringValue(0, config: config) }
            entry.offsetXSpring?.set(CGFloat(ox), config: config)
        }
        if let oy = patch.offsetY {
            if entry.offsetYSpring == nil { entry.offsetYSpring = SpringValue(0, config: config) }
            entry.offsetYSpring?.set(CGFloat(oy), config: config)
        }
    }

    private func isVisualContainer(_ node: UINode) -> Bool {
        node.type != .button && node.type != .circle && node.type != .path && node.type != .line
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
        } else if let reclaimed = exitingEntries.removeValue(forKey: scopedKey), layerMatches(reclaimed.layer, node: node) {
            entry = reclaimed
            entries[scopedKey] = entry
            isNew = false
            previousNode = reclaimed.node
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

        let targetOpacity = CGFloat(effectiveOpacity(for: entry))
        let targetScale = CGFloat(effectiveScale(for: entry))
        let targetRotation = CGFloat(effectiveRotation(for: entry))
        let targetOX = CGFloat(effectiveOffsetX(for: entry))
        let targetOY = CGFloat(effectiveOffsetY(for: entry))
        let targetRadius = CGFloat(effectiveRadius(for: entry))

        let enterPatch = isNew ? node.enter?.resolved : nil
        let explicitSpring = SpringConfig.resolve(node.spring)
        let effectiveSpring = explicitSpring ?? (enterPatch != nil ? .open : nil)

        if animated, let config = effectiveSpring {
            if isNew, let enterPatch {
                let startOpacity = CGFloat(enterPatch.opacity ?? Double(targetOpacity))
                let startScale = CGFloat(enterPatch.scale ?? Double(targetScale))
                let startRot = CGFloat(enterPatch.rotation ?? Double(targetRotation))
                let startOX = CGFloat(enterPatch.offsetX ?? 0)
                let startOY = CGFloat(enterPatch.offsetY ?? 0)

                entry.opacitySpring = SpringValue(startOpacity, config: config)
                entry.scaleSpring = SpringValue(startScale, config: config)
                entry.rotationSpring = SpringValue(startRot, config: config)
                entry.offsetXSpring = SpringValue(startOX, config: config)
                entry.offsetYSpring = SpringValue(startOY, config: config)
                entry.layer.opacity = Float(max(0, min(1, startOpacity)))
                applyGeometry(local, to: entry)
                applyTransform(scale: startScale, rotationDeg: startRot, offsetX: startOX, offsetY: startOY, to: entry)
                if let delay = node.delay, delay > 0 {
                    entry.delayRemaining = CGFloat(delay)
                }
            }

            if explicitSpring != nil {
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
            } else {
                entry.frameSprings = nil
                applyGeometry(local, to: entry)
            }

            if entry.opacitySpring == nil {
                entry.opacitySpring = SpringValue(CGFloat(entry.layer.opacity), config: config)
            }
            entry.opacitySpring?.set(targetOpacity, config: config)

            if node.scale != nil || entry.scaleSpring != nil || enterPatch?.scale != nil {
                if entry.scaleSpring == nil { entry.scaleSpring = SpringValue(targetScale, config: config) }
                entry.scaleSpring?.set(targetScale, config: config)
            }
            if node.rotation != nil || entry.rotationSpring != nil || enterPatch?.rotation != nil {
                if entry.rotationSpring == nil { entry.rotationSpring = SpringValue(targetRotation, config: config) }
                entry.rotationSpring?.set(targetRotation, config: config)
            }
            if entry.offsetXSpring != nil || targetOX != 0 {
                if entry.offsetXSpring == nil { entry.offsetXSpring = SpringValue(targetOX, config: config) }
                entry.offsetXSpring?.set(targetOX, config: config)
            }
            if entry.offsetYSpring != nil || targetOY != 0 {
                if entry.offsetYSpring == nil { entry.offsetYSpring = SpringValue(targetOY, config: config) }
                entry.offsetYSpring?.set(targetOY, config: config)
            }
            onNeedAnimation?()
        } else {
            entry.frameSprings = nil
            entry.opacitySpring = nil
            entry.scaleSpring = nil
            entry.rotationSpring = nil
            entry.offsetXSpring = nil
            entry.offsetYSpring = nil
            applyGeometry(local, to: entry)
            entry.layer.opacity = Float(targetOpacity)
            applyTransform(scale: targetScale, rotationDeg: targetRotation, offsetX: targetOX, offsetY: targetOY, to: entry)
        }

        if isVisualContainer(node) {
            if animated, let config = explicitSpring, !isNew {
                if node.gradient == nil {
                    let targetBg = effectiveBackground(for: entry).map { IslandPalette.parseColor($0) } ?? .clear
                    if entry.backgroundSpring == nil {
                        let cur = entry.layer.backgroundColor.flatMap { NSColor(cgColor: $0) } ?? targetBg
                        entry.backgroundSpring = SpringColor(cur, config: config)
                    }
                    entry.backgroundSpring?.set(targetBg, config: config)
                    entry.layer.backgroundColor = entry.backgroundSpring?.cgColor
                } else {
                    entry.backgroundSpring = nil
                    entry.layer.backgroundColor = nil
                }

                let targetBc = effectiveBorderColor(for: entry).map { IslandPalette.parseColor($0) } ?? .clear
                if entry.borderColorSpring == nil {
                    let cur = entry.layer.borderColor.flatMap { NSColor(cgColor: $0) } ?? targetBc
                    entry.borderColorSpring = SpringColor(cur, config: config)
                }
                entry.borderColorSpring?.set(targetBc, config: config)
                entry.layer.borderColor = entry.borderColorSpring?.cgColor

                if entry.radiusSpring == nil {
                    entry.radiusSpring = SpringValue(entry.layer.cornerRadius, config: config)
                }
                entry.radiusSpring?.set(targetRadius, config: config)
                entry.layer.cornerRadius = max(0, entry.radiusSpring?.value ?? targetRadius)
                onNeedAnimation?()
            } else {
                entry.backgroundSpring = nil
                entry.borderColorSpring = nil
                entry.radiusSpring = nil
                entry.layer.backgroundColor = node.gradient == nil ? effectiveBackground(for: entry).map { IslandPalette.parseColor($0).cgColor } : nil
                entry.layer.borderColor = effectiveBorderColor(for: entry).map { IslandPalette.parseColor($0).cgColor }
                entry.layer.cornerRadius = targetRadius
            }
            entry.layer.borderWidth = CGFloat(node.borderWidth ?? 0)
            entry.layer.cornerCurve = .continuous
            entry.layer.masksToBounds = node.clip ?? (node.type == .image && targetRadius > 0)
        }
        applyShadow(to: entry.layer, node: node)

        if isNew || entry.configuredScale != scale || previousNode != node || node.type == .slider {
            configure(entry, node: node)
            entry.configuredScale = scale
        }
        if entry.frameSprings == nil {
            applyGeometry(local, to: entry)
        }
        if node.animate != nil {
            onNeedAnimation?()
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
        } else if let circle = entry.layer as? ShapeCircleLayer {
            circle.frame = rect
            circle.layoutPaths()
        } else if let shape = entry.layer as? CAShapeLayer {
            shape.bounds = CGRect(origin: .zero, size: rect.size)
            shape.position = CGPoint(x: rect.midX, y: rect.midY)
            updateShapePath(shape, node: entry.node)
        } else {
            entry.layer.bounds = CGRect(origin: .zero, size: rect.size)
            entry.layer.position = CGPoint(x: rect.midX, y: rect.midY)
        }
    }

    private func applyTransform(scale s: CGFloat, rotationDeg: CGFloat, offsetX: CGFloat, offsetY: CGFloat, to entry: Entry) {
        if entry.layer is PresetPillLayer || entry.layer is MarqueeTextLayer { return }
        if s == 1 && rotationDeg == 0 && offsetX == 0 && offsetY == 0 {
            entry.layer.transform = CATransform3DIdentity
            return
        }
        var t = CATransform3DIdentity
        if offsetX != 0 || offsetY != 0 {
            t = CATransform3DTranslate(t, offsetX, offsetY, 0)
        }
        if s != 1 {
            t = CATransform3DScale(t, s, s, 1)
        }
        if rotationDeg != 0 {
            t = CATransform3DRotate(t, rotationDeg * .pi / 180, 0, 0, 1)
        }
        entry.layer.transform = t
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
        case .circle: return ShapeCircleLayer()
        case .path, .line: return CAShapeLayer()
        default:
            if node.gradient != nil {
                return CAGradientLayer()
            }
            return CALayer()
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
        case .circle: return layer is ShapeCircleLayer
        case .path, .line: return layer is CAShapeLayer
        default:
            if node.gradient != nil { return layer is CAGradientLayer }
            return type(of: layer) == CALayer.self
        }
    }

    private func configure(_ entry: Entry, node: UINode) {
        switch node.type {
        case .text, .marquee:
            let color = IslandPalette.parseColor(node.color ?? node.tint)
            let letterSpacing = CGFloat(node.letterSpacing ?? 0)
            let font = IslandFont.make(
                size: CGFloat(node.size ?? 12),
                weight: IslandFont.weight(node.weight),
                tabular: node.tabular ?? false,
                monospace: node.monospace ?? false,
                family: node.font
            )
            if node.type == .text {
                (entry.layer as? CrispTextLayer)?.configure(
                    text: node.text ?? "",
                    font: font,
                    color: color,
                    alignment: alignment(node.textAlign),
                    maxLines: node.maxLines ?? 1,
                    letterSpacing: letterSpacing,
                    scale: scale
                )
            } else {
                (entry.layer as? MarqueeTextLayer)?.configure(
                    text: node.text ?? "",
                    font: font,
                    color: color,
                    letterSpacing: letterSpacing,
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
                    tint: (node.tint ?? node.color).map { IslandPalette.parseColor($0) },
                    background: node.background.map { IslandPalette.parseColor($0) }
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
        case .circle:
            if let circle = entry.layer as? ShapeCircleLayer {
                circle.configure(node: node)
                if circle.needsAnimation { onNeedAnimation?() }
            }
        case .path, .line:
            if let shape = entry.layer as? CAShapeLayer {
                configureShape(shape, entry: entry, node: node)
            }
        default:
            if let grad = entry.layer as? CAGradientLayer, let stops = node.gradient {
                grad.colors = stops.map { IslandPalette.parseColor($0).cgColor }
                switch node.gradientDirection?.lowercased() {
                case "horizontal":
                    grad.startPoint = CGPoint(x: 0, y: 0.5)
                    grad.endPoint = CGPoint(x: 1, y: 0.5)
                case "diagonal":
                    grad.startPoint = CGPoint(x: 0, y: 0)
                    grad.endPoint = CGPoint(x: 1, y: 1)
                default:
                    grad.startPoint = CGPoint(x: 0.5, y: 0)
                    grad.endPoint = CGPoint(x: 0.5, y: 1)
                }
            }
        }
    }

    private func applyShadow(to layer: CALayer, node: UINode) {
        let enabled = node.shadow == true || node.shadowColor != nil || node.shadowRadius != nil || node.shadowOpacity != nil
        guard enabled else {
            layer.shadowOpacity = 0
            return
        }
        layer.shadowColor = IslandPalette.parseColor(node.shadowColor, fallback: .black).cgColor
        layer.shadowRadius = CGFloat(node.shadowRadius ?? 12)
        layer.shadowOpacity = Float(node.shadowOpacity ?? 0.35)
        layer.shadowOffset = CGSize(width: 0, height: CGFloat(node.shadowOffsetY ?? 4))
    }

    private func configureShape(_ shape: CAShapeLayer, entry: Entry, node: UINode) {
        shape.contentsScale = scale
        shape.fillColor = node.fill.map { IslandPalette.parseColor($0).cgColor }
        shape.strokeColor = (node.stroke ?? node.color ?? node.borderColor).map { IslandPalette.parseColor($0).cgColor }
        shape.lineWidth = CGFloat(node.strokeWidth ?? node.borderWidth ?? (node.type == .line ? 2 : 0))
        shape.lineCap = Self.lineCap(node.lineCap)
        shape.lineJoin = Self.lineJoin(node.lineJoin)
        shape.lineDashPattern = node.dash?.map { NSNumber(value: $0) }
        shape.strokeStart = CGFloat(node.strokeStart ?? 0)
        let targetEnd = CGFloat(max(0, min(1, node.strokeEnd ?? 1)))
        if let springConfig = SpringConfig.resolve(node.spring), node.strokeEnd != nil {
            if entry.strokeEndSpring == nil {
                entry.strokeEndSpring = SpringValue(targetEnd, config: springConfig)
                shape.strokeEnd = targetEnd
            } else {
                entry.strokeEndSpring?.set(targetEnd, config: springConfig)
                onNeedAnimation?()
            }
        } else {
            entry.strokeEndSpring = nil
            shape.strokeEnd = targetEnd
        }
        updateShapePath(shape, node: node)
    }

    private func updateShapePath(_ shape: CAShapeLayer, node: UINode) {
        if node.type == .line {
            let p = CGMutablePath()
            let x1 = CGFloat(node.x1 ?? 0)
            let y1 = CGFloat(node.y1 ?? 0)
            let x2 = CGFloat(node.x2 ?? Double(shape.bounds.width))
            let y2 = CGFloat(node.y2 ?? Double(shape.bounds.height))
            p.move(to: CGPoint(x: x1, y: y1))
            p.addLine(to: CGPoint(x: x2, y: y2))
            shape.path = p
        } else if let d = node.d {
            shape.path = SVGPathParser.fitted(SVGPathParser.parse(d), viewBox: node.viewBox, in: shape.bounds)
        } else {
            shape.path = nil
        }
    }

    static func lineCap(_ value: String?) -> CAShapeLayerLineCap {
        switch value?.lowercased() {
        case "round": return .round
        case "square": return .square
        default: return .butt
        }
    }

    static func lineJoin(_ value: String?) -> CAShapeLayerLineJoin {
        switch value?.lowercased() {
        case "round": return .round
        case "bevel": return .bevel
        default: return .miter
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

        if let parsed = URL(string: source), parsed.scheme == "http" || parsed.scheme == "https" {
            Self.imageSession.dataTask(with: parsed) { [weak self] data, _, _ in
                let cgImage = data.flatMap { NSImage(data: $0)?.cgImage(forProposedRect: nil, context: nil, hints: nil) }
                DispatchQueue.main.async {
                    self?.finishImageLoad(cgImage, for: source)
                }
            }.resume()
        } else {
            let expanded = source.hasPrefix("~/")
                ? FileManager.default.homeDirectoryForCurrentUser.path + String(source.dropFirst())
                : source
            let fileURL = URL(fileURLWithPath: expanded)
            DispatchQueue.global(qos: .utility).async { [weak self] in
                let cgImage = (try? Data(contentsOf: fileURL))
                    .flatMap { NSImage(data: $0)?.cgImage(forProposedRect: nil, context: nil, hints: nil) }
                DispatchQueue.main.async {
                    self?.finishImageLoad(cgImage, for: source)
                }
            }
        }
    }

    private func finishImageLoad(_ cgImage: CGImage?, for source: String) {
        inFlightImages.remove(source)
        guard let cgImage else { return }
        cacheImage(cgImage, for: source)
        for candidate in ordered where candidate.desiredImageSource == source {
            candidate.layer.contentsScale = scale
            candidate.layer.contentsGravity = .resizeAspectFill
            candidate.layer.contents = cgImage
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
            return entry.node.onClick != nil
                || entry.node.onChange != nil
                || entry.node.onCommit != nil
                || entry.node.press != nil
        }
    }

    private func hoverHit(_ point: CGPoint) -> Entry? {
        ordered.reversed().first { entry in
            guard entry.frame.contains(point) else { return false }
            return entry.node.onHoverStart != nil
                || entry.node.onHoverEnd != nil
                || entry.node.onClick != nil
                || entry.node.hover != nil
                || entry.node.press != nil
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

private final class ShapeCircleLayer: CALayer {
    private let trackLayer = CAShapeLayer()
    private let mainLayer = CAShapeLayer()
    private var progressSpring = SpringValue(1, config: .snappy)
    private var hasProgress = false
    private var strokeInset: CGFloat = 0

    var needsAnimation: Bool { !progressSpring.isSettled }

    override init() {
        super.init()
        trackLayer.fillColor = nil
        addSublayer(trackLayer)
        addSublayer(mainLayer)
    }

    override init(layer: Any) {
        super.init(layer: layer)
    }

    required init?(coder: NSCoder) { fatalError() }

    func configure(node: UINode) {
        let lineWidth = CGFloat(node.strokeWidth ?? node.borderWidth ?? (node.progress != nil ? 3 : 0))
        strokeInset = lineWidth / 2

        let fillColor = (node.fill ?? node.background).map { IslandPalette.parseColor($0).cgColor }
        let strokeColor = (node.stroke ?? node.color ?? node.borderColor).map { IslandPalette.parseColor($0).cgColor }

        mainLayer.fillColor = fillColor
        mainLayer.strokeColor = strokeColor
        mainLayer.lineWidth = lineWidth
        mainLayer.lineCap = NodeLayerTree.lineCap(node.lineCap ?? (node.progress != nil ? "round" : "butt"))
        mainLayer.lineDashPattern = node.dash?.map { NSNumber(value: $0) }

        if let track = node.trackColor {
            trackLayer.isHidden = false
            trackLayer.strokeColor = IslandPalette.parseColor(track).cgColor
            trackLayer.lineWidth = lineWidth
        } else {
            trackLayer.isHidden = true
        }

        let target = CGFloat(max(0, min(1, node.progress ?? 1)))
        if let springConfig = SpringConfig.resolve(node.spring), hasProgress {
            progressSpring.set(target, config: springConfig)
        } else {
            progressSpring.snap(target)
        }
        hasProgress = true
        mainLayer.strokeEnd = progressSpring.value
        layoutPaths()
    }

    func step(dt: CGFloat) -> Bool {
        let moved = progressSpring.step(dt: dt)
        if moved {
            mainLayer.strokeEnd = max(0, min(1, progressSpring.value))
        }
        return moved
    }

    func layoutPaths() {
        trackLayer.frame = bounds
        mainLayer.frame = bounds
        let rect = bounds.insetBy(dx: strokeInset, dy: strokeInset)
        guard rect.width > 0, rect.height > 0 else {
            trackLayer.path = nil
            mainLayer.path = nil
            return
        }
        let center = CGPoint(x: rect.midX, y: rect.midY)
        let radius = min(rect.width, rect.height) / 2
        let path = CGMutablePath()
        path.addArc(center: center, radius: radius, startAngle: -.pi / 2, endAngle: 1.5 * .pi, clockwise: false)
        trackLayer.path = path
        mainLayer.path = path
    }
}

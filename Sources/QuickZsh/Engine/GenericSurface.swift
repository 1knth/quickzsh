import AppKit
import QuartzCore

final class GenericSurfaceController {
    let id: String
    var onEvent: ((_ surfaceId: String, _ handlerId: String, _ value: Double?) -> Void)?

    private struct WindowSlot {
        let panel: NSPanel
        let view: GenericSurfaceView
    }

    private var spec: GenericSurfaceSpec
    private var root: UINode?
    private var slots: [WindowSlot] = []
    private var screenObserver: NSObjectProtocol?

    init(id: String, spec: GenericSurfaceSpec, root: UINode?) {
        self.id = id
        self.spec = spec
        self.root = root
    }

    func start() {
        guard slots.isEmpty else { return }
        rebuildSlots()
        screenObserver = NotificationCenter.default.addObserver(
            forName: NSApplication.didChangeScreenParametersNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.syncScreens()
        }
    }

    func update(spec: GenericSurfaceSpec, root: UINode?) {
        let screenModeChanged = self.spec.screen != spec.screen
        let specChanged = self.spec != spec
        self.spec = spec
        self.root = root
        guard !slots.isEmpty else { return }
        if screenModeChanged {
            rebuildSlots()
        } else if specChanged {
            syncScreens()
        } else {
            let radius = CGFloat(spec.radius ?? 12)
            for slot in slots {
                slot.view.update(node: root, background: spec.background, radius: radius)
            }
        }
    }

    func statusSummary() -> String {
        let visibleCount = slots.filter { $0.panel.isVisible }.count
        return "surface=\(id) anchor=\(spec.anchor ?? "top-right") size=\(Int(surfaceSize().width))x\(Int(surfaceSize().height)) windows=\(visibleCount)/\(slots.count)"
    }

    func shutdown() {
        if let screenObserver { NotificationCenter.default.removeObserver(screenObserver) }
        screenObserver = nil
        teardownSlots()
    }

    private func teardownSlots() {
        for slot in slots {
            slot.view.stopClock()
            slot.panel.orderOut(nil)
            slot.panel.close()
        }
        slots.removeAll()
    }

    private func rebuildSlots() {
        teardownSlots()
        let screens = targetScreens()
        let size = surfaceSize()
        for screen in screens {
            let panel = SurfacePanel(
                contentRect: CGRect(origin: .zero, size: size),
                styleMask: [.borderless, .nonactivatingPanel],
                backing: .buffered,
                defer: false
            )
            panel.isOpaque = false
            panel.backgroundColor = .clear
            panel.hasShadow = false
            panel.hidesOnDeactivate = false
            panel.level = windowLevel()
            panel.ignoresMouseEvents = spec.clickThrough ?? false
            panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
            panel.isReleasedWhenClosed = false

            let view = GenericSurfaceView(frame: CGRect(origin: .zero, size: size), scale: max(screen.backingScaleFactor, 1))
            view.setDisplay(NotchMetrics.displayID(for: screen))
            view.tree.onEvent = { [weak self] handler, value in
                guard let self else { return }
                self.onEvent?(self.id, handler, value)
            }
            panel.contentView = view
            panel.setFrame(frame(for: screen, size: size), display: true)
            panel.orderFrontRegardless()
            view.update(node: root, background: spec.background, radius: CGFloat(spec.radius ?? 12))
            slots.append(WindowSlot(panel: panel, view: view))
        }
    }

    private func syncScreens() {
        let screens = targetScreens()
        if screens.count != slots.count {
            rebuildSlots()
            return
        }
        let size = surfaceSize()
        for (slot, screen) in zip(slots, screens) {
            slot.panel.level = windowLevel()
            slot.panel.ignoresMouseEvents = spec.clickThrough ?? false
            slot.panel.setFrame(frame(for: screen, size: size), display: true)
            slot.view.frame = CGRect(origin: .zero, size: size)
            slot.view.tree.scale = max(screen.backingScaleFactor, 1)
            slot.view.setDisplay(NotchMetrics.displayID(for: screen))
            slot.view.update(node: root, background: spec.background, radius: CGFloat(spec.radius ?? 12))
        }
    }

    private func surfaceSize() -> CGSize {
        CGSize(width: max(1, CGFloat(spec.width ?? 320)), height: max(1, CGFloat(spec.height ?? 120)))
    }

    private func targetScreens() -> [NSScreen] {
        let screens = NSScreen.screens
        guard !screens.isEmpty else { return [] }
        switch spec.screen ?? "main" {
        case "all":
            return screens
        case "builtin":
            let builtin = screens.first { CGDisplayIsBuiltin(NotchMetrics.displayID(for: $0)) != 0 }
            return [builtin ?? NSScreen.main ?? screens[0]]
        default:
            return [NSScreen.main ?? screens[0]]
        }
    }

    private func frame(for screen: NSScreen, size: CGSize) -> CGRect {
        let frame = screen.visibleFrame
        let mx = CGFloat(spec.marginX ?? 16)
        let my = CGFloat(spec.marginY ?? 16)
        let x: CGFloat
        let y: CGFloat
        switch spec.anchor ?? "top-right" {
        case "top": x = frame.midX - size.width / 2; y = frame.maxY - my - size.height
        case "bottom": x = frame.midX - size.width / 2; y = frame.minY + my
        case "left": x = frame.minX + mx; y = frame.midY - size.height / 2
        case "right": x = frame.maxX - mx - size.width; y = frame.midY - size.height / 2
        case "top-left": x = frame.minX + mx; y = frame.maxY - my - size.height
        case "bottom-left": x = frame.minX + mx; y = frame.minY + my
        case "bottom-right": x = frame.maxX - mx - size.width; y = frame.minY + my
        case "center": x = frame.midX - size.width / 2; y = frame.midY - size.height / 2
        case "notch":
            let metrics = NotchMetrics.current()
            x = metrics.notchCenterX - size.width / 2
            y = screen.frame.maxY - size.height
        default:
            x = frame.maxX - mx - size.width; y = frame.maxY - my - size.height
        }
        return CGRect(x: round(x), y: round(y), width: size.width, height: size.height)
    }

    private func windowLevel() -> NSWindow.Level {
        switch spec.level ?? "floating" {
        case "status": return .statusBar
        case "menu": return .popUpMenu
        case "overlay": return NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.overlayWindow)))
        default: return .floating
        }
    }
}

private final class SurfacePanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect {
        frameRect
    }
}

private final class GenericSurfaceView: NSView {
    override var isFlipped: Bool { true }
    let tree: NodeLayerTree
    private let clock = DisplayClock()
    private let surfaceLayer = CALayer()
    private var tracking: NSTrackingArea?

    init(frame frameRect: NSRect, scale: CGFloat) {
        self.tree = NodeLayerTree(scale: scale)
        super.init(frame: frameRect)
        wantsLayer = true
        layer = surfaceLayer
        surfaceLayer.isGeometryFlipped = true
        surfaceLayer.cornerCurve = .continuous
        surfaceLayer.addSublayer(tree.rootLayer)
        tree.onNeedAnimation = { [weak self] in self?.startClock() }
        clock.onTick = { [weak self] dt in
            guard let self else { return }
            if !self.tree.step(dt: dt) { self.clock.stop() }
        }
    }

    required init?(coder: NSCoder) { fatalError() }

    func setDisplay(_ id: CGDirectDisplayID) {
        clock.setDisplay(id)
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let tracking { removeTrackingArea(tracking) }
        let area = NSTrackingArea(
            rect: bounds,
            options: [.mouseMoved, .mouseEnteredAndExited, .activeAlways, .inVisibleRect],
            owner: self,
            userInfo: nil
        )
        addTrackingArea(area)
        tracking = area
    }

    func update(node: UINode?, background: String?, radius: CGFloat) {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        surfaceLayer.backgroundColor = background.map { IslandPalette.parseColor($0).cgColor } ?? NSColor.clear.cgColor
        surfaceLayer.cornerRadius = radius
        surfaceLayer.masksToBounds = radius > 0
        CATransaction.commit()
        tree.update(node: node, in: CGRect(origin: .zero, size: bounds.size), animated: true)
        startClock()
    }

    func startClock() { clock.start() }
    func stopClock() { clock.stop() }
    override func mouseMoved(with event: NSEvent) { tree.handleHover(at: convert(event.locationInWindow, from: nil)) }
    override func mouseEntered(with event: NSEvent) { tree.handleHover(at: convert(event.locationInWindow, from: nil)) }
    override func mouseExited(with event: NSEvent) { tree.handleHover(at: nil) }
    override func mouseDown(with event: NSEvent) { if !tree.handleMouseDown(at: convert(event.locationInWindow, from: nil)) { super.mouseDown(with: event) } }
    override func mouseDragged(with event: NSEvent) { tree.handleMouseDragged(at: convert(event.locationInWindow, from: nil)) }
    override func mouseUp(with event: NSEvent) { _ = tree.handleMouseUp(at: convert(event.locationInWindow, from: nil)) }
}

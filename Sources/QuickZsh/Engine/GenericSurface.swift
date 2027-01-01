import AppKit
import QuartzCore

final class GenericSurfaceController {
    let id: String
    var onEvent: ((_ surfaceId: String, _ handlerId: String, _ value: Double?, _ text: String?, _ eventSeq: UInt64?) -> Void)?
    var neighborFrames: (() -> [CGRect])?
    var onDragChange: ((_ isDragging: Bool) -> Void)?

    private struct WidgetDrag {
        let slotIndex: Int
        let screen: NSScreen
        let grabPoint: CGPoint
        let startOrigin: CGPoint
        var pointerOrigin: CGPoint
        var snapX = SpringValue(0, config: SpringConfig.crisp.pixel)
        var snapY = SpringValue(0, config: SpringConfig.crisp.pixel)
        var isReleased = false
    }

    private struct WindowSlot {
        let panel: SurfacePanel
        let view: GenericSurfaceView
        var displayID: CGDirectDisplayID
    }

    private var spec: GenericSurfaceSpec
    private var root: UINode?
    private var acknowledgedSeq: UInt64
    private let focusCoordinator: TextInputFocusCoordinator
    private var slots: [WindowSlot] = []
    private var started = false
    private var screenObserver: NSObjectProtocol?
    private var spaceObserver: NSObjectProtocol?
    private var moveObservers: [NSObjectProtocol] = []
    private var keyObservers: [NSObjectProtocol] = []
    private var programmaticMove = false
    private var isRaised = false
    private var editMode = false
    private var wmFullscreen = false
    private var clickOutsideMonitors: [Any] = []
    private var pressedOutside = false
    private var snapGuides: SnapGuides?
    private var drag: WidgetDrag?
    private let dragClock = DisplayClock()

    var isMovable: Bool {
        spec.fullscreen != true && spec.rememberPosition != false && spec.anchor != "notch" && spec.width != .percent(1)
    }

    var visibleFrames: [CGRect] {
        slots.map(\.view.visibleFrameOnScreen)
    }

    var panels: [SurfacePanel] {
        slots.map(\.panel)
    }

    func previewLayer(on screen: NSScreen) -> ThemePreviewCapture.SurfaceLayer? {
        let screenID = NotchMetrics.displayID(for: screen)
        let match = slots.first { $0.displayID == screenID } ?? slots.first
        guard let slot = match,
              slot.panel.alphaValue > 0.01,
              slot.panel.isVisible,
              let layer = slot.view.layer else {
            return nil
        }
        return ThemePreviewCapture.SurfaceLayer(frame: slot.panel.frame, layer: layer)
    }

    init(
        id: String,
        spec: GenericSurfaceSpec,
        root: UINode?,
        acknowledgedSeq: UInt64 = TextInputEventSequence.current,
        focusCoordinator: TextInputFocusCoordinator = .shared
    ) {
        self.id = id
        self.spec = spec
        self.root = root
        self.acknowledgedSeq = acknowledgedSeq
        self.focusCoordinator = focusCoordinator
        dragClock.onTick = { [weak self] dt in self?.stepDrag(dt: dt) }
    }

    func start() {
        guard !started else { return }
        started = true
        rebuildSlots()
        screenObserver = NotificationCenter.default.addObserver(
            forName: NSApplication.didChangeScreenParametersNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.syncScreens()
        }
        spaceObserver = NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.activeSpaceDidChangeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.syncVisibility()
        }
        syncClickOutsideMonitors()
    }

    func update(spec: GenericSurfaceSpec, root: UINode?, acknowledgedSeq: UInt64 = TextInputEventSequence.current) {
        let needsRebuild = self.spec.screen != spec.screen
            || self.spec.fullscreen != spec.fullscreen
        let specChanged = self.spec != spec
        self.spec = spec
        self.root = root
        self.acknowledgedSeq = acknowledgedSeq
        guard started else { return }
        syncClickOutsideMonitors()
        if needsRebuild {
            rebuildSlots()
        } else if specChanged {
            syncScreens()
        } else {
            updateRoot(root)
        }
    }

    func updatePatched(ops: [NodePatch], nextRoot: UINode, acknowledgedSeq: UInt64 = TextInputEventSequence.current) {
        self.root = nextRoot
        self.acknowledgedSeq = acknowledgedSeq
        guard !slots.isEmpty else { return }
        var allHandledDirect = true
        for slot in slots {
            if !slot.view.applyPatchDirect(ops: ops, newRoot: nextRoot, acknowledgedSeq: acknowledgedSeq) {
                allHandledDirect = false
                break
            }
        }
        if !allHandledDirect {
            updateRoot(nextRoot)
        }
    }

    func syncEventAck(_ acknowledgedSeq: UInt64) {
        self.acknowledgedSeq = acknowledgedSeq
        for slot in slots {
            slot.view.syncEventAck(acknowledgedSeq)
        }
    }

    func updateRoot(_ nextRoot: UINode?) {
        self.root = nextRoot
        guard !slots.isEmpty else { return }
        let autoSized = spec.fullscreen != true && (spec.width == nil || spec.height == nil)
        if autoSized {
            for slot in slots {
                guard let screen = screen(for: slot) else {
                    slot.view.update(node: nextRoot, spec: spec, acknowledgedSeq: acknowledgedSeq)
                    continue
                }
                let nextSize = surfaceSize(for: screen)
                if slot.panel.frame.size != nextSize {
                    let nextFrame: CGRect
                    if shouldRememberPosition(for: slot.displayID) {
                        let old = slot.panel.frame
                        nextFrame = clampedFrame(
                            topLeft: CGPoint(x: old.minX, y: old.maxY),
                            size: nextSize,
                            in: screen.frame
                        )
                    } else {
                        nextFrame = frame(for: screen, size: nextSize)
                    }
                    setPanelFrame(slot.panel, nextFrame)
                    slot.view.frame = CGRect(origin: .zero, size: nextSize)
                }
                slot.view.update(node: nextRoot, spec: spec, acknowledgedSeq: acknowledgedSeq)
            }
        } else {
            for slot in slots {
                slot.view.update(node: nextRoot, spec: spec, acknowledgedSeq: acknowledgedSeq)
            }
        }
    }

    func statusSummary() -> String {
        let visibleCount = slots.filter { $0.panel.alphaValue > 0 }.count
        let size: CGSize
        if let existing = slots.first?.panel.frame.size {
            size = existing
        } else if let screen = targetScreens().first {
            size = surfaceSize(for: screen)
        } else {
            let width: CGFloat
            if case .points(let w) = spec.width {
                width = max(1, CGFloat(w))
            } else {
                width = 320
            }
            size = CGSize(width: width, height: spec.height.map { max(1, CGFloat($0)) } ?? 120)
        }
        let pos = spec.fullscreen == true ? "fullscreen" : (spec.x != nil || spec.y != nil) ? "custom" : (spec.anchor ?? "top-right")
        return "surface=\(id) anchor=\(pos) size=\(Int(size.width))x\(Int(size.height)) windows=\(visibleCount)/\(slots.count)"
    }

    func resetPosition() {
        SurfacePositionStore.removePrefix(id: id)
        syncScreens()
    }

    func setRaised(_ raised: Bool) {
        isRaised = raised
        syncElevation()
    }

    func setEditMode(_ enabled: Bool) {
        editMode = enabled
        for slot in slots {
            applyInteractionState(to: slot)
        }
    }

    func cancelDrag() {
        guard var drag else { return }
        drag.snapX.set(drag.startOrigin.x - drag.pointerOrigin.x)
        drag.snapY.set(drag.startOrigin.y - drag.pointerOrigin.y)
        self.drag = drag
        releaseDrag()
    }

    func setWindowManagerFullscreen(_ fullscreen: Bool) {
        guard wmFullscreen != fullscreen else { return }
        wmFullscreen = fullscreen
        syncVisibility()
    }

    func shutdown(animated: Bool = false) {
        started = false
        settleDrag()
        onEvent = nil
        if let screenObserver { NotificationCenter.default.removeObserver(screenObserver) }
        screenObserver = nil
        if let spaceObserver { NSWorkspace.shared.notificationCenter.removeObserver(spaceObserver) }
        spaceObserver = nil
        removeClickOutsideMonitors()
        if animated, let exitPatch = spec.exit?.resolved, !slots.isEmpty {
            let capturedSlots = slots
            slots.removeAll()
            for obs in moveObservers { NotificationCenter.default.removeObserver(obs) }
            moveObservers.removeAll()
            for obs in keyObservers { NotificationCenter.default.removeObserver(obs) }
            keyObservers.removeAll()
            let config = SpringConfig.resolve(spec.spring) ?? .close
            for slot in capturedSlots {
                slot.panel.ignoresMouseEvents = true
                slot.view.playExit(patch: exitPatch, config: config) { [panel = slot.panel] in
                    panel.orderOut(nil)
                    panel.close()
                }
            }
            return
        }
        teardownSlots()
    }

    private var hasVisibleSlot: Bool {
        slots.contains { $0.panel.alphaValue > 0 }
    }

    private func screen(for slot: WindowSlot) -> NSScreen? {
        NSScreen.screens.first { NotchMetrics.displayID(for: $0) == slot.displayID }
            ?? slot.panel.screen
            ?? NSScreen.screens.first
    }

    private func syncClickOutsideMonitors() {
        guard spec.onClickOutside != nil else {
            removeClickOutsideMonitors()
            return
        }
        guard clickOutsideMonitors.isEmpty else { return }
        let clicks: NSEvent.EventTypeMask = [.leftMouseDown, .rightMouseDown, .otherMouseDown]
        if let global = NSEvent.addGlobalMonitorForEvents(matching: clicks, handler: { [weak self] _ in
            self?.handleGlobalClickOutside()
        }) {
            clickOutsideMonitors.append(global)
        }
        if let local = NSEvent.addLocalMonitorForEvents(matching: clicks.union(.leftMouseUp), handler: { [weak self] event in
            guard let self else { return event }
            if self.slots.contains(where: { $0.panel === event.window }) {
                if event.type == .leftMouseDown { self.pressedOutside = false }
                return event
            }
            guard self.hasVisibleSlot else {
                self.pressedOutside = false
                return event
            }
            switch event.type {
            case .leftMouseDown:
                self.pressedOutside = true
            case .leftMouseUp:
                let shouldFire = self.pressedOutside
                self.pressedOutside = false
                if shouldFire {
                    DispatchQueue.main.async { [weak self] in self?.fireClickOutside() }
                }
            default:
                self.pressedOutside = false
                self.fireClickOutside()
            }
            return event
        }) {
            clickOutsideMonitors.append(local)
        }
    }

    private func removeClickOutsideMonitors() {
        pressedOutside = false
        for monitor in clickOutsideMonitors {
            NSEvent.removeMonitor(monitor)
        }
        clickOutsideMonitors.removeAll()
    }

    func handleGlobalClickOutside() {
        guard hasVisibleSlot else { return }
        pressedOutside = false
        focusCoordinator.resignAny(restoration: .discard)
        fireClickOutside()
    }

    private func fireClickOutside() {
        guard hasVisibleSlot, let handler = spec.onClickOutside else { return }
        onEvent?(id, handler, nil, nil, nil)
    }

    private func startDrag(slotIndex: Int, grabPoint: CGPoint) {
        settleDrag()
        guard slotIndex < slots.count else { return }
        let slot = slots[slotIndex]
        guard let screen = screen(for: slot) else { return }
        let origin = slot.panel.frame.origin
        drag = WidgetDrag(
            slotIndex: slotIndex,
            screen: screen,
            grabPoint: grabPoint,
            startOrigin: origin,
            pointerOrigin: origin
        )
        snapGuides = SnapGuides(screen: screen, radius: surfaceRadius)
        syncElevation()
        dragClock.setDisplay(slot.displayID)
        dragClock.start()
        onDragChange?(true)
    }

    private func followPointer() {
        guard var drag, !drag.isReleased else { return }
        guard NSEvent.pressedMouseButtons & 1 == 1 else {
            releaseDrag()
            return
        }
        let slot = slots[drag.slotIndex]
        let size = slot.panel.frame.size
        let pointer = NSEvent.mouseLocation
        drag.pointerOrigin = clampedFrame(
            topLeft: CGPoint(x: pointer.x - drag.grabPoint.x, y: pointer.y - drag.grabPoint.y + size.height),
            size: size,
            in: drag.screen.frame
        ).origin
        let visible = slot.view.visibleFrameOnScreen
        let inset = CGPoint(x: visible.minX - slot.panel.frame.minX, y: visible.minY - slot.panel.frame.minY)
        let home = frame(for: drag.screen, size: size)
        let dragged = CGRect(origin: drag.pointerOrigin, size: visible.size).offsetBy(dx: inset.x, dy: inset.y)
        let snap = Snap(
            dragged: dragged,
            home: CGRect(origin: home.origin, size: visible.size).offsetBy(dx: inset.x, dy: inset.y),
            screen: drag.screen.visibleFrame,
            margin: 16,
            neighbors: neighborFrames?() ?? [],
            isFree: NSEvent.modifierFlags.contains(.option)
        )
        drag.snapX.set(snap.frame.minX - dragged.minX)
        drag.snapY.set(snap.frame.minY - dragged.minY)
        self.drag = drag
        snapGuides?.show(snap)
    }

    private func stepDrag(dt: CGFloat) {
        followPointer()
        guard var drag else { return }
        let movedX = drag.snapX.step(dt: dt)
        let movedY = drag.snapY.step(dt: dt)
        self.drag = drag
        moveDraggedPanel(drag)
        if drag.isReleased && !movedX && !movedY { settleDrag() }
    }

    private func moveDraggedPanel(_ drag: WidgetDrag) {
        slots[drag.slotIndex].panel.setFrameOrigin(CGPoint(
            x: (drag.pointerOrigin.x + drag.snapX.value).rounded(),
            y: (drag.pointerOrigin.y + drag.snapY.value).rounded()
        ))
    }

    private func releaseDrag() {
        guard let drag, !drag.isReleased else { return }
        self.drag?.isReleased = true
        snapGuides = nil
        slots[drag.slotIndex].view.drop()
        syncElevation()
        onDragChange?(false)
    }

    private func settleDrag() {
        releaseDrag()
        guard var drag else { return }
        dragClock.stop()
        drag.snapX.snap(drag.snapX.target)
        drag.snapY.snap(drag.snapY.target)
        moveDraggedPanel(drag)
        self.drag = nil
        let slot = slots[drag.slotIndex]
        if slot.panel.frame.origin == frame(for: drag.screen, size: slot.panel.frame.size).origin {
            SurfacePositionStore.removePrefix(id: positionKey(for: slot.displayID))
        } else {
            savePosition(of: slot)
        }
    }

    private func savePosition(of slot: WindowSlot) {
        SurfacePositionStore.save(
            key: positionKey(for: slot.displayID),
            topLeft: CGPoint(x: slot.panel.frame.minX, y: slot.panel.frame.maxY),
            signature: anchorSignature
        )
    }

    private func teardownSlots() {
        settleDrag()
        for obs in moveObservers {
            NotificationCenter.default.removeObserver(obs)
        }
        moveObservers.removeAll()
        for obs in keyObservers {
            NotificationCenter.default.removeObserver(obs)
        }
        keyObservers.removeAll()
        for slot in slots {
            slot.view.teardown()
            slot.panel.orderOut(nil)
            slot.panel.close()
        }
        slots.removeAll()
    }

    private var surfaceRadius: CGFloat {
        CGFloat(spec.radius ?? (spec.fullscreen == true ? 0 : 12))
    }

    private func applyInteractionState(to slot: WindowSlot) {
        let visible = isVisible(on: slot.displayID)
        slot.panel.alphaValue = visible ? 1 : 0
        slot.panel.isMovableByWindowBackground = false
        slot.panel.level = windowLevel()
        if !visible {
            slot.view.isDraggable = false
            slot.view.isEditing = false
            slot.view.setSurfaceVisible(false)
            slot.view.tree.handleHover(at: nil)
            slot.view.configurePointerBehavior(clickThrough: .all, suppressMenuBar: false, displayID: slot.displayID)
            return
        }
        slot.view.isDraggable = spec.draggable == true && spec.fullscreen != true
        let isEditing = editMode && isMovable
        slot.view.isEditing = isEditing
        slot.view.setSurfaceVisible(true)
        slot.view.configurePointerBehavior(
            clickThrough: isEditing ? .empty : spec.clickThrough ?? (spec.fullscreen == true ? .all : .disabled),
            suppressMenuBar: spec.suppressMenuBar == true && !isEditing,
            displayID: slot.displayID
        )
    }

    private var isHeld: Bool {
        drag?.isReleased == false
    }

    private func syncElevation() {
        for slot in slots {
            slot.panel.level = windowLevel()
            slot.panel.hasShadow = isHeld || spec.shadow == true
        }
    }

    private func setPanelFrame(_ panel: NSPanel, _ frame: CGRect) {
        programmaticMove = true
        panel.setFrame(frame, display: true)
        programmaticMove = false
    }

    private func positionKey(for displayID: CGDirectDisplayID) -> String {
        Self.positionKey(id: id, screen: spec.screen, displayID: displayID)
    }

    static func positionKey(id: String, screen: ScreenTarget?, displayID: CGDirectDisplayID) -> String {
        switch screen {
        case .all, .display:
            return "\(id)@\(displayID)"
        default:
            return id
        }
    }

    private var anchorSignature: String {
        let xSig: String
        switch spec.x {
        case .points(let v): xSig = "p:\(v)"
        case .percent(let r): xSig = "pct:\(r)"
        case nil: xSig = ""
        }
        let ySig: String
        switch spec.y {
        case .points(let v): ySig = "p:\(v)"
        case .percent(let r): ySig = "pct:\(r)"
        case nil: ySig = ""
        }
        return "\(spec.anchor ?? "")|\(xSig)|\(ySig)|\(spec.marginX ?? 16)|\(spec.marginY ?? 16)"
    }

    private func shouldRememberPosition(for displayID: CGDirectDisplayID) -> Bool {
        guard spec.rememberPosition != false && spec.fullscreen != true else { return false }
        let key = positionKey(for: displayID)
        return spec.draggable == true || drag != nil || SurfacePositionStore.load(key: key, signature: anchorSignature) != nil
    }

    private func rebuildSlots() {
        teardownSlots()
        let screens = targetScreens()
        let mainDisplayID = NSScreen.main.map { NotchMetrics.displayID(for: $0) }
        let autoFocusIndex = screens.firstIndex { NotchMetrics.displayID(for: $0) == mainDisplayID } ?? 0

        for (index, screen) in screens.enumerated() {
            let displayID = NotchMetrics.displayID(for: screen)
            let size = surfaceSize(for: screen)
            let panel = SurfacePanel(
                contentRect: CGRect(origin: .zero, size: size),
                styleMask: [.borderless, .nonactivatingPanel],
                backing: .buffered,
                defer: false
            )
            panel.isOpaque = false
            panel.backgroundColor = .clear
            panel.hasShadow = spec.shadow ?? false
            panel.hidesOnDeactivate = false
            panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
            panel.acceptsMouseMovedEvents = true
            panel.isReleasedWhenClosed = false

            let view = GenericSurfaceView(
                frame: CGRect(origin: .zero, size: size),
                scale: max(screen.backingScaleFactor, 1),
                focusCoordinator: focusCoordinator
            )
            view.allowsAutoFocus = index == autoFocusIndex
            view.setDisplay(displayID)
            view.onEvent = { [weak self] handler, value, text, eventSeq in
                guard let self else { return }
                self.onEvent?(self.id, handler, value, text, eventSeq)
            }
            view.onLift = { [weak self] grabPoint in self?.startDrag(slotIndex: index, grabPoint: grabPoint) }
            panel.contentView = view
            setPanelFrame(panel, resolvedInitialFrame(for: screen, displayID: displayID, size: size))
            let visible = isVisible(on: displayID)
            panel.alphaValue = visible ? 1 : 0
            panel.ignoresMouseEvents = !visible
            view.setSurfaceVisible(visible)
            view.update(node: root, spec: spec, acknowledgedSeq: acknowledgedSeq)
            if let enterPatch = spec.enter?.resolved {
                view.playEnter(patch: enterPatch, config: SpringConfig.resolve(spec.spring) ?? .open)
            }
            panel.orderFrontRegardless()

            let slot = WindowSlot(panel: panel, view: view, displayID: displayID)
            applyInteractionState(to: slot)
            view.syncTextInputs(acknowledgedSeq: acknowledgedSeq)
            slots.append(slot)

            let coordinator = focusCoordinator
            let keyObserver = NotificationCenter.default.addObserver(
                forName: NSWindow.didResignKeyNotification,
                object: panel,
                queue: .main
            ) { [weak panel] _ in
                guard let panel else { return }
                coordinator.panelDidResignKey(panel)
            }
            keyObservers.append(keyObserver)

            if spec.fullscreen != true {
                let observer = NotificationCenter.default.addObserver(
                    forName: NSWindow.didMoveNotification,
                    object: panel,
                    queue: .main
                ) { [weak self] _ in
                    guard let self, !self.programmaticMove, self.drag == nil, index < self.slots.count else { return }
                    let slot = self.slots[index]
                    guard self.shouldRememberPosition(for: slot.displayID) else { return }
                    self.savePosition(of: slot)
                }
                moveObservers.append(observer)
            }
        }
    }

    private func syncScreens() {
        let screens = targetScreens()
        if screens.count != slots.count {
            rebuildSlots()
            return
        }
        for i in slots.indices {
            let screen = screens[i]
            let displayID = NotchMetrics.displayID(for: screen)
            slots[i].displayID = displayID
            let slot = slots[i]
            let size = surfaceSize(for: screen)
            slot.panel.hasShadow = isHeld || spec.shadow == true
            setPanelFrame(slot.panel, resolvedInitialFrame(for: screen, displayID: displayID, size: size))
            slot.view.frame = CGRect(origin: .zero, size: size)
            slot.view.tree.scale = max(screen.backingScaleFactor, 1)
            slot.view.setDisplay(displayID)
            slot.view.update(node: root, spec: spec, acknowledgedSeq: acknowledgedSeq)
            applyInteractionState(to: slot)
        }
    }

    private func syncVisibility() {
        for slot in slots {
            guard (slot.panel.alphaValue > 0) != isVisible(on: slot.displayID) else { continue }
            applyInteractionState(to: slot)
        }
    }

    private func isVisible(on displayID: CGDirectDisplayID) -> Bool {
        let showInFullscreen = spec.showInFullscreen ?? (spec.level == "above-menu" || spec.level == "overlay")
        return showInFullscreen || (!wmFullscreen && !FullscreenSpace.isShowing(on: displayID))
    }

    private func surfaceSize(for screen: NSScreen) -> CGSize {
        if spec.fullscreen == true {
            return screen.frame.size
        }
        let fixedWidth = spec.width?.resolve(span: screen.frame.width)
        if let w = fixedWidth, let h = spec.height {
            return CGSize(width: max(1, w), height: max(1, CGFloat(h)))
        }
        let measured: CGSize
        if let root {
            measured = FlexLayout.measureSize(node: root, scale: max(screen.backingScaleFactor, 1))
        } else {
            measured = CGSize(width: 320, height: 120)
        }
        let w = fixedWidth ?? (measured.width > 0 ? ceil(measured.width) : 320)
        let h = spec.height.map { CGFloat($0) } ?? (measured.height > 0 ? ceil(measured.height) : 120)
        return CGSize(width: max(1, w), height: max(1, h))
    }

    private func targetScreens() -> [NSScreen] {
        Self.resolveTargetScreens(
            spec.screen ?? .main,
            available: NSScreen.screens,
            main: NSScreen.main,
            displayID: { NotchMetrics.displayID(for: $0) },
            isBuiltin: { CGDisplayIsBuiltin(NotchMetrics.displayID(for: $0)) != 0 }
        )
    }

    static func resolveTargetScreens<Screen>(
        _ target: ScreenTarget,
        available: [Screen],
        main: Screen?,
        displayID: (Screen) -> CGDirectDisplayID,
        isBuiltin: (Screen) -> Bool
    ) -> [Screen] {
        guard !available.isEmpty else { return [] }
        switch target {
        case .all:
            return available
        case .primary:
            return [available[0]]
        case .builtin:
            let builtin = available.first(where: isBuiltin)
            return [builtin ?? main ?? available[0]]
        case .display(let id):
            guard let match = available.first(where: { displayID($0) == id }) else { return [] }
            return [match]
        case .main:
            return [main ?? available[0]]
        }
    }

    private func clampedFrame(topLeft: CGPoint, size: CGSize, in bounds: CGRect) -> CGRect {
        let clampedX = max(bounds.minX, min(bounds.maxX - size.width, topLeft.x))
        let clampedTop = max(bounds.minY + size.height, min(bounds.maxY, topLeft.y))
        return CGRect(x: round(clampedX), y: round(clampedTop - size.height), width: size.width, height: size.height)
    }

    private func resolvedInitialFrame(for screen: NSScreen, displayID: CGDirectDisplayID, size: CGSize) -> CGRect {
        let key = positionKey(for: displayID)
        if spec.rememberPosition != false && spec.fullscreen != true,
           let saved = SurfacePositionStore.load(key: key, signature: anchorSignature) {
            return clampedFrame(topLeft: saved, size: size, in: screen.frame)
        }
        return frame(for: screen, size: size)
    }

    private func frame(for screen: NSScreen, size: CGSize) -> CGRect {
        if spec.fullscreen == true {
            return screen.frame
        }

        let full = screen.frame
        var visible = screen.visibleFrame
        if spec.replacesDock == true {
            visible = CGRect(x: full.minX, y: full.minY, width: full.width, height: visible.maxY - full.minY)
        }
        let mx = CGFloat(spec.marginX ?? 16)
        let my = CGFloat(spec.marginY ?? 16)
        let anchor = spec.anchor ?? (spec.x != nil || spec.y != nil ? "top-left" : "top-right")

        var x: CGFloat
        var y: CGFloat
        switch anchor {
        case "top": x = visible.midX - size.width / 2; y = visible.maxY - my - size.height
        case "bottom": x = visible.midX - size.width / 2; y = visible.minY + my
        case "left": x = visible.minX + mx; y = visible.midY - size.height / 2
        case "right": x = visible.maxX - mx - size.width; y = visible.midY - size.height / 2
        case "top-left": x = visible.minX + mx; y = visible.maxY - my - size.height
        case "bottom-left": x = visible.minX + mx; y = visible.minY + my
        case "bottom-right": x = visible.maxX - mx - size.width; y = visible.minY + my
        case "center": x = visible.midX - size.width / 2; y = visible.midY - size.height / 2
        case "notch":
            let metrics = NotchMetrics.metrics(for: screen)
            x = metrics.notchCenterX - size.width / 2
            y = full.maxY - size.height
        default:
            x = visible.maxX - mx - size.width; y = visible.maxY - my - size.height
        }

        if let explicitX = spec.x {
            let resolved = full.minX + explicitX.resolve(span: full.width)
            x = anchor == "center" ? resolved - size.width / 2 : resolved
        }
        if let explicitY = spec.y {
            let topOffset = explicitY.resolve(span: full.height)
            let resolvedTop = full.maxY - topOffset
            y = anchor == "center" ? resolvedTop - size.height / 2 : resolvedTop - size.height
        }
        return CGRect(x: round(x), y: round(y), width: size.width, height: size.height)
    }

    private func windowLevel() -> NSWindow.Level {
        if isHeld { return DragLevel.dragged }
        guard isRaised && isMovable else { return specLevel }
        return NSWindow.Level(max(specLevel.rawValue, DragLevel.otherWidgets.rawValue))
    }

    private var specLevel: NSWindow.Level {
        switch spec.level ?? "floating" {
        case "desktop": return NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.backstopMenu)))
        case "normal": return .normal
        case "popover": return .modalPanel
        case "status": return .statusBar
        case "above-menu": return NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.mainMenuWindow)) + 3)
        case "menu": return .popUpMenu
        case "overlay": return NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.overlayWindow)))
        default: return .floating
        }
    }
}

enum DragLevel {
    static let guides = NSWindow.Level(NSWindow.Level.statusBar.rawValue + 1)
    static let otherWidgets = NSWindow.Level(NSWindow.Level.statusBar.rawValue + 2)
    static let dragged = NSWindow.Level(NSWindow.Level.statusBar.rawValue + 3)
}

private final class FlippedContentView: NSView {
    override var isFlipped: Bool { true }
    override var mouseDownCanMoveWindow: Bool { false }
}

private final class GenericSurfaceView: NSView {
    override var isFlipped: Bool { true }
    override var mouseDownCanMoveWindow: Bool { false }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    let tree: NodeLayerTree
    var onEvent: ((_ handlerId: String, _ value: Double?, _ text: String?, _ eventSeq: UInt64?) -> Void)?
    var allowsAutoFocus = true
    var isDraggable = false
    var isEditing = false {
        didSet {
            guard isEditing != oldValue else { return }
            tree.isEditing = isEditing
            tree.handleHover(at: nil)
            syncTextInputInteraction()
            if isEditing, let panel = window as? SurfacePanel {
                focusCoordinator.resignIfOwned(by: panel, restoration: .restoreNow)
            }
        }
    }
    var onLift: ((_ grabPoint: CGPoint) -> Void)?
    private let focusCoordinator: TextInputFocusCoordinator
    private var surfaceVisible = true
    private var textInputs: [String: TextInputContainerView] = [:]
    private var autoFocusedKeys: Set<String> = []
    private var isLifted = false
    private let clock = DisplayClock()
    private let surfaceLayer = CALayer()
    private let chromeView = FlippedContentView()
    private let chromeLayer = CALayer()
    private let contentView = FlippedContentView()
    private let contentLayer = CALayer()
    private var blurView: NSVisualEffectView?
    private var tracking: NSTrackingArea?
    private var clickThroughMode: ClickThroughMode = .disabled
    private var suppressMenuBar = false
    private var menuBarGuard: MenuBarGuard?
    private var globalMonitor: Any?
    private var localMonitor: Any?
    private var hoverSafetyTimer: Timer?
    private var cgDisplayBounds: CGRect = .zero
    private var screenOriginX: CGFloat = 0
    private var primaryScreenHeight: CGFloat = 956
    private var surfaceOpacitySpring: SpringValue?
    private var surfaceScaleSpring: SpringValue?
    private var surfaceOffsetXSpring: SpringValue?
    private var surfaceOffsetYSpring: SpringValue?
    private var exitCompletion: (() -> Void)?
    private var lastAppliedBackground: String?
    private var lastAppliedBorderColor: String?
    private var lastAppliedBorderWidth: Double = -1
    private var lastAppliedRadius: CGFloat = -1
    private var lastAppliedBlur: String?
    private var lastAppliedAppearance: String?
    private var lastAppliedBounds: CGRect = .zero
    private var surfaceStyleApplied = false

    init(frame frameRect: NSRect, scale: CGFloat, focusCoordinator: TextInputFocusCoordinator = .shared) {
        self.tree = NodeLayerTree(scale: scale)
        self.focusCoordinator = focusCoordinator
        super.init(frame: frameRect)
        surfaceLayer.isGeometryFlipped = true
        layer = surfaceLayer
        wantsLayer = true

        chromeView.frame = CGRect(origin: .zero, size: frameRect.size)
        chromeView.autoresizingMask = [.width, .height]
        chromeLayer.isGeometryFlipped = true
        chromeLayer.cornerCurve = .continuous
        chromeView.layer = chromeLayer
        chromeView.wantsLayer = true
        addSubview(chromeView)

        contentView.frame = chromeView.bounds
        contentView.autoresizingMask = [.width, .height]
        contentLayer.isGeometryFlipped = true
        contentView.layer = contentLayer
        contentView.wantsLayer = true
        contentLayer.addSublayer(tree.rootLayer)

        chromeView.addSubview(contentView)

        tree.onEvent = { [weak self] handler, value in
            self?.onEvent?(handler, value, nil, nil)
        }
        tree.onNeedAnimation = { [weak self] in self?.startClock() }
        clock.onTick = { [weak self] dt in
            guard let self else { return }
            let surfaceActive = self.stepSurfaceTransition(dt: dt)
            if self.exitCompletion != nil {
                if !surfaceActive {
                    self.clock.stop()
                    let done = self.exitCompletion
                    self.exitCompletion = nil
                    self.teardown()
                    done?()
                }
                return
            }
            let treeActive = self.tree.step(dt: dt)
            if !self.textInputs.isEmpty {
                self.syncTextInputFrames()
            }
            if !treeActive && !surfaceActive {
                self.clock.stop()
            }
        }
    }

    func playEnter(patch: VisualPatch, config: SpringConfig) {
        var motionWithoutOvershoot = config
        motionWithoutOvershoot.damping = max(config.damping, 2 * sqrt(config.stiffness))
        let start = surfaceTransform(
            scale: CGFloat(patch.scale ?? 1),
            offsetX: CGFloat(patch.offsetX ?? 0),
            offsetY: CGFloat(patch.offsetY ?? 0)
        )
        let fade = config.makeAnimation(keyPath: "opacity", from: patch.opacity ?? 1, to: 1)
        let motion = motionWithoutOvershoot.makeAnimation(
            keyPath: "sublayerTransform",
            from: NSValue(caTransform3D: start),
            to: NSValue(caTransform3D: CATransform3DIdentity)
        )
        surfaceLayer.add(fade, forKey: "enterOpacity")
        surfaceLayer.add(motion, forKey: "enterTransform")
        startClock()
    }

    func playExit(patch: VisualPatch, config: SpringConfig, completion: @escaping () -> Void) {
        removePointerMonitors()
        menuBarGuard?.restore()
        menuBarGuard = nil
        teardownTextInputs()
        onEvent = nil
        tree.onEvent = nil
        tree.handleHover(at: nil)
        exitCompletion = completion
        let shown = surfaceLayer.presentation() ?? surfaceLayer
        let transform = shown.sublayerTransform
        let scale = transform.m11
        surfaceLayer.opacity = shown.opacity
        surfaceLayer.removeAnimation(forKey: "enterOpacity")
        surfaceLayer.removeAnimation(forKey: "enterTransform")
        surfaceOpacitySpring = SpringValue(window?.alphaValue ?? 1, config: config)
        surfaceScaleSpring = SpringValue(scale, config: config)
        surfaceOffsetXSpring = SpringValue(transform.m41 - bounds.midX * (1 - scale), config: config)
        surfaceOffsetYSpring = SpringValue(transform.m42 - bounds.midY * (1 - scale), config: config)
        surfaceOpacitySpring?.set(CGFloat(patch.opacity ?? 0), config: config)
        surfaceScaleSpring?.set(CGFloat(patch.scale ?? 1), config: config)
        surfaceOffsetXSpring?.set(CGFloat(patch.offsetX ?? 0), config: config)
        surfaceOffsetYSpring?.set(CGFloat(patch.offsetY ?? 0), config: config)
        startClock()
    }

    private func stepSurfaceTransition(dt: CGFloat) -> Bool {
        if surfaceLayer.animation(forKey: "enterTransform") != nil {
            window?.invalidateShadow()
            return true
        }
        guard surfaceOpacitySpring != nil || surfaceScaleSpring != nil || surfaceOffsetXSpring != nil || surfaceOffsetYSpring != nil else {
            return false
        }
        var active = false
        if var s = surfaceOpacitySpring {
            if s.step(dt: dt) { active = true }
            surfaceOpacitySpring = s
        }
        if var s = surfaceScaleSpring {
            if s.step(dt: dt) { active = true }
            surfaceScaleSpring = s
        }
        if var s = surfaceOffsetXSpring {
            if s.step(dt: dt) { active = true }
            surfaceOffsetXSpring = s
        }
        if var s = surfaceOffsetYSpring {
            if s.step(dt: dt) { active = true }
            surfaceOffsetYSpring = s
        }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        window?.alphaValue = max(0, min(1, surfaceOpacitySpring?.value ?? 1))
        surfaceLayer.sublayerTransform = surfaceTransform(
            scale: surfaceScaleSpring?.value ?? 1,
            offsetX: surfaceOffsetXSpring?.value ?? 0,
            offsetY: surfaceOffsetYSpring?.value ?? 0
        )
        CATransaction.commit()
        window?.invalidateShadow()
        return active
    }

    private func surfaceTransform(scale: CGFloat, offsetX: CGFloat, offsetY: CGFloat) -> CATransform3D {
        var transform = CATransform3DMakeTranslation(bounds.midX + offsetX, bounds.midY + offsetY, 0)
        transform = CATransform3DScale(transform, scale, scale, 1)
        return CATransform3DTranslate(transform, -bounds.midX, -bounds.midY, 0)
    }

    required init?(coder: NSCoder) { fatalError() }

    func setDisplay(_ id: CGDirectDisplayID) {
        cgDisplayBounds = CGDisplayBounds(id)
        let matched = NSScreen.screens.first(where: { NotchMetrics.displayID(for: $0) == id }) ?? NSScreen.main ?? NSScreen.screens.first
        screenOriginX = matched?.frame.minX ?? cgDisplayBounds.minX
        primaryScreenHeight = NSScreen.screens.first?.frame.height ?? cgDisplayBounds.height
        clock.setDisplay(id)
    }

    func configurePointerBehavior(clickThrough: ClickThroughMode, suppressMenuBar: Bool, displayID: CGDirectDisplayID) {
        self.clickThroughMode = clickThrough
        self.suppressMenuBar = suppressMenuBar
        setDisplay(displayID)

        if suppressMenuBar {
            if menuBarGuard == nil { menuBarGuard = MenuBarGuard() }
        } else {
            menuBarGuard?.restore()
            menuBarGuard = nil
        }

        let needsMonitor = clickThrough == .empty || suppressMenuBar
        if needsMonitor {
            installPointerMonitors()
        } else {
            removePointerMonitors()
        }

        if let panel = window {
            switch clickThrough {
            case .all:
                panel.ignoresMouseEvents = true
            case .disabled:
                panel.ignoresMouseEvents = false
            case .empty:
                handleGlobalPointer()
            }
        }
    }

    private func installPointerMonitors() {
        if globalMonitor == nil {
            globalMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.mouseMoved, .leftMouseDragged, .leftMouseUp]) { [weak self] _ in
                self?.handleGlobalPointer()
            }
        }
        if localMonitor == nil {
            localMonitor = NSEvent.addLocalMonitorForEvents(matching: [.mouseMoved, .leftMouseDragged, .leftMouseUp]) { [weak self] event in
                self?.handleGlobalPointer()
                return event
            }
        }
    }

    private func removePointerMonitors() {
        hoverSafetyTimer?.invalidate()
        hoverSafetyTimer = nil
        if let globalMonitor {
            NSEvent.removeMonitor(globalMonitor)
            self.globalMonitor = nil
        }
        if let localMonitor {
            NSEvent.removeMonitor(localMonitor)
            self.localMonitor = nil
        }
    }

    private func syncHoverSafetyTimer() {
        let shouldRun = clickThroughMode == .empty && (tree.hasHover || (menuBarGuard?.isArmed ?? false))
        if shouldRun {
            if hoverSafetyTimer == nil {
                hoverSafetyTimer = Timer.scheduledTimer(withTimeInterval: 0.12, repeats: true) { [weak self] _ in
                    self?.handleGlobalPointer()
                }
            }
        } else if hoverSafetyTimer != nil {
            hoverSafetyTimer?.invalidate()
            hoverSafetyTimer = nil
        }
    }

    private func handleGlobalPointer() {
        guard let panel = window else { return }
        if isLifted { return }
        let mouse = NSEvent.mouseLocation
        let frame = panel.frame
        let localPoint = CGPoint(x: mouse.x - frame.minX, y: frame.maxY - mouse.y)
        let needsMenuGuard = suppressMenuBar && menuBarGuard != nil && (localPoint.y < 130 || (menuBarGuard?.isArmed ?? false))
        var contentBounds = CGRect.null
        var evaluatedBounds = false

        if clickThroughMode == .empty {
            let outsidePanel = localPoint.x < -12 || localPoint.x > frame.width + 12 || localPoint.y < -12 || localPoint.y > frame.height + 12
            if outsidePanel && !tree.isDragging {
                if !panel.ignoresMouseEvents {
                    panel.ignoresMouseEvents = true
                }
                if tree.hasHover {
                    tree.handleHover(at: nil)
                }
                if !needsMenuGuard {
                    syncHoverSafetyTimer()
                    return
                }
            } else {
                let margin: CGFloat = tree.hasHover ? 8 : 4
                let result = tree.evaluatePointer(at: localPoint, margin: margin, computeBounds: needsMenuGuard)
                contentBounds = result.contentBounds
                evaluatedBounds = needsMenuGuard
                let capture = result.hit || tree.isDragging
                if panel.ignoresMouseEvents == capture {
                    panel.ignoresMouseEvents = !capture
                }
            }
        }

        if needsMenuGuard, let guardObj = menuBarGuard {
            let cgPt = CGPoint(x: mouse.x, y: primaryScreenHeight - mouse.y)
            let content = evaluatedBounds ? contentBounds : tree.visibleContentBounds()
            if !content.isNull {
                let offsetX = frame.minX - screenOriginX
                let left = cgDisplayBounds.origin.x + offsetX + content.minX
                let right = cgDisplayBounds.origin.x + offsetX + content.maxX
                guardObj.update(pointerTopLeft: cgPt, displayBounds: cgDisplayBounds, zoneLeft: left, zoneRight: right)
            } else if guardObj.isArmed {
                guardObj.restore()
            }
        }

        syncHoverSafetyTimer()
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

    func applyPatchDirect(ops: [NodePatch], newRoot: UINode, acknowledgedSeq: UInt64) -> Bool {
        let applied = tree.applyPatchDirect(ops: ops, newRoot: newRoot, in: CGRect(origin: .zero, size: bounds.size), animated: true)
        if applied && !textInputs.isEmpty {
            syncTextInputs(acknowledgedSeq: acknowledgedSeq)
        }
        return applied
    }

    func syncEventAck(_ acknowledgedSeq: UInt64) {
        for input in textInputs.values {
            input.syncAcknowledgedSeq(acknowledgedSeq)
        }
    }

    func setSurfaceVisible(_ visible: Bool) {
        guard surfaceVisible != visible else { return }
        surfaceVisible = visible
        syncTextInputInteraction()
        if !visible, let panel = window as? SurfacePanel {
            focusCoordinator.resignIfOwned(by: panel, restoration: .restoreNow)
        }
    }

    func update(node: UINode?, spec: GenericSurfaceSpec, acknowledgedSeq: UInt64) {
        let radius = CGFloat(spec.radius ?? (spec.fullscreen == true ? 0 : 12))
        let boundsChanged = lastAppliedBounds != bounds
        if boundsChanged {
            chromeView.frame = bounds
            contentView.frame = chromeView.bounds
        }

        let blurChanged = !surfaceStyleApplied
            || lastAppliedBlur != spec.blur
            || lastAppliedAppearance != spec.appearance
            || lastAppliedRadius != radius
            || boundsChanged
        if blurChanged {
            configureBlur(spec.blur, appearance: spec.appearance, radius: radius)
            lastAppliedBlur = spec.blur
            lastAppliedAppearance = spec.appearance
        }

        let styleChanged = !surfaceStyleApplied
            || lastAppliedBackground != spec.background
            || lastAppliedBorderColor != spec.borderColor
            || lastAppliedBorderWidth != (spec.borderWidth ?? 0)
            || lastAppliedRadius != radius
            || boundsChanged

        if styleChanged {
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            if !surfaceStyleApplied || lastAppliedBackground != spec.background {
                chromeLayer.backgroundColor = spec.background.map { IslandPalette.parseCGColor($0) } ?? IslandPalette.clearCG
                lastAppliedBackground = spec.background
            }
            if !surfaceStyleApplied || lastAppliedBorderColor != spec.borderColor {
                chromeLayer.borderColor = spec.borderColor.map { IslandPalette.parseCGColor($0) }
                lastAppliedBorderColor = spec.borderColor
            }
            let bw = spec.borderWidth ?? 0
            if !surfaceStyleApplied || lastAppliedBorderWidth != bw {
                chromeLayer.borderWidth = CGFloat(bw)
                lastAppliedBorderWidth = bw
            }
            if !surfaceStyleApplied || lastAppliedRadius != radius {
                chromeLayer.cornerRadius = radius
                chromeLayer.masksToBounds = radius > 0
                lastAppliedRadius = radius
            }
            if boundsChanged {
                lastAppliedBounds = bounds
            }
            CATransaction.commit()
            surfaceStyleApplied = true
        }
        tree.update(node: node, in: CGRect(origin: .zero, size: bounds.size), animated: true)
        syncTextInputs(acknowledgedSeq: acknowledgedSeq)
    }

    private func syncTextInputInteraction() {
        let enabled = surfaceVisible && !isEditing
        for input in textInputs.values {
            input.isInteractionEnabled = enabled
        }
    }

    private func syncTextInputFrames() {
        for desc in tree.textInputDescriptors() {
            textInputs[desc.key]?.updateLayout(frame: desc.frame, insets: desc.insets, visible: desc.visible)
        }
    }

    func syncTextInputs(acknowledgedSeq: UInt64) {
        let descriptors = tree.textInputDescriptors()
        if descriptors.isEmpty && textInputs.isEmpty { return }

        var activeKeys: Set<String> = []
        var pendingAutoFocus: TextInputContainerView?
        let interactionEnabled = surfaceVisible && !isEditing
        let canAutoFocusNow = allowsAutoFocus && interactionEnabled && window?.isVisible == true
        var removedFocused = false

        for desc in descriptors {
            activeKeys.insert(desc.key)
            let isMultiline = desc.node.multiline == true
            let view: TextInputContainerView
            if let existing = textInputs[desc.key], existing.isMultiline == isMultiline {
                view = existing
            } else {
                if let stale = textInputs.removeValue(forKey: desc.key) {
                    if stale.teardown(restoration: .keepPending) {
                        removedFocused = true
                    }
                }
                let created = TextInputContainerView(
                    node: desc.node,
                    frame: desc.frame,
                    insets: desc.insets,
                    coordinator: focusCoordinator
                )
                created.onEvent = { [weak self] handler, text, eventSeq in
                    self?.onEvent?(handler, nil, text, eventSeq)
                }
                contentView.addSubview(created)
                textInputs[desc.key] = created
                view = created
            }
            view.isInteractionEnabled = interactionEnabled
            view.update(
                node: desc.node,
                frame: desc.frame,
                insets: desc.insets,
                visible: desc.visible,
                acknowledgedSeq: acknowledgedSeq
            )

            if desc.node.autoFocus == true {
                if !autoFocusedKeys.contains(desc.key), desc.visible, canAutoFocusNow {
                    autoFocusedKeys.insert(desc.key)
                    if pendingAutoFocus == nil {
                        pendingAutoFocus = view
                    }
                }
            } else {
                autoFocusedKeys.remove(desc.key)
            }
        }

        for key in Array(textInputs.keys) where !activeKeys.contains(key) {
            if let removed = textInputs.removeValue(forKey: key) {
                if removed.teardown(restoration: .keepPending) {
                    removedFocused = true
                }
            }
            autoFocusedKeys.remove(key)
        }

        if let pendingAutoFocus {
            pendingAutoFocus.focus(placeCaretAtEnd: true)
        } else if removedFocused {
            focusCoordinator.restorePreviousAppIfUnfocused()
        }
    }

    private func teardownTextInputs() {
        var hadFocused = false
        for input in textInputs.values {
            if input.teardown(restoration: .keepPending) {
                hadFocused = true
            }
        }
        textInputs.removeAll()
        autoFocusedKeys.removeAll()
        if let panel = window as? SurfacePanel {
            focusCoordinator.resignIfOwned(by: panel, restoration: .restoreNow)
        }
        if hadFocused {
            focusCoordinator.restorePreviousAppIfUnfocused()
        }
    }

    private var visibleArea: CGRect {
        let hasOwnBackground = blurView != nil || (chromeLayer.backgroundColor?.alpha ?? 0) > 0
        let content = tree.visibleContentBounds().intersection(bounds)
        return hasOwnBackground || content.isEmpty ? bounds : content
    }

    var visibleFrameOnScreen: CGRect {
        guard let window else { return .zero }
        return window.convertToScreen(convert(visibleArea, to: nil))
    }

    private func lift(at point: CGPoint) {
        isLifted = true
        tree.handleHover(at: nil)
        NSCursor.closedHand.push()
        onLift?(point)
    }

    func drop() {
        guard isLifted else { return }
        isLifted = false
        NSCursor.pop()
    }

    func teardown() {
        if isLifted { drop() }
        removePointerMonitors()
        menuBarGuard?.restore()
        menuBarGuard = nil
        teardownTextInputs()
        onEvent = nil
        tree.onEvent = nil
        tree.onNeedAnimation = nil
        tree.handleHover(at: nil)
        stopClock()
    }

    private func configureBlur(_ mode: String?, appearance: String?, radius: CGFloat) {
        guard let material = Self.blurMaterial(mode) else {
            blurView?.removeFromSuperview()
            blurView = nil
            return
        }
        let view: NSVisualEffectView
        if let existing = blurView {
            view = existing
        } else {
            let v = NSVisualEffectView(frame: chromeView.bounds)
            v.autoresizingMask = [.width, .height]
            v.blendingMode = .behindWindow
            v.state = .active
            v.wantsLayer = true
            chromeView.addSubview(v, positioned: .below, relativeTo: contentView)
            blurView = v
            view = v
        }
        view.frame = chromeView.bounds
        view.material = material
        view.appearance = NSAppearance(named: appearance == "light" ? .aqua : .darkAqua)
        view.layer?.cornerCurve = .continuous
        view.layer?.cornerRadius = radius
        view.layer?.masksToBounds = radius > 0
    }

    private static func blurMaterial(_ mode: String?) -> NSVisualEffectView.Material? {
        switch mode?.lowercased() {
        case "hud": return .hudWindow
        case "popover": return .popover
        case "sidebar": return .sidebar
        case "menu": return .menu
        case "under-window": return .underWindowBackground
        case "sheet": return .sheet
        case "header": return .headerView
        default: return nil
        }
    }

    func startClock() { clock.start() }
    func stopClock() { clock.stop() }

    override func mouseMoved(with event: NSEvent) {
        if isLifted || clickThroughMode != .disabled { return }
        tree.handleHover(at: convert(event.locationInWindow, from: nil))
    }

    override func mouseEntered(with event: NSEvent) {
        if isLifted || clickThroughMode != .disabled { return }
        tree.handleHover(at: convert(event.locationInWindow, from: nil))
    }

    override func mouseExited(with event: NSEvent) {
        if isLifted || clickThroughMode != .disabled { return }
        tree.handleHover(at: nil)
    }

    override func mouseDown(with event: NSEvent) {
        focusCoordinator.resignAny(restoration: .restoreDeferred)
        if isEditing {
            lift(at: event.locationInWindow)
            return
        }
        if event.modifierFlags.contains(.control) {
            rightMouseDown(with: event)
            return
        }
        if !tree.handleMouseDown(at: convert(event.locationInWindow, from: nil)) {
            if isDraggable {
                window?.performDrag(with: event)
            } else {
                super.mouseDown(with: event)
            }
        }
    }

    override func rightMouseDown(with event: NSEvent) {
        if isEditing { return }
        if !tree.handleRightMouseDown(at: convert(event.locationInWindow, from: nil)) {
            super.rightMouseDown(with: event)
        }
    }

    override func scrollWheel(with event: NSEvent) {
        if isEditing { return }
        if !tree.handleScroll(at: convert(event.locationInWindow, from: nil), deltaY: event.scrollingDeltaY) {
            super.scrollWheel(with: event)
        }
    }

    override func mouseDragged(with event: NSEvent) {
        tree.handleMouseDragged(at: convert(event.locationInWindow, from: nil))
    }

    override func mouseUp(with event: NSEvent) {
        if isLifted { return }
        let p = convert(event.locationInWindow, from: nil)
        _ = tree.handleMouseUp(at: p)
        if clickThroughMode == .empty {
            handleGlobalPointer()
        } else {
            tree.handleHover(at: p)
        }
    }
}

enum SurfacePositionStore {
    private struct StoredEntry: Codable {
        var x: Double
        var y: Double
        var signature: String?
    }

    private static var path: String {
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        return "\(home)/Library/Application Support/quickzsh/positions.json"
    }

    private static var cache: [String: StoredEntry]?
    private static var pendingFlush: DispatchWorkItem?

    private static func readAll() -> [String: StoredEntry] {
        if let cache { return cache }
        guard let data = try? Data(contentsOf: URL(fileURLWithPath: path)),
              let decoded = try? JSONDecoder().decode([String: StoredEntry].self, from: data) else {
            cache = [:]
            return [:]
        }
        cache = decoded
        return decoded
    }

    private static func scheduleFlush() {
        pendingFlush?.cancel()
        let work = DispatchWorkItem {
            flushNow()
        }
        pendingFlush = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.18, execute: work)
    }

    static func flushNow() {
        pendingFlush?.cancel()
        pendingFlush = nil
        guard let cache else { return }
        let url = URL(fileURLWithPath: path)
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        if let data = try? JSONEncoder().encode(cache) {
            try? data.write(to: url, options: .atomic)
        }
    }

    static func load(key: String, signature: String) -> CGPoint? {
        guard let entry = readAll()[key] else { return nil }
        if let storedSig = entry.signature, storedSig != signature {
            return nil
        }
        return CGPoint(x: entry.x, y: entry.y)
    }

    static func save(key: String, topLeft: CGPoint, signature: String) {
        var map = readAll()
        map[key] = StoredEntry(x: Double(topLeft.x), y: Double(topLeft.y), signature: signature)
        cache = map
        scheduleFlush()
    }

    static func removePrefix(id: String) {
        var map = readAll()
        let keys = map.keys.filter { $0 == id || $0.hasPrefix("\(id)@") }
        guard !keys.isEmpty else { return }
        for k in keys { map.removeValue(forKey: k) }
        cache = map
        flushNow()
    }

    static func removeAll() {
        cache = [:]
        flushNow()
    }
}

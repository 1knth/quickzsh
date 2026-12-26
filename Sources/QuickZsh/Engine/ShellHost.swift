import AppKit
import Foundation

final class ShellHost {
    private static let finishEditingHotkey = "escape"

    private let bridge: RuntimeBridge
    private let systemMonitor = SystemMonitor()
    private let hotkeyCenter = HotkeyCenter()
    private var controlServer: ControlServer?
    private var menuBarIcon: MenuBarIcon?
    private var errorToast: GenericSurfaceController?
    private var errorToastDismissWork: DispatchWorkItem?
    private var editBackdrop: GenericSurfaceController?
    private var editToolbar: GenericSurfaceController?
    private var runtimeHotkeys: Set<String> = []
    private var lastErrorAt: CFTimeInterval = 0
    private var editMode = false
    private var wmFullscreen = false
    private var activeThemeId: String?
    private var previewCaptureWork: DispatchWorkItem?

    private var surfaces: [String: GenericSurfaceController] = [:]
    private var surfaceOrder: [String] = []
    private var lastDescriptors: [String: SurfaceDescriptor] = [:]
    private var pendingCtl: [String: (String) -> Void] = [:]
    private var nextCtlID: Int = 1

    init(explicitEntry: String?) {
        self.bridge = RuntimeBridge(explicitEntry: explicitEntry)
    }

    func start() {
        bridge.onCommit = { [weak self] descriptors in
            self?.applyCommit(descriptors)
        }
        bridge.onPatch = { [weak self] patch in
            self?.applyPatch(patch)
        }
        bridge.onCtlReply = { [weak self] reqID, output in
            guard let self, let cb = self.pendingCtl.removeValue(forKey: reqID) else { return }
            cb(output)
        }
        bridge.onLog = { [weak self] level, message in
            let line = "[quickzsh:\(level)] \(message)\n"
            FileHandle.standardError.write(Data(line.utf8))
            if level == "error" {
                self?.showErrorToast(message)
            }
        }
        bridge.onSubscribe = { [weak self] topics in
            self?.systemMonitor.updateSubscriptions(topics)
        }
        bridge.onWindowCommand = { [weak self] command in
            self?.systemMonitor.windowMonitor.perform(command)
        }
        bridge.onControlCommand = { [weak self] command in
            self?.systemMonitor.controls.perform(command)
        }
        bridge.onHotkeys = { [weak self] hotkeys in
            guard let self else { return }
            self.runtimeHotkeys = hotkeys
            for hotkey in self.syncHotkeys() where hotkeys.contains(hotkey) {
                self.bridge.onLog?("error", "Shortcut '\(hotkey)' is misspelled or already taken")
            }
        }
        bridge.onMenuBar = { [weak self] iconVisible, themes in
            guard let self else { return }
            self.menuBarIcon?.setVisible(iconVisible)
            self.menuBarIcon?.themes = themes
            let nextThemeId = themes.first(where: \.active)?.id
            if nextThemeId != self.activeThemeId {
                self.activeThemeId = nextThemeId
                self.schedulePreviewCapture()
            }
        }
        bridge.onFullscreen = { [weak self] fullscreen in
            self?.setWindowManagerFullscreen(fullscreen)
        }
        hotkeyCenter.onPress = { [weak self] hotkey in
            guard let self else { return }
            if self.editMode && hotkey == Self.finishEditingHotkey {
                self.setEditMode(false)
                return
            }
            self.bridge.send(HostMessage(type: "hotkey", hotkey: hotkey))
        }
        systemMonitor.onUpdate = { [weak self] topic, payload in
            self?.bridge.send(HostMessage(type: "system", topic: topic, data: payload))
        }

        controlServer = ControlServer { [weak self] args, reply in
            guard let self else {
                reply("err host unavailable")
                return
            }
            self.handleControl(args, reply: reply)
        }
        controlServer?.start()
        menuBarIcon = MenuBarIcon(
            configFolder: { [bridge] in URL(fileURLWithPath: bridge.entryPath).deletingLastPathComponent() },
            isEditing: { [weak self] in self?.editMode == true },
            runCommand: { [weak self] command in self?.handleControl(command) { _ in } }
        )
        bridge.start()
    }

    func shutdown() {
        for (_, cb) in pendingCtl {
            cb("err shutting down")
        }
        pendingCtl.removeAll()
        hideErrorToast(animated: false)
        hideEditToolbar(animated: false)
        editBackdrop?.shutdown()
        previewCaptureWork?.cancel()
        previewCaptureWork = nil
        SurfacePositionStore.flushNow()
        DockGuard.setHidden(false)
        systemMonitor.stop()
        controlServer?.stop()
        bridge.stop()
        for surface in surfaces.values {
            surface.shutdown()
        }
        surfaces.removeAll()
        lastDescriptors.removeAll()
    }

    private func applyCommit(_ descriptors: [SurfaceDescriptor]) {
        if CACurrentMediaTime() - lastErrorAt > 0.25 {
            hideErrorToast()
        }
        let nextIDs = Set(descriptors.map(\.id))

        for id in Array(surfaces.keys) where !nextIDs.contains(id) {
            surfaces.removeValue(forKey: id)?.shutdown(animated: true)
            lastDescriptors.removeValue(forKey: id)
        }

        surfaceOrder = descriptors.map(\.id)

        for desc in descriptors {
            if lastDescriptors[desc.id] == desc {
                continue
            }
            applySurfaceDescriptor(desc)
        }
        syncDesktop()
        schedulePreviewCapture()
    }

    private func applyPatch(_ patch: PatchPayload) {
        if CACurrentMediaTime() - lastErrorAt > 0.25 {
            hideErrorToast()
        }
        for id in patch.remove {
            surfaces.removeValue(forKey: id)?.shutdown(animated: true)
            lastDescriptors.removeValue(forKey: id)
        }
        surfaceOrder = patch.order
        for desc in patch.replace {
            applySurfaceDescriptor(desc)
        }
        for sp in patch.patches {
            guard var desc = lastDescriptors[sp.id],
                  let currentRoot = desc.root,
                  let surface = surfaces[sp.id] else {
                continue
            }
            let nextRoot = FastRuntimeDecoder.applyPatches(sp.ops, to: currentRoot)
            desc.root = nextRoot
            lastDescriptors[sp.id] = desc
            surface.updatePatched(ops: sp.ops, nextRoot: nextRoot)
        }
        if !patch.remove.isEmpty || !patch.replace.isEmpty {
            syncDesktop()
            schedulePreviewCapture()
        }
    }

    private func schedulePreviewCapture() {
        previewCaptureWork?.cancel()
        guard let themeId = activeThemeId,
              !editMode,
              !wmFullscreen,
              surfaces["themes"] == nil else {
            return
        }
        let work = DispatchWorkItem { [weak self] in
            self?.captureActiveThemePreview(expectedThemeId: themeId)
        }
        previewCaptureWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.7, execute: work)
    }

    private func captureActiveThemePreview(expectedThemeId: String) {
        previewCaptureWork = nil
        guard activeThemeId == expectedThemeId,
              !editMode,
              !wmFullscreen,
              surfaces["themes"] == nil,
              let screen = NSScreen.screens.first else {
            return
        }
        let layers = surfaceOrder.compactMap { id -> ThemePreviewCapture.SurfaceLayer? in
            if id == "themes" || id.hasPrefix("__") || id.hasSuffix("-problem") {
                return nil
            }
            return surfaces[id]?.previewLayer(on: screen)
        }
        guard !layers.isEmpty else { return }
        let hasNotch = screen.safeAreaInsets.top > 0
        ThemePreviewCapture.capture(
            themeId: expectedThemeId,
            screenFrame: screen.frame,
            hasNotch: hasNotch,
            surfaces: layers
        )
    }

    private func syncDesktop() {
        let specs = lastDescriptors.values.compactMap(\.surface)
        DockGuard.setHidden(specs.contains { $0.replacesDock == true })
        let bars = specs.filter { $0.reserveSpace == true }
        systemMonitor.windowMonitor.reservedBottom = ReservedBottom(
            primary: bars.compactMap(\.height).max() ?? 0,
            otherDisplays: bars.filter { $0.screen == "all" }.compactMap(\.height).max() ?? 0
        )
    }

    private func applySurfaceDescriptor(_ desc: SurfaceDescriptor) {
        lastDescriptors[desc.id] = desc
        let spec = desc.surface ?? GenericSurfaceSpec()
        if let existing = surfaces[desc.id] {
            existing.update(spec: spec, root: desc.root)
        } else {
            let surface = GenericSurfaceController(id: desc.id, spec: spec, root: desc.root)
            surface.onEvent = { [weak self] surfaceId, handlerId, value in
                self?.bridge.send(HostMessage(type: "event", surfaceId: surfaceId, handlerId: handlerId, value: value))
            }
            surface.neighborFrames = { [weak self] in
                self?.surfaces.values.filter { $0.id != desc.id }.flatMap(\.visibleFrames) ?? []
            }
            surface.onEditDragChange = { [weak self] isDragging in
                guard let self, self.editMode else { return }
                if isDragging {
                    self.hideEditToolbar()
                } else {
                    self.showEditToolbar()
                }
            }
            surface.setEditMode(editMode)
            surface.setWindowManagerFullscreen(wmFullscreen)
            surfaces[desc.id] = surface
            surface.start()
        }
    }

    private func handleControl(_ args: [String], reply: @escaping (String) -> Void) {
        guard let cmd = args.first else {
            reply(statusText())
            return
        }
        switch cmd {
        case "status":
            reply(statusText())
        case "list":
            if surfaceOrder.isEmpty {
                reply("(no surfaces mounted)")
            } else {
                reply(surfaceOrder.map { "\($0) surface" }.joined(separator: "\n"))
            }
        case "reload":
            bridge.reload()
            reply("ok reload")
        case "edit":
            let sub = args.dropFirst().first?.lowercased()
            if sub == "reset" {
                let targetId = args.dropFirst(2).first
                if let targetId {
                    if let surface = surfaces[targetId] {
                        surface.resetPosition()
                    } else {
                        SurfacePositionStore.removePrefix(id: targetId)
                    }
                    reply("ok reset \(targetId)")
                } else {
                    SurfacePositionStore.removeAll()
                    for surface in surfaces.values {
                        surface.resetPosition()
                    }
                    reply("ok reset all")
                }
                return
            }
            let next: Bool
            switch sub {
            case "on", "true", "1": next = true
            case "off", "false", "0": next = false
            default: next = !editMode
            }
            setEditMode(next)
            reply("ok edit=\(editMode ? "on" : "off")")
        case "stop", "quit":
            reply("ok stop")
            DispatchQueue.main.async { NSApp.terminate(nil) }
        case "ctl":
            routeSurfaceControl(Array(args.dropFirst()), reply: reply)
        default:
            routeSurfaceControl(args, reply: reply)
        }
    }

    private func routeSurfaceControl(_ args: [String], reply: @escaping (String) -> Void) {
        guard let first = args.first else {
            reply("err usage: quickzsh ctl <surface-id> <command...>")
            return
        }

        if let surface = surfaces[first] {
            let sub = Array(args.dropFirst())
            if sub.isEmpty {
                reply(surface.statusSummary())
                return
            }
            if sub.first == "reset-position" {
                surface.resetPosition()
                reply("ok reset-position")
                return
            }
            forwardControlToRuntime(surfaceId: first, args: sub, reply: reply)
            return
        }

        forwardControlToRuntime(surfaceId: first, args: Array(args.dropFirst()), reply: reply)
    }

    private func forwardControlToRuntime(surfaceId: String, args: [String], reply: @escaping (String) -> Void) {
        let reqID = "ctl-\(nextCtlID)"
        nextCtlID += 1
        pendingCtl[reqID] = reply
        bridge.send(HostMessage(type: "ctl", surfaceId: surfaceId, requestId: reqID, args: args))

        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
            guard let self, let cb = self.pendingCtl.removeValue(forKey: reqID) else { return }
            cb("err timeout waiting for surface '\(surfaceId)'")
        }
    }

    private func statusText() -> String {
        var lines = [
            "pid=\(getpid()) config=\(bridge.entryPath) surfaces=\(surfaceOrder.count)\(editMode ? " edit=on" : "")"
        ]
        for id in surfaceOrder {
            if let surface = surfaces[id] {
                lines.append("  \(surface.statusSummary())")
            }
        }
        return lines.joined(separator: "\n")
    }

    private func showErrorToast(_ rawMessage: String) {
        lastErrorAt = CACurrentMediaTime()
        let headline = rawMessage
            .components(separatedBy: .newlines)
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .first(where: { !$0.isEmpty }) ?? "Runtime error"
        let trimmed = headline.count > 160 ? String(headline.prefix(157)) + "..." : headline

        let icon = UINode(type: .icon)
        icon.name = "exclamationmark.triangle.fill"
        icon.size = 14
        icon.color = "#f87171"

        let title = UINode(type: .text)
        title.text = "quickzsh error"
        title.size = 11
        title.weight = "semibold"
        title.color = "#fca5a5"

        let detail = UINode(type: .text)
        detail.text = trimmed
        detail.size = 12
        detail.weight = "medium"
        detail.color = "primary"
        detail.maxLines = 2
        detail.maxWidth = 340

        let col = UINode(type: .column)
        col.gap = 2
        col.children = [title, detail]

        let row = UINode(type: .row)
        row.align = "center"
        row.gap = 10
        row.paddingX = 14
        row.paddingY = 10
        row.onClick = "dismiss-error-toast"
        row.children = [icon, col]

        let spec = GenericSurfaceSpec(
            anchor: "bottom-right",
            screen: "main",
            marginX: 16,
            marginY: 24,
            level: "overlay",
            clickThrough: .disabled,
            background: "#1c0f12cc",
            borderColor: "#f8717155",
            borderWidth: 1,
            blur: "hud",
            appearance: "dark",
            shadow: true,
            radius: 14,
            spring: .preset("bouncy"),
            enter: .preset("pop"),
            exit: .preset("fade")
        )

        if let existing = errorToast {
            existing.update(spec: spec, root: row)
        } else {
            let toast = GenericSurfaceController(id: "__error_toast", spec: spec, root: row)
            toast.onEvent = { [weak self] _, _, _ in
                self?.hideErrorToast()
            }
            errorToast = toast
            toast.start()
        }

        errorToastDismissWork?.cancel()
        let work = DispatchWorkItem { [weak self] in
            self?.hideErrorToast()
        }
        errorToastDismissWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 8.0, execute: work)
    }

    private func hideErrorToast(animated: Bool = true) {
        errorToastDismissWork?.cancel()
        errorToastDismissWork = nil
        errorToast?.shutdown(animated: animated)
        errorToast = nil
    }

    private func syncHotkeys() -> [String] {
        hotkeyCenter.update(editMode ? runtimeHotkeys.union([Self.finishEditingHotkey]) : runtimeHotkeys)
    }

    private func setEditMode(_ enabled: Bool) {
        guard editMode != enabled else { return }
        editMode = enabled
        _ = syncHotkeys()
        if enabled { showEditBackdrop() }
        for surface in surfaces.values {
            surface.setEditMode(enabled)
        }
        if enabled {
            showEditToolbar()
        } else {
            hideEditToolbar()
            editBackdrop?.shutdown(animated: true)
            editBackdrop = nil
        }
    }

    private func setWindowManagerFullscreen(_ fullscreen: Bool) {
        guard wmFullscreen != fullscreen else { return }
        wmFullscreen = fullscreen
        for surface in surfaces.values {
            surface.setWindowManagerFullscreen(fullscreen)
        }
    }

    private func showEditBackdrop() {
        let clickArea = UINode(type: .row)
        clickArea.flex = 1
        clickArea.onClick = "finish-editing"

        let spec = GenericSurfaceSpec(
            screen: "all",
            level: "status",
            fullscreen: true,
            showInFullscreen: true,
            clickThrough: .disabled,
            background: "#00000080",
            enter: .preset("fade"),
            exit: .preset("fade")
        )
        let backdrop = GenericSurfaceController(id: "__edit_backdrop", spec: spec, root: clickArea)
        backdrop.onEvent = { [weak self] _, _, _ in
            self?.setEditMode(false)
        }
        editBackdrop = backdrop
        backdrop.start()
    }

    private func showEditToolbar() {
        let movable = surfaces.values.filter(\.isMovable)

        let label = UINode(type: .text)
        label.text = movable.isEmpty ? "Add a widget first, then move it here" : "Drag widgets anywhere"
        label.size = 13
        label.weight = "medium"
        label.color = "#eef0f3"

        let doneLabel = UINode(type: .text)
        doneLabel.text = "Done"
        doneLabel.size = 13
        doneLabel.weight = "semibold"
        doneLabel.color = "#16181c"

        let shortcut = UINode(type: .text)
        shortcut.text = "esc"
        shortcut.size = 11
        shortcut.weight = "medium"
        shortcut.color = "#16181c80"

        let done = UINode(type: .row)
        done.align = "center"
        done.gap = 6
        done.height = 32
        done.paddingX = 14
        done.radius = 16
        done.background = "#eef0f3"
        done.hover = VisualPatch(background: "#ffffff")
        done.press = VisualPatch(scale: 0.96)
        done.onClick = "finish-editing"
        done.children = [doneLabel, shortcut]

        let row = UINode(type: .row)
        row.align = "center"
        row.gap = 16
        row.height = 44
        row.paddingLeft = 20
        row.paddingRight = 6
        row.children = [label, done]

        var spec = GenericSurfaceSpec(
            screen: "main",
            marginY: 48,
            level: "overlay",
            showInFullscreen: true,
            clickThrough: .disabled,
            background: "#1c1f24f2",
            borderColor: "#ffffff24",
            borderWidth: 1,
            shadow: true,
            radius: 22,
            spring: .preset("snappy"),
            enter: .preset("pop"),
            exit: .preset("fade")
        )

        let toolbar = GenericSurfaceController(id: "__edit_toolbar", spec: spec, root: row)
        toolbar.onEvent = { [weak self] _, _, _ in
            self?.setEditMode(false)
        }
        editToolbar?.shutdown()
        editToolbar = toolbar
        toolbar.start()

        let widgetFrames = movable.flatMap(\.visibleFrames)
        for anchor in ["center", "top", "bottom"] {
            spec.anchor = anchor
            toolbar.update(spec: spec, root: row)
            let isClear = !toolbar.visibleFrames.contains { frame in widgetFrames.contains { $0.intersects(frame) } }
            if isClear { break }
        }
    }

    private func hideEditToolbar(animated: Bool = true) {
        editToolbar?.shutdown(animated: animated)
        editToolbar = nil
    }
}

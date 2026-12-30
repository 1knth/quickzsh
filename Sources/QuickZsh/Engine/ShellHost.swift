import AppKit
import Foundation

final class ShellHost {
    private static let escapeHotkey = "escape"
    private static let tintFadeDuration = 0.5

    private let bridge: RuntimeBridge
    private let systemMonitor = SystemMonitor()
    private let hotkeyCenter = HotkeyCenter()
    private let updater: Updater
    private var controlServer: ControlServer?
    private var menuBarIcon: MenuBarIcon?
    private var updateCheckWork: DispatchWorkItem?
    private var errorToast: GenericSurfaceController?
    private var errorToastDismissWork: DispatchWorkItem?
    private var tint: GenericSurfaceController?
    private var draggedSurface: GenericSurfaceController?
    private var editMode = false
    private var runtimeHotkeys: Set<String> = []
    private var lastSentHotkeyErrors: [HotkeyError] = []
    private var lastErrorAt: CFTimeInterval = 0
    private var wmFullscreen = false
    private var activeThemeId: String?
    private var previewCaptureWork: DispatchWorkItem?

    private var surfaces: [String: GenericSurfaceController] = [:]
    private var surfaceOrder: [String] = []
    private var lastDescriptors: [String: SurfaceDescriptor] = [:]
    private var pendingCtl: [String: (String) -> Void] = [:]
    private var nextCtlID: Int = 1
    private var latestEventAck: UInt64 = 0

    init(explicitEntry: String?) {
        let bridge = RuntimeBridge(explicitEntry: explicitEntry)
        self.bridge = bridge
        self.updater = Updater(explicitEntry: (explicitEntry?.isEmpty == false) ? bridge.entryPath : nil)
    }

    func start() {
        bridge.onCommit = { [weak self] descriptors in
            self?.applyCommit(descriptors)
        }
        bridge.onPatch = { [weak self] patch in
            self?.applyPatch(patch)
        }
        bridge.onEventAck = { [weak self] ack, standalone in
            guard let self else { return }
            if ack > self.latestEventAck {
                self.latestEventAck = ack
            }
            if standalone {
                for surface in self.surfaces.values {
                    surface.syncEventAck(self.latestEventAck)
                }
            }
        }
        bridge.onWorkerReset = { [weak self] in
            self?.latestEventAck = TextInputEventSequence.current
        }
        bridge.onCtlReply = { [weak self] reqID, output in
            guard let self, let cb = self.pendingCtl.removeValue(forKey: reqID) else { return }
            cb(output)
        }
        bridge.onLog = { [weak self] level, message in
            Log.write(level, message)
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
            let errors = self.syncHotkeys().filter { hotkeys.contains($0.hotkey) }
            let previous = self.lastSentHotkeyErrors
            if errors != previous {
                self.lastSentHotkeyErrors = errors
                self.bridge.send(HostMessage(type: "hotkeyErrors", hotkeyErrors: errors))
            }
            let previousKeys = Set(previous.map { "\($0.hotkey):\($0.reason.rawValue)" })
            for error in errors where !previousKeys.contains("\(error.hotkey):\(error.reason.rawValue)") {
                let detail: String
                switch error.reason {
                case .invalid: detail = "is not a valid shortcut"
                case .conflict: detail = "is already taken"
                case .failed: detail = "could not be registered"
                }
                self.bridge.onLog?("error", "Shortcut '\(error.hotkey)' \(detail)")
            }
        }
        bridge.onMenuBar = { [weak self] iconVisible, themes, windowManagers in
            guard let self else { return }
            self.menuBarIcon?.setVisible(iconVisible)
            self.menuBarIcon?.themes = themes
            self.menuBarIcon?.windowManagers = windowManagers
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
            if hotkey == Self.escapeHotkey, let dragged = self.draggedSurface {
                dragged.cancelDrag()
                return
            }
            if hotkey == Self.escapeHotkey && self.editMode {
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
            runCommand: { [weak self] command in self?.handleControl(command) { _ in } },
            updateState: { [weak self] in self?.updater.state ?? .idle },
            appVersion: { Updater.currentVersion },
            onCheckForUpdates: { [weak self] in
                self?.updater.handleMenuAction {
                    self?.shutdown()
                }
            }
        )
        updater.checkInBackgroundIfDue()
        scheduleUpdateCheck()
        syncShippedThemes()
        bridge.start()
    }

    private func syncShippedThemes() {
        guard (ProcessInfo.processInfo.environment["QUICKZSH_CONFIG"] ?? "").isEmpty else { return }
        let configDir = URL(fileURLWithPath: bridge.entryPath).deletingLastPathComponent().resolvingSymlinksInPath().standardizedFileURL
        guard let manifestURL = ThemeUpdate.manifestURL(for: configDir) else { return }
        do {
            _ = try ThemeUpdate.syncOnAppStart(
                shippedThemes: ThemeUpdate.shippedThemesURL,
                configDir: configDir,
                manifestURL: manifestURL
            )
        } catch {
            Log.write("warn", "theme sync failed: \(error.localizedDescription)")
        }
    }

    private func scheduleUpdateCheck() {
        updateCheckWork?.cancel()
        let work = DispatchWorkItem { [weak self] in
            guard let self else { return }
            self.updater.checkInBackgroundIfDue()
            self.scheduleUpdateCheck()
        }
        updateCheckWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + Updater.checkInterval + 60, execute: work)
    }

    private var didShutdown = false

    func shutdown() {
        guard !didShutdown else { return }
        didShutdown = true
        updateCheckWork?.cancel()
        updateCheckWork = nil
        for (_, cb) in pendingCtl {
            cb("err shutting down")
        }
        pendingCtl.removeAll()
        hideErrorToast(animated: false)
        tint?.shutdown()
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
                surfaces[desc.id]?.syncEventAck(latestEventAck)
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
            surface.updatePatched(ops: sp.ops, nextRoot: nextRoot, acknowledgedSeq: latestEventAck)
        }
        let patchedIDs = Set(patch.patches.map(\.id)).union(patch.replace.map(\.id))
        for (id, surface) in surfaces where !patchedIDs.contains(id) {
            surface.syncEventAck(latestEventAck)
        }
        if !patch.remove.isEmpty || !patch.replace.isEmpty {
            syncDesktop()
            schedulePreviewCapture()
        }
    }

    private func schedulePreviewCapture() {
        previewCaptureWork?.cancel()
        guard let themeId = activeThemeId,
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
        let heightWithMargin: (GenericSurfaceSpec) -> CGFloat? = { spec in
            guard let height = spec.height else { return nil }
            return height + (spec.marginY ?? 0)
        }
        var perDisplay: [CGDirectDisplayID: CGFloat] = [:]
        var nonSpecificPrimary: CGFloat = 0
        for bar in bars {
            guard let h = heightWithMargin(bar) else { continue }
            if case .display(let displayID) = bar.screen {
                perDisplay[displayID] = max(perDisplay[displayID] ?? 0, h)
            } else {
                nonSpecificPrimary = max(nonSpecificPrimary, h)
            }
        }
        systemMonitor.windowMonitor.reservedBottom = ReservedBottom(
            primary: nonSpecificPrimary,
            otherDisplays: bars.filter { $0.screen == .all }.compactMap(heightWithMargin).max() ?? 0,
            perDisplay: perDisplay
        )
    }

    private func applySurfaceDescriptor(_ desc: SurfaceDescriptor) {
        lastDescriptors[desc.id] = desc
        let spec = desc.surface ?? GenericSurfaceSpec()
        if let existing = surfaces[desc.id] {
            existing.update(spec: spec, root: desc.root, acknowledgedSeq: latestEventAck)
        } else {
            let surface = GenericSurfaceController(id: desc.id, spec: spec, root: desc.root, acknowledgedSeq: latestEventAck)
            surface.onEvent = { [weak self] surfaceId, handlerId, value, text, eventSeq in
                self?.bridge.send(HostMessage(
                    type: "event",
                    surfaceId: surfaceId,
                    handlerId: handlerId,
                    value: value,
                    text: text,
                    eventSeq: eventSeq
                ))
            }
            surface.neighborFrames = { [weak self] in
                self?.surfaces.values.filter { $0.id != desc.id }.flatMap(\.visibleFrames) ?? []
            }
            surface.onDragChange = { [weak self, weak surface] isDragging in
                self?.draggedSurface = isDragging ? surface : nil
            }
            surface.setEditMode(editMode)
            surface.setRaised(editMode)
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
            screen: .main,
            marginX: 16,
            marginY: 24,
            level: "overlay",
            clickThrough: .disabled,
            rememberPosition: false,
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
            toast.onEvent = { [weak self] _, _, _, _, _ in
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

    private func syncHotkeys() -> [HotkeyError] {
        hotkeyCenter.update(editMode ? runtimeHotkeys.union([Self.escapeHotkey]) : runtimeHotkeys)
    }

    private func setEditMode(_ enabled: Bool) {
        guard editMode != enabled else { return }
        editMode = enabled
        _ = syncHotkeys()
        for surface in surfaces.values {
            surface.setEditMode(enabled)
        }
        if enabled {
            setWidgetsRaised(true)
            showTint()
            return
        }
        tint?.shutdown(animated: true)
        tint = nil
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.tintFadeDuration) { [weak self] in
            guard let self, !self.editMode else { return }
            self.setWidgetsRaised(false)
        }
    }

    private func setWidgetsRaised(_ raised: Bool) {
        for surface in surfaces.values {
            surface.setRaised(raised)
        }
    }

    private func setWindowManagerFullscreen(_ fullscreen: Bool) {
        guard wmFullscreen != fullscreen else { return }
        wmFullscreen = fullscreen
        for surface in surfaces.values {
            surface.setWindowManagerFullscreen(fullscreen)
        }
    }

    private func showTint() {
        let clickArea = UINode(type: .row)
        clickArea.flex = 1
        clickArea.onClick = "finish-editing"

        let spec = GenericSurfaceSpec(
            screen: .all,
            level: "status",
            fullscreen: true,
            showInFullscreen: true,
            clickThrough: .disabled,
            background: "#00000057",
            enter: .preset("fade"),
            exit: .preset("fade")
        )
        let tint = GenericSurfaceController(id: "__tint", spec: spec, root: clickArea)
        tint.onEvent = { [weak self] _, _, _, _, _ in
            self?.setEditMode(false)
        }
        self.tint = tint
        tint.start()
    }
}

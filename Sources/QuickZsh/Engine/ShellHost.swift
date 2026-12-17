import AppKit
import Foundation

final class ShellHost {
    private let bridge: RuntimeBridge
    private let systemMonitor = SystemMonitor()
    private var controlServer: ControlServer?
    private var errorToast: GenericSurfaceController?
    private var errorToastDismissWork: DispatchWorkItem?
    private var editBanner: GenericSurfaceController?
    private var lastErrorAt: CFTimeInterval = 0
    private var editMode = false

    private var notchIslands: [String: NotchIslandSurface] = [:]
    private var genericSurfaces: [String: GenericSurfaceController] = [:]
    private var surfaceOrder: [String] = []
    private var surfaceKinds: [String: SurfaceKind] = [:]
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
        bridge.start()
    }

    func shutdown() {
        for (_, cb) in pendingCtl {
            cb("err shutting down")
        }
        pendingCtl.removeAll()
        hideErrorToast(animated: false)
        hideEditBanner(animated: false)
        SurfacePositionStore.flushNow()
        systemMonitor.stop()
        controlServer?.stop()
        bridge.stop()
        for island in notchIslands.values {
            island.shutdown()
        }
        notchIslands.removeAll()
        for surface in genericSurfaces.values {
            surface.shutdown()
        }
        genericSurfaces.removeAll()
        lastDescriptors.removeAll()
    }

    private func applyCommit(_ descriptors: [SurfaceDescriptor]) {
        if CACurrentMediaTime() - lastErrorAt > 0.25 {
            hideErrorToast()
        }
        let nextIDs = Set(descriptors.map(\.id))

        for id in Array(notchIslands.keys) where !nextIDs.contains(id) {
            notchIslands.removeValue(forKey: id)?.shutdown()
            lastDescriptors.removeValue(forKey: id)
        }
        for id in Array(genericSurfaces.keys) where !nextIDs.contains(id) {
            genericSurfaces.removeValue(forKey: id)?.shutdown(animated: true)
            lastDescriptors.removeValue(forKey: id)
        }

        surfaceOrder = descriptors.map(\.id)
        surfaceKinds = [:]

        for desc in descriptors {
            surfaceKinds[desc.id] = desc.kind
            if lastDescriptors[desc.id] == desc {
                continue
            }
            applySurfaceDescriptor(desc)
        }
    }

    private func applyPatch(_ patch: PatchPayload) {
        if CACurrentMediaTime() - lastErrorAt > 0.25 {
            hideErrorToast()
        }
        for id in patch.remove {
            notchIslands.removeValue(forKey: id)?.shutdown()
            genericSurfaces.removeValue(forKey: id)?.shutdown(animated: true)
            lastDescriptors.removeValue(forKey: id)
            surfaceKinds.removeValue(forKey: id)
        }
        surfaceOrder = patch.order
        for desc in patch.replace {
            surfaceKinds[desc.id] = desc.kind
            applySurfaceDescriptor(desc)
        }
        for sp in patch.patches {
            guard var desc = lastDescriptors[sp.id],
                  let currentRoot = desc.root,
                  let surface = genericSurfaces[sp.id] else {
                continue
            }
            let nextRoot = FastRuntimeDecoder.applyPatches(sp.ops, to: currentRoot)
            desc.root = nextRoot
            lastDescriptors[sp.id] = desc
            surface.updatePatched(ops: sp.ops, nextRoot: nextRoot)
        }
    }

    private func applySurfaceDescriptor(_ desc: SurfaceDescriptor) {
        lastDescriptors[desc.id] = desc
        switch desc.kind {
        case .notchIsland:
            if let existingGeneric = genericSurfaces.removeValue(forKey: desc.id) {
                existingGeneric.shutdown()
            }
            let spec = desc.notchIsland ?? NotchIslandSpec()
            if let existing = notchIslands[desc.id] {
                existing.update(spec: spec)
            } else {
                let island = NotchIslandSurface(id: desc.id, spec: spec)
                island.onEvent = { [weak self] surfaceId, handlerId, value in
                    self?.bridge.send(HostMessage(type: "event", surfaceId: surfaceId, handlerId: handlerId, value: value))
                }
                notchIslands[desc.id] = island
                island.start()
            }
        case .surface:
            if let existingIsland = notchIslands.removeValue(forKey: desc.id) {
                existingIsland.shutdown()
            }
            let spec = desc.surface ?? GenericSurfaceSpec()
            if let existing = genericSurfaces[desc.id] {
                existing.update(spec: spec, root: desc.root)
            } else {
                let surface = GenericSurfaceController(id: desc.id, spec: spec, root: desc.root)
                surface.onEvent = { [weak self] surfaceId, handlerId, value in
                    self?.bridge.send(HostMessage(type: "event", surfaceId: surfaceId, handlerId: handlerId, value: value))
                }
                surface.setEditMode(editMode)
                genericSurfaces[desc.id] = surface
                surface.start()
            }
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
                let lines = surfaceOrder.map { id in
                    "\(id) \(surfaceKinds[id]?.rawValue ?? "unknown")"
                }
                reply(lines.joined(separator: "\n"))
            }
        case "reload":
            bridge.reload()
            reply("ok reload")
        case "edit":
            let sub = args.dropFirst().first?.lowercased()
            if sub == "reset" {
                let targetId = args.dropFirst(2).first
                if let targetId {
                    if let surface = genericSurfaces[targetId] {
                        surface.resetPosition()
                    } else {
                        SurfacePositionStore.removePrefix(id: targetId)
                    }
                    reply("ok reset \(targetId)")
                } else {
                    SurfacePositionStore.removeAll()
                    for surface in genericSurfaces.values {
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

        if let island = notchIslands[first] {
            let sub = Array(args.dropFirst())
            reply(island.handleControl(sub))
            return
        }

        if let surface = genericSurfaces[first] {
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

        let islandVerbs: Set<String> = ["peek", "panel", "idle", "mode", "tab", "refresh"]
        if islandVerbs.contains(first),
           let defaultIsland = notchIslands["island"] ?? (notchIslands.count == 1 ? notchIslands.values.first : nil) {
            reply(defaultIsland.handleControl(args))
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
            if let island = notchIslands[id] {
                lines.append("  \(island.statusSummary())")
            } else if let surface = genericSurfaces[id] {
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

        let col = UINode(type: .column)
        col.gap = 2
        col.maxWidth = 340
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
            clickThrough: false,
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

    private func setEditMode(_ enabled: Bool) {
        editMode = enabled
        for surface in genericSurfaces.values {
            surface.setEditMode(editMode)
        }
        if editMode {
            showEditBanner()
        } else {
            hideEditBanner()
        }
    }

    private func showEditBanner() {
        let icon = UINode(type: .icon)
        icon.name = "hand.draw.fill"
        icon.size = 13
        icon.color = "#38bdf8"

        let label = UINode(type: .text)
        label.text = "Edit Mode — drag widgets · click here to finish"
        label.size = 12
        label.weight = "semibold"
        label.color = "primary"

        let row = UINode(type: .row)
        row.align = "center"
        row.gap = 8
        row.paddingX = 14
        row.paddingY = 8
        row.onClick = "exit-edit-mode"
        row.children = [icon, label]

        let spec = GenericSurfaceSpec(
            anchor: "bottom",
            screen: "main",
            marginX: 16,
            marginY: 28,
            level: "overlay",
            clickThrough: false,
            background: "#0c1929cc",
            borderColor: "#38bdf866",
            borderWidth: 1,
            blur: "hud",
            appearance: "dark",
            shadow: true,
            radius: 16,
            spring: .preset("snappy"),
            enter: .preset("slide-up"),
            exit: .preset("fade")
        )

        if let existing = editBanner {
            existing.update(spec: spec, root: row)
        } else {
            let banner = GenericSurfaceController(id: "__edit_banner", spec: spec, root: row)
            banner.onEvent = { [weak self] _, _, _ in
                self?.setEditMode(false)
            }
            editBanner = banner
            banner.start()
        }
    }

    private func hideEditBanner(animated: Bool = true) {
        editBanner?.shutdown(animated: animated)
        editBanner = nil
    }
}

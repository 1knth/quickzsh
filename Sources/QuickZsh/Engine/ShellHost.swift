import AppKit
import Foundation

final class ShellHost {
    private let bridge: RuntimeBridge
    private var controlServer: ControlServer?

    private var notchIslands: [String: NotchIslandSurface] = [:]
    private var genericSurfaces: [String: GenericSurfaceController] = [:]
    private var surfaceOrder: [String] = []
    private var surfaceKinds: [String: SurfaceKind] = [:]
    private var lastDescriptors: [String: SurfaceDescriptor] = [:]
    private var pendingCtl: [String: (String) -> Void] = [:]
    private var nextCtlID: Int = 1

    init(entryPath: String) {
        self.bridge = RuntimeBridge(entryPath: entryPath)
    }

    func start() {
        bridge.onCommit = { [weak self] descriptors in
            self?.applyCommit(descriptors)
        }
        bridge.onCtlReply = { [weak self] reqID, output in
            guard let self, let cb = self.pendingCtl.removeValue(forKey: reqID) else { return }
            cb(output)
        }
        bridge.onLog = { level, message in
            let line = "[quickzsh:\(level)] \(message)\n"
            FileHandle.standardError.write(Data(line.utf8))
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
        let nextIDs = Set(descriptors.map(\.id))

        for id in Array(notchIslands.keys) where !nextIDs.contains(id) {
            notchIslands.removeValue(forKey: id)?.shutdown()
            lastDescriptors.removeValue(forKey: id)
        }
        for id in Array(genericSurfaces.keys) where !nextIDs.contains(id) {
            genericSurfaces.removeValue(forKey: id)?.shutdown()
            lastDescriptors.removeValue(forKey: id)
        }

        surfaceOrder = descriptors.map(\.id)
        surfaceKinds = [:]

        for desc in descriptors {
            surfaceKinds[desc.id] = desc.kind
            if lastDescriptors[desc.id] == desc {
                continue
            }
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
                    genericSurfaces[desc.id] = surface
                    surface.start()
                }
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

        if genericSurfaces[first] != nil {
            let sub = Array(args.dropFirst())
            if sub.isEmpty {
                reply(genericSurfaces[first]?.statusSummary() ?? "err not found")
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
            "pid=\(getpid()) config=\(bridge.entryPath) surfaces=\(surfaceOrder.count)"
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
}

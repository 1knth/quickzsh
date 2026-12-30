import AppKit
import ApplicationServices

struct ReservedBottom: Equatable {
    var primary: CGFloat = 0
    var otherDisplays: CGFloat = 0
    var perDisplay: [CGDirectDisplayID: CGFloat] = [:]
}

final class WindowMonitor {
    var onUpdate: ((WindowsSnapshot) -> Void)?
    var publishesUpdates = false {
        didSet {
            lastSnapshot = nil
            startOrStop()
        }
    }
    var reservedBottom = ReservedBottom() {
        didSet {
            if reservedBottom != oldValue { startOrStop() }
        }
    }

    struct AccessState: Equatable {
        let fullAccess: Bool
        let anyAccess: Bool
    }

    struct WindowCandidate<Element> {
        let element: Element
        let windowID: CGWindowID?
        let role: String?
        let subrole: String?
        let minimized: Bool
        let size: CGSize?
        let cachedID: Int?
    }

    struct ReconciledWindow<Element> {
        let element: Element
        let windowID: CGWindowID?
        let minimized: Bool
        let cachedID: Int?
    }

    private struct Overlap {
        let frame: CGRect
        let since: Date
        var corrected = false
    }

    private struct TrackedWindow {
        let element: AXUIElement
        let snapshot: WindowSnapshot
        let overlap: Overlap?
        let observedWindow: Bool
    }

    private struct TrackedApp {
        let element: AXUIElement
        var observer: AXObserver?
        var attachAttempts = 0
        var windows: [TrackedWindow] = []
    }

    struct DesktopLayout {
        let displayIDs: [CGDirectDisplayID]
        let displayFrames: [CGRect]
        let usableAreas: [CGRect]
        let displayBottoms: [CGFloat]
        let reservedBottoms: [CGFloat]

        func areaIndex(containing frame: CGRect) -> Int {
            let center = CGPoint(x: frame.midX, y: frame.midY)
            if let direct = displayFrames.firstIndex(where: { $0.contains(center) }) {
                return direct
            }
            var bestIndex = 0
            var bestArea: CGFloat = 0
            for (index, displayFrame) in displayFrames.enumerated() {
                let overlap = frame.intersection(displayFrame)
                guard !overlap.isNull else { continue }
                let area = overlap.width * overlap.height
                if area > bestArea {
                    bestArea = area
                    bestIndex = index
                }
            }
            return bestIndex
        }

        func displayID(containing frame: CGRect) -> CGDirectDisplayID? {
            guard !displayIDs.isEmpty else { return nil }
            return displayIDs[areaIndex(containing: frame)]
        }

        func usableArea(for displayID: CGDirectDisplayID) -> CGRect? {
            guard let index = displayIDs.firstIndex(of: displayID) else { return nil }
            return usableAreas[index]
        }

        func placementFrame(fractions: [Double], targetDisplayID: CGDirectDisplayID?, currentFrame: CGRect?) -> CGRect? {
            guard !usableAreas.isEmpty, fractions.count == 4 else { return nil }
            let area: CGRect
            if let targetDisplayID {
                guard let resolved = usableArea(for: targetDisplayID) else { return nil }
                area = resolved
            } else {
                guard let currentFrame else { return nil }
                area = usableAreas[areaIndex(containing: currentFrame)]
            }
            return CGRect(
                x: area.minX + area.width * fractions[0],
                y: area.minY + area.height * fractions[1],
                width: area.width * fractions[2],
                height: area.height * fractions[3]
            )
        }
    }

    private typealias AXGetWindowFn = @convention(c) (AXUIElement, UnsafeMutablePointer<CGWindowID>) -> AXError

    private static let maxAttachAttempts = 8
    private static let fullscreenTransitionTime: TimeInterval = 1.5
    private static let windowAnimationSettleDelays: [TimeInterval] = [0.45, 1.0]
    private static let appNotifications = [
        kAXWindowCreatedNotification,
        kAXFocusedWindowChangedNotification,
        kAXTitleChangedNotification,
        kAXWindowMiniaturizedNotification,
        kAXWindowDeminiaturizedNotification,
        kAXWindowResizedNotification,
    ]
    private static let windowNotifications = [
        kAXUIElementDestroyedNotification,
        kAXWindowMiniaturizedNotification,
        kAXWindowDeminiaturizedNotification,
    ]
    private static let allAppsTarget: (key: String, value: CFString)? = {
        func constant(_ name: String) -> CFString? {
            guard let symbol = dlsym(UnsafeMutableRawPointer(bitPattern: -2), name) else { return nil }
            return symbol.assumingMemoryBound(to: CFString?.self).pointee
        }
        guard let key = constant("kAXTrustedCheckOptionTargetBundleIdentifier"),
              let value = constant("kAXTrustedCheckTargetAllApplications") else { return nil }
        return (key as String, value)
    }()
    private static let axGetWindow: AXGetWindowFn? = {
        guard let symbol = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "_AXUIElementGetWindow") else { return nil }
        return unsafeBitCast(symbol, to: AXGetWindowFn.self)
    }()

    private var active = false
    private var workspaceObservers: [NSObjectProtocol] = []
    private var accessObserver: NSObjectProtocol?
    private var refreshScheduled = false
    private var everythingDirty = false
    private var dirtyPids: Set<pid_t> = []
    private var lastSnapshot: WindowsSnapshot?
    private var lastActiveRegularPid: pid_t?
    private var lastHadAnyAccess = false
    private var lastHadFullAccess = false

    private let accessibilityQueue = DispatchQueue(label: "com.quickzsh.windows", qos: .userInitiated)
    private var trackedApps: [pid_t: TrackedApp] = [:]
    private var nextWindowID = 1

    deinit {
        for observer in workspaceObservers {
            NSWorkspace.shared.notificationCenter.removeObserver(observer)
        }
        if let accessObserver {
            DistributedNotificationCenter.default().removeObserver(accessObserver)
        }
        for pid in Array(trackedApps.keys) {
            untrack(pid)
        }
    }

    private func startOrStop() {
        let needed = publishesUpdates || reservedBottom != ReservedBottom()
        if needed && !active {
            start()
        } else if !needed && active {
            stop()
        } else {
            refreshAll()
        }
    }

    private func start() {
        active = true
        AXUIElementSetMessagingTimeout(AXUIElementCreateSystemWide(), 0.3)
        let appChanges = [
            NSWorkspace.didActivateApplicationNotification,
            NSWorkspace.didDeactivateApplicationNotification,
            NSWorkspace.didLaunchApplicationNotification,
            NSWorkspace.didTerminateApplicationNotification,
            NSWorkspace.didHideApplicationNotification,
            NSWorkspace.didUnhideApplicationNotification,
        ]
        let center = NSWorkspace.shared.notificationCenter
        workspaceObservers = appChanges.map { name in
            center.addObserver(forName: name, object: nil, queue: .main) { [weak self] notification in
                let app = notification.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
                if let app { self?.markDirty(app.processIdentifier) }
            }
        }
        workspaceObservers.append(
            center.addObserver(forName: NSWorkspace.activeSpaceDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
                self?.refreshAll()
            }
        )
        accessObserver = DistributedNotificationCenter.default().addObserver(
            forName: NSNotification.Name("com.apple.accessibility.api"),
            object: nil,
            queue: .main
        ) { [weak self] _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
                guard let self else { return }
                self.resetObserverRetries()
                self.refreshAll()
            }
        }
        refreshAll()
    }

    private func stop() {
        active = false
        lastActiveRegularPid = nil
        lastHadAnyAccess = false
        lastHadFullAccess = false
        for observer in workspaceObservers {
            NSWorkspace.shared.notificationCenter.removeObserver(observer)
        }
        workspaceObservers.removeAll()
        if let accessObserver { DistributedNotificationCenter.default().removeObserver(accessObserver) }
        accessObserver = nil
        accessibilityQueue.async { [self] in
            for pid in Array(trackedApps.keys) { untrack(pid) }
        }
    }

    func perform(_ command: WindowCommand) {
        if command.action == "request-access" {
            let trusted = Self.checkTrustedForAllApplications(prompt: true)
            if !trusted,
               let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") {
                NSWorkspace.shared.open(url)
            }
            return
        }
        if let pid = command.pid {
            performAppAction(command.action, on: NSRunningApplication(processIdentifier: pid))
            return
        }
        let layout = currentLayout()
        accessibilityQueue.async { [self] in
            for (pid, app) in trackedApps {
                guard let window = app.windows.first(where: { $0.snapshot.id == command.windowId }) else { continue }
                performWindowAction(command, on: window, in: app, pid: pid, layout: layout)
                DispatchQueue.main.async {
                    self.markDirty(pid)
                    if command.action == "focus" || command.action == "minimize" {
                        for delay in Self.windowAnimationSettleDelays {
                            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                                self?.markDirty(pid)
                            }
                        }
                    }
                }
                return
            }
        }
    }

    private func performAppAction(_ action: String, on app: NSRunningApplication?) {
        switch action {
        case "hide": app?.hide()
        case "unhide": app?.unhide()
        case "quit": app?.terminate()
        case "force-quit": app?.forceTerminate()
        default: break
        }
    }

    private func performWindowAction(
        _ command: WindowCommand,
        on window: TrackedWindow,
        in app: TrackedApp,
        pid: pid_t,
        layout: DesktopLayout
    ) {
        let element = window.element
        switch command.action {
        case "focus":
            bringForward(element, in: app, pid: pid, windowId: window.snapshot.id)
        case "minimize":
            let status = Self.minimizeAction(
                setAttribute: { self.set(element, kAXMinimizedAttribute, kCFBooleanTrue) },
                pressButton: {
                    guard let button = self.copyValue(element, kAXMinimizeButtonAttribute),
                          CFGetTypeID(button) == AXUIElementGetTypeID() else { return nil }
                    return AXUIElementPerformAction(button as! AXUIElement, kAXPressAction as CFString)
                }
            )
            if status != .success {
                Self.logAXError("minimize", pid: pid, windowId: window.snapshot.id, error: status)
            }
        case "close":
            if let closeButton = copyValue(element, kAXCloseButtonAttribute),
               CFGetTypeID(closeButton) == AXUIElementGetTypeID() {
                let status = AXUIElementPerformAction(closeButton as! AXUIElement, kAXPressAction as CFString)
                if status != .success {
                    Self.logAXError("close", pid: pid, windowId: window.snapshot.id, error: status)
                }
            }
        case "fullscreen":
            bringForward(element, in: app, pid: pid, windowId: window.snapshot.id)
            let status = set(element, "AXFullScreen", window.snapshot.fullscreen ? kCFBooleanFalse : kCFBooleanTrue)
            if status != .success {
                Self.logAXError("fullscreen", pid: pid, windowId: window.snapshot.id, error: status)
            }
        case "place":
            guard let fractions = command.frame,
                  let target = layout.placementFrame(
                      fractions: fractions,
                      targetDisplayID: command.displayId,
                      currentFrame: command.displayId == nil ? frame(of: element) : nil
                  ) else { return }
            bringForward(element, in: app, pid: pid, windowId: window.snapshot.id)
            move(element, to: target)
        case "next-display":
            guard !layout.usableAreas.isEmpty, let current = frame(of: element) else { return }
            bringForward(element, in: app, pid: pid, windowId: window.snapshot.id)
            let index = layout.areaIndex(containing: current)
            let from = layout.usableAreas[index]
            let to = layout.usableAreas[(index + 1) % layout.usableAreas.count]
            guard from.width > 0, from.height > 0 else { return }
            move(element, to: CGRect(
                x: to.minX + (current.minX - from.minX) / from.width * to.width,
                y: to.minY + (current.minY - from.minY) / from.height * to.height,
                width: current.width / from.width * to.width,
                height: current.height / from.height * to.height
            ))
        default:
            break
        }
    }

    private func bringForward(_ window: AXUIElement, in app: TrackedApp, pid: pid_t, windowId: Int) {
        let isMinimized = copyValue(window, kAXMinimizedAttribute) as? Bool == true
        let status = Self.bringForwardAction(
            isMinimized: isMinimized,
            unhide: { self.set(app.element, kAXHiddenAttribute, kCFBooleanFalse) },
            unminimize: { self.set(window, kAXMinimizedAttribute, kCFBooleanFalse) },
            raise: { AXUIElementPerformAction(window, kAXRaiseAction as CFString) },
            setMain: { self.set(window, kAXMainAttribute, kCFBooleanTrue) },
            setFrontmost: { self.set(app.element, kAXFrontmostAttribute, kCFBooleanTrue) },
            activateFallback: { wasMinimized, frontError in
                DispatchQueue.main.async {
                    guard let runningApp = NSRunningApplication(processIdentifier: pid) else { return }
                    if frontError != .success || (wasMinimized && NSWorkspace.shared.frontmostApplication?.processIdentifier != pid) {
                        runningApp.activate()
                    }
                }
            }
        )
        if status != .success {
            Self.logAXError("focus", pid: pid, windowId: windowId, error: status)
        }
    }

    static func minimizeAction(
        setAttribute: () -> AXError,
        pressButton: () -> AXError?
    ) -> AXError {
        let setError = setAttribute()
        if setError == .success { return .success }
        if let buttonError = pressButton() {
            return buttonError
        }
        return setError
    }

    static func bringForwardAction(
        isMinimized: Bool,
        unhide: () -> AXError,
        unminimize: () -> AXError,
        raise: () -> AXError,
        setMain: () -> AXError,
        setFrontmost: () -> AXError,
        activateFallback: (_ wasMinimized: Bool, _ frontmostError: AXError) -> Void
    ) -> AXError {
        _ = unhide()
        let revealError = isMinimized ? unminimize() : raise()
        _ = setMain()
        let frontError = setFrontmost()
        if frontError != .success || isMinimized {
            activateFallback(isMinimized, frontError)
        }
        return revealError == .success ? frontError : revealError
    }

    static func resolveActivePid(
        frontPid: pid_t?,
        ownPid: pid_t,
        lastActiveRegularPid: pid_t?,
        runningPids: Set<pid_t>,
        hiddenPids: Set<pid_t>
    ) -> pid_t? {
        if let frontPid, runningPids.contains(frontPid) {
            return frontPid
        }
        if frontPid == ownPid,
           let previous = lastActiveRegularPid,
           runningPids.contains(previous),
           !hiddenPids.contains(previous) {
            return previous
        }
        return nil
    }

    static func accessState(
        hasAllAppsTarget: Bool,
        checkAllApps: () -> Bool,
        checkBasic: () -> Bool
    ) -> AccessState {
        if hasAllAppsTarget {
            let full = checkAllApps()
            return AccessState(fullAccess: full, anyAccess: full || checkBasic())
        }
        let trusted = checkBasic()
        return AccessState(fullAccess: trusted, anyAccess: trusted)
    }

    static func reconcileWindowCandidates<Element>(
        cached: [WindowCandidate<Element>],
        active: [WindowCandidate<Element>],
        liveWindowIDs: Set<CGWindowID>?,
        elementsEqual: (Element, Element) -> Bool
    ) -> [ReconciledWindow<Element>] {
        func isValidWindow(_ candidate: WindowCandidate<Element>) -> Bool {
            if let role = candidate.role, role != kAXWindowRole { return false }
            guard candidate.subrole == kAXStandardWindowSubrole || candidate.subrole == kAXDialogSubrole else { return false }
            if !candidate.minimized, let size = candidate.size, size.width <= 1 || size.height <= 1 { return false }
            return true
        }

        func matches(_ lhs: WindowCandidate<Element>, _ rhs: WindowCandidate<Element>) -> Bool {
            if let a = lhs.windowID, let b = rhs.windowID, a != 0, b != 0, a == b {
                return true
            }
            return elementsEqual(lhs.element, rhs.element)
        }

        var activeValid: [WindowCandidate<Element>] = []
        for candidate in active where isValidWindow(candidate) {
            if !activeValid.contains(where: { matches($0, candidate) }) {
                activeValid.append(candidate)
            }
        }

        var consumedActive = Set<Int>()
        var accepted: [WindowCandidate<Element>] = []
        var result: [ReconciledWindow<Element>] = []

        for candidate in cached {
            if let activeIndex = activeValid.firstIndex(where: { matches($0, candidate) }) {
                guard consumedActive.insert(activeIndex).inserted else { continue }
                let fresh = activeValid[activeIndex]
                accepted.append(fresh)
                result.append(ReconciledWindow(
                    element: fresh.element,
                    windowID: fresh.windowID,
                    minimized: fresh.minimized,
                    cachedID: candidate.cachedID
                ))
                continue
            }
            guard isValidWindow(candidate) else { continue }
            if let liveWindowIDs {
                guard let wid = candidate.windowID, wid != 0, liveWindowIDs.contains(wid) else { continue }
            }
            guard !accepted.contains(where: { matches($0, candidate) }) else { continue }
            accepted.append(candidate)
            result.append(ReconciledWindow(
                element: candidate.element,
                windowID: candidate.windowID,
                minimized: candidate.minimized,
                cachedID: candidate.cachedID
            ))
        }

        for (index, fresh) in activeValid.enumerated() where !consumedActive.contains(index) {
            result.append(ReconciledWindow(
                element: fresh.element,
                windowID: fresh.windowID,
                minimized: fresh.minimized,
                cachedID: fresh.cachedID
            ))
        }

        return result
    }

    private static func checkTrustedForAllApplications(prompt: Bool) -> Bool {
        var options: [String: Any] = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: prompt]
        if let target = allAppsTarget {
            options[target.key] = target.value
        }
        return AXIsProcessTrustedWithOptions(options as CFDictionary)
    }

    private static func logAXError(_ action: String, pid: pid_t, windowId: Int, error: AXError) {
        Log.write("warn", "window \(action) failed (pid=\(pid) window=\(windowId) axError=\(error.rawValue))")
    }

    private func refreshAll() {
        everythingDirty = true
        scheduleRefresh()
    }

    private func markDirty(_ pid: pid_t) {
        dirtyPids.insert(pid)
        scheduleRefresh()
    }

    private func scheduleRefresh() {
        guard active, !refreshScheduled else { return }
        refreshScheduled = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in
            guard let self else { return }
            self.refreshScheduled = false
            if self.reservedBottom != ReservedBottom() && NSEvent.pressedMouseButtons != 0 {
                self.scheduleRefresh()
            } else {
                self.refresh()
            }
        }
    }

    private func refresh() {
        guard active else { return }
        let running = NSWorkspace.shared.runningApplications.filter { $0.activationPolicy == .regular && !$0.isTerminated }
        let runningPids = Set(running.map(\.processIdentifier))
        let hiddenPids = Set(running.filter(\.isHidden).map(\.processIdentifier))
        let activePid = Self.resolveActivePid(
            frontPid: NSWorkspace.shared.frontmostApplication?.processIdentifier,
            ownPid: ProcessInfo.processInfo.processIdentifier,
            lastActiveRegularPid: lastActiveRegularPid,
            runningPids: runningPids,
            hiddenPids: hiddenPids
        )
        lastActiveRegularPid = activePid

        let apps = running.map { app in
            RunningAppSnapshot(
                pid: app.processIdentifier,
                name: app.localizedName ?? "",
                path: app.bundleURL?.path ?? "",
                active: app.processIdentifier == activePid,
                hidden: app.isHidden,
                windows: []
            )
        }
        let access = Self.accessState(
            hasAllAppsTarget: Self.allAppsTarget != nil,
            checkAllApps: { Self.checkTrustedForAllApplications(prompt: false) },
            checkBasic: { AXIsProcessTrusted() }
        )
        if (access.anyAccess && !lastHadAnyAccess) || (access.fullAccess && !lastHadFullAccess) {
            everythingDirty = true
            resetObserverRetries()
        }
        lastHadAnyAccess = access.anyAccess
        lastHadFullAccess = access.fullAccess

        let changedPids = everythingDirty ? nil : dirtyPids
        everythingDirty = false
        dirtyPids.removeAll()
        let layout = currentLayout()

        accessibilityQueue.async { [self] in
            for pid in trackedApps.keys where !access.anyAccess || !runningPids.contains(pid) {
                untrack(pid)
            }
            var snapshot = WindowsSnapshot(trusted: access.fullAccess, apps: apps)
            if access.anyAccess {
                let liveWindowIDsByPid = Self.liveCGWindowIDsByPid()
                for index in apps.indices {
                    let pid = apps[index].pid
                    if changedPids?.contains(pid) != false || trackedApps[pid] == nil {
                        let liveIDs = liveWindowIDsByPid.map { $0[pid] ?? [] }
                        readWindows(of: pid, layout: layout, liveWindowIDs: liveIDs)
                    }
                    snapshot.apps[index].windows = trackedApps[pid]!.windows.map(\.snapshot)
                }
            }
            DispatchQueue.main.async { self.publish(snapshot) }
        }
    }

    private static func liveCGWindowIDsByPid() -> [pid_t: Set<CGWindowID>]? {
        guard axGetWindow != nil,
              let infoList = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]] else {
            return nil
        }
        var result: [pid_t: Set<CGWindowID>] = [:]
        for info in infoList {
            guard let pid = info[kCGWindowOwnerPID as String] as? pid_t,
                  let wid = info[kCGWindowNumber as String] as? CGWindowID else { continue }
            result[pid, default: []].insert(wid)
        }
        return result
    }

    private func publish(_ snapshot: WindowsSnapshot) {
        guard publishesUpdates, snapshot != lastSnapshot else { return }
        lastSnapshot = snapshot
        onUpdate?(snapshot)
    }

    private func readWindows(of pid: pid_t, layout: DesktopLayout, liveWindowIDs: Set<CGWindowID>?) {
        var app = trackedApps[pid] ?? TrackedApp(element: AXUIElementCreateApplication(pid))
        if app.observer == nil && app.attachAttempts < Self.maxAttachAttempts {
            app.observer = makeObserver(for: app.element, pid: pid)
            app.attachAttempts += 1
            if app.observer == nil {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in self?.markDirty(pid) }
            }
        }

        let focusedWindow = copyValue(app.element, kAXFocusedWindowAttribute).flatMap {
            CFGetTypeID($0) == AXUIElementGetTypeID() ? ($0 as! AXUIElement) : nil
        }
        let focusedWindowID = focusedWindow.flatMap(windowID(of:))
        let windowsOnActiveSpace = copyValue(app.element, kAXWindowsAttribute) as? [AXUIElement] ?? []

        let cachedCandidates = app.windows.map { known in
            makeCandidate(known.element, cachedID: known.snapshot.id)
        }
        var activeCandidates = windowsOnActiveSpace.map { makeCandidate($0, cachedID: nil) }
        if let focusedWindow {
            activeCandidates.append(makeCandidate(focusedWindow, cachedID: nil))
        }

        let reconciled = Self.reconcileWindowCandidates(
            cached: cachedCandidates,
            active: activeCandidates,
            liveWindowIDs: liveWindowIDs,
            elementsEqual: { CFEqual($0, $1) }
        )

        let previousWindows = app.windows
        app.windows = reconciled.map { entry in
            let element = entry.element
            let known = entry.cachedID.flatMap { id in previousWindows.first(where: { $0.snapshot.id == id }) }
            let id: Int
            if let cachedID = entry.cachedID {
                id = cachedID
            } else {
                id = nextWindowID
                nextWindowID += 1
            }

            var observedWindow = known.map { $0.observedWindow && CFEqual($0.element, element) } ?? false
            if !observedWindow, let observer = app.observer {
                for notification in Self.windowNotifications {
                    observe(notification, on: element, with: observer)
                }
                observedWindow = true
            }

            let isFocused = focusedWindow.map { focused in
                CFEqual(focused, element) || (focusedWindowID != nil && focusedWindowID == entry.windowID)
            } ?? false
            let windowFrame = frame(of: element)
            let bounds = windowFrame.map {
                [Double($0.origin.x), Double($0.origin.y), Double($0.size.width), Double($0.size.height)]
            }
            let displayId = windowFrame.flatMap { layout.displayID(containing: $0) }
            let window = WindowSnapshot(
                id: id,
                cgWindowId: entry.windowID,
                title: copyValue(element, kAXTitleAttribute) as? String ?? "",
                focused: isFocused,
                minimized: entry.minimized,
                fullscreen: copyValue(element, "AXFullScreen") as? Bool ?? false,
                bounds: bounds,
                displayId: displayId
            )
            let canOverlap = !window.minimized && !window.fullscreen
            let overlap = canOverlap ? clearReservedSpace(element, current: windowFrame, pid: pid, previous: known?.overlap, layout: layout) : nil
            return TrackedWindow(element: element, snapshot: window, overlap: overlap, observedWindow: observedWindow)
        }
        if let observer = app.observer {
            for old in previousWindows where old.observedWindow {
                let retained = app.windows.contains { CFEqual($0.element, old.element) }
                if !retained {
                    for notification in Self.windowNotifications {
                        AXObserverRemoveNotification(observer, old.element, notification as CFString)
                    }
                }
            }
        }
        trackedApps[pid] = app
    }

    private func makeCandidate(
        _ element: AXUIElement,
        cachedID: Int?
    ) -> WindowCandidate<AXUIElement> {
        WindowCandidate(
            element: element,
            windowID: windowID(of: element),
            role: copyValue(element, kAXRoleAttribute) as? String,
            subrole: copyValue(element, kAXSubroleAttribute) as? String,
            minimized: copyValue(element, kAXMinimizedAttribute) as? Bool ?? false,
            size: size(of: element),
            cachedID: cachedID
        )
    }

    private func windowID(of element: AXUIElement) -> CGWindowID? {
        guard let fn = Self.axGetWindow else { return nil }
        var wid: CGWindowID = 0
        guard fn(element, &wid) == .success, wid != 0 else { return nil }
        return wid
    }

    private func size(of element: AXUIElement) -> CGSize? {
        guard let sizeValue = copyValue(element, kAXSizeAttribute),
              CFGetTypeID(sizeValue) == AXValueGetTypeID() else { return nil }
        var size = CGSize.zero
        guard AXValueGetValue(sizeValue as! AXValue, .cgSize, &size) else { return nil }
        return size
    }

    private func clearReservedSpace(
        _ element: AXUIElement,
        current: CGRect?,
        pid: pid_t,
        previous: Overlap?,
        layout: DesktopLayout
    ) -> Overlap? {
        guard !layout.usableAreas.isEmpty, let current else { return nil }
        let index = layout.areaIndex(containing: current)
        let limit = layout.usableAreas[index].maxY
        let endsInReservedSpace = current.maxY > limit + 1 && current.maxY <= layout.displayBottoms[index] + 1
        guard layout.reservedBottoms[index] > 0, endsInReservedSpace, current.minY < limit - 100 else { return nil }

        guard var overlap = previous, overlap.frame == current else {
            DispatchQueue.main.asyncAfter(deadline: .now() + Self.fullscreenTransitionTime) { [weak self] in
                self?.markDirty(pid)
            }
            return Overlap(frame: current, since: Date())
        }
        if !overlap.corrected && Date().timeIntervalSince(overlap.since) >= Self.fullscreenTransitionTime {
            setSize(element, CGSize(width: current.width, height: limit - current.minY))
            overlap.corrected = true
        }
        return overlap
    }

    private func currentLayout() -> DesktopLayout {
        let screens = NSScreen.screens
        let primaryHeight = screens.first?.frame.height ?? 0
        let displayIDs = screens.map { NotchMetrics.displayID(for: $0) }
        let displayFrames = screens.map { screen in
            CGRect(
                x: screen.frame.minX,
                y: primaryHeight - screen.frame.maxY,
                width: screen.frame.width,
                height: screen.frame.height
            )
        }
        let reservedBottoms = screens.enumerated().map { index, _ -> CGFloat in
            let displayID = displayIDs[index]
            if FullscreenSpace.isShowing(on: displayID) { return CGFloat(0) }
            let base = index == 0 ? reservedBottom.primary : reservedBottom.otherDisplays
            return max(base, reservedBottom.perDisplay[displayID] ?? 0)
        }
        let areas = zip(screens, reservedBottoms).map { screen, reserved in
            let visible = screen.visibleFrame
            let bottom = max(visible.minY, screen.frame.minY + reserved)
            return CGRect(
                x: visible.minX,
                y: primaryHeight - visible.maxY,
                width: visible.width,
                height: visible.maxY - bottom
            )
        }
        return DesktopLayout(
            displayIDs: displayIDs,
            displayFrames: displayFrames,
            usableAreas: areas,
            displayBottoms: screens.map { primaryHeight - $0.frame.minY },
            reservedBottoms: reservedBottoms
        )
    }

    private func makeObserver(for app: AXUIElement, pid: pid_t) -> AXObserver? {
        var created: AXObserver?
        let callback: AXObserverCallback = { _, element, _, context in
            let monitor = Unmanaged<WindowMonitor>.fromOpaque(context!).takeUnretainedValue()
            var pid: pid_t = 0
            if AXUIElementGetPid(element, &pid) == .success, pid != 0 {
                monitor.markDirty(pid)
            } else {
                monitor.refreshAll()
            }
        }
        guard AXObserverCreate(pid, callback, &created) == .success, let observer = created else { return nil }
        var attached = false
        for notification in Self.appNotifications {
            if observe(notification, on: app, with: observer) {
                attached = true
            }
        }
        guard attached else { return nil }
        CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(observer), .commonModes)
        return observer
    }

    @discardableResult
    private func observe(_ notification: String, on element: AXUIElement, with observer: AXObserver) -> Bool {
        let context = Unmanaged.passUnretained(self).toOpaque()
        return AXObserverAddNotification(observer, element, notification as CFString, context) == .success
    }

    private func resetObserverRetries() {
        accessibilityQueue.async { [self] in
            for pid in trackedApps.keys where trackedApps[pid]?.observer == nil {
                trackedApps[pid]?.attachAttempts = 0
            }
        }
    }

    private func untrack(_ pid: pid_t) {
        guard let app = trackedApps.removeValue(forKey: pid) else { return }
        if let observer = app.observer {
            for window in app.windows where window.observedWindow {
                for notification in Self.windowNotifications {
                    AXObserverRemoveNotification(observer, window.element, notification as CFString)
                }
            }
            CFRunLoopRemoveSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(observer), .commonModes)
        }
    }

    private func copyValue(_ element: AXUIElement, _ attribute: String) -> CFTypeRef? {
        var value: CFTypeRef?
        AXUIElementCopyAttributeValue(element, attribute as CFString, &value)
        return value
    }

    @discardableResult
    private func set(_ element: AXUIElement, _ attribute: String, _ value: CFTypeRef) -> AXError {
        AXUIElementSetAttributeValue(element, attribute as CFString, value)
    }

    private func frame(of element: AXUIElement) -> CGRect? {
        guard let positionValue = copyValue(element, kAXPositionAttribute),
              CFGetTypeID(positionValue) == AXValueGetTypeID(),
              let sizeValue = copyValue(element, kAXSizeAttribute),
              CFGetTypeID(sizeValue) == AXValueGetTypeID() else { return nil }
        var frame = CGRect.zero
        guard AXValueGetValue(positionValue as! AXValue, .cgPoint, &frame.origin),
              AXValueGetValue(sizeValue as! AXValue, .cgSize, &frame.size) else { return nil }
        return frame
    }

    private func setSize(_ element: AXUIElement, _ size: CGSize) {
        var size = size
        guard let value = AXValueCreate(.cgSize, &size) else { return }
        set(element, kAXSizeAttribute, value)
    }

    private func move(_ element: AXUIElement, to frame: CGRect) {
        var origin = frame.origin
        setSize(element, frame.size)
        if let value = AXValueCreate(.cgPoint, &origin) {
            set(element, kAXPositionAttribute, value)
        }
        setSize(element, frame.size)
    }
}

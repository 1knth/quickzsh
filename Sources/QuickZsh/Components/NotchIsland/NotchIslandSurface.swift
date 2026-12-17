import AppKit
import CoreGraphics
import Foundation

final class IslandPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect {
        frameRect
    }
}

final class NotchIslandSurface: NSObject {
    let id: String
    var onEvent: ((_ surfaceId: String, _ handlerId: String, _ value: Double?) -> Void)?

    private var spec: NotchIslandSpec
    private var tabs: [NotchTabSpec]
    private var metrics: NotchMetrics
    private let panel: IslandPanel
    private let islandView: NotchIslandView
    private let clock = DisplayClock()
    private let spotify: SpotifyService
    private let weather: WeatherService
    private let timer: TimerService
    private let menuBarGuard = MenuBarGuard()

    private var activeTabID: String = "music"
    private var modeSource: String = "auto"
    private var lastNonOffTabID: String = "music"
    private var expansion: IslandExpansion = .idle
    private var wasPlaying = false
    private var spotifyStarted = false
    private var weatherStarted = false

    private var globalMonitor: Any?
    private var localMonitor: Any?
    private var screenObserver: NSObjectProtocol?
    private var hoverInWork: DispatchWorkItem?
    private var hoverOutWork: DispatchWorkItem?
    private var noticeWork: DispatchWorkItem?
    private var timerPeekWork: DispatchWorkItem?
    private var safetyTimer: Timer?
    private var pinnedByControl = false

    private let modePath: String
    private let windowHeight: CGFloat = 156
    private var cgDisplayBounds: CGRect = .zero
    private var primaryScreenHeight: CGFloat = 956

    init(id: String, spec: NotchIslandSpec) {
        self.id = id
        self.spec = spec
        self.tabs = Self.normalizedTabs(from: spec)
        let initialMetrics = NotchMetrics.current()
        self.metrics = initialMetrics
        self.modePath = "\(NSTemporaryDirectory())quickzsh-\(id)-\(getuid()).mode"

        self.spotify = SpotifyService(envPath: spec.spotifyEnvPath)
        self.weather = WeatherService(config: spec.weather)
        self.timer = TimerService(presets: spec.timerPresets)

        let frame = Self.panelFrame(for: initialMetrics, height: windowHeight)
        self.panel = IslandPanel(
            contentRect: frame,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        self.islandView = NotchIslandView(
            frame: CGRect(origin: .zero, size: frame.size),
            metrics: initialMetrics,
            notchCenterLocal: initialMetrics.notchCenterX - frame.minX
        )

        super.init()

        refreshDisplayGeometryCache()
        self.activeTabID = spec.defaultMode ?? tabs.first?.id ?? "music"
        self.lastNonOffTabID = tabs.first(where: { !$0.isOff })?.id ?? activeTabID

        configurePanel()
        if spec.defaultMode == nil {
            loadMode()
        }
        ensureValidActiveTab()
        wireCallbacks()
    }

    private static func normalizedTabs(from spec: NotchIslandSpec) -> [NotchTabSpec] {
        if let tabs = spec.tabs, !tabs.isEmpty {
            return tabs
        }
        return [
            NotchTabSpec(id: "music", builtin: "music"),
            NotchTabSpec(id: "weather", builtin: "weather"),
            NotchTabSpec(id: "timer", builtin: "timer"),
            NotchTabSpec(id: "off", builtin: "off")
        ]
    }

    private static func panelFrame(for m: NotchMetrics, height: CGFloat) -> CGRect {
        let w = floor(min(max(m.screenFrame.width - 16, 400), 780))
        let x = round(m.notchCenterX - w / 2)
        let y = m.screenFrame.maxY - height
        return CGRect(x: x, y: y, width: w, height: height)
    }

    private func configurePanel() {
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        panel.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.mainMenuWindow)) + 3)
        panel.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenAuxiliary]
        panel.hidesOnDeactivate = false
        panel.ignoresMouseEvents = true
        panel.acceptsMouseMovedEvents = true
        panel.contentView = islandView
        panel.orderFrontRegardless()
    }

    private func wireCallbacks() {
        clock.setDisplay(metrics.displayID)
        clock.onTick = { [weak self] dt in
            guard let self else { return }
            let keepGoing = self.islandView.step(dt: dt)
            if !keepGoing {
                self.clock.stop()
            }
        }

        islandView.onNeedAnimation = { [weak self] in
            self?.ensureAnimating()
        }

        islandView.onToggleExpand = { [weak self] point in
            guard let self else { return }
            self.pinnedByControl = false
            if self.expansion == .panel {
                let inPeek = point.y <= 54
                self.setExpansion(inPeek ? .peek : .idle)
            } else {
                self.setExpansion(.panel)
            }
        }

        islandView.onSelectTab = { [weak self] nextID in
            self?.selectTab(nextID, byUser: true)
        }

        islandView.onMusicAction = { [weak self] action in
            guard let self else { return }
            switch action {
            case .prev: self.spotify.previousTrack()
            case .play: self.spotify.togglePlayPause()
            case .next: self.spotify.nextTrack()
            default: break
            }
        }

        islandView.onSeek = { [weak self] ms in
            self?.spotify.seek(toMs: ms)
        }

        islandView.onVolumeDragBegan = { [weak self] in
            self?.spotify.beginVolumeDrag()
        }

        islandView.onVolumeChange = { [weak self] pct in
            self?.spotify.setVolume(pct)
        }

        islandView.onVolumeDragEnded = { [weak self] in
            self?.spotify.endVolumeDrag()
        }

        islandView.onTimerToggle = { [weak self] in
            self?.timer.toggle()
        }

        islandView.onTimerReset = { [weak self] in
            self?.timer.reset()
        }

        islandView.onTimerPreset = { [weak self] mins in
            self?.timer.setPreset(minutes: mins)
        }

        islandView.onCustomEvent = { [weak self] handlerId, value in
            guard let self else { return }
            self.onEvent?(self.id, handlerId, value)
        }

        spotify.onChange = { [weak self] trackChanged in
            self?.handleSpotifyChange(trackChanged: trackChanged)
        }

        spotify.onNotice = { [weak self] message in
            self?.showNotice(message)
        }

        weather.onChange = { [weak self] in
            guard let self else { return }
            self.islandView.weather = self.weather.state
            self.syncViewState(animated: true)
        }

        timer.onChange = { [weak self] in
            guard let self else { return }
            self.islandView.timerPhase = self.timer.phase
            self.islandView.timerRemainingText = self.timer.formattedRemaining
            self.islandView.timerPresetMinutes = self.timer.presetMinutes
            self.islandView.timerPresetOptions = self.timer.presets
            self.syncViewState(animated: true)
        }

        timer.onFinished = { [weak self] in
            guard let self, let timerTab = self.tabs.first(where: { $0.builtinKind == "timer" }) else { return }
            if self.isActiveOff {
                self.lastNonOffTabID = timerTab.id
                self.saveMode()
            } else {
                self.activeTabID = timerTab.id
                self.modeSource = "auto"
                self.saveMode()
            }
            if self.expansion == .idle {
                self.setExpansion(.peek)
                self.timerPeekWork?.cancel()
                let work = DispatchWorkItem { [weak self] in
                    guard let self, self.expansion == .peek, !self.isPointerInIsland() else { return }
                    self.setExpansion(.idle)
                }
                self.timerPeekWork = work
                DispatchQueue.main.asyncAfter(deadline: .now() + 2.5, execute: work)
            } else {
                self.syncViewState(animated: true)
            }
        }
    }

    func start() {
        islandView.tabs = tabs
        islandView.theme = spec.theme
        islandView.weather = weather.state
        islandView.timerPhase = timer.phase
        islandView.timerRemainingText = timer.formattedRemaining
        islandView.timerPresetMinutes = timer.presetMinutes
        islandView.timerPresetOptions = timer.presets
        syncViewState(animated: false)

        syncBuiltinServices()
        installEventMonitors()
        screenObserver = NotificationCenter.default.addObserver(
            forName: NSApplication.didChangeScreenParametersNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.reanchorForScreenChange()
        }
    }

    func update(spec next: NotchIslandSpec) {
        self.spec = next
        self.tabs = Self.normalizedTabs(from: next)
        spotify.configure(envPath: next.spotifyEnvPath)
        weather.configure(next.weather)
        timer.configure(presets: next.timerPresets)
        ensureValidActiveTab()
        syncBuiltinServices()

        islandView.tabs = tabs
        islandView.theme = next.theme
        islandView.timerPresetOptions = timer.presets
        syncViewState(animated: true)
    }

    func shutdown() {
        clock.stop()
        spotify.stop()
        weather.stop()
        timer.stop()
        menuBarGuard.restore()
        safetyTimer?.invalidate()
        safetyTimer = nil
        hoverInWork?.cancel()
        hoverOutWork?.cancel()
        noticeWork?.cancel()
        timerPeekWork?.cancel()
        if let globalMonitor { NSEvent.removeMonitor(globalMonitor) }
        if let localMonitor { NSEvent.removeMonitor(localMonitor) }
        if let screenObserver { NotificationCenter.default.removeObserver(screenObserver) }
        panel.orderOut(nil)
    }

    private func syncBuiltinServices() {
        let hasMusic = tabs.contains(where: { $0.builtinKind == "music" })
        let hasWeather = tabs.contains(where: { $0.builtinKind == "weather" })
        if hasMusic && !spotifyStarted {
            spotifyStarted = true
            spotify.start()
        } else if !hasMusic && spotifyStarted {
            spotifyStarted = false
            spotify.stop()
        }
        if hasWeather && !weatherStarted {
            weatherStarted = true
            weather.start()
        } else if !hasWeather && weatherStarted {
            weatherStarted = false
            weather.stop()
        }
    }

    private func ensureValidActiveTab() {
        if !tabs.contains(where: { $0.id == activeTabID }) {
            activeTabID = spec.defaultMode.flatMap { id in tabs.contains(where: { $0.id == id }) ? id : nil } ?? tabs.first?.id ?? "music"
        }
        if !tabs.contains(where: { $0.id == lastNonOffTabID && !$0.isOff }) {
            lastNonOffTabID = tabs.first(where: { !$0.isOff })?.id ?? activeTabID
        }
    }

    private var isActiveOff: Bool {
        tabs.first(where: { $0.id == activeTabID })?.isOff ?? false
    }

    private func ensureAnimating() {
        if !clock.isRunning {
            clock.start()
        }
    }

    private func refreshDisplayGeometryCache() {
        cgDisplayBounds = CGDisplayBounds(metrics.displayID)
        primaryScreenHeight = NSScreen.screens.first?.frame.height ?? metrics.screenFrame.height
    }

    private func reanchorForScreenChange() {
        metrics = NotchMetrics.current()
        refreshDisplayGeometryCache()
        clock.setDisplay(metrics.displayID)
        let frame = Self.panelFrame(for: metrics, height: windowHeight)
        panel.setFrame(frame, display: true)
        islandView.metrics = metrics
        islandView.notchCenterLocal = metrics.notchCenterX - frame.minX
        islandView.frame = CGRect(origin: .zero, size: frame.size)
        syncViewState(animated: false)
    }

    private func installEventMonitors() {
        globalMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.mouseMoved, .leftMouseDragged, .leftMouseUp]) { [weak self] _ in
            self?.handlePointerEvent()
        }
        localMonitor = NSEvent.addLocalMonitorForEvents(matching: [.mouseMoved, .leftMouseDragged, .leftMouseUp]) { [weak self] event in
            self?.handlePointerEvent()
            return event
        }
    }

    private func pointerInView(from mouse: CGPoint = NSEvent.mouseLocation) -> CGPoint {
        CGPoint(x: mouse.x - panel.frame.minX, y: panel.frame.maxY - mouse.y)
    }

    private func isPointerInIsland(margin: CGFloat = 0, point: CGPoint? = nil) -> Bool {
        let p = point ?? pointerInView()
        let rect = islandView.currentPillRect.union(islandView.targetPillRect)
        let hit = CGRect(
            x: rect.minX - margin,
            y: 0,
            width: rect.width + margin * 2,
            height: rect.height + margin
        )
        return p.y >= 0 && hit.contains(p)
    }

    private func handlePointerEvent() {
        let mouse = NSEvent.mouseLocation
        let p = pointerInView(from: mouse)
        if expansion == .idle && !menuBarGuard.isArmed && !islandView.isDragging && (p.y > 160 || p.y < -10) {
            if !panel.ignoresMouseEvents {
                panel.ignoresMouseEvents = true
            }
            if hoverInWork != nil {
                hoverInWork?.cancel()
                hoverInWork = nil
            }
            return
        }
        let activeMargin: CGFloat = expansion == .idle ? 2 : 8
        let inside = isPointerInIsland(margin: activeMargin, point: p)
        let shouldCapture = inside || islandView.isDragging

        if panel.ignoresMouseEvents == shouldCapture {
            panel.ignoresMouseEvents = !shouldCapture
        }

        if p.y < 125 || menuBarGuard.isArmed {
            updateMenuBarGuard(mouse: mouse)
        }

        if inside {
            hoverOutWork?.cancel()
            hoverOutWork = nil
            islandView.updateHover(at: p)

            if expansion == .idle && hoverInWork == nil {
                let work = DispatchWorkItem { [weak self] in
                    guard let self else { return }
                    self.hoverInWork = nil
                    if self.expansion == .idle && self.isPointerInIsland(margin: 2) {
                        self.pinnedByControl = false
                        self.setExpansion(.peek)
                    }
                }
                hoverInWork = work
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.014, execute: work)
            }
        } else {
            hoverInWork?.cancel()
            hoverInWork = nil
            if !islandView.isDragging {
                islandView.updateHover(at: nil)
                if expansion != .idle && !pinnedByControl && hoverOutWork == nil {
                    let delay: TimeInterval = expansion == .peek ? 0.11 : 0.24
                    let work = DispatchWorkItem { [weak self] in
                        guard let self else { return }
                        self.hoverOutWork = nil
                        if self.expansion != .idle && !self.islandView.isDragging && !self.pinnedByControl && !self.isPointerInIsland(margin: 8) {
                            self.setExpansion(.idle)
                        }
                    }
                    hoverOutWork = work
                    DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work)
                }
            }
        }
    }

    private func updateMenuBarGuard(mouse: CGPoint) {
        let cgPt = CGPoint(x: mouse.x, y: primaryScreenHeight - mouse.y)
        let cgBounds = cgDisplayBounds
        let pill = islandView.currentPillRect.union(islandView.targetPillRect)
        let offsetX = panel.frame.minX - metrics.screenFrame.minX
        let left = cgBounds.origin.x + offsetX + pill.minX
        let right = cgBounds.origin.x + offsetX + pill.maxX
        menuBarGuard.update(pointerTopLeft: cgPt, displayBounds: cgBounds, islandLeft: left, islandRight: right)
    }

    private func setExpansion(_ next: IslandExpansion) {
        guard next != expansion else { return }
        expansion = next
        syncSafetyTimer()
        syncViewState(animated: true)
        if next == .idle {
            islandView.updateHover(at: nil)
        }
    }

    private func syncSafetyTimer() {
        if expansion != .idle {
            if safetyTimer == nil {
                safetyTimer = Timer.scheduledTimer(withTimeInterval: 0.12, repeats: true) { [weak self] _ in
                    self?.handlePointerEvent()
                }
            }
        } else {
            safetyTimer?.invalidate()
            safetyTimer = nil
        }
    }

    private func handleSpotifyChange(trackChanged: Bool) {
        let playing = spotify.state.isPlaying
        if let musicTab = tabs.first(where: { $0.builtinKind == "music" }) {
            let activeSel = isActiveOff ? lastNonOffTabID : activeTabID
            if playing && !wasPlaying && activeSel != musicTab.id && modeSource != "user-play" {
                if isActiveOff {
                    lastNonOffTabID = musicTab.id
                } else {
                    activeTabID = musicTab.id
                    modeSource = "auto"
                }
                saveMode()
            }
        }
        wasPlaying = playing

        islandView.track = spotify.state
        islandView.updateArtwork(spotify.albumArt, animatePop: trackChanged && spotify.albumArt != nil)
        syncViewState(animated: true)
    }

    private func selectTab(_ nextID: String, byUser: Bool) {
        guard let target = tabs.first(where: { $0.id == nextID }) else { return }
        if byUser {
            modeSource = spotify.state.isPlaying ? "user-play" : "user-idle"
        }
        if target.isOff {
            if !isActiveOff { lastNonOffTabID = activeTabID }
            activeTabID = target.id
        } else {
            activeTabID = target.id
            lastNonOffTabID = target.id
        }
        saveMode()
        syncViewState(animated: true)
    }

    private func resolveContentKind() -> IslandContentKind {
        let effectiveID = isActiveOff ? lastNonOffTabID : activeTabID
        guard let tab = tabs.first(where: { $0.id == effectiveID }) else {
            return spotify.state.hasTrack ? .music : .none
        }
        switch tab.builtinKind {
        case "weather": return .weather
        case "timer": return .timer
        case "music": return spotify.state.hasTrack ? .music : .none
        case "off": return .none
        default: return .custom(tab.id)
        }
    }

    private func syncViewState(animated: Bool) {
        islandView.expansion = expansion
        islandView.activeTabID = activeTabID
        islandView.contentKind = resolveContentKind()
        islandView.syncTargets(animated: animated)
        ensureAnimating()
    }

    private func showNotice(_ message: String) {
        noticeWork?.cancel()
        islandView.noticeText = message
        islandView.refreshContentTexts()
        ensureAnimating()

        let work = DispatchWorkItem { [weak self] in
            guard let self else { return }
            self.islandView.noticeText = nil
            self.islandView.refreshContentTexts()
            self.ensureAnimating()
        }
        noticeWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5, execute: work)
    }

    private func loadMode() {
        guard let text = try? String(contentsOfFile: modePath, encoding: .utf8) else { return }
        let parts = text.trimmingCharacters(in: .whitespacesAndNewlines).split(separator: " ")
        if let first = parts.first {
            activeTabID = String(first)
        }
        if parts.count >= 2 {
            modeSource = String(parts[1])
        }
        if parts.count >= 3 {
            lastNonOffTabID = String(parts[2])
        } else if !isActiveOff {
            lastNonOffTabID = activeTabID
        }
    }

    private func saveMode() {
        let line: String
        if isActiveOff {
            line = "\(activeTabID) \(modeSource) \(lastNonOffTabID)\n"
        } else {
            line = "\(activeTabID) \(modeSource)\n"
        }
        try? line.write(toFile: modePath, atomically: true, encoding: .utf8)
    }

    func statusSummary() -> String {
        let f = panel.frame
        let p = islandView.currentPillRect
        let tabList = tabs.map(\.id).joined(separator: ",")
        return "\(id) [notch-island] mode=\(activeTabID) tabs=\(tabList) exp=\(expansion) panel=(\(Int(f.minX)),\(Int(f.minY)),\(Int(f.width)),\(Int(f.height))) pill=(\(Int(p.width))x\(Int(p.height))) track=\(spotify.state.title.isEmpty ? "none" : spotify.state.title)"
    }

    func handleControl(_ args: [String]) -> String {
        guard let cmd = args.first else { return statusSummary() }
        switch cmd {
        case "peek":
            pinnedByControl = true
            setExpansion(.peek)
            return "ok peek"
        case "panel":
            pinnedByControl = true
            setExpansion(.panel)
            return "ok panel"
        case "idle":
            pinnedByControl = false
            setExpansion(.idle)
            return "ok idle"
        case "mode", "tab":
            if args.count >= 2, tabs.contains(where: { $0.id == args[1] }) {
                selectTab(args[1], byUser: true)
                return "ok mode=\(args[1])"
            }
            return "err bad mode (available: \(tabs.map(\.id).joined(separator: ", ")))"
        case "refresh":
            spotify.poll(force: true)
            weather.fetch()
            return "ok refresh"
        case "status":
            return statusSummary()
        default:
            return "err unknown command '\(cmd)'"
        }
    }
}

extension NotchTabSpec {
    var builtinKind: String? {
        if let builtin, !builtin.isEmpty { return builtin }
        if idle == nil && peek == nil && panel == nil {
            switch id {
            case "music", "weather", "timer", "off": return id
            default: return nil
            }
        }
        return nil
    }

    var isOff: Bool {
        builtinKind == "off"
    }
}

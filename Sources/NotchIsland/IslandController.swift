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

final class IslandController: NSObject {
    private var metrics: NotchMetrics
    private let panel: IslandPanel
    private let islandView: IslandView
    private let clock = DisplayClock()
    private let spotify = SpotifyService()
    private let weather = WeatherService()
    private let timer = TimerService()
    private let menuBarGuard = MenuBarGuard()
    private var controlServer: ControlServer?

    private var mode: IslandMode = .music
    private var modeSource: String = "auto"
    private var lastNonOffMode: IslandMode = .music
    private var expansion: IslandExpansion = .idle
    private var wasPlaying = false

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

    override init() {
        let initialMetrics = NotchMetrics.current()
        self.metrics = initialMetrics
        self.modePath = "\(NSTemporaryDirectory())sketchybar-music-\(getuid()).mode"

        let frame = Self.panelFrame(for: initialMetrics, height: windowHeight)
        self.panel = IslandPanel(
            contentRect: frame,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        self.islandView = IslandView(
            frame: CGRect(origin: .zero, size: frame.size),
            metrics: initialMetrics,
            notchCenterLocal: initialMetrics.notchCenterX - frame.minX
        )

        super.init()

        configurePanel()
        loadMode()
        wireCallbacks()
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

        islandView.onSelectMode = { [weak self] next in
            self?.selectMode(next, byUser: true)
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
            self.syncViewState(animated: true)
        }

        timer.onFinished = { [weak self] in
            guard let self else { return }
            if self.mode == .off {
                self.lastNonOffMode = .timer
                self.saveMode()
            } else {
                self.mode = .timer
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
        islandView.weather = weather.state
        islandView.timerPhase = timer.phase
        islandView.timerRemainingText = timer.formattedRemaining
        islandView.timerPresetMinutes = timer.presetMinutes
        syncViewState(animated: false)

        spotify.start()
        weather.start()

        installEventMonitors()
        screenObserver = NotificationCenter.default.addObserver(
            forName: NSApplication.didChangeScreenParametersNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.reanchorForScreenChange()
        }

        controlServer = ControlServer { [weak self] args in
            self?.handleControl(args) ?? "err"
        }
        controlServer?.start()
    }

    func shutdown() {
        clock.stop()
        spotify.stop()
        weather.stop()
        timer.stop()
        menuBarGuard.restore()
        controlServer?.stop()
        safetyTimer?.invalidate()
        if let globalMonitor { NSEvent.removeMonitor(globalMonitor) }
        if let localMonitor { NSEvent.removeMonitor(localMonitor) }
        if let screenObserver { NotificationCenter.default.removeObserver(screenObserver) }
    }

    private func ensureAnimating() {
        if !clock.isRunning {
            clock.start()
        }
    }

    private func reanchorForScreenChange() {
        metrics = NotchMetrics.current()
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

    private func pointerInView() -> CGPoint {
        let p = NSEvent.mouseLocation
        return CGPoint(x: p.x - panel.frame.minX, y: panel.frame.maxY - p.y)
    }

    private func isPointerInIsland(margin: CGFloat = 0) -> Bool {
        let p = pointerInView()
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
        let p = pointerInView()
        let activeMargin: CGFloat = expansion == .idle ? 2 : 8
        let inside = isPointerInIsland(margin: activeMargin)
        let shouldCapture = inside || islandView.isDragging

        if panel.ignoresMouseEvents == shouldCapture {
            panel.ignoresMouseEvents = !shouldCapture
        }

        updateMenuBarGuard()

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

    private func updateMenuBarGuard() {
        guard let cgEv = CGEvent(source: nil) else { return }
        let cgPt = cgEv.location
        let cgBounds = CGDisplayBounds(metrics.displayID)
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
        let activeSel = mode == .off ? lastNonOffMode : mode
        if playing && !wasPlaying && activeSel != .music && modeSource != "user-play" {
            if mode == .off {
                lastNonOffMode = .music
            } else {
                mode = .music
                modeSource = "auto"
            }
            saveMode()
        }
        wasPlaying = playing

        islandView.track = spotify.state
        islandView.updateArtwork(spotify.albumArt, animatePop: trackChanged && spotify.albumArt != nil)
        syncViewState(animated: true)
    }

    private func selectMode(_ next: IslandMode, byUser: Bool) {
        if byUser {
            modeSource = spotify.state.isPlaying ? "user-play" : "user-idle"
        }
        if next == .off {
            if mode != .off { lastNonOffMode = mode }
            mode = .off
        } else {
            mode = next
            lastNonOffMode = next
        }
        saveMode()
        syncViewState(animated: true)
    }

    private func resolveContentKind() -> ContentKind {
        let effective = mode == .off ? lastNonOffMode : mode
        switch effective {
        case .weather: return .weather
        case .timer: return .timer
        case .music, .off: return spotify.state.hasTrack ? .music : .none
        }
    }

    private func syncViewState(animated: Bool) {
        islandView.expansion = expansion
        islandView.mode = mode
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
        if let first = parts.first, let m = IslandMode(rawValue: String(first)) {
            mode = m
        }
        if parts.count >= 2 {
            modeSource = String(parts[1])
        }
        if parts.count >= 3, let last = IslandMode(rawValue: String(parts[2])), last != .off {
            lastNonOffMode = last
        } else if mode != .off {
            lastNonOffMode = mode
        }
    }

    private func saveMode() {
        let line: String
        if mode == .off {
            line = "off \(modeSource) \(lastNonOffMode.rawValue)\n"
        } else {
            line = "\(mode.rawValue) \(modeSource)\n"
        }
        try? line.write(toFile: modePath, atomically: true, encoding: .utf8)
    }

    private func handleControl(_ args: [String]) -> String {
        guard let cmd = args.first else { return "ok" }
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
        case "mode":
            if args.count >= 2, let m = IslandMode(rawValue: args[1]) {
                selectMode(m, byUser: true)
                return "ok mode=\(m.rawValue)"
            }
            return "err bad mode"
        case "refresh":
            spotify.poll(force: true)
            weather.fetch()
            return "ok refresh"
        case "status":
            let f = panel.frame
            let p = islandView.currentPillRect
            return "pid=\(getpid()) mode=\(mode.rawValue) exp=\(expansion) kind=\(resolveContentKind()) screen=\(Int(metrics.screenFrame.width))x\(Int(metrics.screenFrame.height)) panel=(\(Int(f.minX)),\(Int(f.minY)),\(Int(f.width)),\(Int(f.height))) maxY=\(Int(f.maxY)) screenMaxY=\(Int(metrics.screenFrame.maxY)) pill=(\(Int(p.width))x\(Int(p.height))) track=\(spotify.state.title.isEmpty ? "none" : spotify.state.title)"
        case "quit":
            DispatchQueue.main.async { NSApp.terminate(nil) }
            return "ok quit"
        default:
            return "err unknown"
        }
    }
}

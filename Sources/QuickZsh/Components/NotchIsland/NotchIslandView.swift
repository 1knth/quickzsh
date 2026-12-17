import AppKit
import QuartzCore

enum IslandExpansion: Int, CaseIterable {
    case idle
    case peek
    case panel
}

enum IslandContentKind: Equatable {
    case music
    case none
    case weather
    case timer
    case custom(String)
}

enum HitZone: Equatable {
    case none
    case background
    case prev
    case play
    case next
    case timeline
    case volume
    case timerStart
    case timerReset
    case timerPreset(Int)
    case switcher(String)
    case custom
}

final class NotchIslandView: NSView {
    override var isFlipped: Bool { true }

    private let rootLayer = CALayer()
    private let shadowLayer = CAShapeLayer()
    private let pillLayer = CAShapeLayer()
    private let rimLayer = CAShapeLayer()
    private let contentLayer = CALayer()
    private let contentMaskLayer = CAShapeLayer()

    private let customContainer = CALayer()
    private let customTree: NodeLayerTree

    private let artContainer = CALayer()
    private let artLayer = CALayer()
    private let eqLayer = EqualizerLayer()
    private let musicTitle = MarqueeTextLayer()
    private let musicTitleLine2 = CrispTextLayer()
    private let musicArtist = MarqueeTextLayer()
    private let timeElapsed = CrispTextLayer()
    private let timeRemaining = CrispTextLayer()
    private let timelineSlider = SliderLayer()
    private let volumeSlider = SliderLayer()
    private let volLoLayer = CALayer()
    private let volHiLayer = CALayer()
    private let prevBtn = SymbolButtonLayer()
    private let playBtn = SymbolButtonLayer()
    private let nextBtn = SymbolButtonLayer()

    private let noneBox = CALayer()
    private let noneGlyph = CALayer()
    private let noneTitle = CrispTextLayer()
    private let noneSub = CrispTextLayer()

    private let wxGlyph = CALayer()
    private let wxTemp = CrispTextLayer()
    private let wxCond = CrispTextLayer()
    private let wxSub = CrispTextLayer()
    private var wxHourTime: [CrispTextLayer] = []
    private var wxHourIcon: [CALayer] = []
    private var wxHourTemp: [CrispTextLayer] = []

    private let tmGlyph = CALayer()
    private let tmTime = CrispTextLayer()
    private let tmStatusSub = CrispTextLayer()
    private let tmStartBtn = SymbolButtonLayer()
    private let tmResetBtn = SymbolButtonLayer()
    private var tmPresets: [PresetPillLayer] = [PresetPillLayer(), PresetPillLayer(), PresetPillLayer()]

    private let modeSwitcher = ModeSwitcherLayer()

    private var pillW = SpringValue(251, config: .open)
    private var pillH = SpringValue(33, config: .open)
    private var pillR = SpringValue(10, config: .open)
    private var pillEar = SpringValue(6, config: .open)
    private var rimAlpha = SpringValue(0, config: .open)

    private var artX = SpringValue(0, config: .open)
    private var artY = SpringValue(0, config: .open)
    private var artSize = SpringValue(24, config: .open)
    private var artRadius = SpringValue(6, config: .open)
    private var artAlpha = SpringValue(0, config: .snappy)
    private var artPop = SpringValue(1, config: .snappy)

    private var eqX = SpringValue(0, config: .open)
    private var eqBottomY = SpringValue(23, config: .open)
    private var eqAlpha = SpringValue(0, config: .snappy)

    private var titleX = SpringValue(0, config: .open)
    private var titleY = SpringValue(10, config: .open)
    private var titleW = SpringValue(140, config: .open)
    private var titleScale = SpringValue(0.8, config: .open)
    private var titleAlpha = SpringValue(0, config: .snappy)
    private var titleLine2Alpha = SpringValue(0, config: .snappy)

    private var artistX = SpringValue(0, config: .open)
    private var artistY = SpringValue(24, config: .open)
    private var artistW = SpringValue(140, config: .open)
    private var artistScale = SpringValue(0.84, config: .open)
    private var artistAlpha = SpringValue(0, config: .snappy)

    private var panelMetaAlpha = SpringValue(0, config: .snappy)
    private var ctlAlpha = SpringValue(0, config: .snappy)
    private var ctlCenterX = SpringValue(0, config: .open)
    private var ctlY = SpringValue(22, config: .open)
    private var ctlStep = SpringValue(32, config: .open)
    private var ctlDiameter = SpringValue(28, config: .open)

    private var trackAlpha = SpringValue(0, config: .snappy)
    private var trackX = SpringValue(0, config: .open)
    private var trackY = SpringValue(42, config: .open)
    private var trackW = SpringValue(120, config: .open)

    private var volAlpha = SpringValue(0, config: .snappy)
    private var switcherAlpha = SpringValue(0, config: .snappy)
    private var customAlpha = SpringValue(0, config: .snappy)

    private var noneBoxAlpha = SpringValue(0, config: .snappy)
    private var noneGlyphAlpha = SpringValue(0, config: .snappy)
    private var noneTextAlpha = SpringValue(0, config: .snappy)
    private var noneBoxX = SpringValue(0, config: .open)
    private var noneBoxY = SpringValue(0, config: .open)
    private var noneBoxS = SpringValue(24, config: .open)
    private var noneBoxR = SpringValue(6, config: .open)
    private var noneGlyphScale = SpringValue(0.58, config: .open)
    private var noneTextX = SpringValue(0, config: .open)
    private var noneTextY = SpringValue(12, config: .open)
    private var noneTextScale = SpringValue(0.8, config: .open)

    private var wxGlyphAlpha = SpringValue(0, config: .snappy)
    private var wxGlyphCX = SpringValue(0, config: .open)
    private var wxGlyphCY = SpringValue(16.5, config: .open)
    private var wxGlyphScale = SpringValue(0.47, config: .open)

    private var wxTempAlpha = SpringValue(0, config: .snappy)
    private var wxTempX = SpringValue(0, config: .open)
    private var wxTempY = SpringValue(9, config: .open)
    private var wxTempScale = SpringValue(0.382, config: .open)

    private var wxDetailAlpha = SpringValue(0, config: .snappy)
    private var wxDetailX = SpringValue(0, config: .open)
    private var wxDetailY = SpringValue(10, config: .open)
    private var wxDetailScale = SpringValue(0.8, config: .open)
    private var wxHourlyAlpha = SpringValue(0, config: .snappy)

    private var tmGlyphAlpha = SpringValue(0, config: .snappy)
    private var tmGlyphX = SpringValue(0, config: .open)
    private var tmGlyphY = SpringValue(16.5, config: .open)
    private var tmTimeAlpha = SpringValue(0, config: .snappy)
    private var tmTimeX = SpringValue(0, config: .open)
    private var tmTimeY = SpringValue(8.5, config: .open)
    private var tmTimeScale = SpringValue(0.382, config: .open)
    private var tmPanelAlpha = SpringValue(0, config: .snappy)
    private var tmBtnAlpha = SpringValue(0, config: .snappy)
    private var tmStartX = SpringValue(0, config: .open)
    private var tmResetX = SpringValue(0, config: .open)
    private var tmBtnY = SpringValue(22, config: .open)

    var metrics: NotchMetrics
    var notchCenterLocal: CGFloat
    var expansion: IslandExpansion = .idle
    var activeTabID: String = "music"
    var tabs: [NotchTabSpec] = []
    var contentKind: IslandContentKind = .none
    var track = TrackState()
    var weather = WeatherState()
    var timerPhase: FocusTimerPhase = .idle
    var timerRemainingText: String = "25:00"
    var timerPresetMinutes: Int = 25
    var timerPresetOptions: [Int] = [5, 15, 25]
    var noticeText: String?
    var theme: NotchTheme? {
        didSet { applyTheme() }
    }

    var onToggleExpand: ((CGPoint) -> Void)?
    var onSelectTab: ((String) -> Void)?
    var onMusicAction: ((HitZone) -> Void)?
    var onSeek: ((Double) -> Void)?
    var onVolumeDragBegan: (() -> Void)?
    var onVolumeChange: ((Int) -> Void)?
    var onVolumeDragEnded: (() -> Void)?
    var onTimerToggle: (() -> Void)?
    var onTimerReset: (() -> Void)?
    var onTimerPreset: ((Int) -> Void)?
    var onCustomEvent: ((_ handlerId: String, _ value: Double?) -> Void)?
    var onNeedAnimation: (() -> Void)?

    private var hoveredZone: HitZone = .none
    private var pressedZone: HitZone = .none
    private var scrubMs: Double = 0
    private var lastSecondFormatted: Int = -1
    private var isScrubbingTimeline = false
    private var layoutDirty = true
    private var springsActive = true
    private var sublayersActive = true
    private var lastPillKey: (CGFloat, CGFloat, CGFloat, CGFloat, CGFloat) = (-1, -1, -1, -1, -1)
    private var wrappedTitleLines: (String, String) = ("", "")
    private var lastContentKind: IslandContentKind = .none
    private var customBounds: CGRect = .zero
    private var cachedDims: (idleW: CGFloat, idleH: CGFloat, peekW: CGFloat, peekH: CGFloat, panelW: CGFloat, panelH: CGFloat) = (251, 33, 487, 52, 680, 114)
    private var lastMusicSig: String = ""
    private var lastWeatherState: WeatherState?
    private var lastWeatherScale: CGFloat = 0
    private var lastTimerSig: String = ""
    private var lastCustomTab: NotchTabSpec?
    private var lastCustomExpansion: IslandExpansion?
    private var lastCustomBounds: CGRect = .zero
    private var lastCustomScale: CGFloat = 0

    var isDragging: Bool {
        pressedZone == .timeline || pressedZone == .volume || customTree.isDragging
    }

    var currentPillRect: CGRect {
        let cx = notchCenterLocal
        let w = pillW.value
        let h = pillH.value
        return CGRect(x: cx - w / 2, y: 0, width: w, height: h)
    }

    var targetPillRect: CGRect {
        let cx = notchCenterLocal
        let w = pillW.target
        let h = pillH.target
        return CGRect(x: cx - w / 2, y: 0, width: w, height: h)
    }

    init(frame: CGRect, metrics: NotchMetrics, notchCenterLocal: CGFloat) {
        self.metrics = metrics
        self.notchCenterLocal = notchCenterLocal
        self.customTree = NodeLayerTree(scale: metrics.scale)
        super.init(frame: frame)
        layer = rootLayer
        wantsLayer = true
        rootLayer.isGeometryFlipped = true
        rootLayer.backgroundColor = NSColor.clear.cgColor
        setupLayers()
        syncTargets(animated: false)
        applyFrame()
    }

    required init?(coder: NSCoder) {
        fatalError()
    }

    private func setupLayers() {
        let sc = metrics.scale

        shadowLayer.fillColor = NSColor.black.cgColor
        shadowLayer.shadowColor = NSColor.black.cgColor
        shadowLayer.shadowOffset = CGSize(width: 0, height: 6)
        shadowLayer.shadowRadius = 16
        shadowLayer.shadowOpacity = 0
        shadowLayer.opacity = 0
        rootLayer.addSublayer(shadowLayer)

        pillLayer.fillColor = IslandPalette.notchBlack.cgColor
        rootLayer.addSublayer(pillLayer)

        rimLayer.fillColor = nil
        rimLayer.strokeColor = IslandPalette.rim.cgColor
        rimLayer.lineWidth = 0.75
        rootLayer.addSublayer(rimLayer)

        contentLayer.mask = contentMaskLayer
        rootLayer.addSublayer(contentLayer)

        customContainer.addSublayer(customTree.rootLayer)
        contentLayer.addSublayer(customContainer)
        customTree.onEvent = { [weak self] handlerId, value in
            self?.onCustomEvent?(handlerId, value)
        }
        customTree.onNeedAnimation = { [weak self] in
            self?.onNeedAnimation?()
        }

        artContainer.masksToBounds = true
        artContainer.cornerCurve = .continuous
        artContainer.backgroundColor = NSColor(white: 1, alpha: 0.08).cgColor
        artLayer.contentsGravity = .resizeAspectFill
        artLayer.contentsScale = sc
        artContainer.addSublayer(artLayer)
        contentLayer.addSublayer(artContainer)

        contentLayer.addSublayer(eqLayer)

        musicTitle.anchorPoint = .zero
        musicTitleLine2.anchorPoint = .zero
        musicArtist.anchorPoint = .zero
        contentLayer.addSublayer(musicTitle)
        contentLayer.addSublayer(musicTitleLine2)
        contentLayer.addSublayer(musicArtist)

        contentLayer.addSublayer(timeElapsed)
        contentLayer.addSublayer(timeRemaining)

        timelineSlider.baseHeight = 3
        timelineSlider.hoverHeight = 6
        timelineSlider.knobSize = 10
        timelineSlider.knobDragSize = 13
        contentLayer.addSublayer(timelineSlider)

        volumeSlider.baseHeight = 6
        volumeSlider.hoverHeight = 8
        volumeSlider.knobSize = 12
        volumeSlider.knobDragSize = 15
        contentLayer.addSublayer(volumeSlider)

        volLoLayer.contentsGravity = .center
        volLoLayer.contentsScale = sc
        volLoLayer.contents = IslandFont.symbolImage("speaker.fill", pointSize: 11, weight: .medium, color: IslandPalette.dim, scale: sc)
        contentLayer.addSublayer(volLoLayer)

        volHiLayer.contentsGravity = .center
        volHiLayer.contentsScale = sc
        volHiLayer.contents = IslandFont.symbolImage("speaker.wave.3.fill", pointSize: 11, weight: .medium, color: IslandPalette.dim, scale: sc)
        contentLayer.addSublayer(volHiLayer)

        prevBtn.configure(symbol: "backward.fill", pointSize: 13.5, weight: .semibold, tint: IslandPalette.primary, scale: sc)
        playBtn.configure(symbol: "play.fill", pointSize: 15, weight: .semibold, tint: IslandPalette.primary, scale: sc)
        nextBtn.configure(symbol: "forward.fill", pointSize: 13.5, weight: .semibold, tint: IslandPalette.primary, scale: sc)
        contentLayer.addSublayer(prevBtn)
        contentLayer.addSublayer(playBtn)
        contentLayer.addSublayer(nextBtn)

        noneBox.backgroundColor = IslandPalette.surface.cgColor
        noneBox.cornerCurve = .continuous
        contentLayer.addSublayer(noneBox)

        noneGlyph.contentsGravity = .center
        noneGlyph.contentsScale = sc
        noneGlyph.contents = IslandFont.symbolImage("music.note", pointSize: 22, weight: .semibold, color: IslandPalette.dim, scale: sc)
        contentLayer.addSublayer(noneGlyph)

        noneTitle.anchorPoint = .zero
        noneSub.anchorPoint = .zero
        noneTitle.configure(text: "Nothing playing", font: IslandFont.make(size: 15, weight: .semibold), color: IslandPalette.dim, scale: sc)
        noneSub.configure(text: "Spotify", font: IslandFont.make(size: 12.5, weight: .medium), color: IslandPalette.faint, scale: sc)
        contentLayer.addSublayer(noneTitle)
        contentLayer.addSublayer(noneSub)

        wxGlyph.contentsGravity = .center
        wxGlyph.contentsScale = sc
        contentLayer.addSublayer(wxGlyph)

        wxTemp.anchorPoint = .zero
        wxCond.anchorPoint = .zero
        wxSub.anchorPoint = .zero
        contentLayer.addSublayer(wxTemp)
        contentLayer.addSublayer(wxCond)
        contentLayer.addSublayer(wxSub)

        for _ in 0..<5 {
            let t = CrispTextLayer()
            let ic = CALayer()
            ic.contentsGravity = .center
            ic.contentsScale = sc
            let v = CrispTextLayer()
            contentLayer.addSublayer(t)
            contentLayer.addSublayer(ic)
            contentLayer.addSublayer(v)
            wxHourTime.append(t)
            wxHourIcon.append(ic)
            wxHourTemp.append(v)
        }

        tmGlyph.contentsGravity = .center
        tmGlyph.contentsScale = sc
        contentLayer.addSublayer(tmGlyph)

        tmTime.anchorPoint = .zero
        contentLayer.addSublayer(tmTime)
        contentLayer.addSublayer(tmStatusSub)

        tmStartBtn.configure(symbol: "play.fill", pointSize: 14, weight: .semibold, tint: IslandPalette.primary, scale: sc)
        tmResetBtn.configure(symbol: "arrow.counterclockwise", pointSize: 13.5, weight: .semibold, tint: IslandPalette.primary, scale: sc)
        contentLayer.addSublayer(tmStartBtn)
        contentLayer.addSublayer(tmResetBtn)

        for pill in tmPresets {
            contentLayer.addSublayer(pill)
        }
        contentLayer.addSublayer(modeSwitcher)
        applyTheme()
    }

    private func applyTheme() {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        pillLayer.fillColor = IslandPalette.parseCGColor(theme?.background, fallback: IslandPalette.blackCG)
        rimLayer.strokeColor = IslandPalette.parseCGColor(theme?.rimColor, fallback: IslandPalette.rim.cgColor)
        if let accent = theme?.accentColor {
            eqLayer.accentColor = IslandPalette.parseColor(accent)
        }
        CATransaction.commit()
    }

    func updateArtwork(_ cgImage: CGImage?, animatePop: Bool) {
        artLayer.contents = cgImage
        if animatePop {
            artPop.snap(0.84)
            artPop.set(1.0, config: .open)
            springsActive = true
            onNeedAnimation?()
        }
    }

    private func activeCustomTab() -> NotchTabSpec? {
        guard case .custom(let id) = contentKind else { return nil }
        return tabs.first(where: { $0.id == id })
    }

    private func switcherSymbol(for tab: NotchTabSpec) -> String {
        if let icon = tab.icon, !icon.isEmpty { return icon }
        switch tab.builtin ?? tab.id {
        case "music": return "music.note"
        case "weather": return weather.symbolName
        case "timer": return "timer"
        case "off": return "minus.circle"
        default: return "square.grid.2x2"
        }
    }

    private func wrapTwoLines(_ text: String, font: NSFont, maxWidth: CGFloat) -> (String, String) {
        guard !text.isEmpty, maxWidth > 40 else { return (text, "") }
        if IslandFont.measure(text, font: font).width <= maxWidth {
            return (text, "")
        }
        let words = text.split(separator: " ").map(String.init)
        var line1 = ""
        var idx = 0
        while idx < words.count {
            let cand = line1.isEmpty ? words[idx] : "\(line1) \(words[idx])"
            if IslandFont.measure(cand, font: font).width <= maxWidth || line1.isEmpty {
                line1 = cand
                idx += 1
            } else {
                break
            }
        }
        guard idx < words.count else { return (line1, "") }
        let line2 = words[idx...].joined(separator: " ")
        return (line1, line2)
    }

    func refreshContentTexts() {
        let sc = metrics.scale
        customTree.scale = sc

        let dims = computeDimensions()
        cachedDims = dims
        let cx = notchCenterLocal
        let notchLeftLocal = cx - metrics.notchWidth / 2
        let cl = cx - dims.panelW / 2 + 18
        let panelTitleMaxW = max(80, notchLeftLocal - 10 - (cl + 70))

        let musicSig = "\(track.trackKey)|\(track.title)|\(track.artist)|\(track.isPlaying)|\(noticeText ?? "")|\(expansion.rawValue)|\(Int(panelTitleMaxW))|\(Int(sc * 100))|\(theme?.accentColor ?? "")"
        if musicSig != lastMusicSig {
            lastMusicSig = musicSig
            let titleFont = IslandFont.make(size: 15, weight: .semibold)
            let artistFont = IslandFont.make(size: 12.5, weight: .medium)
            let titleColor = track.isPlaying ? IslandPalette.primary : IslandPalette.dim
            let artistColor = track.isPlaying ? IslandPalette.dim : IslandPalette.faint
            let displayArtist = noticeText ?? track.artist
            let displayArtistColor = noticeText != nil ? IslandPalette.primary : artistColor

            wrappedTitleLines = wrapTwoLines(track.title, font: titleFont, maxWidth: panelTitleMaxW)

            let line1Text = (expansion == .panel && !wrappedTitleLines.1.isEmpty) ? wrappedTitleLines.0 : track.title
            musicTitle.configure(text: line1Text, font: titleFont, color: titleColor, scale: sc)
            musicTitleLine2.configure(text: wrappedTitleLines.1, font: titleFont, color: titleColor, scale: sc)
            musicArtist.configure(text: displayArtist, font: artistFont, color: displayArtistColor, scale: sc)

            playBtn.configure(
                symbol: track.isPlaying ? "pause.fill" : "play.fill",
                pointSize: 15,
                weight: .semibold,
                tint: IslandPalette.primary,
                scale: sc
            )
        }

        eqLayer.isPlaying = track.isPlaying
        eqLayer.accentColor = theme?.accentColor.map { IslandPalette.parseColor($0) } ?? track.accent

        if !isScrubbingTimeline {
            timelineSlider.fraction = track.progressFraction()
            updateTimeLabels(ms: track.currentProgressMs())
        }
        if pressedZone != .volume && track.volume >= 0 {
            volumeSlider.fraction = CGFloat(track.volume) / 100.0
        }

        if lastWeatherState != weather || lastWeatherScale != sc {
            lastWeatherState = weather
            lastWeatherScale = sc
            wxGlyph.contents = IslandFont.symbolImage(weather.symbolName, pointSize: 30, weight: .regular, color: IslandPalette.primary, scale: sc)
            wxTemp.configure(text: weather.tempText, font: IslandFont.make(size: 34, weight: .semibold), color: IslandPalette.primary, scale: sc)
            wxCond.configure(text: weather.condition, font: IslandFont.make(size: 15, weight: .semibold), color: IslandPalette.primary, scale: sc)
            wxSub.configure(text: "\(weather.location) · H \(weather.highText)  L \(weather.lowText)", font: IslandFont.make(size: 12.5, weight: .medium), color: IslandPalette.dim, scale: sc)

            for i in 0..<5 {
                if i < weather.hourly.count {
                    let h = weather.hourly[i]
                    wxHourTime[i].configure(text: h.hourLabel, font: IslandFont.make(size: 11, weight: .medium), color: IslandPalette.dim, alignment: .right, scale: sc)
                    wxHourIcon[i].contents = IslandFont.symbolImage(h.symbolName, pointSize: 11.5, weight: .medium, color: IslandPalette.primary, scale: sc)
                    wxHourTemp[i].configure(text: h.tempText, font: IslandFont.make(size: 12, weight: .medium), color: IslandPalette.primary, alignment: .left, scale: sc)
                } else {
                    wxHourTime[i].configure(text: "", font: IslandFont.make(size: 11, weight: .medium), color: IslandPalette.dim, scale: sc)
                    wxHourIcon[i].contents = nil
                    wxHourTemp[i].configure(text: "", font: IslandFont.make(size: 12, weight: .medium), color: IslandPalette.primary, scale: sc)
                }
            }
        }

        let timerSig = "\(timerPhase.rawValue)|\(timerRemainingText)|\(timerPresetMinutes)|\(timerPresetOptions)|\(Int(sc * 100))"
        if timerSig != lastTimerSig {
            lastTimerSig = timerSig
            let tmTint = timerPhase == .run ? IslandPalette.primary : IslandPalette.dim
            tmGlyph.contents = IslandFont.symbolImage("timer", pointSize: 14, weight: .regular, color: tmTint, scale: sc)
            tmTime.configure(text: timerRemainingText, font: IslandFont.make(size: 34, weight: .semibold, tabular: true), color: IslandPalette.primary, scale: sc)
            tmStatusSub.configure(text: "Focus timer · \(timerPhase.statusLabel)", font: IslandFont.make(size: 12.5, weight: .medium), color: IslandPalette.dim, scale: sc)
            tmStartBtn.configure(symbol: timerPhase == .run ? "pause.fill" : "play.fill", pointSize: 14, weight: .semibold, tint: IslandPalette.primary, scale: sc)

            let presets = timerPresetOptions.isEmpty ? [5, 15, 25] : Array(timerPresetOptions.prefix(3))
            for i in 0..<tmPresets.count {
                if i < presets.count {
                    let mins = presets[i]
                    tmPresets[i].isHidden = false
                    tmPresets[i].configure(title: "\(mins)m", active: timerPresetMinutes == mins, scale: sc)
                } else {
                    tmPresets[i].isHidden = true
                }
            }
        }

        let switcherItems = tabs.map { SwitcherItem(id: $0.id, symbolName: switcherSymbol(for: $0)) }
        modeSwitcher.configure(items: switcherItems, selectedID: activeTabID, scale: sc, animated: expansion == .panel)

        if let custom = activeCustomTab() {
            let node: UINode?
            let targetRect: CGRect
            switch expansion {
            case .idle:
                node = custom.idle
                let wingW = max(24, (dims.idleW - metrics.notchWidth) / 2)
                targetRect = CGRect(x: cx + metrics.notchWidth / 2, y: 0, width: wingW, height: dims.idleH)
            case .peek:
                node = custom.peek ?? custom.idle
                let wingW = max(60, (dims.peekW - metrics.notchWidth) / 2 - 10)
                targetRect = CGRect(x: cx - dims.peekW / 2 + 10, y: 6, width: wingW, height: dims.peekH - 12)
            case .panel:
                node = custom.panel ?? custom.peek ?? custom.idle
                let topInset = metrics.notchHeight + 6
                targetRect = CGRect(x: cx - dims.panelW / 2 + 18, y: topInset, width: dims.panelW - 36, height: max(20, dims.panelH - topInset - 12))
            }
            customBounds = targetRect
            if lastCustomTab != custom || lastCustomExpansion != expansion || lastCustomBounds != targetRect || lastCustomScale != sc {
                lastCustomTab = custom
                lastCustomExpansion = expansion
                lastCustomBounds = targetRect
                lastCustomScale = sc
                CATransaction.begin()
                CATransaction.setDisableActions(true)
                customContainer.frame = targetRect
                CATransaction.commit()
                customTree.update(node: node, in: CGRect(origin: .zero, size: targetRect.size), animated: true)
            }
        } else if lastCustomTab != nil {
            lastCustomTab = nil
            customTree.update(node: nil, in: .zero, animated: false)
        }
    }

    private func updateTimeLabels(ms: Double) {
        let clamped = max(0, min(track.durationMs, ms))
        let elapsedSec = Int(clamped / 1000.0)
        if !isScrubbingTimeline && elapsedSec == lastSecondFormatted { return }
        lastSecondFormatted = elapsedSec
        let remSec = max(0, Int((track.durationMs - clamped) / 1000.0))
        let font = IslandFont.make(size: 11, weight: .medium, tabular: true)
        timeElapsed.configure(text: formatMMSS(elapsedSec), font: font, color: IslandPalette.dim, alignment: .left, scale: metrics.scale)
        timeRemaining.configure(text: "-\(formatMMSS(remSec))", font: font, color: IslandPalette.dim, alignment: .right, scale: metrics.scale)
    }

    private func formatMMSS(_ seconds: Int) -> String {
        String(format: "%d:%02d", seconds / 60, seconds % 60)
    }

    private func isOffTab(_ id: String) -> Bool {
        tabs.first(where: { $0.id == id })?.isOff ?? false
    }

    private func computeDimensions() -> (idleW: CGFloat, idleH: CGFloat, peekW: CGFloat, peekH: CGFloat, panelW: CGFloat, panelH: CGFloat) {
        let nw = metrics.notchWidth
        let nh = metrics.notchHeight
        let idleH = max(nh + 1, 33)

        var idleWing: CGFloat = 36
        if contentKind == .timer && (timerPhase == .run || timerPhase == .pause) {
            idleWing = 59
        } else if contentKind == .weather {
            let tw = IslandFont.measure(weather.tempText, font: IslandFont.make(size: 13, weight: .semibold)).width
            idleWing = max(40, 8 + tw + 11)
        } else if let custom = activeCustomTab() {
            idleWing = CGFloat(custom.idleWingWidth ?? 52)
        }
        let idleW = (isOffTab(activeTabID) && expansion == .idle) ? max(nw - 8, 160) : (nw + 2 * idleWing)

        let peekWing: CGFloat
        if contentKind == .music {
            let tW = IslandFont.measure(track.title, font: IslandFont.make(size: 12, weight: .semibold)).width
            let aW = IslandFont.measure(track.artist, font: IslandFont.make(size: 10.5, weight: .medium)).width
            let textW = min(max(tW, aW), 152)
            let leftNeed = 60 + textW
            let rightNeed: CGFloat = 156
            peekWing = max(leftNeed, rightNeed)
        } else if let custom = activeCustomTab() {
            peekWing = CGFloat(custom.peekWingWidth ?? 154)
        } else {
            peekWing = 154
        }
        let peekW = nw + 2 * peekWing
        let peekH: CGFloat
        if let custom = activeCustomTab(), let h = custom.peekHeight {
            peekH = CGFloat(h)
        } else {
            peekH = contentKind == .music ? 52 : 48
        }

        let panelHalf = max(340, nw / 2 + peekWing + 24)
        let panelW = min(bounds.width - 28, panelHalf * 2)
        let panelH: CGFloat
        if let custom = activeCustomTab(), let h = custom.panelHeight {
            panelH = min(bounds.height - 12, CGFloat(h))
        } else {
            panelH = (contentKind == .music || contentKind == .weather) ? 114 : 88
        }

        return (idleW, idleH, peekW, peekH, panelW, panelH)
    }

    func syncTargets(animated: Bool) {
        refreshContentTexts()
        layoutDirty = true
        springsActive = true
        sublayersActive = true
        let cx = notchCenterLocal
        let dims = cachedDims
        let isOffIdle = (isOffTab(activeTabID) && expansion == .idle)

        let targetW: CGFloat
        let targetH: CGFloat
        let targetR: CGFloat
        let targetEar: CGFloat
        switch expansion {
        case .idle:
            targetW = dims.idleW
            targetH = isOffIdle ? max(metrics.notchHeight - 4, 28) : dims.idleH
            targetR = isOffIdle ? 8 : 10
            targetEar = isOffIdle ? 0 : 6
        case .peek:
            targetW = dims.peekW
            targetH = dims.peekH
            targetR = 15
            targetEar = 8
        case .panel:
            targetW = dims.panelW
            targetH = dims.panelH
            targetR = 22
            targetEar = 10
        }

        let growing = targetW > pillW.value + 1 || targetH > pillH.value + 1
        let cfg: SpringConfig = growing ? .open : .close
        let pxCfg: SpringConfig = cfg.pixel
        let snapEnteringKind = animated && expansion == .panel && contentKind != lastContentKind
        lastContentKind = contentKind

        func set(_ spring: inout SpringValue, _ value: CGFloat, _ c: SpringConfig = pxCfg) {
            if animated { spring.set(value, config: c) } else { spring.snap(value) }
        }
        func setKind(_ spring: inout SpringValue, _ value: CGFloat, matches: Bool, _ c: SpringConfig = pxCfg) {
            if animated && !(snapEnteringKind && matches) { spring.set(value, config: c) } else { spring.snap(value) }
        }

        set(&pillW, targetW)
        set(&pillH, targetH)
        set(&pillR, targetR)
        set(&pillEar, targetEar)
        set(&rimAlpha, expansion == .idle ? 0 : (expansion == .peek ? 0.65 : 1.0), .snappy)

        let li = cx - dims.idleW / 2
        let ri = cx + dims.idleW / 2
        let lp = cx - dims.peekW / 2
        let rp = cx + dims.peekW / 2
        let le = cx - dims.panelW / 2
        let re = cx + dims.panelW / 2
        let pl = lp + 10
        let pr = rp - 10
        let cl = le + 18
        let cr = re - 18
        let notchLeftLocal = cx - metrics.notchWidth / 2
        let swX = cr - modeSwitcher.totalWidth

        let isMusic = contentKind == .music && !isOffIdle
        let isNone = contentKind == .none && !isOffIdle
        let isWx = contentKind == .weather && !isOffIdle
        let isTm = contentKind == .timer && !isOffIdle
        let isCustom: Bool
        if case .custom = contentKind, !isOffIdle { isCustom = true } else { isCustom = false }

        let twoLineTitle = !wrappedTitleLines.1.isEmpty
        let peekTextX = pl + 38
        let peekTextW = max(40, notchLeftLocal - 8 - peekTextX)
        let panelTextX = cl + 70
        let panelTitleW = max(80, notchLeftLocal - 10 - panelTextX)
        let panelArtistW = max(80, (cx - 40 - 18) - panelTextX)

        switch expansion {
        case .idle:
            set(&artX, li + 6)
            set(&artY, 4.5)
            set(&artSize, 24)
            set(&artRadius, 6)
            set(&eqX, ri - 6 - 18)
            set(&eqBottomY, 23)
            set(&titleX, li + 32)
            set(&titleY, 6)
            set(&titleW, peekTextW)
            set(&titleScale, 0.72)
            set(&artistX, li + 32)
            set(&artistY, 19)
            set(&artistW, peekTextW)
            set(&artistScale, 0.76)
            set(&ctlCenterX, cx + metrics.notchWidth / 2 + 44)
            set(&ctlY, 21)
            set(&ctlStep, 32)
            set(&ctlDiameter, 28)
            set(&trackX, li + 8)
            set(&trackY, 29)
            set(&trackW, max(40, dims.idleW - 16))
        case .peek:
            set(&artX, pl)
            set(&artY, 8)
            set(&artSize, 28)
            set(&artRadius, 7)
            set(&eqX, pr - 20)
            set(&eqBottomY, 29)
            set(&titleX, peekTextX)
            set(&titleY, 7)
            set(&titleW, peekTextW)
            set(&titleScale, 0.80)
            set(&artistX, peekTextX)
            set(&artistY, 22)
            set(&artistW, peekTextW)
            set(&artistScale, 0.84)
            set(&ctlCenterX, pr - 28 - 12 - 32)
            set(&ctlY, 22)
            set(&ctlStep, 32)
            set(&ctlDiameter, 28)
            set(&trackX, pl)
            set(&trackY, 43)
            set(&trackW, pr - pl)
        case .panel:
            setKind(&artX, cl, matches: isMusic)
            setKind(&artY, 14, matches: isMusic)
            setKind(&artSize, 56, matches: isMusic)
            setKind(&artRadius, 12, matches: isMusic)
            setKind(&eqX, swX - 12 - 18, matches: isMusic)
            setKind(&eqBottomY, 31, matches: isMusic)
            setKind(&titleX, panelTextX, matches: isMusic)
            setKind(&titleY, twoLineTitle ? 14 : 22, matches: isMusic)
            setKind(&titleW, panelTitleW, matches: isMusic)
            setKind(&titleScale, 1.0, matches: isMusic)
            setKind(&artistX, panelTextX, matches: isMusic)
            setKind(&artistY, twoLineTitle ? 53 : 43, matches: isMusic)
            setKind(&artistW, panelArtistW, matches: isMusic)
            setKind(&artistScale, 1.0, matches: isMusic)
            setKind(&ctlCenterX, cx, matches: isMusic)
            setKind(&ctlY, 58, matches: isMusic)
            setKind(&ctlStep, 40, matches: isMusic)
            setKind(&ctlDiameter, 32, matches: isMusic)
            setKind(&trackX, cl, matches: isMusic)
            setKind(&trackY, 88, matches: isMusic)
            setKind(&trackW, cr - cl, matches: isMusic)
        }

        set(&artAlpha, isMusic ? 1 : 0, .snappy)
        set(&eqAlpha, isMusic ? 1 : 0, .snappy)
        set(&titleAlpha, (isMusic && expansion != .idle) ? 1 : 0, .snappy)
        set(&titleLine2Alpha, (isMusic && expansion == .panel && twoLineTitle) ? 1 : 0, .snappy)
        set(&artistAlpha, (isMusic && expansion != .idle) ? 1 : 0, .snappy)
        set(&panelMetaAlpha, (isMusic && expansion == .panel) ? 1 : 0, .snappy)
        set(&ctlAlpha, (isMusic && expansion != .idle) ? 1 : 0, .snappy)
        set(&trackAlpha, (isMusic && expansion != .idle) ? 1 : 0, .snappy)
        set(&volAlpha, (isMusic && expansion == .panel && track.supportsVolume) ? 1 : 0, .snappy)
        set(&switcherAlpha, (expansion == .panel && tabs.count > 1) ? 1 : 0, .snappy)
        set(&customAlpha, isCustom ? 1 : 0, .snappy)

        timelineSlider.baseHeight = expansion == .panel ? 4 : 3
        timelineSlider.hoverHeight = expansion == .panel ? 6 : 3
        timelineSlider.showKnobOnHover = expansion == .panel

        switch expansion {
        case .idle:
            set(&noneBoxX, li + 6)
            set(&noneBoxY, 4.5)
            set(&noneBoxS, 24)
            set(&noneBoxR, 6)
            set(&noneGlyphScale, 0.58)
            set(&noneTextX, li + 32)
            set(&noneTextY, 9)
            set(&noneTextScale, 0.72)
        case .peek:
            set(&noneBoxX, pl)
            set(&noneBoxY, 10)
            set(&noneBoxS, 28)
            set(&noneBoxR, 7)
            set(&noneGlyphScale, 0.62)
            set(&noneTextX, pl + 38)
            set(&noneTextY, 10)
            set(&noneTextScale, 0.80)
        case .panel:
            setKind(&noneBoxX, cl, matches: isNone)
            setKind(&noneBoxY, 16, matches: isNone)
            setKind(&noneBoxS, 56, matches: isNone)
            setKind(&noneBoxR, 12, matches: isNone)
            setKind(&noneGlyphScale, 1.0, matches: isNone)
            setKind(&noneTextX, cl + 70, matches: isNone)
            setKind(&noneTextY, 26, matches: isNone)
            setKind(&noneTextScale, 1.0, matches: isNone)
        }
        set(&noneBoxAlpha, (isNone && expansion != .idle) ? 1 : 0, .snappy)
        set(&noneGlyphAlpha, isNone ? 1 : 0, .snappy)
        set(&noneTextAlpha, (isNone && expansion != .idle) ? 1 : 0, .snappy)

        let wxTempHeroW = max(54, IslandFont.measure(weather.tempText, font: IslandFont.make(size: 34, weight: .semibold)).width + 6)
        let wxTempSmallW = IslandFont.measure(weather.tempText, font: IslandFont.make(size: 13, weight: .semibold)).width
        switch expansion {
        case .idle:
            set(&wxGlyphCX, li + 20)
            set(&wxGlyphCY, 16.5)
            set(&wxGlyphScale, 0.47)
            set(&wxTempX, ri - 11 - wxTempSmallW)
            set(&wxTempY, 9)
            set(&wxTempScale, 0.382)
            set(&wxDetailX, li + 34)
            set(&wxDetailY, 10)
            set(&wxDetailScale, 0.74)
        case .peek:
            set(&wxGlyphCX, pl + 14)
            set(&wxGlyphCY, 22)
            set(&wxGlyphScale, 0.50)
            set(&wxTempX, pr - 6 - wxTempSmallW * 1.08)
            set(&wxTempY, 14)
            set(&wxTempScale, 0.41)
            set(&wxDetailX, pl + 34)
            set(&wxDetailY, 9)
            set(&wxDetailScale, 0.80)
        case .panel:
            setKind(&wxGlyphCX, cl + 24, matches: isWx)
            setKind(&wxGlyphCY, 40, matches: isWx)
            setKind(&wxGlyphScale, 1.0, matches: isWx)
            setKind(&wxTempX, cl + 58, matches: isWx)
            setKind(&wxTempY, 19, matches: isWx)
            setKind(&wxTempScale, 1.0, matches: isWx)
            setKind(&wxDetailX, cl + 58 + wxTempHeroW + 10, matches: isWx)
            setKind(&wxDetailY, 21, matches: isWx)
            setKind(&wxDetailScale, 1.0, matches: isWx)
        }
        set(&wxGlyphAlpha, isWx ? 1 : 0, .snappy)
        set(&wxTempAlpha, isWx ? 1 : 0, .snappy)
        set(&wxDetailAlpha, (isWx && expansion != .idle) ? 1 : 0, .snappy)
        set(&wxHourlyAlpha, (isWx && expansion == .panel) ? 1 : 0, .snappy)

        let tmIdleTimeW = IslandFont.measure(timerRemainingText, font: IslandFont.make(size: 13, weight: .semibold, tabular: true)).width
        let showIdleTmTime = isTm && expansion == .idle && (timerPhase == .run || timerPhase == .pause)
        switch expansion {
        case .idle:
            set(&tmGlyphX, li + 6)
            set(&tmGlyphY, 16.5)
            set(&tmTimeX, ri - 11 - tmIdleTimeW)
            set(&tmTimeY, 9)
            set(&tmTimeScale, 0.382)
            set(&tmStartX, pr - 49)
            set(&tmResetX, pr - 15)
            set(&tmBtnY, 24)
        case .peek:
            set(&tmGlyphX, pl)
            set(&tmGlyphY, 22)
            set(&tmTimeX, pl + 34)
            set(&tmTimeY, 13)
            set(&tmTimeScale, 0.441)
            set(&tmStartX, pr - 49)
            set(&tmResetX, pr - 15)
            set(&tmBtnY, 24)
        case .panel:
            setKind(&tmGlyphX, cl, matches: isTm)
            setKind(&tmGlyphY, 34, matches: isTm)
            setKind(&tmTimeX, cl + 4, matches: isTm)
            setKind(&tmTimeY, 16, matches: isTm)
            setKind(&tmTimeScale, 1.0, matches: isTm)
            setKind(&tmStartX, cx - 22, matches: isTm)
            setKind(&tmResetX, cx + 22, matches: isTm)
            setKind(&tmBtnY, 56, matches: isTm)
        }
        set(&tmGlyphAlpha, (isTm && expansion != .panel) ? 1 : 0, .snappy)
        set(&tmTimeAlpha, (showIdleTmTime || (isTm && expansion != .idle)) ? 1 : 0, .snappy)
        set(&tmPanelAlpha, (isTm && expansion == .panel) ? 1 : 0, .snappy)
        set(&tmBtnAlpha, (isTm && expansion != .idle) ? 1 : 0, .snappy)

        if expansion == .idle {
            musicTitle.resetScroll()
            musicArtist.resetScroll()
        }

        onNeedAnimation?()
    }

    @discardableResult
    func step(dt: CGFloat) -> Bool {
        var springsMoved = false
        if springsActive {
            func s(_ sp: inout SpringValue) { if sp.step(dt: dt) { springsMoved = true } }

            s(&pillW); s(&pillH); s(&pillR); s(&pillEar); s(&rimAlpha)
            s(&artX); s(&artY); s(&artSize); s(&artRadius); s(&artAlpha); s(&artPop)
            s(&eqX); s(&eqBottomY); s(&eqAlpha)
            s(&titleX); s(&titleY); s(&titleW); s(&titleScale); s(&titleAlpha); s(&titleLine2Alpha)
            s(&artistX); s(&artistY); s(&artistW); s(&artistScale); s(&artistAlpha)
            s(&panelMetaAlpha); s(&ctlAlpha); s(&ctlCenterX); s(&ctlY); s(&ctlStep); s(&ctlDiameter)
            s(&trackAlpha); s(&trackX); s(&trackY); s(&trackW)
            s(&volAlpha); s(&switcherAlpha); s(&customAlpha)
            s(&noneBoxAlpha); s(&noneGlyphAlpha); s(&noneTextAlpha)
            s(&noneBoxX); s(&noneBoxY); s(&noneBoxS); s(&noneBoxR); s(&noneGlyphScale)
            s(&noneTextX); s(&noneTextY); s(&noneTextScale)
            s(&wxGlyphAlpha); s(&wxGlyphCX); s(&wxGlyphCY); s(&wxGlyphScale)
            s(&wxTempAlpha); s(&wxTempX); s(&wxTempY); s(&wxTempScale)
            s(&wxDetailAlpha); s(&wxDetailX); s(&wxDetailY); s(&wxDetailScale); s(&wxHourlyAlpha)
            s(&tmGlyphAlpha); s(&tmGlyphX); s(&tmGlyphY)
            s(&tmTimeAlpha); s(&tmTimeX); s(&tmTimeY); s(&tmTimeScale)
            s(&tmPanelAlpha); s(&tmBtnAlpha); s(&tmStartX); s(&tmResetX); s(&tmBtnY)

            if !springsMoved {
                springsActive = false
            }
        }

        let needMusicProgress = contentKind == .music && track.isPlaying && !isScrubbingTimeline && track.durationMs > 0 && expansion != .idle
        let scrollTitle = titleAlpha.value > 0.5 && !(expansion == .panel && !wrappedTitleLines.1.isEmpty)
        let scrollArtist = artistAlpha.value > 0.5

        if !springsMoved && !sublayersActive && !layoutDirty && !needMusicProgress && !scrollTitle && !scrollArtist {
            let eqActive = eqLayer.tick(dt: dt, visible: eqAlpha.value > 0.01)
            let customActive = customTree.step(dt: dt)
            return eqActive || customActive
        }

        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }

        var active = springsMoved
        var subActive = false
        if prevBtn.step(dt: dt) { subActive = true }
        if playBtn.step(dt: dt) { subActive = true }
        if nextBtn.step(dt: dt) { subActive = true }
        if tmStartBtn.step(dt: dt) { subActive = true }
        if tmResetBtn.step(dt: dt) { subActive = true }
        for pill in tmPresets where pill.step(dt: dt) { subActive = true }
        if modeSwitcher.step(dt: dt) { subActive = true }
        if timelineSlider.step(dt: dt) { subActive = true }
        if volumeSlider.step(dt: dt) { subActive = true }
        sublayersActive = subActive
        if subActive { active = true }
        if customTree.step(dt: dt) { active = true }

        if needMusicProgress {
            let nowMs = track.currentProgressMs()
            timelineSlider.snapFraction(CGFloat(nowMs / track.durationMs))
            if expansion == .panel {
                updateTimeLabels(ms: nowMs)
            }
            active = true
        }

        if eqLayer.tick(dt: dt, visible: eqAlpha.value > 0.01) { active = true }

        if springsMoved || layoutDirty {
            layoutDirty = false
            applyFrame()
        }

        if musicTitle.tick(dt: dt, active: scrollTitle) { active = true }
        if musicArtist.tick(dt: dt, active: scrollArtist) { active = true }

        return active
    }

    private func applyFrame() {
        let cx = notchCenterLocal
        let pillKey = (pillW.value, pillH.value, pillR.value, pillEar.value, rimAlpha.value)
        if pillKey != lastPillKey {
            lastPillKey = pillKey
            let path = PillShape.path(
                centerX: cx,
                width: pillW.value,
                height: pillH.value,
                bottomRadius: pillR.value,
                earRadius: pillEar.value
            )
            pillLayer.path = path
            rimLayer.path = path
            let sh = max(0, min(1, rimAlpha.value))
            rimLayer.opacity = Float(sh)
            rimLayer.isHidden = sh < 0.005
            contentMaskLayer.path = path
            contentLayer.frame = bounds

            shadowLayer.isHidden = sh < 0.005
            if sh >= 0.005 {
                shadowLayer.path = path
                shadowLayer.shadowPath = path
                shadowLayer.opacity = Float(sh)
                shadowLayer.shadowOpacity = Float(0.45 * sh)
            }
        }

        let customVis = customAlpha.value >= 0.005
        customContainer.isHidden = !customVis
        if customVis {
            customContainer.opacity = Float(max(0, min(1, customAlpha.value)))
        }

        let dims = cachedDims
        let le = cx - dims.panelW / 2
        let re = cx + dims.panelW / 2
        let cl = le + 18
        let cr = re - 18

        let artVis = artAlpha.value >= 0.005
        artContainer.isHidden = !artVis
        if artVis {
            let asz = max(1, artSize.value)
            artContainer.bounds = CGRect(x: 0, y: 0, width: asz, height: asz)
            artContainer.position = CGPoint(x: artX.value + asz / 2, y: artY.value + asz / 2)
            artContainer.cornerRadius = artRadius.value
            artContainer.opacity = Float(max(0, min(1, artAlpha.value)))
            artContainer.transform = CATransform3DMakeScale(artPop.value, artPop.value, 1)
            artLayer.frame = artContainer.bounds
        }

        let eqVis = eqAlpha.value >= 0.005
        eqLayer.isHidden = !eqVis
        if eqVis {
            eqLayer.frame = CGRect(x: eqX.value, y: eqBottomY.value - 14, width: 18, height: 14)
            eqLayer.opacity = Float(max(0, min(1, eqAlpha.value)))
        }

        let titleVis = titleAlpha.value >= 0.005
        musicTitle.isHidden = !titleVis
        let tScale = max(0.1, titleScale.value)
        if titleVis {
            musicTitle.setLayout(
                position: CGPoint(x: titleX.value, y: titleY.value),
                unscaledSize: CGSize(width: max(30, titleW.value / tScale), height: 20),
                scale: tScale
            )
            musicTitle.opacity = Float(max(0, min(1, titleAlpha.value)))
        }

        let title2Vis = titleLine2Alpha.value >= 0.005
        musicTitleLine2.isHidden = !title2Vis
        if title2Vis {
            musicTitleLine2.bounds = CGRect(x: 0, y: 0, width: max(30, titleW.value), height: 20)
            musicTitleLine2.position = CGPoint(x: titleX.value, y: titleY.value + 19 * tScale)
            musicTitleLine2.transform = CATransform3DMakeScale(tScale, tScale, 1)
            musicTitleLine2.opacity = Float(max(0, min(1, titleLine2Alpha.value)))
        }

        let artistVis = artistAlpha.value >= 0.005
        musicArtist.isHidden = !artistVis
        if artistVis {
            let aScale = max(0.1, artistScale.value)
            musicArtist.setLayout(
                position: CGPoint(x: artistX.value, y: artistY.value),
                unscaledSize: CGSize(width: max(30, artistW.value / aScale), height: 17),
                scale: aScale
            )
            musicArtist.opacity = Float(max(0, min(1, artistAlpha.value)))
        }

        let ctlVis = ctlAlpha.value >= 0.005
        prevBtn.isHidden = !ctlVis
        playBtn.isHidden = !ctlVis
        nextBtn.isHidden = !ctlVis
        if ctlVis {
            let btnD = ctlDiameter.value
            let cA = Float(max(0, min(1, ctlAlpha.value)))
            prevBtn.setCenter(CGPoint(x: ctlCenterX.value - ctlStep.value, y: ctlY.value), diameter: btnD)
            playBtn.setCenter(CGPoint(x: ctlCenterX.value, y: ctlY.value), diameter: btnD)
            nextBtn.setCenter(CGPoint(x: ctlCenterX.value + ctlStep.value, y: ctlY.value), diameter: btnD)
            prevBtn.opacity = cA
            playBtn.opacity = cA
            nextBtn.opacity = cA
        }

        let trackVis = trackAlpha.value >= 0.005
        timelineSlider.isHidden = !trackVis
        if trackVis {
            timelineSlider.frame = CGRect(x: trackX.value, y: trackY.value - 8, width: max(10, trackW.value), height: 16)
            timelineSlider.opacity = Float(max(0, min(1, trackAlpha.value)))
            timelineSlider.layoutParts()
        }

        let metaVis = panelMetaAlpha.value >= 0.005
        timeElapsed.isHidden = !metaVis
        timeRemaining.isHidden = !metaVis
        if metaVis {
            let pA = Float(max(0, min(1, panelMetaAlpha.value)))
            timeElapsed.frame = CGRect(x: cl, y: 95, width: 48, height: 14)
            timeElapsed.opacity = pA
            timeRemaining.frame = CGRect(x: cr - 48, y: 95, width: 48, height: 14)
            timeRemaining.opacity = pA
        }

        let volVis = volAlpha.value >= 0.005
        volLoLayer.isHidden = !volVis
        volHiLayer.isHidden = !volVis
        volumeSlider.isHidden = !volVis
        if volVis {
            let vA = Float(max(0, min(1, volAlpha.value)))
            let vtw: CGFloat = 96
            let vhX = cr - 18
            let vtX = vhX - 8 - vtw
            let vlX = vtX - 8 - 12
            let volY: CGFloat = 58
            volLoLayer.frame = CGRect(x: vlX, y: volY - 8, width: 14, height: 16)
            volLoLayer.opacity = vA
            volHiLayer.frame = CGRect(x: vhX, y: volY - 8, width: 18, height: 16)
            volHiLayer.opacity = vA
            volumeSlider.frame = CGRect(x: vtX, y: volY - 9, width: vtw, height: 18)
            volumeSlider.opacity = vA
            volumeSlider.layoutParts()
        }

        let swVis = switcherAlpha.value >= 0.005
        modeSwitcher.isHidden = !swVis
        if swVis {
            let swX = cr - modeSwitcher.totalWidth
            modeSwitcher.frame = CGRect(x: swX, y: 12, width: modeSwitcher.totalWidth, height: modeSwitcher.totalHeight)
            modeSwitcher.opacity = Float(max(0, min(1, switcherAlpha.value)))
        }

        let nbS = max(1, noneBoxS.value)
        let noneBoxVis = noneBoxAlpha.value >= 0.005
        noneBox.isHidden = !noneBoxVis
        if noneBoxVis {
            noneBox.frame = CGRect(x: noneBoxX.value, y: noneBoxY.value, width: nbS, height: nbS)
            noneBox.cornerRadius = noneBoxR.value
            noneBox.opacity = Float(max(0, min(1, noneBoxAlpha.value)))
        }

        let noneGlyphVis = noneGlyphAlpha.value >= 0.005
        noneGlyph.isHidden = !noneGlyphVis
        if noneGlyphVis {
            noneGlyph.bounds = CGRect(x: 0, y: 0, width: 40, height: 40)
            noneGlyph.position = CGPoint(x: noneBoxX.value + nbS / 2, y: noneBoxY.value + nbS / 2)
            noneGlyph.transform = CATransform3DMakeScale(noneGlyphScale.value, noneGlyphScale.value, 1)
            noneGlyph.opacity = Float(max(0, min(1, noneGlyphAlpha.value)))
        }

        let noneTextVis = noneTextAlpha.value >= 0.005
        noneTitle.isHidden = !noneTextVis
        noneSub.isHidden = !noneTextVis
        if noneTextVis {
            let ntScale = max(0.1, noneTextScale.value)
            let ntA = Float(max(0, min(1, noneTextAlpha.value)))
            noneTitle.bounds = CGRect(x: 0, y: 0, width: 180, height: 20)
            noneTitle.position = CGPoint(x: noneTextX.value, y: noneTextY.value)
            noneTitle.transform = CATransform3DMakeScale(ntScale, ntScale, 1)
            noneTitle.opacity = ntA

            noneSub.bounds = CGRect(x: 0, y: 0, width: 180, height: 16)
            noneSub.position = CGPoint(x: noneTextX.value, y: noneTextY.value + 20 * ntScale)
            noneSub.transform = CATransform3DMakeScale(ntScale, ntScale, 1)
            noneSub.opacity = ntA
        }

        let wxGlyphVis = wxGlyphAlpha.value >= 0.005
        wxGlyph.isHidden = !wxGlyphVis
        if wxGlyphVis {
            wxGlyph.bounds = CGRect(x: 0, y: 0, width: 48, height: 48)
            wxGlyph.position = CGPoint(x: wxGlyphCX.value, y: wxGlyphCY.value)
            wxGlyph.transform = CATransform3DMakeScale(wxGlyphScale.value, wxGlyphScale.value, 1)
            wxGlyph.opacity = Float(max(0, min(1, wxGlyphAlpha.value)))
        }

        let wxTempVis = wxTempAlpha.value >= 0.005
        wxTemp.isHidden = !wxTempVis
        if wxTempVis {
            let wtScale = max(0.1, wxTempScale.value)
            wxTemp.bounds = CGRect(x: 0, y: 0, width: 120, height: 42)
            wxTemp.position = CGPoint(x: wxTempX.value, y: wxTempY.value)
            wxTemp.transform = CATransform3DMakeScale(wtScale, wtScale, 1)
            wxTemp.opacity = Float(max(0, min(1, wxTempAlpha.value)))
        }

        let wxDetailVis = wxDetailAlpha.value >= 0.005
        wxCond.isHidden = !wxDetailVis
        wxSub.isHidden = !wxDetailVis
        if wxDetailVis {
            let wdScale = max(0.1, wxDetailScale.value)
            let wdA = Float(max(0, min(1, wxDetailAlpha.value)))
            wxCond.bounds = CGRect(x: 0, y: 0, width: 180, height: 20)
            wxCond.position = CGPoint(x: wxDetailX.value, y: wxDetailY.value)
            wxCond.transform = CATransform3DMakeScale(wdScale, wdScale, 1)
            wxCond.opacity = wdA

            wxSub.bounds = CGRect(x: 0, y: 0, width: 200, height: 16)
            wxSub.position = CGPoint(x: wxDetailX.value, y: wxDetailY.value + 20 * wdScale)
            wxSub.transform = CATransform3DMakeScale(wdScale, wdScale, 1)
            wxSub.opacity = wdA
        }

        let wxHourlyVis = wxHourlyAlpha.value >= 0.005
        if wxHourlyVis {
            let whA = Float(max(0, min(1, wxHourlyAlpha.value)))
            let span = (cr - cl) / 5
            for i in 0..<5 {
                let colCX = cl + (CGFloat(i) + 0.5) * span
                wxHourTime[i].isHidden = false
                wxHourIcon[i].isHidden = false
                wxHourTemp[i].isHidden = false
                wxHourTime[i].frame = CGRect(x: colCX - 54, y: 84, width: 40, height: 14)
                wxHourTime[i].opacity = whA
                wxHourIcon[i].frame = CGRect(x: colCX - 10, y: 83, width: 18, height: 16)
                wxHourIcon[i].opacity = whA
                wxHourTemp[i].frame = CGRect(x: colCX + 11, y: 83, width: 38, height: 16)
                wxHourTemp[i].opacity = whA
            }
        } else if !wxHourTime[0].isHidden {
            for i in 0..<5 {
                wxHourTime[i].isHidden = true
                wxHourIcon[i].isHidden = true
                wxHourTemp[i].isHidden = true
            }
        }

        let tmGlyphVis = tmGlyphAlpha.value >= 0.005
        tmGlyph.isHidden = !tmGlyphVis
        if tmGlyphVis {
            tmGlyph.frame = CGRect(x: tmGlyphX.value, y: tmGlyphY.value - 12, width: 28, height: 24)
            tmGlyph.opacity = Float(max(0, min(1, tmGlyphAlpha.value)))
        }

        let tmTimeVis = tmTimeAlpha.value >= 0.005
        tmTime.isHidden = !tmTimeVis
        if tmTimeVis {
            let ttScale = max(0.1, tmTimeScale.value)
            tmTime.bounds = CGRect(x: 0, y: 0, width: 140, height: 42)
            tmTime.position = CGPoint(x: tmTimeX.value, y: tmTimeY.value)
            tmTime.transform = CATransform3DMakeScale(ttScale, ttScale, 1)
            tmTime.opacity = Float(max(0, min(1, tmTimeAlpha.value)))
        }

        let tmPanelVis = tmPanelAlpha.value >= 0.005
        tmStatusSub.isHidden = !tmPanelVis
        let count = min(tmPresets.count, max(1, timerPresetOptions.count))
        if tmPanelVis {
            let tpaA = Float(max(0, min(1, tmPanelAlpha.value)))
            tmStatusSub.frame = CGRect(x: cl + 6, y: 58, width: 180, height: 16)
            tmStatusSub.opacity = tpaA
            for i in 0..<count {
                let offsetFromRight = CGFloat(count - 1 - i) * 46
                tmPresets[i].isHidden = false
                tmPresets[i].setRect(CGRect(x: cr - 40 - offsetFromRight, y: 44, width: 40, height: 24))
                tmPresets[i].opacity = tpaA
            }
        } else {
            for i in 0..<tmPresets.count {
                tmPresets[i].isHidden = true
            }
        }

        let tmBtnVis = tmBtnAlpha.value >= 0.005
        tmStartBtn.isHidden = !tmBtnVis
        tmResetBtn.isHidden = !tmBtnVis
        if tmBtnVis {
            let tbA = Float(max(0, min(1, tmBtnAlpha.value)))
            tmStartBtn.setCenter(CGPoint(x: tmStartX.value, y: tmBtnY.value), diameter: 30)
            tmResetBtn.setCenter(CGPoint(x: tmResetX.value, y: tmBtnY.value), diameter: 30)
            tmStartBtn.opacity = tbA
            tmResetBtn.opacity = tbA
        }
    }

    func hitZone(at p: CGPoint) -> HitZone {
        guard currentPillRect.insetBy(dx: -4, dy: -4).contains(p) else { return .none }

        if expansion == .panel, tabs.count > 1, let seg = modeSwitcher.segmentAt(pointInParent: p) {
            return .switcher(seg)
        }

        if contentKind == .music && expansion != .idle {
            if prevBtn.contains(point: p) { return .prev }
            if playBtn.contains(point: p) { return .play }
            if nextBtn.contains(point: p) { return .next }
            if expansion == .panel {
                if timelineSlider.hitRect(verticalPad: 8).contains(p) { return .timeline }
                if track.supportsVolume && volumeSlider.hitRect(verticalPad: 10).contains(p) { return .volume }
            }
        } else if contentKind == .timer && expansion != .idle {
            if tmStartBtn.contains(point: p) { return .timerStart }
            if tmResetBtn.contains(point: p) { return .timerReset }
            if expansion == .panel {
                let presets = timerPresetOptions.isEmpty ? [5, 15, 25] : Array(timerPresetOptions.prefix(3))
                for i in 0..<min(tmPresets.count, presets.count) {
                    if tmPresets[i].frame.contains(p) { return .timerPreset(i) }
                }
            }
        }

        return .background
    }

    private func toCustomLocal(_ p: CGPoint) -> CGPoint {
        CGPoint(x: p.x - customBounds.minX, y: p.y - customBounds.minY)
    }

    func updateHover(at point: CGPoint?) {
        if case .custom = contentKind, !customContainer.isHidden {
            if let point, customBounds.contains(point) {
                customTree.handleHover(at: toCustomLocal(point))
            } else {
                customTree.handleHover(at: nil)
            }
        }
        let next = point.map { hitZone(at: $0) } ?? .none
        guard next != hoveredZone else { return }
        applyHover(zone: hoveredZone, active: false)
        hoveredZone = next
        applyHover(zone: hoveredZone, active: true)
        sublayersActive = true
        onNeedAnimation?()
    }

    private func applyHover(zone: HitZone, active: Bool) {
        switch zone {
        case .prev: prevBtn.isHovered = active
        case .play: playBtn.isHovered = active
        case .next: nextBtn.isHovered = active
        case .timeline: timelineSlider.isHovered = active
        case .volume: volumeSlider.isHovered = active
        case .timerStart: tmStartBtn.isHovered = active
        case .timerReset: tmResetBtn.isHovered = active
        case .timerPreset(let idx):
            if idx >= 0 && idx < tmPresets.count { tmPresets[idx].isHovered = active }
        case .switcher(let id): modeSwitcher.setHover(id: active ? id : nil, pressed: false)
        default: break
        }
    }

    private func applyPress(zone: HitZone, pressed: Bool) {
        switch zone {
        case .prev: prevBtn.isPressed = pressed
        case .play: playBtn.isPressed = pressed
        case .next: nextBtn.isPressed = pressed
        case .timeline: timelineSlider.isDragging = pressed
        case .volume: volumeSlider.isDragging = pressed
        case .timerStart: tmStartBtn.isPressed = pressed
        case .timerReset: tmResetBtn.isPressed = pressed
        case .timerPreset(let idx):
            if idx >= 0 && idx < tmPresets.count { tmPresets[idx].isPressed = pressed }
        case .switcher(let id): modeSwitcher.setHover(id: id, pressed: pressed)
        default: break
        }
    }

    override func mouseDown(with event: NSEvent) {
        let p = convert(event.locationInWindow, from: nil)
        let zone = hitZone(at: p)
        if case .switcher = zone {
            pressedZone = zone
            applyPress(zone: zone, pressed: true)
            sublayersActive = true
            onNeedAnimation?()
            return
        }

        if case .custom = contentKind, !customContainer.isHidden, customBounds.contains(p) {
            if customTree.handleMouseDown(at: toCustomLocal(p)) {
                pressedZone = .custom
                onNeedAnimation?()
                return
            }
        }

        pressedZone = zone
        applyPress(zone: zone, pressed: true)
        sublayersActive = true

        if zone == .timeline {
            isScrubbingTimeline = true
            scrubTimeline(at: p)
        } else if zone == .volume {
            onVolumeDragBegan?()
            scrubVolume(at: p)
        }
        onNeedAnimation?()
    }

    override func mouseDragged(with event: NSEvent) {
        let p = convert(event.locationInWindow, from: nil)
        if pressedZone == .custom {
            customTree.handleMouseDragged(at: toCustomLocal(p))
        } else if pressedZone == .timeline {
            scrubTimeline(at: p)
        } else if pressedZone == .volume {
            scrubVolume(at: p)
        }
        onNeedAnimation?()
    }

    override func mouseUp(with event: NSEvent) {
        let p = convert(event.locationInWindow, from: nil)
        let started = pressedZone
        pressedZone = .none

        if started == .custom {
            _ = customTree.handleMouseUp(at: toCustomLocal(p))
            updateHover(at: p)
            onNeedAnimation?()
            return
        }

        let endZone = hitZone(at: p)
        applyPress(zone: started, pressed: false)
        sublayersActive = true

        switch started {
        case .timeline:
            scrubTimeline(at: p)
            isScrubbingTimeline = false
            onSeek?(scrubMs)
        case .volume:
            scrubVolume(at: p)
            onVolumeDragEnded?()
        case .prev, .play, .next:
            if endZone == started { onMusicAction?(started) }
        case .timerStart:
            if endZone == started { onTimerToggle?() }
        case .timerReset:
            if endZone == started { onTimerReset?() }
        case .timerPreset(let idx):
            let presets = timerPresetOptions.isEmpty ? [5, 15, 25] : Array(timerPresetOptions.prefix(3))
            if endZone == started, idx >= 0, idx < presets.count {
                onTimerPreset?(presets[idx])
            }
        case .switcher(let target):
            if endZone == started { onSelectTab?(target) }
        case .background:
            if endZone == .background { onToggleExpand?(p) }
        case .none, .custom:
            break
        }

        updateHover(at: p)
        onNeedAnimation?()
    }

    private func scrubTimeline(at p: CGPoint) {
        let frac = timelineSlider.fractionFor(pointInParent: p)
        timelineSlider.snapFraction(frac)
        scrubMs = Double(frac) * track.durationMs
        updateTimeLabels(ms: scrubMs)
    }

    private func scrubVolume(at p: CGPoint) {
        let frac = volumeSlider.fractionFor(pointInParent: p)
        volumeSlider.snapFraction(frac)
        let pct = Int((frac * 100.0).rounded())
        onVolumeChange?(pct)
    }
}

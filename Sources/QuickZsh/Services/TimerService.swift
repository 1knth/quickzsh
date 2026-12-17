import AppKit
import Foundation

enum FocusTimerPhase: String {
    case idle
    case run
    case pause
    case done

    var statusLabel: String {
        switch self {
        case .idle: return "Ready"
        case .run: return "Running"
        case .pause: return "Paused"
        case .done: return "Time's up"
        }
    }
}

final class TimerService {
    var phase: FocusTimerPhase = .idle
    var durationMs: Int64 = 1_500_000
    var endEpochMs: Int64 = 0
    var leftMs: Int64 = 1_500_000
    var presets: [Int] = [5, 15, 25]
    var onChange: (() -> Void)?
    var onFinished: (() -> Void)?

    private let statePath: String
    private var tickTimer: Timer?
    private var lastReportedText = ""

    init(presets: [Int]? = nil) {
        self.statePath = "\(NSTemporaryDirectory())quickzsh-timer-\(getuid()).state"
        if let presets, !presets.isEmpty {
            self.presets = Array(presets.prefix(3))
        }
        load()
        syncTickTimer()
    }

    func configure(presets: [Int]?) {
        let next = (presets?.isEmpty == false) ? Array(presets!.prefix(3)) : [5, 15, 25]
        guard next != self.presets else { return }
        self.presets = next
        onChange?()
    }

    var remainingMs: Int64 {
        if phase == .run {
            return max(0, endEpochMs - Self.nowEpochMs())
        }
        return max(0, leftMs)
    }

    var formattedRemaining: String {
        let secs = (remainingMs + 999) / 1000
        return String(format: "%d:%02d", secs / 60, secs % 60)
    }

    var presetMinutes: Int {
        Int(durationMs / 60_000)
    }

    func toggle() {
        let now = Self.nowEpochMs()
        if phase == .run {
            leftMs = max(0, endEpochMs - now)
            phase = .pause
            endEpochMs = 0
        } else {
            let rem = remainingMs
            if phase == .done || rem <= 0 {
                leftMs = durationMs
            } else {
                leftMs = rem
            }
            phase = .run
            endEpochMs = now + leftMs
        }
        save()
        syncTickTimer()
        onChange?()
    }

    func reset() {
        phase = .idle
        leftMs = durationMs
        endEpochMs = 0
        save()
        syncTickTimer()
        onChange?()
    }

    func setPreset(minutes: Int) {
        durationMs = Int64(minutes) * 60_000
        phase = .idle
        leftMs = durationMs
        endEpochMs = 0
        save()
        syncTickTimer()
        onChange?()
    }

    func stop() {
        tickTimer?.invalidate()
        tickTimer = nil
    }

    private func syncTickTimer() {
        if phase == .run {
            if tickTimer == nil {
                tickTimer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
                    self?.checkTick()
                }
            }
        } else {
            tickTimer?.invalidate()
            tickTimer = nil
        }
    }

    private func checkTick() {
        guard phase == .run else { return }
        if remainingMs <= 0 {
            phase = .done
            leftMs = 0
            endEpochMs = 0
            lastReportedText = ""
            save()
            syncTickTimer()
            NSSound(contentsOfFile: "/System/Library/Sounds/Glass.aiff", byReference: true)?.play()
            onChange?()
            onFinished?()
        } else {
            let nextText = formattedRemaining
            if nextText != lastReportedText {
                lastReportedText = nextText
                onChange?()
            }
        }
    }

    private func load() {
        guard let text = try? String(contentsOfFile: statePath, encoding: .utf8) else { return }
        let parts = text.trimmingCharacters(in: .whitespacesAndNewlines).split(separator: " ")
        if parts.count >= 4 {
            phase = FocusTimerPhase(rawValue: String(parts[0])) ?? .idle
            durationMs = Int64(parts[1]) ?? 1_500_000
            endEpochMs = Int64(parts[2]) ?? 0
            leftMs = Int64(parts[3]) ?? durationMs
            if leftMs < 0 { leftMs = durationMs }
            if phase == .run && remainingMs <= 0 {
                phase = .done
                leftMs = 0
                endEpochMs = 0
            }
        }
    }

    private func save() {
        let line = "\(phase.rawValue) \(durationMs) \(endEpochMs) \(leftMs)\n"
        try? line.write(toFile: statePath, atomically: true, encoding: .utf8)
    }

    private static func nowEpochMs() -> Int64 {
        Int64(Date().timeIntervalSince1970 * 1000.0)
    }
}

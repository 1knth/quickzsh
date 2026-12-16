import CoreGraphics
import CoreVideo
import Foundation
import QuartzCore

struct SpringConfig {
    var stiffness: CGFloat
    var damping: CGFloat
    var epsilon: CGFloat = 0.001

    static let open = SpringConfig(stiffness: 420, damping: 29)
    static let close = SpringConfig(stiffness: 480, damping: 44)
    static let snappy = SpringConfig(stiffness: 560, damping: 35)
    static let crisp = SpringConfig(stiffness: 650, damping: 42)
    static let soft = SpringConfig(stiffness: 300, damping: 30)

    static func named(_ name: String?) -> SpringConfig? {
        switch name {
        case "open": return .open
        case "close": return .close
        case "snappy": return .snappy
        case "crisp": return .crisp
        case "soft": return .soft
        case "none", nil: return nil
        default: return .snappy
        }
    }
}

struct SpringValue {
    var value: CGFloat
    var velocity: CGFloat = 0
    var target: CGFloat
    var config: SpringConfig

    init(_ initial: CGFloat, config: SpringConfig = .open) {
        self.value = initial
        self.target = initial
        self.config = config
    }

    mutating func snap(_ v: CGFloat) {
        value = v
        target = v
        velocity = 0
    }

    mutating func set(_ newTarget: CGFloat, config: SpringConfig? = nil) {
        target = newTarget
        if let config { self.config = config }
    }

    var isSettled: Bool {
        abs(value - target) < config.epsilon && abs(velocity) < config.epsilon * 10
    }

    @discardableResult
    mutating func step(dt: CGFloat) -> Bool {
        if isSettled {
            if value != target {
                value = target
                velocity = 0
                return true
            }
            return false
        }
        let clampedDt = min(dt, 1.0 / 30.0)
        let substeps = 2
        let h = clampedDt / CGFloat(substeps)
        let k = config.stiffness
        let c = config.damping

        for _ in 0..<substeps {
            let x1 = value - target
            let v1 = velocity
            let a1 = -k * x1 - c * v1

            let x2 = x1 + 0.5 * h * v1
            let v2 = v1 + 0.5 * h * a1
            let a2 = -k * x2 - c * v2

            let x3 = x1 + 0.5 * h * v2
            let v3 = v1 + 0.5 * h * a2
            let a3 = -k * x3 - c * v3

            let x4 = x1 + h * v3
            let v4 = v1 + h * a3
            let a4 = -k * x4 - c * v4

            value += (h / 6.0) * (v1 + 2 * v2 + 2 * v3 + v4)
            velocity += (h / 6.0) * (a1 + 2 * a2 + 2 * a3 + a4)
        }

        if isSettled {
            value = target
            velocity = 0
        }
        return true
    }
}

final class DisplayClock {
    private var link: CVDisplayLink?
    private var running = false
    private var lastTime: CFTimeInterval = 0
    var onTick: ((CGFloat) -> Void)?

    init() {
        var dl: CVDisplayLink?
        CVDisplayLinkCreateWithActiveCGDisplays(&dl)
        guard let dl else { return }
        self.link = dl
        let opaque = Unmanaged.passUnretained(self).toOpaque()
        CVDisplayLinkSetOutputCallback(dl, { _, _, _, _, _, userInfo in
            guard let userInfo else { return kCVReturnSuccess }
            let clock = Unmanaged<DisplayClock>.fromOpaque(userInfo).takeUnretainedValue()
            DispatchQueue.main.async { [weak clock] in
                clock?.fire()
            }
            return kCVReturnSuccess
        }, opaque)
    }

    deinit {
        stop()
    }

    func setDisplay(_ displayID: CGDirectDisplayID) {
        guard let link else { return }
        CVDisplayLinkSetCurrentCGDisplay(link, displayID)
    }

    func start() {
        guard let link, !running else { return }
        running = true
        lastTime = CACurrentMediaTime()
        CVDisplayLinkStart(link)
    }

    func stop() {
        guard let link, running else { return }
        running = false
        CVDisplayLinkStop(link)
    }

    var isRunning: Bool { running }

    private func fire() {
        guard running else { return }
        let now = CACurrentMediaTime()
        let dt = lastTime > 0 ? CGFloat(now - lastTime) : (1.0 / 60.0)
        lastTime = now
        onTick?(max(1.0 / 240.0, min(dt, 1.0 / 20.0)))
    }
}

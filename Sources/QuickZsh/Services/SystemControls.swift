import CoreAudio
import CoreGraphics
import CoreWLAN
import Foundation
import IOKit.pwr_mgt

final class SystemControls {
    var onUpdate: ((ControlsSnapshot) -> Void)?

    private typealias GetBrightness = @convention(c) (CGDirectDisplayID, UnsafeMutablePointer<Float>) -> Int32
    private typealias SetBrightness = @convention(c) (CGDirectDisplayID, Float) -> Int32
    private typealias SetDarkMode = @convention(c) (Bool) -> Void
    private typealias ReadFlag = @convention(c) (NSObject, Selector) -> Bool
    private typealias WriteFlag = @convention(c) (NSObject, Selector, Bool) -> Bool
    private typealias ReadStatus = @convention(c) (NSObject, Selector, UnsafeMutableRawPointer) -> Bool
    private typealias ReadKeyboard = @convention(c) (NSObject, Selector, UInt64) -> Float
    private typealias WriteKeyboard = @convention(c) (NSObject, Selector, Float, UInt64) -> Bool

    private let queue = DispatchQueue(label: "com.quickzsh.system.controls", qos: .userInitiated)
    private lazy var getBrightness: GetBrightness? = privateFunction("DisplayServices", "DisplayServicesGetBrightness")
    private lazy var setBrightness: SetBrightness? = privateFunction("DisplayServices", "DisplayServicesSetBrightness")
    private lazy var setDarkMode: SetDarkMode? = privateFunction("SkyLight", "SLSSetAppearanceThemeLegacy")
    private lazy var nightShift = privateClient("CBBlueLightClient")
    private lazy var trueTone = privateClient("CBTrueToneClient")
    private lazy var keyboard = privateClient("KeyboardBrightnessClient")

    private var timer: DispatchSourceTimer?
    private var pendingRefresh: DispatchWorkItem?
    private var lastSnapshot: ControlsSnapshot?
    private var awakeAssertion: IOPMAssertionID?

    deinit {
        timer?.cancel()
        pendingRefresh?.cancel()
        if let awakeAssertion {
            IOPMAssertionRelease(awakeAssertion)
        }
    }

    func start() {
        timer?.cancel()
        let timer = DispatchSource.makeTimerSource(queue: queue)
        timer.schedule(deadline: .now(), repeating: 2)
        timer.setEventHandler { [weak self] in self?.refresh() }
        timer.resume()
        self.timer = timer
    }

    func stop() {
        timer?.cancel()
        timer = nil
        queue.async { [weak self] in
            guard let self else { return }
            self.pendingRefresh?.cancel()
            self.pendingRefresh = nil
            self.lastSnapshot = nil
        }
    }

    func shutdown() {
        timer?.cancel()
        timer = nil
        queue.async { [weak self] in
            guard let self else { return }
            self.pendingRefresh?.cancel()
            self.pendingRefresh = nil
            self.lastSnapshot = nil
            self.setKeepAwake(false)
        }
    }

    func perform(_ command: ControlCommand) {
        queue.async { [self] in
            apply(command)
            pendingRefresh?.cancel()
            let work = DispatchWorkItem { [weak self] in self?.refresh() }
            pendingRefresh = work
            queue.asyncAfter(deadline: .now() + 0.05, execute: work)
        }
    }

    private func read() -> ControlsSnapshot {
        let wifi = CWWiFiClient.shared().interface()
        return ControlsSnapshot(
            wifiOn: wifi?.powerOn(),
            wifiSignal: wifi.map { Self.signalPercent(rssi: $0.rssiValue()) },
            brightness: readBrightness(),
            keyboardBrightness: readKeyboardBrightness(),
            nightShift: readNightShift(),
            trueTone: readTrueTone(),
            keepAwake: awakeAssertion != nil,
            inputVolume: AudioDevices.volume(of: AudioDevices.current(.input), scope: .input),
            outputs: AudioDevices.outputs(),
            outputId: AudioDevices.current(.output)
        )
    }

    static func signalPercent(rssi: Int) -> Int {
        rssi == 0 ? 0 : max(0, min(100, 2 * (rssi + 100)))
    }

    private func refresh() {
        let snapshot = read()
        guard snapshot != lastSnapshot else { return }
        lastSnapshot = snapshot
        DispatchQueue.main.async { [weak self] in
            guard let self, self.timer != nil else { return }
            self.onUpdate?(snapshot)
        }
    }

    private func apply(_ command: ControlCommand) {
        let on = command.value != 0
        let fraction = Float(max(0, min(100, command.value)) / 100)
        switch command.control {
        case "wifi":
            try? CWWiFiClient.shared().interface()?.setPower(on)
        case "brightness":
            _ = setBrightness?(Self.controllableDisplay(), fraction)
        case "keyboardBrightness":
            guard let keyboard, let id = keyboardId() else { return }
            let selector = NSSelectorFromString("setBrightness:forKeyboard:")
            guard keyboard.responds(to: selector) else { return }
            _ = unsafeBitCast(keyboard.method(for: selector), to: WriteKeyboard.self)(keyboard, selector, fraction, id)
        case "nightShift":
            if let nightShift { writeFlag(nightShift, on) }
        case "trueTone":
            if let trueTone { writeFlag(trueTone, on) }
        case "darkMode":
            setDarkMode?(on)
        case "keepAwake":
            setKeepAwake(on)
        case "volume":
            AudioDevices.setVolume(fraction, of: AudioDevices.current(.output), scope: .output)
        case "muted":
            AudioDevices.setMuted(on, of: AudioDevices.current(.output))
        case "inputVolume":
            AudioDevices.setVolume(fraction, of: AudioDevices.current(.input), scope: .input)
        case "output":
            guard command.value.isFinite, command.value >= 0, command.value <= Double(UInt32.max) else { return }
            AudioDevices.selectOutput(AudioDeviceID(command.value))
        default:
            break
        }
    }

    private func readBrightness() -> Int? {
        var value: Float = 0
        guard let getBrightness, getBrightness(Self.controllableDisplay(), &value) == 0 else { return nil }
        return Int((value * 100).rounded())
    }

    private static func controllableDisplay() -> CGDirectDisplayID {
        var displays = [CGDirectDisplayID](repeating: 0, count: 16)
        var count: UInt32 = 0
        CGGetActiveDisplayList(16, &displays, &count)
        return displays.prefix(Int(count)).first { CGDisplayIsBuiltin($0) != 0 } ?? CGMainDisplayID()
    }

    private func keyboardId() -> UInt64? {
        let selector = NSSelectorFromString("copyKeyboardBacklightIDs")
        guard let keyboard, keyboard.responds(to: selector) else { return nil }
        let ids = keyboard.perform(selector)?.takeRetainedValue() as? [NSNumber]
        return ids?.first?.uint64Value
    }

    private func readKeyboardBrightness() -> Int? {
        guard let keyboard, let id = keyboardId() else { return nil }
        let selector = NSSelectorFromString("brightnessForKeyboard:")
        guard keyboard.responds(to: selector) else { return nil }
        let value = unsafeBitCast(keyboard.method(for: selector), to: ReadKeyboard.self)(keyboard, selector, id)
        return Int((value * 100).rounded())
    }

    private func readNightShift() -> Bool? {
        let selector = NSSelectorFromString("getBlueLightStatus:")
        guard let nightShift, nightShift.responds(to: selector) else { return nil }
        var status = [UInt8](repeating: 0, count: 256)
        let read = unsafeBitCast(nightShift.method(for: selector), to: ReadStatus.self)
        guard read(nightShift, selector, &status) else { return nil }
        let enabledOffset = 1
        return status[enabledOffset] != 0
    }

    private func readTrueTone() -> Bool? {
        guard let trueTone, readFlag(trueTone, "supported") == true else { return nil }
        return readFlag(trueTone, "enabled")
    }

    private func readFlag(_ client: NSObject, _ name: String) -> Bool? {
        let selector = NSSelectorFromString(name)
        guard client.responds(to: selector) else { return nil }
        return unsafeBitCast(client.method(for: selector), to: ReadFlag.self)(client, selector)
    }

    private func writeFlag(_ client: NSObject, _ on: Bool) {
        let selector = NSSelectorFromString("setEnabled:")
        guard client.responds(to: selector) else { return }
        _ = unsafeBitCast(client.method(for: selector), to: WriteFlag.self)(client, selector, on)
    }

    private func setKeepAwake(_ on: Bool) {
        if let awakeAssertion {
            IOPMAssertionRelease(awakeAssertion)
            self.awakeAssertion = nil
        }
        guard on else { return }
        var assertion = IOPMAssertionID(0)
        let status = IOPMAssertionCreateWithName(
            kIOPMAssertionTypePreventUserIdleDisplaySleep as CFString,
            IOPMAssertionLevel(kIOPMAssertionLevelOn),
            "QuickZsh Keep awake" as CFString,
            &assertion
        )
        if status == kIOReturnSuccess { awakeAssertion = assertion }
    }
}

private func privateFramework(_ name: String) -> UnsafeMutableRawPointer? {
    dlopen("/System/Library/PrivateFrameworks/\(name).framework/\(name)", RTLD_LAZY)
}

private func privateFunction<Function>(_ framework: String, _ symbol: String) -> Function? {
    guard let handle = privateFramework(framework), let address = dlsym(handle, symbol) else { return nil }
    return unsafeBitCast(address, to: Function.self)
}

private func privateClient(_ className: String) -> NSObject? {
    _ = privateFramework("CoreBrightness")
    return (NSClassFromString(className) as? NSObject.Type)?.init()
}

import AppKit
import Darwin
import Foundation
import IOKit.ps

final class SystemMonitor {
    var onUpdate: ((_ topic: String, _ payload: SystemDataPayload) -> Void)?

    private var activeTopics: Set<String> = []
    private var appObserver: NSObjectProtocol?
    private var lowPowerObserver: NSObjectProtocol?
    private var powerSourceRunLoopSource: CFRunLoopSource?
    private var statsTimer: Timer?
    private var previousCPUTicks: (user: UInt64, system: UInt64, idle: UInt64, nice: UInt64)?

    private var lastFrontApp: FrontAppSnapshot?
    private var lastBattery: BatterySnapshot?
    private var lastStats: SystemStatsSnapshot?

    deinit {
        stop()
    }

    func updateSubscriptions(_ next: Set<String>) {
        let added = next.subtracting(activeTopics)
        let removed = activeTopics.subtracting(next)
        activeTopics = next

        if removed.contains("frontApp") { stopFrontApp() }
        if removed.contains("battery") { stopBattery() }
        if removed.contains("system") { stopStats() }

        if added.contains("frontApp") { startFrontApp() }
        if added.contains("battery") { startBattery() }
        if added.contains("system") { startStats() }
    }

    func stop() {
        activeTopics.removeAll()
        stopFrontApp()
        stopBattery()
        stopStats()
    }

    private func startFrontApp() {
        emitFrontApp(force: true)
        appObserver = NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.didActivateApplicationNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.emitFrontApp(force: false)
        }
    }

    private func stopFrontApp() {
        if let appObserver {
            NSWorkspace.shared.notificationCenter.removeObserver(appObserver)
            self.appObserver = nil
        }
        lastFrontApp = nil
    }

    private func emitFrontApp(force: Bool) {
        let app = NSWorkspace.shared.frontmostApplication
        let snapshot = FrontAppSnapshot(
            name: app?.localizedName ?? "",
            bundleId: app?.bundleIdentifier ?? ""
        )
        if !force && snapshot == lastFrontApp { return }
        lastFrontApp = snapshot
        onUpdate?("frontApp", SystemDataPayload(frontApp: snapshot))
    }

    private func startBattery() {
        emitBattery(force: true)
        let context = Unmanaged.passUnretained(self).toOpaque()
        if let source = IOPSNotificationCreateRunLoopSource({ ctx in
            guard let ctx else { return }
            let monitor = Unmanaged<SystemMonitor>.fromOpaque(ctx).takeUnretainedValue()
            DispatchQueue.main.async {
                monitor.emitBattery(force: false)
            }
        }, context)?.takeRetainedValue() {
            CFRunLoopAddSource(CFRunLoopGetMain(), source, .defaultMode)
            powerSourceRunLoopSource = source
        }

        lowPowerObserver = NotificationCenter.default.addObserver(
            forName: NSNotification.Name.NSProcessInfoPowerStateDidChange,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.emitBattery(force: false)
        }
    }

    private func stopBattery() {
        if let source = powerSourceRunLoopSource {
            CFRunLoopRemoveSource(CFRunLoopGetMain(), source, .defaultMode)
            powerSourceRunLoopSource = nil
        }
        if let lowPowerObserver {
            NotificationCenter.default.removeObserver(lowPowerObserver)
            self.lowPowerObserver = nil
        }
        lastBattery = nil
    }

    private func emitBattery(force: Bool) {
        let snapshot = readBattery()
        if !force && snapshot == lastBattery { return }
        lastBattery = snapshot
        onUpdate?("battery", SystemDataPayload(battery: snapshot))
    }

    private func readBattery() -> BatterySnapshot {
        let lowPower = ProcessInfo.processInfo.isLowPowerModeEnabled
        guard let info = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),
              let list = IOPSCopyPowerSourcesList(info)?.takeRetainedValue() as? [CFTypeRef] else {
            return BatterySnapshot(percent: 100, charging: false, pluggedIn: true, lowPowerMode: lowPower, hasBattery: false)
        }
        for ps in list {
            guard let desc = IOPSGetPowerSourceDescription(info, ps)?.takeUnretainedValue() as? [String: Any],
                  (desc[kIOPSTypeKey as String] as? String) == (kIOPSInternalBatteryType as String) else {
                continue
            }
            let current = (desc[kIOPSCurrentCapacityKey as String] as? Int) ?? 0
            let maxCap = max(1, (desc[kIOPSMaxCapacityKey as String] as? Int) ?? 100)
            let pct = max(0, min(100, Int((Double(current) / Double(maxCap) * 100.0).rounded())))
            let charging = (desc[kIOPSIsChargingKey as String] as? Bool) ?? false
            let sourceState = (desc[kIOPSPowerSourceStateKey as String] as? String) ?? ""
            let pluggedIn = sourceState == (kIOPSACPowerValue as String) || charging
            return BatterySnapshot(percent: pct, charging: charging, pluggedIn: pluggedIn, lowPowerMode: lowPower, hasBattery: true)
        }
        return BatterySnapshot(percent: 100, charging: false, pluggedIn: true, lowPowerMode: lowPower, hasBattery: false)
    }

    private func startStats() {
        previousCPUTicks = readCPUTicks()
        emitStats()
        statsTimer?.invalidate()
        statsTimer = Timer.scheduledTimer(withTimeInterval: 2.0, repeats: true) { [weak self] _ in
            self?.emitStats()
        }
    }

    private func stopStats() {
        statsTimer?.invalidate()
        statsTimer = nil
        previousCPUTicks = nil
        lastStats = nil
    }

    private func emitStats() {
        let cpu = readCPUPercent()
        let (usedGB, totalGB, memPct) = readMemory()
        let snapshot = SystemStatsSnapshot(
            cpu: cpu,
            memoryUsedGB: (usedGB * 10).rounded() / 10,
            memoryTotalGB: (totalGB * 10).rounded() / 10,
            memoryPercent: memPct
        )
        if snapshot == lastStats { return }
        lastStats = snapshot
        onUpdate?("system", SystemDataPayload(system: snapshot))
    }

    private func readCPUTicks() -> (user: UInt64, system: UInt64, idle: UInt64, nice: UInt64)? {
        var count = mach_msg_type_number_t(MemoryLayout<host_cpu_load_info_data_t>.stride / MemoryLayout<integer_t>.stride)
        var info = host_cpu_load_info_data_t()
        let result = withUnsafeMutablePointer(to: &info) { ptr in
            ptr.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
                host_statistics(mach_host_self(), HOST_CPU_LOAD_INFO, $0, &count)
            }
        }
        guard result == KERN_SUCCESS else { return nil }
        return (
            user: UInt64(info.cpu_ticks.0),
            system: UInt64(info.cpu_ticks.1),
            idle: UInt64(info.cpu_ticks.2),
            nice: UInt64(info.cpu_ticks.3)
        )
    }

    private func readCPUPercent() -> Int {
        guard let current = readCPUTicks() else { return 0 }
        defer { previousCPUTicks = current }
        guard let prev = previousCPUTicks else { return 0 }
        let dUser = current.user &- prev.user
        let dSys = current.system &- prev.system
        let dIdle = current.idle &- prev.idle
        let dNice = current.nice &- prev.nice
        let total = dUser + dSys + dIdle + dNice
        guard total > 0 else { return 0 }
        let busy = dUser + dSys + dNice
        return max(0, min(100, Int((Double(busy) / Double(total) * 100.0).rounded())))
    }

    private func readMemory() -> (usedGB: Double, totalGB: Double, percent: Int) {
        let totalBytes = Double(ProcessInfo.processInfo.physicalMemory)
        let totalGB = totalBytes / 1_073_741_824.0
        var count = mach_msg_type_number_t(MemoryLayout<vm_statistics64_data_t>.stride / MemoryLayout<integer_t>.stride)
        var vm = vm_statistics64_data_t()
        let res = withUnsafeMutablePointer(to: &vm) { ptr in
            ptr.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
                host_statistics64(mach_host_self(), HOST_VM_INFO64, $0, &count)
            }
        }
        guard res == KERN_SUCCESS else {
            return (0, totalGB, 0)
        }
        let pageSize = Double(vm_kernel_page_size)
        let active = Double(vm.active_count)
        let wired = Double(vm.wire_count)
        let compressed = Double(vm.compressor_page_count)
        let usedBytes = (active + wired + compressed) * pageSize
        let usedGB = usedBytes / 1_073_741_824.0
        let pct = totalBytes > 0 ? max(0, min(100, Int((usedBytes / totalBytes * 100.0).rounded()))) : 0
        return (usedGB, totalGB, pct)
    }
}

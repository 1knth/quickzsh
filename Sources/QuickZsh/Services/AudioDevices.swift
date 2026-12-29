import AudioToolbox
import CoreAudio
import Foundation

enum AudioDevices {
    enum Scope {
        case input, output

        var property: AudioObjectPropertyScope {
            self == .input ? kAudioDevicePropertyScopeInput : kAudioDevicePropertyScopeOutput
        }

        var defaultDevice: AudioObjectPropertySelector {
            self == .input ? kAudioHardwarePropertyDefaultInputDevice : kAudioHardwarePropertyDefaultOutputDevice
        }
    }

    private static let system = AudioObjectID(kAudioObjectSystemObject)

    static func current(_ scope: Scope) -> AudioDeviceID {
        var device = AudioDeviceID(kAudioObjectUnknown)
        var size = UInt32(MemoryLayout<AudioDeviceID>.size)
        var property = address(scope.defaultDevice)
        AudioObjectGetPropertyData(system, &property, 0, nil, &size, &device)
        return device
    }

    static func outputs() -> [AudioOutputSnapshot] {
        var property = address(kAudioHardwarePropertyDevices)
        var size: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(system, &property, 0, nil, &size) == noErr else { return [] }
        var devices = [AudioDeviceID](repeating: 0, count: Int(size) / MemoryLayout<AudioDeviceID>.size)
        guard AudioObjectGetPropertyData(system, &property, 0, nil, &size, &devices) == noErr else { return [] }
        return devices.filter(canBeOutput).map { AudioOutputSnapshot(id: $0, name: name(of: $0)) }
    }

    static func selectOutput(_ device: AudioDeviceID) {
        var device = device
        var property = address(kAudioHardwarePropertyDefaultOutputDevice)
        AudioObjectSetPropertyData(system, &property, 0, nil, UInt32(MemoryLayout<AudioDeviceID>.size), &device)
    }

    static func volume(of device: AudioDeviceID, scope: Scope) -> Int? {
        var volume: Float32 = 0
        var size = UInt32(MemoryLayout<Float32>.size)
        var property = address(kAudioHardwareServiceDeviceProperty_VirtualMainVolume, scope.property)
        guard AudioObjectGetPropertyData(device, &property, 0, nil, &size, &volume) == noErr else { return nil }
        return Int((volume * 100).rounded())
    }

    static func setVolume(_ fraction: Float32, of device: AudioDeviceID, scope: Scope) {
        var fraction = fraction
        var property = address(kAudioHardwareServiceDeviceProperty_VirtualMainVolume, scope.property)
        AudioObjectSetPropertyData(device, &property, 0, nil, UInt32(MemoryLayout<Float32>.size), &fraction)
    }

    static func setMuted(_ muted: Bool, of device: AudioDeviceID) {
        var muted: UInt32 = muted ? 1 : 0
        var property = address(kAudioDevicePropertyMute, kAudioDevicePropertyScopeOutput)
        AudioObjectSetPropertyData(device, &property, 0, nil, UInt32(MemoryLayout<UInt32>.size), &muted)
    }

    private static func canBeOutput(_ device: AudioDeviceID) -> Bool {
        var allowed: UInt32 = 0
        var size = UInt32(MemoryLayout<UInt32>.size)
        var property = address(kAudioDevicePropertyDeviceCanBeDefaultDevice, kAudioDevicePropertyScopeOutput)
        return AudioObjectGetPropertyData(device, &property, 0, nil, &size, &allowed) == noErr && allowed != 0
    }

    private static func name(of device: AudioDeviceID) -> String {
        var name: Unmanaged<CFString>?
        var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
        var property = address(kAudioObjectPropertyName)
        guard AudioObjectGetPropertyData(device, &property, 0, nil, &size, &name) == noErr else { return "" }
        return name?.takeRetainedValue() as String? ?? ""
    }

    private static func address(
        _ selector: AudioObjectPropertySelector,
        _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal
    ) -> AudioObjectPropertyAddress {
        AudioObjectPropertyAddress(mSelector: selector, mScope: scope, mElement: kAudioObjectPropertyElementMain)
    }
}

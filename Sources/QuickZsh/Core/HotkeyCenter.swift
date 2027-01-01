import Carbon.HIToolbox

struct HotkeyError: Codable, Equatable {
    enum Reason: String, Codable, Equatable, Error {
        case invalid
        case conflict
        case failed
    }

    let hotkey: String
    let reason: Reason
}

final class HotkeyCenter {
    typealias Registrar = (_ keyCode: UInt32, _ modifiers: UInt32, _ id: EventHotKeyID) -> Result<EventHotKeyRef?, HotkeyError.Reason>

    var onPress: ((String) -> Void)?

    private static let signature: OSType = 0x515A_5348
    private static let modifiers = ["cmd": cmdKey, "alt": optionKey, "ctrl": controlKey, "shift": shiftKey]
    private static let namedKeys = [
        "left": kVK_LeftArrow, "right": kVK_RightArrow, "up": kVK_UpArrow, "down": kVK_DownArrow,
        "return": kVK_Return, "escape": kVK_Escape, "space": kVK_Space, "tab": kVK_Tab,
        "delete": kVK_Delete, "forward-delete": kVK_ForwardDelete,
    ]

    private struct Registration {
        let id: UInt32
        let ref: EventHotKeyRef?
    }

    private let registerHotKey: Registrar
    private let unregisterHotKey: (EventHotKeyRef) -> Void
    private let shouldInstallHandler: Bool
    private var registrations: [String: Registration] = [:]
    private var nextID: UInt32 = 1
    private var eventHandler: EventHandlerRef?

    init(
        registerHotKey: Registrar? = nil,
        unregisterHotKey: ((EventHotKeyRef) -> Void)? = nil,
        installHandler: Bool = true
    ) {
        self.registerHotKey = registerHotKey ?? Self.carbonRegister
        self.unregisterHotKey = unregisterHotKey ?? { UnregisterEventHotKey($0) }
        self.shouldInstallHandler = installHandler
    }

    deinit {
        for registration in registrations.values {
            if let ref = registration.ref {
                unregisterHotKey(ref)
            }
        }
        registrations.removeAll()
        if let eventHandler {
            RemoveEventHandler(eventHandler)
        }
    }

    func update(_ hotkeys: Set<String>) -> [HotkeyError] {
        if shouldInstallHandler {
            installEventHandler()
        }
        for (hotkey, registration) in registrations where !hotkeys.contains(hotkey) {
            if let ref = registration.ref {
                unregisterHotKey(ref)
            }
            registrations[hotkey] = nil
        }
        var errors: [HotkeyError] = []
        for hotkey in hotkeys.sorted() where registrations[hotkey] == nil {
            if let error = register(hotkey) {
                errors.append(error)
            }
        }
        return errors
    }

    static func parse(_ hotkey: String) -> (keyCode: Int, modifiers: Int)? {
        let parts = hotkey.lowercased().split(separator: "+", omittingEmptySubsequences: false).map(String.init)
        guard let key = parts.last, !key.isEmpty, let keyCode = keyCode(for: key) else { return nil }
        var modifierFlags = 0
        for name in parts.dropLast() {
            guard let flag = modifiers[name] else { return nil }
            modifierFlags |= flag
        }
        return (keyCode, modifierFlags)
    }

    static func classifyStatus(_ status: OSStatus) -> HotkeyError.Reason {
        status == OSStatus(eventHotKeyExistsErr) ? .conflict : .failed
    }

    private static func carbonRegister(keyCode: UInt32, modifiers: UInt32, id: EventHotKeyID) -> Result<EventHotKeyRef?, HotkeyError.Reason> {
        var ref: EventHotKeyRef?
        let status = RegisterEventHotKey(keyCode, modifiers, id, GetApplicationEventTarget(), 0, &ref)
        guard status == noErr, let ref else {
            return .failure(classifyStatus(status))
        }
        return .success(ref)
    }

    private func register(_ hotkey: String) -> HotkeyError? {
        guard let parsed = Self.parse(hotkey) else {
            return HotkeyError(hotkey: hotkey, reason: .invalid)
        }
        let id = EventHotKeyID(signature: Self.signature, id: nextID)
        switch registerHotKey(UInt32(parsed.keyCode), UInt32(parsed.modifiers), id) {
        case .success(let ref):
            registrations[hotkey] = Registration(id: nextID, ref: ref)
            nextID += 1
            return nil
        case .failure(let reason):
            return HotkeyError(hotkey: hotkey, reason: reason)
        }
    }

    private func installEventHandler() {
        guard eventHandler == nil else { return }
        var pressed = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, event, context in
            var id = EventHotKeyID()
            GetEventParameter(
                event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID),
                nil, MemoryLayout<EventHotKeyID>.size, nil, &id
            )
            Unmanaged<HotkeyCenter>.fromOpaque(context!).takeUnretainedValue().press(id.id)
            return noErr
        }, 1, &pressed, Unmanaged.passUnretained(self).toOpaque(), &eventHandler)
    }

    private func press(_ id: UInt32) {
        if let hotkey = registrations.first(where: { $0.value.id == id })?.key {
            onPress?(hotkey)
        }
    }

    private static func keyCode(for key: String) -> Int? {
        if let named = namedKeys[key] { return named }
        guard let source = TISCopyCurrentASCIICapableKeyboardLayoutInputSource()?.takeRetainedValue(),
              let property = TISGetInputSourceProperty(source, kTISPropertyUnicodeKeyLayoutData) else {
            return nil
        }
        let layoutData = Unmanaged<CFData>.fromOpaque(property).takeUnretainedValue()
        guard let bytes = CFDataGetBytePtr(layoutData) else { return nil }
        let layout = UnsafeRawPointer(bytes).assumingMemoryBound(to: UCKeyboardLayout.self)
        for keyCode in Array(0...kVK_ANSI_Period) + [kVK_ANSI_Grave] {
            var deadKeys: UInt32 = 0
            var length = 0
            var characters = [UniChar](repeating: 0, count: 4)
            UCKeyTranslate(
                layout, UInt16(keyCode), UInt16(kUCKeyActionDisplay), 0, UInt32(LMGetKbdType()),
                OptionBits(kUCKeyTranslateNoDeadKeysMask), &deadKeys, characters.count, &length, &characters
            )
            if String(utf16CodeUnits: characters, count: length) == key { return keyCode }
        }
        return nil
    }
}

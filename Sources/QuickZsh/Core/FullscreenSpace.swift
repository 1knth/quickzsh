import AppKit

enum FullscreenSpace {
    private typealias ConnectionFn = @convention(c) () -> Int32
    private typealias CurrentSpaceFn = @convention(c) (Int32, CFString) -> UInt64
    private typealias SpaceTypeFn = @convention(c) (Int32, UInt64) -> Int32
    private typealias CopyManagedDisplaySpacesFn = @convention(c) (Int32) -> Unmanaged<CFArray>?

    private static let fullscreenType: Int32 = 4

    private static let skyLightHandle: UnsafeMutableRawPointer? = {
        dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY)
    }()

    private static let functions: (connection: ConnectionFn, currentSpace: CurrentSpaceFn, spaceType: SpaceTypeFn)? = {
        guard let sky = skyLightHandle,
              let connection = dlsym(sky, "SLSMainConnectionID"),
              let currentSpace = dlsym(sky, "SLSManagedDisplayGetCurrentSpace"),
              let spaceType = dlsym(sky, "SLSSpaceGetType") else {
            return nil
        }
        return (
            unsafeBitCast(connection, to: ConnectionFn.self),
            unsafeBitCast(currentSpace, to: CurrentSpaceFn.self),
            unsafeBitCast(spaceType, to: SpaceTypeFn.self)
        )
    }()

    private static let copyManagedDisplaySpacesFn: CopyManagedDisplaySpacesFn? = {
        guard let sky = skyLightHandle,
              let symbol = dlsym(sky, "SLSCopyManagedDisplaySpaces") else {
            return nil
        }
        return unsafeBitCast(symbol, to: CopyManagedDisplaySpacesFn.self)
    }()

    static func isShowing(on displayID: CGDirectDisplayID) -> Bool {
        guard let functions, let identifier = managedDisplayIdentifier(for: displayID) else { return false }
        let connection = functions.connection()
        let space = functions.currentSpace(connection, identifier)
        return functions.spaceType(connection, space) == fullscreenType
    }

    static func spaces(for screens: [NSScreen] = NSScreen.screens) -> [SpaceSnapshot] {
        let displays = screens.map { screen -> (displayID: CGDirectDisplayID, identifier: String?) in
            let displayID = NotchMetrics.displayID(for: screen)
            return (displayID, managedDisplayIdentifier(for: displayID) as String?)
        }
        let rawDisplays: [[String: Any]]?
        if let connection = functions?.connection(),
           let copySpaces = copyManagedDisplaySpacesFn,
           let list = copySpaces(connection)?.takeRetainedValue() as? [[String: Any]] {
            rawDisplays = list
        } else {
            rawDisplays = nil
        }
        return parseManagedDisplaySpaces(rawDisplays, displays: displays)
    }

    static func parseManagedDisplaySpaces(
        _ rawDisplays: [[String: Any]]?,
        displays: [(displayID: CGDirectDisplayID, identifier: String?)]
    ) -> [SpaceSnapshot] {
        var entriesByIdentifier: [String: [String: Any]] = [:]
        if let rawDisplays {
            for entry in rawDisplays {
                if let id = entry["Display Identifier"] as? String {
                    entriesByIdentifier[id.lowercased()] = entry
                }
            }
        }
        let singleMainFallback = (rawDisplays?.count == 1 && displays.count == 1) ? entriesByIdentifier["main"] : nil

        return displays.map { display in
            let entry = display.identifier.flatMap { entriesByIdentifier[$0.lowercased()] } ?? singleMainFallback
            guard let entry else {
                return SpaceSnapshot(
                    displayId: display.displayID,
                    spaceId: nil,
                    desktopNumber: nil,
                    desktopCount: 0,
                    isFullscreen: false
                )
            }
            let rawSpaces = entry["Spaces"] as? [[String: Any]] ?? []
            let regularSpaces = rawSpaces.filter { (extractInt($0["type"]) ?? 0) == 0 }
            let current = entry["Current Space"] as? [String: Any]
            let currentID = current.flatMap(extractSpaceID)
            let currentType = current.flatMap { extractInt($0["type"]) }
                ?? rawSpaces.first(where: { extractSpaceID($0) == currentID }).flatMap { extractInt($0["type"]) }
            let isFullscreen = currentType == Int(fullscreenType)
            let desktopNumber: Int?
            if !isFullscreen,
               let currentID,
               let index = regularSpaces.firstIndex(where: { extractSpaceID($0) == currentID }) {
                desktopNumber = index + 1
            } else {
                desktopNumber = nil
            }
            return SpaceSnapshot(
                displayId: display.displayID,
                spaceId: currentID,
                desktopNumber: desktopNumber,
                desktopCount: regularSpaces.count,
                isFullscreen: isFullscreen
            )
        }
    }

    private static func extractSpaceID(_ dictionary: [String: Any]) -> UInt64? {
        extractUInt64(dictionary["ManagedSpaceID"]) ?? extractUInt64(dictionary["id64"])
    }

    private static func extractUInt64(_ value: Any?) -> UInt64? {
        if let number = value as? NSNumber {
            let signed = number.int64Value
            return signed >= 0 ? UInt64(signed) : nil
        }
        return nil
    }

    private static func extractInt(_ value: Any?) -> Int? {
        (value as? NSNumber)?.intValue
    }

    private static func managedDisplayIdentifier(for displayID: CGDirectDisplayID) -> CFString? {
        guard NSScreen.screensHaveSeparateSpaces else { return "Main" as CFString }
        guard let uuid = CGDisplayCreateUUIDFromDisplayID(displayID)?.takeRetainedValue() else { return nil }
        return CFUUIDCreateString(nil, uuid)
    }
}

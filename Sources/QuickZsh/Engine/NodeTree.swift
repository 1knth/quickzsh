import Foundation

enum NodeType: String, Codable {
    case box
    case row
    case column
    case stack
    case spacer
    case text
    case marquee
    case icon
    case button
    case slider
    case equalizer
    case image
    case circle
    case path
    case line
}

enum SpringSpec: Codable, Equatable {
    case preset(String)
    case custom(stiffness: Double?, damping: Double?, duration: Double?, bounce: Double?)

    private enum CodingKeys: String, CodingKey {
        case stiffness, damping, duration, bounce
    }

    init(from decoder: Decoder) throws {
        if let single = try? decoder.singleValueContainer(), let name = try? single.decode(String.self) {
            self = .preset(name)
            return
        }
        let container = try decoder.container(keyedBy: CodingKeys.self)
        self = .custom(
            stiffness: try container.decodeIfPresent(Double.self, forKey: .stiffness),
            damping: try container.decodeIfPresent(Double.self, forKey: .damping),
            duration: try container.decodeIfPresent(Double.self, forKey: .duration),
            bounce: try container.decodeIfPresent(Double.self, forKey: .bounce)
        )
    }

    func encode(to encoder: Encoder) throws {
        switch self {
        case .preset(let name):
            var container = encoder.singleValueContainer()
            try container.encode(name)
        case .custom(let stiffness, let damping, let duration, let bounce):
            var container = encoder.container(keyedBy: CodingKeys.self)
            try container.encodeIfPresent(stiffness, forKey: .stiffness)
            try container.encodeIfPresent(damping, forKey: .damping)
            try container.encodeIfPresent(duration, forKey: .duration)
            try container.encodeIfPresent(bounce, forKey: .bounce)
        }
    }
}

struct VisualPatch: Codable, Equatable {
    var opacity: Double?
    var scale: Double?
    var rotation: Double?
    var offsetX: Double?
    var offsetY: Double?
    var background: String?
    var borderColor: String?
    var radius: Double?

    static func preset(_ name: String) -> VisualPatch? {
        switch name.lowercased() {
        case "fade": return VisualPatch(opacity: 0)
        case "pop": return VisualPatch(opacity: 0, scale: 0.86, offsetY: 6)
        case "zoom": return VisualPatch(opacity: 0, scale: 0.72)
        case "slide-up": return VisualPatch(opacity: 0, offsetY: 14)
        case "slide-down": return VisualPatch(opacity: 0, offsetY: -14)
        case "slide-left": return VisualPatch(opacity: 0, offsetX: 18)
        case "slide-right": return VisualPatch(opacity: 0, offsetX: -18)
        default: return nil
        }
    }
}

enum TransitionSpec: Codable, Equatable {
    case preset(String)
    case custom(VisualPatch)

    init(from decoder: Decoder) throws {
        if let single = try? decoder.singleValueContainer(), let name = try? single.decode(String.self) {
            self = .preset(name)
            return
        }
        self = .custom(try VisualPatch(from: decoder))
    }

    func encode(to encoder: Encoder) throws {
        switch self {
        case .preset(let name):
            var container = encoder.singleValueContainer()
            try container.encode(name)
        case .custom(let patch):
            try patch.encode(to: encoder)
        }
    }

    var resolved: VisualPatch? {
        switch self {
        case .preset(let name): return VisualPatch.preset(name)
        case .custom(let patch): return patch
        }
    }
}

struct UINode: Codable, Equatable {
    var type: NodeType
    var key: String?
    var id: String?
    var width: Double?
    var height: Double?
    var minWidth: Double?
    var minHeight: Double?
    var maxWidth: Double?
    var maxHeight: Double?
    var flex: Double?
    var padding: Double?
    var paddingX: Double?
    var paddingY: Double?
    var paddingTop: Double?
    var paddingRight: Double?
    var paddingBottom: Double?
    var paddingLeft: Double?
    var gap: Double?
    var align: String?
    var justify: String?
    var position: String?
    var x: Double?
    var y: Double?
    var top: Double?
    var left: Double?
    var right: Double?
    var bottom: Double?
    var background: String?
    var gradient: [String]?
    var gradientDirection: String?
    var borderColor: String?
    var borderWidth: Double?
    var radius: Double?
    var opacity: Double?
    var scale: Double?
    var rotation: Double?
    var clip: Bool?
    var shadow: Bool?
    var shadowColor: String?
    var shadowRadius: Double?
    var shadowOpacity: Double?
    var shadowOffsetY: Double?
    var spring: SpringSpec?
    var delay: Double?
    var enter: TransitionSpec?
    var exit: TransitionSpec?
    var hover: VisualPatch?
    var press: VisualPatch?
    var animate: String?
    var animateDuration: Double?

    var text: String?
    var font: String?
    var letterSpacing: Double?
    var size: Double?
    var weight: String?
    var color: String?
    var textAlign: String?
    var tabular: Bool?
    var monospace: Bool?
    var maxLines: Int?

    var name: String?
    var icon: String?
    var label: String?
    var diameter: Double?
    var active: Bool?
    var tint: String?

    var value: Double?
    var baseHeight: Double?
    var hoverHeight: Double?
    var knobSize: Double?
    var showKnobOnHover: Bool?
    var fillColor: String?
    var trackColor: String?

    var playing: Bool?
    var src: String?

    var fill: String?
    var stroke: String?
    var strokeWidth: Double?
    var lineCap: String?
    var lineJoin: String?
    var dash: [Double]?
    var progress: Double?
    var strokeStart: Double?
    var strokeEnd: Double?
    var d: String?
    var viewBox: [Double]?
    var x1: Double?
    var y1: Double?
    var x2: Double?
    var y2: Double?

    var onClick: String?
    var onRightClick: String?
    var onScroll: String?
    var onHoverStart: String?
    var onHoverEnd: String?
    var onChange: String?
    var onCommit: String?

    var children: [UINode]?
}

struct WeatherConfig: Codable, Equatable {
    var location: String?
    var latitude: Double?
    var longitude: Double?
}

struct NotchTabSpec: Codable, Equatable {
    var id: String
    var builtin: String?
    var icon: String?
    var idleWingWidth: Double?
    var peekWingWidth: Double?
    var peekHeight: Double?
    var panelHeight: Double?
    var idle: UINode?
    var peek: UINode?
    var panel: UINode?
}

struct NotchTheme: Codable, Equatable {
    var background: String?
    var rimColor: String?
    var accentColor: String?
}

struct NotchIslandSpec: Codable, Equatable {
    var defaultMode: String?
    var tabs: [NotchTabSpec]?
    var weather: WeatherConfig?
    var timerPresets: [Int]?
    var spotifyEnvPath: String?
    var theme: NotchTheme?
}

enum CoordValue: Codable, Equatable {
    case points(Double)
    case percent(Double)

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let num = try? container.decode(Double.self) {
            self = .points(num)
            return
        }
        let raw = try container.decode(String.self).trimmingCharacters(in: .whitespaces)
        if raw.hasSuffix("%"), let pct = Double(raw.dropLast()) {
            self = .percent(pct / 100.0)
            return
        }
        if let num = Double(raw) {
            self = .points(num)
            return
        }
        throw DecodingError.dataCorruptedError(in: container, debugDescription: "Invalid coordinate: \(raw)")
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .points(let value): try container.encode(value)
        case .percent(let ratio): try container.encode("\(ratio * 100)%")
        }
    }

    func resolve(span: CGFloat) -> CGFloat {
        switch self {
        case .points(let value): return CGFloat(value)
        case .percent(let ratio): return span * CGFloat(ratio)
        }
    }
}

struct GenericSurfaceSpec: Codable, Equatable {
    var anchor: String?
    var screen: String?
    var x: CoordValue?
    var y: CoordValue?
    var width: Double?
    var height: Double?
    var marginX: Double?
    var marginY: Double?
    var level: String?
    var fullscreen: Bool?
    var clickThrough: Bool?
    var draggable: Bool?
    var rememberPosition: Bool?
    var background: String?
    var borderColor: String?
    var borderWidth: Double?
    var blur: String?
    var appearance: String?
    var shadow: Bool?
    var radius: Double?
    var spring: SpringSpec?
    var enter: TransitionSpec?
    var exit: TransitionSpec?
}

enum SurfaceKind: String, Codable {
    case notchIsland = "notch-island"
    case surface = "surface"
}

struct SurfaceDescriptor: Codable, Equatable {
    var kind: SurfaceKind
    var id: String
    var notchIsland: NotchIslandSpec?
    var surface: GenericSurfaceSpec?
    var root: UINode?
}

struct RuntimeMessage: Codable {
    var type: String
    var surfaces: [SurfaceDescriptor]?
    var requestId: String?
    var output: String?
    var level: String?
    var message: String?
    var topics: [String]?
}

struct FrontAppSnapshot: Codable, Equatable {
    var name: String
    var bundleId: String
}

struct BatterySnapshot: Codable, Equatable {
    var percent: Int
    var charging: Bool
    var pluggedIn: Bool
    var lowPowerMode: Bool
    var hasBattery: Bool
}

struct SystemStatsSnapshot: Codable, Equatable {
    var cpu: Int
    var memoryUsedGB: Double
    var memoryTotalGB: Double
    var memoryPercent: Int
}

struct SystemDataPayload: Codable, Equatable {
    var frontApp: FrontAppSnapshot?
    var battery: BatterySnapshot?
    var system: SystemStatsSnapshot?
}

struct HostMessage: Codable {
    var type: String
    var surfaceId: String?
    var handlerId: String?
    var value: Double?
    var requestId: String?
    var args: [String]?
    var topic: String?
    var data: SystemDataPayload?
}

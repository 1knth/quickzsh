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
    var top: Double?
    var left: Double?
    var right: Double?
    var bottom: Double?
    var background: String?
    var borderColor: String?
    var borderWidth: Double?
    var radius: Double?
    var opacity: Double?
    var clip: Bool?
    var spring: String?

    var text: String?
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

    var onClick: String?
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

struct NotchIslandSpec: Codable, Equatable {
    var defaultMode: String?
    var tabs: [NotchTabSpec]?
    var weather: WeatherConfig?
    var timerPresets: [Int]?
    var spotifyEnvPath: String?
}

struct GenericSurfaceSpec: Codable, Equatable {
    var anchor: String?
    var screen: String?
    var width: Double?
    var height: Double?
    var marginX: Double?
    var marginY: Double?
    var level: String?
    var clickThrough: Bool?
    var background: String?
    var radius: Double?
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
}

struct HostMessage: Codable {
    var type: String
    var surfaceId: String?
    var handlerId: String?
    var value: Double?
    var requestId: String?
    var args: [String]?
}

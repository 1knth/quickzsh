import AppKit
import QuartzCore

struct SnapTargets {
    static let distance: CGFloat = 7

    var leading: [CGFloat]
    var center: [CGFloat]
    var trailing: [CGFloat]

    func nearest(to origin: CGFloat, length: CGFloat) -> (origin: CGFloat, line: CGFloat)? {
        let candidates = center.map { (origin: $0 - length / 2, line: $0) }
            + leading.map { (origin: $0, line: $0) }
            + trailing.map { (origin: $0 - length, line: $0) }
        guard let nearest = candidates.min(by: { abs($0.origin - origin) < abs($1.origin - origin) }),
              abs(nearest.origin - origin) <= Self.distance else { return nil }
        return nearest
    }
}

struct Snap {
    static let homeDistance: CGFloat = 22

    let home: CGRect
    let isFree: Bool
    var frame: CGRect
    var isHome = false
    var lineX: CGFloat?
    var lineY: CGFloat?

    init(dragged: CGRect, home: CGRect, screen: CGRect, margin: CGFloat, neighbors: [CGRect], isFree: Bool) {
        self.home = home
        self.isFree = isFree
        frame = dragged
        if isFree { return }
        isHome = abs(dragged.minX - home.minX) <= Self.homeDistance && abs(dragged.minY - home.minY) <= Self.homeDistance
        if isHome {
            frame.origin = home.origin
            return
        }

        let horizontal = SnapTargets(
            leading: [screen.minX + margin] + neighbors.map(\.minX),
            center: [screen.midX] + neighbors.map(\.midX),
            trailing: [screen.maxX - margin] + neighbors.map(\.maxX)
        )
        if let snap = horizontal.nearest(to: dragged.minX, length: dragged.width) {
            frame.origin.x = snap.origin.rounded()
            lineX = snap.line
        }

        let vertical = SnapTargets(
            leading: [screen.minY + margin] + neighbors.map(\.minY),
            center: [screen.midY] + neighbors.map(\.midY),
            trailing: [screen.maxY - margin] + neighbors.map(\.maxY)
        )
        if let snap = vertical.nearest(to: dragged.minY, length: dragged.height) {
            frame.origin.y = snap.origin.rounded()
            lineY = snap.line
        }
    }
}

final class SnapGuides {
    private let panel: NSPanel
    private let radius: CGFloat
    private let lineLayer = CAShapeLayer()
    private let homeLayer = CALayer()
    private let homeLabel = CATextLayer()
    private let freePill = CALayer()

    init(screen: NSScreen, radius: CGFloat) {
        self.radius = radius
        panel = NSPanel(
            contentRect: screen.frame,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        panel.hidesOnDeactivate = false
        panel.ignoresMouseEvents = true
        panel.isReleasedWhenClosed = false
        panel.level = DragLevel.guides
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]

        let view = NSView(frame: CGRect(origin: .zero, size: screen.frame.size))
        view.wantsLayer = true
        panel.contentView = view

        homeLayer.cornerCurve = .continuous
        homeLabel.string = "Default spot"
        homeLabel.font = NSFont.systemFont(ofSize: 12, weight: .semibold)
        homeLabel.fontSize = 12
        homeLabel.alignmentMode = .center
        homeLabel.contentsScale = screen.backingScaleFactor
        homeLayer.addSublayer(homeLabel)
        view.layer?.addSublayer(homeLayer)

        lineLayer.strokeColor = .white
        lineLayer.lineWidth = 1.5
        view.layer?.addSublayer(lineLayer)

        let freeText = NSAttributedString(string: "⌥  Snapping off", attributes: [
            .font: NSFont.systemFont(ofSize: 11, weight: .medium),
            .foregroundColor: NSColor.white.withAlphaComponent(0.85),
        ])
        let freeTextSize = freeText.size()
        let freeLabel = CATextLayer()
        freeLabel.string = freeText
        freeLabel.contentsScale = screen.backingScaleFactor
        freeLabel.frame = CGRect(x: 10, y: 5, width: ceil(freeTextSize.width), height: ceil(freeTextSize.height))
        freePill.bounds.size = CGSize(width: freeLabel.frame.width + 20, height: freeLabel.frame.height + 10)
        freePill.cornerRadius = freePill.bounds.height / 2
        freePill.backgroundColor = NSColor.black.withAlphaComponent(0.55).cgColor
        freePill.opacity = 0
        freePill.addSublayer(freeLabel)
        view.layer?.addSublayer(freePill)

        panel.setFrame(screen.frame, display: true)
        panel.orderFrontRegardless()
    }

    deinit {
        panel.close()
    }

    func show(_ snap: Snap) {
        let lines = CGMutablePath()
        if let lineX = snap.lineX {
            let x = lineX - panel.frame.minX
            lines.move(to: CGPoint(x: x, y: 0))
            lines.addLine(to: CGPoint(x: x, y: panel.frame.height))
        }
        if let lineY = snap.lineY {
            let y = lineY - panel.frame.minY
            lines.move(to: CGPoint(x: 0, y: y))
            lines.addLine(to: CGPoint(x: panel.frame.width, y: y))
        }
        let ring: CGFloat = snap.isHome ? 4 : 0
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        lineLayer.path = lines
        homeLayer.frame = snap.home.offsetBy(dx: -panel.frame.minX, dy: -panel.frame.minY).insetBy(dx: -ring, dy: -ring)
        homeLayer.cornerRadius = min(radius + ring, min(homeLayer.bounds.width, homeLayer.bounds.height) / 2)
        homeLayer.borderWidth = snap.isHome ? ring : 1.5
        homeLayer.borderColor = NSColor.white.withAlphaComponent(snap.isHome ? 1 : 0.55).cgColor
        homeLayer.backgroundColor = NSColor.white.withAlphaComponent(0.22).cgColor
        homeLabel.frame = CGRect(x: 0, y: homeLayer.bounds.midY - 8, width: homeLayer.bounds.width, height: 16)
        homeLabel.isHidden = homeLayer.bounds.width < 90 || homeLayer.bounds.height < 24
        freePill.position = pillPosition(near: snap.frame.offsetBy(dx: -panel.frame.minX, dy: -panel.frame.minY))
        CATransaction.commit()
        freePill.opacity = snap.isFree ? 1 : 0
    }

    private func pillPosition(near widget: CGRect) -> CGPoint {
        let pill = freePill.bounds.size
        let edgeGap: CGFloat = 8
        let distance = 10 + pill.height / 2
        let fitsBelow = widget.minY - distance - pill.height / 2 >= edgeGap
        let furthestLeft = edgeGap + pill.width / 2
        return CGPoint(
            x: min(max(widget.midX, furthestLeft), panel.frame.width - furthestLeft),
            y: fitsBelow ? widget.minY - distance : widget.maxY + distance
        )
    }
}

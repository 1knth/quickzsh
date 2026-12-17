import AppKit
import Foundation

struct LayoutBox {
    var frame: CGRect
    var children: [LayoutBox]
}

enum FlexLayout {
    private struct MeasuredNode {
        let size: CGSize
        let children: [MeasuredNode]
    }

    static func layout(node: UINode, in bounds: CGRect, scale: CGFloat) -> LayoutBox {
        place(node: node, measured: measure(node, scale: scale), in: bounds)
    }

    static func measureSize(node: UINode, scale: CGFloat) -> CGSize {
        measure(node, scale: scale).size
    }

    private static func place(node: UINode, measured: MeasuredNode, in bounds: CGRect) -> LayoutBox {
        let width = node.width.map { CGFloat($0) } ?? bounds.width
        let height = node.height.map { CGFloat($0) } ?? bounds.height
        let frame = CGRect(
            origin: bounds.origin,
            size: CGSize(
                width: bounded(width, min: node.minWidth, max: node.maxWidth),
                height: bounded(height, min: node.minHeight, max: node.maxHeight)
            )
        )
        let children = node.children ?? []
        guard !children.isEmpty else { return LayoutBox(frame: frame, children: []) }

        let insets = paddingInsets(for: node)
        let inner = CGRect(
            x: frame.minX + insets.left,
            y: frame.minY + insets.top,
            width: max(0, frame.width - insets.left - insets.right),
            height: max(0, frame.height - insets.top - insets.bottom)
        )

        let absolute = children.enumerated().filter { isAbsolute($0.element) }
        let flowing = children.enumerated().filter { !isAbsolute($0.element) }
        var boxes = Array(repeating: LayoutBox(frame: .zero, children: []), count: children.count)

        if node.type == .stack {
            let align = node.align ?? "center"
            let justify = node.justify ?? "center"
            for entry in flowing {
                let child = entry.element
                let childMeasured = measured.children[entry.offset]
                let childSize = childMeasured.size
                let w = child.width.map { CGFloat($0) } ?? (align == "stretch" ? inner.width : min(inner.width, childSize.width > 0 ? childSize.width : inner.width))
                let h = child.height.map { CGFloat($0) } ?? (justify == "stretch" ? inner.height : min(inner.height, childSize.height > 0 ? childSize.height : inner.height))
                let x = align == "start" ? inner.minX : align == "end" ? inner.maxX - w : inner.midX - w / 2
                let y = justify == "start" ? inner.minY : justify == "end" ? inner.maxY - h : inner.midY - h / 2
                boxes[entry.offset] = place(node: child, measured: childMeasured, in: CGRect(x: x, y: y, width: w, height: h))
            }
        } else {
            let row = node.type == .row
            let gap = CGFloat(node.gap ?? 0)
            let main = row ? inner.width : inner.height
            let cross = row ? inner.height : inner.width

            let measuredSizes = flowing.map { measured.children[$0.offset].size }
            let base = flowing.enumerated().map { idx, entry -> CGFloat in
                let child = entry.element
                let explicit = row ? child.width : child.height
                if let explicit { return CGFloat(explicit) }
                if child.flex != nil || isAutoSpacer(child) { return 0 }
                return row ? measuredSizes[idx].width : measuredSizes[idx].height
            }

            let flexWeights = flowing.map { entry -> CGFloat in
                let child = entry.element
                if let flex = child.flex { return CGFloat(max(0, flex)) }
                return isAutoSpacer(child) ? 1 : 0
            }
            let flexTotal = flexWeights.reduce(0, +)
            let occupied = base.reduce(0, +) + CGFloat(max(0, flowing.count - 1)) * gap
            let remaining = max(0, main - occupied)

            let sizes = flowing.enumerated().map { idx, entry -> CGFloat in
                let child = entry.element
                let share = flexTotal > 0 ? remaining * flexWeights[idx] / flexTotal : 0
                return bounded(
                    base[idx] + share,
                    min: row ? child.minWidth : child.minHeight,
                    max: row ? child.maxWidth : child.maxHeight
                )
            }

            let used = sizes.reduce(0, +) + CGFloat(max(0, sizes.count - 1)) * gap
            let justify = node.justify ?? "start"
            let extra = max(0, main - used)
            let start: CGFloat = justify == "center" ? extra / 2 : justify == "end" ? extra : 0
            let between = justify == "between" && sizes.count > 1 ? extra / CGFloat(sizes.count - 1) : 0
            let around = justify == "around" && !sizes.isEmpty ? extra / CGFloat(sizes.count) : 0
            var cursor = start + around / 2

            let align = node.align ?? "stretch"
            for (idx, entry) in flowing.enumerated() {
                let child = entry.element
                let childMain = sizes[idx]
                let explicitCross = row ? child.height : child.width
                let intrinsicCross = row ? measuredSizes[idx].height : measuredSizes[idx].width
                let rawCross: CGFloat
                if let explicitCross {
                    rawCross = CGFloat(explicitCross)
                } else if align == "stretch" {
                    rawCross = cross
                } else {
                    rawCross = min(cross, intrinsicCross > 0 ? intrinsicCross : cross)
                }
                let childCross = bounded(
                    rawCross,
                    min: row ? child.minHeight : child.minWidth,
                    max: row ? child.maxHeight : child.maxWidth
                )
                let crossOrigin = align == "center"
                    ? (cross - childCross) / 2
                    : align == "end" ? cross - childCross : CGFloat.zero
                let childFrame = row
                    ? CGRect(x: inner.minX + cursor, y: inner.minY + crossOrigin, width: childMain, height: childCross)
                    : CGRect(x: inner.minX + crossOrigin, y: inner.minY + cursor, width: childCross, height: childMain)
                boxes[entry.offset] = place(node: child, measured: measured.children[entry.offset], in: childFrame)
                cursor += childMain + gap + between + around
            }
        }

        for entry in absolute {
            let child = entry.element
            let childMeasured = measured.children[entry.offset]
            let size = childMeasured.size
            let w = CGFloat(child.width ?? Double(size.width))
            let h = CGFloat(child.height ?? Double(size.height))
            let x: CGFloat
            if let explicitX = child.left ?? child.x {
                x = CGFloat(explicitX)
            } else if let right = child.right {
                x = inner.width - w - CGFloat(right)
            } else {
                x = 0
            }
            let y: CGFloat
            if let explicitY = child.top ?? child.y {
                y = CGFloat(explicitY)
            } else if let bottom = child.bottom {
                y = inner.height - h - CGFloat(bottom)
            } else {
                y = 0
            }
            boxes[entry.offset] = place(node: child, measured: childMeasured, in: CGRect(x: inner.minX + x, y: inner.minY + y, width: w, height: h))
        }

        return LayoutBox(frame: frame, children: boxes)
    }

    private static func measure(_ node: UINode, scale: CGFloat) -> MeasuredNode {
        let children = node.children ?? []
        let measuredChildren = children.map { measure($0, scale: scale) }
        let base: CGSize
        switch node.type {
        case .text, .marquee:
            let font = IslandFont.make(
                size: CGFloat(node.size ?? 12),
                weight: IslandFont.weight(node.weight),
                tabular: node.tabular ?? false,
                monospace: node.monospace ?? false,
                family: node.font
            )
            base = IslandFont.measure(node.text ?? "", font: font, letterSpacing: CGFloat(node.letterSpacing ?? 0))
        case .button:
            if let label = node.label, !label.isEmpty {
                let fontSize = CGFloat(node.size ?? 11.5)
                let font = IslandFont.make(size: fontSize, weight: .semibold)
                let measured = IslandFont.measure(label, font: font)
                let iconExtra: CGFloat = (node.icon?.isEmpty == false) ? (fontSize + 6) : 0
                base = CGSize(width: measured.width + iconExtra + 20, height: max(24, measured.height + 10))
            } else {
                let d = CGFloat(node.diameter ?? 28)
                base = CGSize(width: d, height: d)
            }
        case .icon:
            let d = CGFloat(node.diameter ?? node.size ?? 16)
            base = CGSize(width: d, height: d)
        case .equalizer:
            base = CGSize(width: 18, height: 14)
        case .slider:
            base = CGSize(width: 100, height: CGFloat(node.baseHeight ?? 4) + 12)
        case .image:
            base = CGSize(width: CGFloat(node.width ?? 48), height: CGFloat(node.height ?? 48))
        case .circle:
            let d = CGFloat(node.size ?? node.diameter ?? 32)
            base = CGSize(width: d, height: d)
        case .line:
            let sw = node.strokeWidth ?? 2
            let w = max(node.x1 ?? 0, node.x2 ?? 0, sw) + sw
            let h = max(node.y1 ?? 0, node.y2 ?? 0, sw) + sw
            base = CGSize(width: CGFloat(max(w, 1)), height: CGFloat(max(h, 1)))
        case .path:
            if let vb = node.viewBox, vb.count >= 4 {
                base = CGSize(width: CGFloat(max(vb[2], 1)), height: CGFloat(max(vb[3], 1)))
            } else if let d = node.d {
                let bounds = SVGPathParser.parse(d).boundingBoxOfPath
                let pad = CGFloat(node.strokeWidth ?? 0)
                let w = bounds.isNull || bounds.isEmpty ? CGFloat(node.size ?? 32) : max(bounds.maxX + pad, 1)
                let h = bounds.isNull || bounds.isEmpty ? CGFloat(node.size ?? 32) : max(bounds.maxY + pad, 1)
                base = CGSize(width: w, height: h)
            } else {
                base = CGSize(width: CGFloat(node.size ?? 32), height: CGFloat(node.size ?? 32))
            }
        case .spacer:
            base = .zero
        case .row, .column, .box, .stack:
            let insets = paddingInsets(for: node)
            let gap = CGFloat(node.gap ?? 0)
            var childSizes: [CGSize] = []
            childSizes.reserveCapacity(children.count)
            for (index, child) in children.enumerated() where !isAbsolute(child) {
                childSizes.append(measuredChildren[index].size)
            }
            let contentW: CGFloat
            let contentH: CGFloat
            if node.type == .row {
                contentW = childSizes.reduce(0) { $0 + $1.width } + CGFloat(max(0, childSizes.count - 1)) * gap
                contentH = childSizes.map(\.height).max() ?? 0
            } else if node.type == .column {
                contentW = childSizes.map(\.width).max() ?? 0
                contentH = childSizes.reduce(0) { $0 + $1.height } + CGFloat(max(0, childSizes.count - 1)) * gap
            } else {
                contentW = childSizes.map(\.width).max() ?? 0
                contentH = childSizes.map(\.height).max() ?? 0
            }
            base = CGSize(width: contentW + insets.left + insets.right, height: contentH + insets.top + insets.bottom)
        }

        let size = CGSize(
            width: bounded(CGFloat(node.width ?? Double(base.width)), min: node.minWidth, max: node.maxWidth),
            height: bounded(CGFloat(node.height ?? Double(base.height)), min: node.minHeight, max: node.maxHeight)
        )
        return MeasuredNode(size: size, children: measuredChildren)
    }

    private static func isAbsolute(_ node: UINode) -> Bool {
        node.position == "absolute" || node.x != nil || node.y != nil
    }

    private static func isAutoSpacer(_ node: UINode) -> Bool {
        node.type == .spacer && node.width == nil && node.height == nil
    }

    private static func paddingInsets(for node: UINode) -> (top: CGFloat, right: CGFloat, bottom: CGFloat, left: CGFloat) {
        let pad = CGFloat(node.padding ?? 0)
        let px = CGFloat(node.paddingX ?? Double(pad))
        let py = CGFloat(node.paddingY ?? Double(pad))
        return (
            top: CGFloat(node.paddingTop ?? Double(py)),
            right: CGFloat(node.paddingRight ?? Double(px)),
            bottom: CGFloat(node.paddingBottom ?? Double(py)),
            left: CGFloat(node.paddingLeft ?? Double(px))
        )
    }

    private static func bounded(_ value: CGFloat, min minimum: Double?, max maximum: Double?) -> CGFloat {
        min(CGFloat(maximum ?? .greatestFiniteMagnitude), max(CGFloat(minimum ?? 0), value))
    }
}

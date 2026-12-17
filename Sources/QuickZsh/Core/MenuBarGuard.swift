import CoreGraphics
import Darwin
import Foundation

final class MenuBarGuard {
    private typealias ConnFn = @convention(c) () -> Int32
    private typealias AlphaFn = @convention(c) (Int32, Double, Double, Float) -> CGError

    private var setAlpha: AlphaFn?
    private var cid: Int32 = 0
    private var armed = false
    private var cooldown = 0

    var isArmed: Bool { armed }

    init() {
        guard let sky = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY),
              let connSym = dlsym(sky, "SLSMainConnectionID"),
              let alphaSym = dlsym(sky, "SLSSetMenuBarInsetAndAlpha") else {
            return
        }
        let conn = unsafeBitCast(connSym, to: ConnFn.self)
        self.setAlpha = unsafeBitCast(alphaSym, to: AlphaFn.self)
        self.cid = conn()
    }

    deinit {
        restore()
    }

    func restore() {
        if armed, let setAlpha {
            _ = setAlpha(cid, 0, 1, 1)
        }
        armed = false
    }

    func update(pointerTopLeft: CGPoint, displayBounds: CGRect, islandLeft: CGFloat, islandRight: CGFloat) {
        guard let setAlpha else { return }
        let y = pointerTopLeft.y - displayBounds.origin.y
        let inZone = islandRight > islandLeft
            && pointerTopLeft.x >= islandLeft - 6
            && pointerTopLeft.x <= islandRight + 6
            && y >= 0 && y < 120

        if cooldown > 0 { cooldown -= 1 }

        if inZone && !armed && cooldown == 0 {
            if !controlCenterMenuVisible(on: displayBounds) {
                _ = setAlpha(cid, 0, 1, 0)
                armed = true
            } else {
                cooldown = 6
            }
        } else if !inZone && armed && (y <= 3 || cooldown == 0) {
            if y <= 3 || !controlCenterMenuVisible(on: displayBounds) {
                _ = setAlpha(cid, 0, 1, 1)
                armed = false
            } else {
                cooldown = 6
            }
        } else if !inZone && !armed {
            cooldown = 0
        }
    }

    private func controlCenterMenuVisible(on displayBounds: CGRect) -> Bool {
        guard let list = CGWindowListCopyWindowInfo(.optionOnScreenOnly, kCGNullWindowID) as? [[String: Any]] else {
            return false
        }
        for w in list {
            guard let owner = w[kCGWindowOwnerName as String] as? String, owner == "Control Center",
                  let layer = w[kCGWindowLayer as String] as? Int, layer == 25,
                  let bDict = w[kCGWindowBounds as String] as? NSDictionary,
                  let rect = CGRect(dictionaryRepresentation: bDict) else {
                continue
            }
            if rect.maxX <= displayBounds.minX || rect.minX >= displayBounds.maxX { continue }
            if rect.origin.y > displayBounds.origin.y - rect.size.height + 4 {
                return true
            }
        }
        return false
    }
}

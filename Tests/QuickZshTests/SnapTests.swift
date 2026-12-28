import CoreGraphics
import Testing
@testable import QuickZsh

@Suite("Snap")
struct SnapTests {
    private func snap(x: CGFloat, y: CGFloat, isFree: Bool = false) -> Snap {
        Snap(
            dragged: CGRect(x: x, y: y, width: 100, height: 50),
            home: CGRect(x: 800, y: 600, width: 100, height: 50),
            screen: CGRect(x: 0, y: 0, width: 1000, height: 700),
            margin: 16,
            neighbors: [CGRect(x: 300, y: 100, width: 200, height: 80)],
            isFree: isFree
        )
    }

    @Test func locksToTheDefaultSpot() {
        let near = snap(x: 780, y: 615)
        #expect(near.isHome)
        #expect(near.frame.origin == CGPoint(x: 800, y: 600))
        #expect(!snap(x: 770, y: 600).isHome)
    }

    @Test func linesUpWithANeighbor() {
        let near = snap(x: 304, y: 400)
        #expect(near.frame.origin == CGPoint(x: 300, y: 400))
        #expect(near.lineX == 300)
        #expect(near.lineY == nil)
    }

    @Test func holdingOptionPlacesItFreely() {
        let free = snap(x: 795, y: 605, isFree: true)
        #expect(!free.isHome)
        #expect(free.frame.origin == CGPoint(x: 795, y: 605))
        #expect(free.lineX == nil && free.lineY == nil)
    }
}

import ApplicationServices
import CoreGraphics
import Testing
@testable import QuickZsh

@Suite("WindowMonitor")
struct WindowMonitorTests {
    @Test func minimizeSucceedsViaAttributeWithoutPressingButton() {
        var pressed = false
        let result = WindowMonitor.minimizeAction(
            setAttribute: { .success },
            pressButton: {
                pressed = true
                return .success
            }
        )
        #expect(result == .success)
        #expect(!pressed)
    }

    @Test func minimizeFallsBackToPressingMinimizeButtonOnAttributeFailure() {
        var pressed = false
        let result = WindowMonitor.minimizeAction(
            setAttribute: { .attributeUnsupported },
            pressButton: {
                pressed = true
                return .success
            }
        )
        #expect(result == .success)
        #expect(pressed)
    }

    @Test func minimizeReturnsErrorWhenBothAttributeAndButtonFail() {
        let missingButton = WindowMonitor.minimizeAction(
            setAttribute: { .cannotComplete },
            pressButton: { nil }
        )
        #expect(missingButton == .cannotComplete)

        let buttonFailed = WindowMonitor.minimizeAction(
            setAttribute: { .attributeUnsupported },
            pressButton: { .actionUnsupported }
        )
        #expect(buttonFailed == .actionUnsupported)
    }

    @Test func bringForwardUnminimizesWithoutRaisingAndInvokesFallback() {
        var calls: [String] = []
        var fallbackArgs: (Bool, AXError)?
        let status = WindowMonitor.bringForwardAction(
            isMinimized: true,
            unhide: { calls.append("unhide"); return .success },
            unminimize: { calls.append("unminimize"); return .success },
            raise: { calls.append("raise"); return .success },
            setMain: { calls.append("main"); return .success },
            setFrontmost: { calls.append("frontmost"); return .success },
            activateFallback: { wasMinimized, frontError in
                fallbackArgs = (wasMinimized, frontError)
            }
        )
        #expect(status == .success)
        #expect(calls == ["unhide", "unminimize", "main", "frontmost"])
        #expect(fallbackArgs?.0 == true)
        #expect(fallbackArgs?.1 == .success)
    }

    @Test func bringForwardRaisesVisibleWindowAndSkipsFallbackWhenFrontmostSucceeds() {
        var calls: [String] = []
        var fallbackCalled = false
        let status = WindowMonitor.bringForwardAction(
            isMinimized: false,
            unhide: { calls.append("unhide"); return .success },
            unminimize: { calls.append("unminimize"); return .success },
            raise: { calls.append("raise"); return .success },
            setMain: { calls.append("main"); return .success },
            setFrontmost: { calls.append("frontmost"); return .success },
            activateFallback: { _, _ in fallbackCalled = true }
        )
        #expect(status == .success)
        #expect(calls == ["unhide", "raise", "main", "frontmost"])
        #expect(!fallbackCalled)
    }

    @Test func bringForwardActivatesFallbackWhenFrontmostFails() {
        var fallbackError: AXError?
        let status = WindowMonitor.bringForwardAction(
            isMinimized: false,
            unhide: { .success },
            unminimize: { .success },
            raise: { .success },
            setMain: { .success },
            setFrontmost: { .apiDisabled },
            activateFallback: { _, err in fallbackError = err }
        )
        #expect(status == .apiDisabled)
        #expect(fallbackError == .apiDisabled)
    }

    @Test func resolveActivePidPreservesLastRegularAppWhenQuickZshIsFrontmost() {
        let ownPid: pid_t = 900
        let safariPid: pid_t = 100
        let notesPid: pid_t = 200
        let running: Set<pid_t> = [safariPid, notesPid]

        let initial = WindowMonitor.resolveActivePid(
            frontPid: safariPid,
            ownPid: ownPid,
            lastActiveRegularPid: nil,
            runningPids: running,
            hiddenPids: []
        )
        #expect(initial == safariPid)

        let duringTaskbarClick = WindowMonitor.resolveActivePid(
            frontPid: ownPid,
            ownPid: ownPid,
            lastActiveRegularPid: initial,
            runningPids: running,
            hiddenPids: []
        )
        #expect(duringTaskbarClick == safariPid)

        let whenHidden = WindowMonitor.resolveActivePid(
            frontPid: ownPid,
            ownPid: ownPid,
            lastActiveRegularPid: safariPid,
            runningPids: running,
            hiddenPids: [safariPid]
        )
        #expect(whenHidden == nil)

        let otherAccessory = WindowMonitor.resolveActivePid(
            frontPid: 777,
            ownPid: ownPid,
            lastActiveRegularPid: safariPid,
            runningPids: running,
            hiddenPids: []
        )
        #expect(otherAccessory == nil)
    }

    @Test func reconcilePrunesStaleAndPhantomWindowsKeepsOtherSpaceAndDeduplicatesByWindowID() {
        let cached = [
            WindowMonitor.WindowCandidate(
                element: "stale-closed",
                windowID: 10,
                role: kAXWindowRole,
                subrole: kAXStandardWindowSubrole,
                minimized: false,
                size: CGSize(width: 800, height: 600),
                cachedID: 1
            ),
            WindowMonitor.WindowCandidate(
                element: "other-space-live",
                windowID: 20,
                role: kAXWindowRole,
                subrole: kAXStandardWindowSubrole,
                minimized: false,
                size: CGSize(width: 1200, height: 800),
                cachedID: 2
            ),
            WindowMonitor.WindowCandidate(
                element: "old-handle-for-active",
                windowID: 30,
                role: kAXWindowRole,
                subrole: kAXStandardWindowSubrole,
                minimized: true,
                size: CGSize(width: 1000, height: 700),
                cachedID: 3
            ),
        ]

        let active = [
            WindowMonitor.WindowCandidate(
                element: "fresh-handle-for-active",
                windowID: 30,
                role: kAXWindowRole,
                subrole: kAXStandardWindowSubrole,
                minimized: false,
                size: CGSize(width: 1000, height: 700),
                cachedID: nil
            ),
            WindowMonitor.WindowCandidate(
                element: "zero-size-phantom",
                windowID: 40,
                role: kAXWindowRole,
                subrole: kAXStandardWindowSubrole,
                minimized: false,
                size: .zero,
                cachedID: nil
            ),
            WindowMonitor.WindowCandidate(
                element: "one-by-one-helper",
                windowID: 41,
                role: kAXWindowRole,
                subrole: kAXStandardWindowSubrole,
                minimized: false,
                size: CGSize(width: 1, height: 1),
                cachedID: nil
            ),
            WindowMonitor.WindowCandidate(
                element: "minimized-zero-size",
                windowID: 50,
                role: kAXWindowRole,
                subrole: kAXDialogSubrole,
                minimized: true,
                size: .zero,
                cachedID: nil
            ),
            WindowMonitor.WindowCandidate(
                element: "scroll-area",
                windowID: 60,
                role: kAXScrollAreaRole,
                subrole: kAXStandardWindowSubrole,
                minimized: false,
                size: CGSize(width: 1470, height: 956),
                cachedID: nil
            ),
        ]

        let reconciled = WindowMonitor.reconcileWindowCandidates(
            cached: cached,
            active: active,
            liveWindowIDs: [20, 30, 50],
            elementsEqual: ==
        )

        #expect(reconciled.map(\.element) == ["other-space-live", "fresh-handle-for-active", "minimized-zero-size"])
        #expect(reconciled.map(\.cachedID) == [2, 3, nil])
    }

    @Test func reconcilePreservesCachedIDWhenActiveWindowMissingFromCGWindowSnapshot() {
        let cached = [
            WindowMonitor.WindowCandidate(
                element: "same-handle",
                windowID: 99,
                role: kAXWindowRole,
                subrole: kAXStandardWindowSubrole,
                minimized: false,
                size: CGSize(width: 800, height: 600),
                cachedID: 7
            ),
        ]
        let active = [
            WindowMonitor.WindowCandidate(
                element: "same-handle",
                windowID: 99,
                role: kAXWindowRole,
                subrole: kAXStandardWindowSubrole,
                minimized: false,
                size: CGSize(width: 800, height: 600),
                cachedID: nil
            ),
        ]

        let reconciled = WindowMonitor.reconcileWindowCandidates(
            cached: cached,
            active: active,
            liveWindowIDs: [],
            elementsEqual: ==
        )

        #expect(reconciled.map(\.element) == ["same-handle"])
        #expect(reconciled.map(\.cachedID) == [7])
    }

    @Test func accessStateDistinguishesPerAppAndAllAppsGrantsOn27_3() {
        let perApp = WindowMonitor.accessState(
            hasAllAppsTarget: true,
            checkAllApps: { false },
            checkBasic: { true }
        )
        #expect(perApp == WindowMonitor.AccessState(fullAccess: false, anyAccess: true))

        let allApps = WindowMonitor.accessState(
            hasAllAppsTarget: true,
            checkAllApps: { true },
            checkBasic: { false }
        )
        #expect(allApps == WindowMonitor.AccessState(fullAccess: true, anyAccess: true))

        let legacy = WindowMonitor.accessState(
            hasAllAppsTarget: false,
            checkAllApps: { false },
            checkBasic: { true }
        )
        #expect(legacy == WindowMonitor.AccessState(fullAccess: true, anyAccess: true))
    }

    @Test func desktopLayoutResolvesDisplayIDAndTargetedPlacementFrame() throws {
        let layout = WindowMonitor.DesktopLayout(
            displayIDs: [10, 20],
            displayFrames: [
                CGRect(x: 0, y: 0, width: 1440, height: 900),
                CGRect(x: 1440, y: -180, width: 1920, height: 1080),
            ],
            usableAreas: [
                CGRect(x: 0, y: 25, width: 1440, height: 835),
                CGRect(x: 1440, y: -155, width: 1920, height: 1055),
            ],
            displayBottoms: [900, 900],
            reservedBottoms: [40, 0]
        )

        #expect(layout.displayID(containing: CGRect(x: 100, y: 100, width: 500, height: 400)) == 10)
        #expect(layout.displayID(containing: CGRect(x: 1600, y: 0, width: 800, height: 600)) == 20)
        #expect(layout.displayID(containing: CGRect(x: 1400, y: 0, width: 1000, height: 600)) == 20)
        #expect(layout.displayID(containing: CGRect(x: 3200, y: 0, width: 400, height: 400)) == 20)

        let placedOnSecondary = layout.placementFrame(
            fractions: [0, 0, 0.5, 1],
            targetDisplayID: 20,
            currentFrame: nil
        )
        #expect(placedOnSecondary == CGRect(x: 1440, y: -155, width: 960, height: 1055))

        let placedOnMissing = layout.placementFrame(
            fractions: [0, 0, 0.5, 1],
            targetDisplayID: 999,
            currentFrame: CGRect(x: 100, y: 100, width: 400, height: 300)
        )
        #expect(placedOnMissing == nil)

        let placedOnCurrent = layout.placementFrame(
            fractions: [0.5, 0, 0.5, 1],
            targetDisplayID: nil,
            currentFrame: CGRect(x: 100, y: 100, width: 400, height: 300)
        )
        #expect(placedOnCurrent == CGRect(x: 720, y: 25, width: 720, height: 835))

        let snapshot = WindowSnapshot(
            id: 3,
            cgWindowId: 4091,
            title: "Editor",
            focused: true,
            minimized: false,
            fullscreen: false,
            bounds: [100, 50, 1200, 800],
            displayId: 10
        )
        let encoded = try JSONEncoder().encode(snapshot)
        let decoded = try JSONDecoder().decode(WindowSnapshot.self, from: encoded)
        #expect(decoded == snapshot)
    }
}

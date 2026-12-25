import ApplicationServices
import CoreGraphics
import XCTest
@testable import QuickZsh

final class WindowMonitorTests: XCTestCase {
    func testMinimizeSucceedsViaAttributeWithoutPressingButton() {
        var pressed = false
        let result = WindowMonitor.minimizeAction(
            setAttribute: { .success },
            pressButton: {
                pressed = true
                return .success
            }
        )
        XCTAssertEqual(result, .success)
        XCTAssertFalse(pressed)
    }

    func testMinimizeFallsBackToPressingMinimizeButtonOnAttributeFailure() {
        var pressed = false
        let result = WindowMonitor.minimizeAction(
            setAttribute: { .attributeUnsupported },
            pressButton: {
                pressed = true
                return .success
            }
        )
        XCTAssertEqual(result, .success)
        XCTAssertTrue(pressed)
    }

    func testMinimizeReturnsErrorWhenBothAttributeAndButtonFail() {
        let missingButton = WindowMonitor.minimizeAction(
            setAttribute: { .cannotComplete },
            pressButton: { nil }
        )
        XCTAssertEqual(missingButton, .cannotComplete)

        let buttonFailed = WindowMonitor.minimizeAction(
            setAttribute: { .attributeUnsupported },
            pressButton: { .actionUnsupported }
        )
        XCTAssertEqual(buttonFailed, .actionUnsupported)
    }

    func testBringForwardUnminimizesWithoutRaisingAndInvokesFallback() {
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
        XCTAssertEqual(status, .success)
        XCTAssertEqual(calls, ["unhide", "unminimize", "main", "frontmost"])
        XCTAssertEqual(fallbackArgs?.0, true)
        XCTAssertEqual(fallbackArgs?.1, .success)
    }

    func testBringForwardRaisesVisibleWindowAndSkipsFallbackWhenFrontmostSucceeds() {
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
        XCTAssertEqual(status, .success)
        XCTAssertEqual(calls, ["unhide", "raise", "main", "frontmost"])
        XCTAssertFalse(fallbackCalled)
    }

    func testBringForwardActivatesFallbackWhenFrontmostFails() {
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
        XCTAssertEqual(status, .apiDisabled)
        XCTAssertEqual(fallbackError, .apiDisabled)
    }

    func testResolveActivePidPreservesLastRegularAppWhenQuickZshIsFrontmost() {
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
        XCTAssertEqual(initial, safariPid)

        let duringTaskbarClick = WindowMonitor.resolveActivePid(
            frontPid: ownPid,
            ownPid: ownPid,
            lastActiveRegularPid: initial,
            runningPids: running,
            hiddenPids: []
        )
        XCTAssertEqual(duringTaskbarClick, safariPid)

        let whenHidden = WindowMonitor.resolveActivePid(
            frontPid: ownPid,
            ownPid: ownPid,
            lastActiveRegularPid: safariPid,
            runningPids: running,
            hiddenPids: [safariPid]
        )
        XCTAssertNil(whenHidden)

        let otherAccessory = WindowMonitor.resolveActivePid(
            frontPid: 777,
            ownPid: ownPid,
            lastActiveRegularPid: safariPid,
            runningPids: running,
            hiddenPids: []
        )
        XCTAssertNil(otherAccessory)
    }

    func testReconcilePrunesStaleWindowsKeepsOtherSpaceAndDeduplicatesByWindowID() {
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

        XCTAssertEqual(reconciled.map(\.element), ["other-space-live", "fresh-handle-for-active", "minimized-zero-size"])
        XCTAssertEqual(reconciled.map(\.cachedID), [2, 3, nil])
    }

    func testReconcilePreservesCachedIDWhenActiveWindowMissingFromCGWindowSnapshot() {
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

        XCTAssertEqual(reconciled.map(\.element), ["same-handle"])
        XCTAssertEqual(reconciled.map(\.cachedID), [7])
    }

    func testAccessStateDistinguishesPerAppAndAllAppsGrantsOn27_3() {
        let perApp = WindowMonitor.accessState(
            hasAllAppsTarget: true,
            checkAllApps: { false },
            checkBasic: { true }
        )
        XCTAssertEqual(perApp, WindowMonitor.AccessState(fullAccess: false, anyAccess: true))

        let allApps = WindowMonitor.accessState(
            hasAllAppsTarget: true,
            checkAllApps: { true },
            checkBasic: { false }
        )
        XCTAssertEqual(allApps, WindowMonitor.AccessState(fullAccess: true, anyAccess: true))

        let legacy = WindowMonitor.accessState(
            hasAllAppsTarget: false,
            checkAllApps: { false },
            checkBasic: { true }
        )
        XCTAssertEqual(legacy, WindowMonitor.AccessState(fullAccess: true, anyAccess: true))
    }
}

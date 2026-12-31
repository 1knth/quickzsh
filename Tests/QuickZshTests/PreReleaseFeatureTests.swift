import AppKit
import Carbon.HIToolbox
import Foundation
import Testing
@testable import QuickZsh

@Suite("Spaces")
struct SpacesTests {
    @Test func parsesPerDisplaySpacesFullscreenAndSharedMainFallback() throws {
        let raw: [[String: Any]] = [
            [
                "Display Identifier": "AAAA-1111",
                "Current Space": ["ManagedSpaceID": 12, "type": 0],
                "Spaces": [
                    ["ManagedSpaceID": 11, "type": 0],
                    ["ManagedSpaceID": 12, "type": 0],
                    ["ManagedSpaceID": 13, "type": 4],
                    ["ManagedSpaceID": 14, "type": 0],
                ],
            ],
            [
                "Display Identifier": "BBBB-2222",
                "Current Space": ["ManagedSpaceID": 22, "type": 4],
                "Spaces": [
                    ["ManagedSpaceID": 21, "type": 0],
                    ["ManagedSpaceID": 22, "type": 4],
                ],
            ],
        ]
        let parsed = FullscreenSpace.parseManagedDisplaySpaces(
            raw,
            displays: [
                (displayID: 1, identifier: "aaaa-1111"),
                (displayID: 2, identifier: "BBBB-2222"),
                (displayID: 3, identifier: "CCCC-3333"),
            ]
        )
        #expect(parsed == [
            SpaceSnapshot(displayId: 1, spaceId: 12, desktopNumber: 2, desktopCount: 3, isFullscreen: false),
            SpaceSnapshot(displayId: 2, spaceId: 22, desktopNumber: nil, desktopCount: 1, isFullscreen: true),
            SpaceSnapshot(displayId: 3, spaceId: nil, desktopNumber: nil, desktopCount: 0, isFullscreen: false),
        ])

        let mainOnly = FullscreenSpace.parseManagedDisplaySpaces(
            [["Display Identifier": "Main", "Current Space": ["id64": 5, "type": 0], "Spaces": [["id64": 5, "type": 0]]]],
            displays: [(displayID: 7, identifier: "Main")]
        )
        #expect(mainOnly == [
            SpaceSnapshot(displayId: 7, spaceId: 5, desktopNumber: 1, desktopCount: 1, isFullscreen: false),
        ])
    }

    @Test func degradesToNullableIDsWhenSkyLightIsUnavailableAndEncodesExplicitNulls() throws {
        let degraded = FullscreenSpace.parseManagedDisplaySpaces(
            nil,
            displays: [(displayID: 42, identifier: "AAAA")]
        )
        #expect(degraded == [
            SpaceSnapshot(displayId: 42, spaceId: nil, desktopNumber: nil, desktopCount: 0, isFullscreen: false),
        ])

        let data = try JSONEncoder().encode(degraded[0])
        let json = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        #expect(json?["displayId"] as? Int == 42)
        #expect(json?["spaceId"] is NSNull)
        #expect(json?["desktopNumber"] is NSNull)
        #expect(json?["desktopCount"] as? Int == 0)
        #expect(json?["isFullscreen"] as? Bool == false)
    }
}

@Suite("HotkeyCenter")
struct HotkeyCenterTests {
    @Test func classifiesInvalidConflictAndFailedRegistrations() {
        #expect(HotkeyCenter.classifyStatus(OSStatus(eventHotKeyExistsErr)) == .conflict)
        #expect(HotkeyCenter.classifyStatus(OSStatus(paramErr)) == .failed)

        var seenKeyCodes: [UInt32] = []
        let center = HotkeyCenter(
            registerHotKey: { keyCode, modifiers, _ in
                seenKeyCodes.append(keyCode)
                if keyCode == UInt32(kVK_Space) && modifiers == UInt32(cmdKey) {
                    return .failure(.conflict)
                }
                if keyCode == UInt32(kVK_Return) {
                    return .failure(.failed)
                }
                return .success(nil)
            },
            installHandler: false
        )

        let first = center.update(["", "cmd+", "bogus+space", "cmd+space", "cmd+return", "alt+escape"])
        #expect(first == [
            HotkeyError(hotkey: "", reason: .invalid),
            HotkeyError(hotkey: "bogus+space", reason: .invalid),
            HotkeyError(hotkey: "cmd+", reason: .invalid),
            HotkeyError(hotkey: "cmd+return", reason: .failed),
            HotkeyError(hotkey: "cmd+space", reason: .conflict),
        ])

        let afterRemoval = center.update(["alt+escape"])
        #expect(afterRemoval.isEmpty)
        #expect(seenKeyCodes.contains(UInt32(kVK_Escape)))
    }
}

@Suite("SurfaceAndProtocol")
struct SurfaceAndProtocolTests {
    @Test func decodesScreenTargetWindowDisplayIDAndTextInputNode() throws {
        let commitJSON = """
        {"type":"commit","surfaces":[{"id":"search","surface":{"screen":69733248},"root":{"type":"column","children":[{"type":"text-input","value":"hello","placeholder":"Type...","placeholderColor":"#888","multiline":true,"autoFocus":true,"onChange":"h1","onSubmit":"h2","onEscape":"h3","onFocus":"h4","onBlur":"h5"},{"type":"slider","value":0.4,"onChange":"h6"}]}}]}
        """
        let msg = try FastRuntimeDecoder.decodeMessage(Data(commitJSON.utf8))
        let surface = try #require(msg.surfaces?.first)
        #expect(surface.surface?.screen == .display(69733248))

        let children = try #require(surface.root?.children)
        #expect(children.count == 2)
        let input = children[0]
        #expect(input.type == .textInput)
        #expect(input.textValue == "hello")
        #expect(input.value == nil)
        #expect(input.placeholder == "Type...")
        #expect(input.placeholderColor == "#888")
        #expect(input.multiline == true)
        #expect(input.autoFocus == true)
        #expect(input.onChange == "h1")
        #expect(input.onSubmit == "h2")
        #expect(input.onEscape == "h3")
        #expect(input.onFocus == "h4")
        #expect(input.onBlur == "h5")

        let slider = children[1]
        #expect(slider.type == .slider)
        #expect(slider.value == 0.4)
        #expect(slider.textValue == nil)

        let windowJSON = #"{"type":"window","action":"place","windowId":9,"frame":[0,0,0.5,1],"displayId":69733248}"#
        let windowMsg = try FastRuntimeDecoder.decodeMessage(Data(windowJSON.utf8))
        #expect(windowMsg.windowCommand?.action == "place")
        #expect(windowMsg.windowCommand?.windowId == 9)
        #expect(windowMsg.windowCommand?.displayId == 69733248)

        let hostEvent = HostMessage(type: "event", surfaceId: "search", handlerId: "h1", text: "updated", eventSeq: 12)
        let encoded = try JSONEncoder().encode(hostEvent)
        let decoded = try JSONDecoder().decode(HostMessage.self, from: encoded)
        #expect(decoded.text == "updated")
        #expect(decoded.value == nil)
        #expect(decoded.eventSeq == 12)

        let ackMsg = try FastRuntimeDecoder.decodeMessage(Data(#"{"type":"ack","eventAck":42}"#.utf8))
        #expect(ackMsg.type == "ack")
        #expect(ackMsg.eventAck == 42)

        let patchWithAck = try FastRuntimeDecoder.decodeMessage(Data(#"{"type":"patch","order":["search"],"eventAck":43}"#.utf8))
        #expect(patchWithAck.type == "patch")
        #expect(patchWithAck.eventAck == 43)
    }

    @Test func resolvesNumericDisplayTargetsWithoutFallbackAndKeysPositionsPerDisplay() {
        struct MockScreen: Equatable {
            let id: CGDirectDisplayID
            let builtin: Bool
        }
        let builtin = MockScreen(id: 100, builtin: true)
        let external = MockScreen(id: 200, builtin: false)

        let matched = GenericSurfaceController.resolveTargetScreens(
            .display(200),
            available: [builtin, external],
            main: builtin,
            displayID: \.id,
            isBuiltin: \.builtin
        )
        #expect(matched == [external])

        let disconnected = GenericSurfaceController.resolveTargetScreens(
            .display(200),
            available: [builtin],
            main: builtin,
            displayID: \.id,
            isBuiltin: \.builtin
        )
        #expect(disconnected.isEmpty)

        let reconnected = GenericSurfaceController.resolveTargetScreens(
            .display(200),
            available: [builtin, external],
            main: builtin,
            displayID: \.id,
            isBuiltin: \.builtin
        )
        #expect(reconnected == [external])

        #expect(GenericSurfaceController.positionKey(id: "bar", screen: .display(200), displayID: 200) == "bar@200")
        #expect(GenericSurfaceController.positionKey(id: "bar", screen: .all, displayID: 200) == "bar@200")
        #expect(GenericSurfaceController.positionKey(id: "bar", screen: .main, displayID: 100) == "bar")

        let disconnectedController = GenericSurfaceController(
            id: "ext-bar",
            spec: GenericSurfaceSpec(anchor: "top-left", screen: .display(999_999), width: .points(420), height: 54),
            root: nil
        )
        #expect(disconnectedController.statusSummary() == "surface=ext-bar anchor=top-left size=420x54 windows=0/0")

        let percentFallbackController = GenericSurfaceController(
            id: "ext-pct",
            spec: GenericSurfaceSpec(anchor: "bottom", screen: .display(999_999), width: .percent(1), height: 40),
            root: nil
        )
        #expect(percentFallbackController.statusSummary() == "surface=ext-pct anchor=bottom size=320x40 windows=0/0")
    }
}

@Suite("TextInput")
@MainActor
struct TextInputTests {
    @Test func measuresSingleLineAndMultilineTextInputs() {
        let single = UINode(type: .textInput)
        single.size = 14
        single.paddingX = 10
        single.paddingY = 6
        let singleSize = FlexLayout.measureSize(node: single, scale: 2)
        #expect(singleSize.width == 180)
        #expect(singleSize.height >= 30)

        let multi = UINode(type: .textInput)
        multi.multiline = true
        multi.size = 14
        multi.padding = 8
        let multiSize = FlexLayout.measureSize(node: multi, scale: 2)
        #expect(multiSize.width == 216)
        #expect(multiSize.height >= 76)
    }

    @Test func managesPanelKeyFocusPreviousAppRestorationAndStaleEchoProtection() {
        _ = NSApplication.shared
        TextInputFocusCoordinator.ensureEditMenu()
        #expect(NSApp.mainMenu?.items.contains(where: { $0.title == "Edit" }) == true)

        var activatedSelfCount = 0
        var restoredApps: [pid_t] = []
        let externalApp = NSRunningApplication.current
        let coordinator = TextInputFocusCoordinator(
            currentPID: { externalApp.processIdentifier + 1 },
            frontmostApp: { externalApp },
            activateSelf: { activatedSelfCount += 1 },
            activateApp: { restoredApps.append($0.processIdentifier) }
        )

        let panel = SurfacePanel(
            contentRect: CGRect(x: 0, y: 0, width: 240, height: 80),
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        #expect(panel.canBecomeKey == false)

        let node = UINode(type: .textInput)
        node.textValue = "init"
        node.onChange = "on-change"
        node.onSubmit = "on-submit"
        node.onEscape = "on-escape"
        node.onFocus = "on-focus"
        node.onBlur = "on-blur"

        var events: [(String, String?, UInt64?)] = []
        let input = TextInputContainerView(node: node, frame: CGRect(x: 0, y: 0, width: 200, height: 32), coordinator: coordinator)
        input.onEvent = { handler, text, seq in events.append((handler, text, seq)) }
        panel.contentView = NSView(frame: CGRect(x: 0, y: 0, width: 240, height: 80))
        panel.contentView?.addSubview(input)

        input.focus(placeCaretAtEnd: true)
        #expect(panel.canBecomeKey == true)
        #expect(activatedSelfCount == 1)
        #expect(coordinator.previousApp === externalApp)
        #expect(events.map(\.0) == ["on-focus"])

        input.simulateUserTextEdit("a")
        let seq1 = events.last?.2 ?? 0
        input.simulateUserTextEdit("ab")
        let seq2 = events.last?.2 ?? 0
        input.simulateUserTextEdit("a")
        let seq3 = events.last?.2 ?? 0
        #expect(seq1 < seq2 && seq2 < seq3)

        let staleFirst = node.shallowCopy()
        staleFirst.textValue = "a"
        input.update(node: staleFirst, frame: input.frame, insets: NSEdgeInsetsZero, visible: true, acknowledgedSeq: seq1)
        #expect(input.currentText == "a")

        let staleSecond = node.shallowCopy()
        staleSecond.textValue = "ab"
        input.update(node: staleSecond, frame: input.frame, insets: NSEdgeInsetsZero, visible: true, acknowledgedSeq: seq2)
        #expect(input.currentText == "a")

        let finalEcho = node.shallowCopy()
        finalEcho.textValue = "a"
        input.update(node: finalEcho, frame: input.frame, insets: NSEdgeInsetsZero, visible: true, acknowledgedSeq: seq3)
        #expect(input.currentText == "a")

        let clearedNode = node.shallowCopy()
        clearedNode.textValue = ""
        input.update(node: clearedNode, frame: input.frame, insets: NSEdgeInsetsZero, visible: true, acknowledgedSeq: seq3)
        #expect(input.currentText == "")

        input.simulateUserTextEdit("x")
        input.triggerSubmit()
        let submitSeq = events.last?.2 ?? 0
        input.syncAcknowledgedSeq(submitSeq)
        #expect(input.currentText == "")

        let clampedNode = node.shallowCopy()
        clampedNode.textValue = "abc"
        input.update(node: clampedNode, frame: input.frame, insets: NSEdgeInsetsZero, visible: true, acknowledgedSeq: submitSeq)
        #expect(input.currentText == "abc")
        input.simulateUserTextEdit("abcd")
        let clampSeq = events.last?.2 ?? 0
        input.syncAcknowledgedSeq(clampSeq)
        #expect(input.currentText == "abc")

        input.triggerEscape()
        #expect(panel.canBecomeKey == false)
        #expect(restoredApps == [externalApp.processIdentifier])
        #expect(events.map(\.0) == [
            "on-focus", "on-change", "on-change", "on-change",
            "on-change", "on-submit", "on-change", "on-blur", "on-escape",
        ])

        input.focus(placeCaretAtEnd: true)
        #expect(panel.canBecomeKey == true)
        coordinator.panelDidResignKey(panel)
        #expect(panel.canBecomeKey == false)
        #expect(coordinator.previousApp == nil)
        #expect(restoredApps.count == 1)

        _ = input.teardown(restoration: .keepPending)
        panel.close()
    }

    @Test func tabCyclesOrConsumesFocusAndAppKitFocusTransferRegistersWithCoordinator() async throws {
        _ = NSApplication.shared
        var restoredApps: [pid_t] = []
        let externalApp = NSRunningApplication.current
        let coordinator = TextInputFocusCoordinator(
            currentPID: { externalApp.processIdentifier + 1 },
            frontmostApp: { externalApp },
            activateSelf: {},
            activateApp: { restoredApps.append($0.processIdentifier) }
        )

        let panel = SurfacePanel(
            contentRect: CGRect(x: 0, y: 0, width: 240, height: 120),
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        let content = NSView(frame: CGRect(x: 0, y: 0, width: 240, height: 120))
        panel.contentView = content

        let firstNode = UINode(type: .textInput)
        firstNode.onFocus = "f1"
        firstNode.onBlur = "b1"
        var events: [String] = []

        let first = TextInputContainerView(node: firstNode, frame: CGRect(x: 0, y: 0, width: 200, height: 32), coordinator: coordinator)
        first.onEvent = { handler, _, _ in events.append(handler) }
        content.addSubview(first)

        first.focus(placeCaretAtEnd: true)
        let firstField = try #require(first.subviews.first as? NSTextField)
        let editor = NSTextView(frame: .zero)

        let tabHandledAlone = first.control(firstField, textView: editor, doCommandBy: #selector(NSResponder.insertTab(_:)))
        #expect(tabHandledAlone == true)
        #expect(first.isFocused == true)
        #expect(panel.canBecomeKey == true)
        #expect(coordinator.previousApp === externalApp)
        #expect(restoredApps.isEmpty)

        let secondNode = UINode(type: .textInput)
        secondNode.onFocus = "f2"
        secondNode.onBlur = "b2"
        let second = TextInputContainerView(node: secondNode, frame: CGRect(x: 0, y: 40, width: 200, height: 32), coordinator: coordinator)
        second.onEvent = { handler, _, _ in events.append(handler) }
        content.addSubview(second)

        let tabHandledSibling = first.control(firstField, textView: editor, doCommandBy: #selector(NSResponder.insertTab(_:)))
        #expect(tabHandledSibling == true)
        #expect(coordinator.activeControl === second)
        #expect(second.isFocused == true)
        #expect(first.isFocused == false)
        #expect(coordinator.previousApp === externalApp)

        let secondField = try #require(second.subviews.first as? NSTextField)
        let backtabHandled = second.control(secondField, textView: editor, doCommandBy: #selector(NSResponder.insertBacktab(_:)))
        #expect(backtabHandled == true)
        #expect(coordinator.activeControl === first)
        #expect(first.isFocused == true)

        #expect(panel.makeFirstResponder(secondField) == true)
        try await Task.sleep(nanoseconds: 50_000_000)
        #expect(coordinator.activeControl === second)
        #expect(coordinator.activePanel === panel)
        #expect(panel.canBecomeKey == true)
        #expect(coordinator.previousApp === externalApp)
        #expect(restoredApps.isEmpty)

        second.triggerEscape()
        #expect(panel.canBecomeKey == false)
        #expect(restoredApps == [externalApp.processIdentifier])
        #expect(events == ["f1", "b1", "f2", "b2", "f1", "b1", "f2", "b2"])

        _ = first.teardown(restoration: .keepPending)
        _ = second.teardown(restoration: .keepPending)
        panel.close()
    }

    @Test func cachesStyleOnUnrelatedUpdatesSizesMultilineWithPaddingAndHandlesCapsLockKeyEquivalent() throws {
        _ = NSApplication.shared
        let singleNode = UINode(type: .textInput)
        singleNode.placeholder = "Search"
        singleNode.size = 14
        singleNode.textValue = "hello"
        let single = TextInputContainerView(
            node: singleNode,
            frame: CGRect(x: 0, y: 0, width: 200, height: 34),
            insets: NSEdgeInsets(top: 4, left: 8, bottom: 4, right: 8)
        )
        let field = try #require(single.subviews.first as? NSTextField)
        let initialPlaceholder = try #require(field.placeholderAttributedString)

        single.update(
            node: singleNode.shallowCopy(),
            frame: CGRect(x: 0, y: 0, width: 200, height: 34),
            insets: NSEdgeInsets(top: 4, left: 8, bottom: 4, right: 8),
            visible: true
        )
        #expect(field.placeholderAttributedString === initialPlaceholder)

        let updatedPlaceholderNode = singleNode.shallowCopy()
        updatedPlaceholderNode.placeholder = "Filter"
        single.update(
            node: updatedPlaceholderNode,
            frame: CGRect(x: 0, y: 0, width: 200, height: 34),
            insets: NSEdgeInsets(top: 4, left: 8, bottom: 4, right: 8),
            visible: true
        )
        #expect(field.placeholderAttributedString?.string == "Filter")
        #expect(field.placeholderAttributedString !== initialPlaceholder)

        let multiNode = UINode(type: .textInput)
        multiNode.multiline = true
        multiNode.textValue = "hello"
        let insets = NSEdgeInsets(top: 10, left: 10, bottom: 10, right: 10)
        let multi = TextInputContainerView(
            node: multiNode,
            frame: CGRect(x: 0, y: 0, width: 200, height: 100),
            insets: insets
        )
        let scroll = try #require(multi.subviews.first as? NSScrollView)
        let textView = try #require(scroll.documentView as? NSTextView)
        #expect(scroll.frame == CGRect(x: 10, y: 10, width: 180, height: 80))
        #expect(textView.frame.height == 80)

        multi.update(
            node: multiNode,
            frame: CGRect(x: 0, y: 0, width: 200, height: 180),
            insets: insets,
            visible: true
        )
        #expect(scroll.frame == CGRect(x: 10, y: 10, width: 180, height: 160))
        #expect(textView.frame.height == 160)

        let panel = SurfacePanel(
            contentRect: CGRect(x: 0, y: 0, width: 220, height: 190),
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        panel.contentView = NSView(frame: CGRect(x: 0, y: 0, width: 220, height: 190))
        panel.contentView?.addSubview(multi)
        panel.allowsKeyFocus = true
        panel.orderFrontRegardless()
        panel.makeKey()
        panel.makeFirstResponder(textView)
        textView.selectedRange = NSRange(location: 0, length: 0)
        if panel.isKeyWindow, let keyEvent = NSEvent.keyEvent(
            with: .keyDown,
            location: .zero,
            modifierFlags: [.command, .capsLock],
            timestamp: 0,
            windowNumber: panel.windowNumber,
            context: nil,
            characters: "a",
            charactersIgnoringModifiers: "a",
            isARepeat: false,
            keyCode: 0
        ) {
            #expect(panel.performKeyEquivalent(with: keyEvent) == true)
            #expect(textView.selectedRange == NSRange(location: 0, length: 5))
        }

        _ = single.teardown(restoration: .discard)
        _ = multi.teardown(restoration: .discard)
        panel.orderOut(nil)
        panel.close()
    }

    @Test func globalClickOutsideDiscardsPreviousAppBeforeUnmountingSurface() {
        _ = NSApplication.shared
        var restoredApps: [pid_t] = []
        let externalApp = NSRunningApplication.current
        let coordinator = TextInputFocusCoordinator(
            currentPID: { externalApp.processIdentifier + 1 },
            frontmostApp: { externalApp },
            activateSelf: {},
            activateApp: { restoredApps.append($0.processIdentifier) }
        )

        let inputNode = UINode(type: .textInput)
        inputNode.autoFocus = true
        inputNode.width = 160
        inputNode.height = 30
        let spec = GenericSurfaceSpec(
            anchor: "top-right",
            screen: .primary,
            width: .points(200),
            height: 60,
            showInFullscreen: true,
            onClickOutside: "dismiss"
        )
        let controller = GenericSurfaceController(
            id: "popup-test",
            spec: spec,
            root: inputNode,
            focusCoordinator: coordinator
        )
        var dismissed = false
        controller.onEvent = { _, handler, _, _, _ in
            if handler == "dismiss" {
                dismissed = true
                controller.shutdown()
            }
        }
        controller.start()
        #expect(coordinator.previousApp === externalApp)

        controller.handleGlobalClickOutside()
        #expect(dismissed == true)
        #expect(coordinator.previousApp == nil)
        #expect(restoredApps.isEmpty)
    }

    @Test func globalClickOutsideOnSiblingOverlayDiscardsFocusOwnedByAnotherSurface() {
        _ = NSApplication.shared
        var restoredApps: [pid_t] = []
        let externalApp = NSRunningApplication.current
        let coordinator = TextInputFocusCoordinator(
            currentPID: { externalApp.processIdentifier + 1 },
            frontmostApp: { externalApp },
            activateSelf: {},
            activateApp: { restoredApps.append($0.processIdentifier) }
        )

        let overlaySpec = GenericSurfaceSpec(
            screen: .primary,
            fullscreen: true,
            showInFullscreen: true,
            onClickOutside: "dismiss-all"
        )
        let overlay = GenericSurfaceController(
            id: "overlay-backdrop",
            spec: overlaySpec,
            root: UINode(type: .box),
            focusCoordinator: coordinator
        )

        let inputNode = UINode(type: .textInput)
        inputNode.autoFocus = true
        inputNode.width = 160
        inputNode.height = 30
        let inputSurface = GenericSurfaceController(
            id: "sibling-input",
            spec: GenericSurfaceSpec(
                anchor: "center",
                screen: .primary,
                width: .points(200),
                height: 60,
                showInFullscreen: true
            ),
            root: inputNode,
            focusCoordinator: coordinator
        )

        var dismissed = false
        overlay.onEvent = { _, handler, _, _, _ in
            if handler == "dismiss-all" {
                dismissed = true
                inputSurface.shutdown()
                overlay.shutdown()
            }
        }

        overlay.start()
        inputSurface.start()
        #expect(coordinator.activeControl != nil)
        #expect(coordinator.previousApp === externalApp)

        overlay.handleGlobalClickOutside()
        #expect(dismissed == true)
        #expect(coordinator.activeControl == nil)
        #expect(coordinator.previousApp == nil)
        #expect(restoredApps.isEmpty)
    }

    @Test func preservesPreviousAppAcrossFocusTransferAndRestoresOnUnmount() {
        _ = NSApplication.shared
        var restoredApps: [pid_t] = []
        let externalApp = NSRunningApplication.current
        let coordinator = TextInputFocusCoordinator(
            currentPID: { externalApp.processIdentifier + 1 },
            frontmostApp: { externalApp },
            activateSelf: {},
            activateApp: { restoredApps.append($0.processIdentifier) }
        )

        let panel = SurfacePanel(
            contentRect: CGRect(x: 0, y: 0, width: 240, height: 140),
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        let content = NSView(frame: CGRect(x: 0, y: 0, width: 240, height: 140))
        panel.contentView = content

        let firstNode = UINode(type: .textInput)
        firstNode.onFocus = "f1"
        firstNode.onBlur = "b1"
        let secondNode = UINode(type: .textInput)
        secondNode.multiline = true
        secondNode.textValue = "line1\nline2"
        secondNode.onChange = "c2"
        secondNode.onFocus = "f2"
        secondNode.onBlur = "b2"

        var events: [String] = []
        let first = TextInputContainerView(node: firstNode, frame: CGRect(x: 0, y: 0, width: 200, height: 32), coordinator: coordinator)
        first.onEvent = { handler, _, _ in events.append(handler) }
        let second = TextInputContainerView(node: secondNode, frame: CGRect(x: 0, y: 40, width: 200, height: 80), coordinator: coordinator)
        second.onEvent = { handler, _, _ in events.append(handler) }
        content.addSubview(first)
        content.addSubview(second)

        first.focus(placeCaretAtEnd: true)
        second.focus(placeCaretAtEnd: true)
        #expect(restoredApps.isEmpty)
        #expect(coordinator.previousApp === externalApp)
        #expect(second.currentText == "line1\nline2")
        #expect(events == ["f1", "b1", "f2"])

        let wasFocused = second.teardown(restoration: .keepPending)
        #expect(wasFocused)
        #expect(panel.canBecomeKey == false)
        coordinator.restorePreviousAppIfUnfocused()
        #expect(restoredApps == [externalApp.processIdentifier])
        #expect(events == ["f1", "b1", "f2", "b2"])

        _ = first.teardown(restoration: .keepPending)
        panel.close()
    }

    @Test func mountingTextInputsWithoutAutoFocusDoesNotFocusOrLatchPreviousAppUntilClicked() throws {
        _ = NSApplication.shared
        var restoredApps: [pid_t] = []
        let externalApp = NSRunningApplication.current
        let coordinator = TextInputFocusCoordinator(
            currentPID: { externalApp.processIdentifier + 1 },
            frontmostApp: { externalApp },
            activateSelf: {},
            activateApp: { restoredApps.append($0.processIdentifier) }
        )

        let singleNode = UINode(type: .textInput)
        singleNode.key = "single"
        singleNode.width = 180
        singleNode.height = 30
        singleNode.padding = 4
        singleNode.textValue = "hello world"
        singleNode.onFocus = "single-focus"
        singleNode.onBlur = "single-blur"
        singleNode.onChange = "single-change"

        let multiNode = UINode(type: .textInput)
        multiNode.key = "multi"
        multiNode.multiline = true
        multiNode.autoFocus = false
        multiNode.width = 180
        multiNode.height = 60
        multiNode.textValue = "alpha beta"
        multiNode.onFocus = "multi-focus"
        multiNode.onBlur = "multi-blur"
        multiNode.onChange = "multi-change"

        let root = UINode(type: .column)
        root.gap = 8
        root.children = [singleNode, multiNode]

        var events: [(String, String?)] = []
        let controller = GenericSurfaceController(
            id: "no-autofocus-test",
            spec: GenericSurfaceSpec(
                anchor: "center",
                screen: .primary,
                width: .points(220),
                height: 120,
                showInFullscreen: true
            ),
            root: root,
            focusCoordinator: coordinator
        )
        controller.onEvent = { _, handler, _, text, _ in
            events.append((handler, text))
        }
        controller.start()

        let panel = try #require(controller.panels.first)
        #expect(panel.allowsKeyFocus == false)
        #expect(panel.canBecomeKey == false)
        #expect(coordinator.activeControl == nil)
        #expect(coordinator.previousApp == nil)
        #expect(events.isEmpty)

        func collectContainers(in view: NSView) -> [TextInputContainerView] {
            var found: [TextInputContainerView] = []
            if let container = view as? TextInputContainerView {
                found.append(container)
            }
            for child in view.subviews {
                found.append(contentsOf: collectContainers(in: child))
            }
            return found
        }

        let containers = collectContainers(in: try #require(panel.contentView))
        let singleContainer = try #require(containers.first { !$0.isMultiline })
        let multiContainer = try #require(containers.first { $0.isMultiline })
        let singleField = try #require(singleContainer.subviews.first as? NSTextField)
        let multiScroll = try #require(multiContainer.subviews.first as? NSScrollView)
        let multiView = try #require(multiScroll.documentView as? NSTextView)

        #expect(singleField.acceptsFirstResponder == false)
        #expect(multiView.acceptsFirstResponder == false)

        func click(_ view: NSView, at point: CGPoint, eventNumber: Int) throws {
            let windowPoint = view.convert(point, to: nil)
            let now = ProcessInfo.processInfo.systemUptime
            let down = try #require(NSEvent.mouseEvent(
                with: .leftMouseDown,
                location: windowPoint,
                modifierFlags: [],
                timestamp: now,
                windowNumber: panel.windowNumber,
                context: nil,
                eventNumber: eventNumber,
                clickCount: 1,
                pressure: 1
            ))
            let up = try #require(NSEvent.mouseEvent(
                with: .leftMouseUp,
                location: windowPoint,
                modifierFlags: [],
                timestamp: now,
                windowNumber: panel.windowNumber,
                context: nil,
                eventNumber: eventNumber,
                clickCount: 1,
                pressure: 0
            ))
            let mode = CFRunLoopMode("quickzsh.test.click" as CFString)
            let runLoop = CFRunLoopGetMain()
            let timer = CFRunLoopTimerCreateWithHandler(nil, CFAbsoluteTimeGetCurrent() + 5, 0, 0, 0) { _ in }
            CFRunLoopAddTimer(runLoop, timer, mode)
            defer { CFRunLoopRemoveTimer(runLoop, timer, mode) }
            CFRunLoopPerformBlock(runLoop, mode.rawValue) {
                NSApp.postEvent(up, atStart: true)
                panel.sendEvent(down)
                _ = NSApp.nextEvent(matching: .leftMouseUp, until: .distantPast, inMode: .eventTracking, dequeue: true)
                CFRunLoopStop(runLoop)
            }
            _ = CFRunLoopRunInMode(mode, 1.0, false)
        }

        try click(singleField, at: CGPoint(x: 24, y: 10), eventNumber: 1)
        #expect(panel.allowsKeyFocus == true)
        #expect(singleField.acceptsFirstResponder == true)
        #expect(coordinator.activeControl === singleContainer)
        #expect(coordinator.previousApp === externalApp)
        #expect(singleContainer.ownsFirstResponder(in: panel) == true)
        let singleRange = try #require(singleField.currentEditor()?.selectedRange)
        #expect(singleRange.length == 0)
        #expect(singleRange.location > 0 && singleRange.location < "hello world".count)
        #expect(events.map(\.0) == ["single-focus"])

        singleContainer.simulateUserTextEdit("typed")
        #expect(events.last?.0 == "single-change")
        #expect(events.last?.1 == "typed")

        singleContainer.triggerEscape()
        #expect(panel.allowsKeyFocus == false)
        #expect(singleField.acceptsFirstResponder == false)
        #expect(restoredApps == [externalApp.processIdentifier])
        #expect(events.map(\.0) == ["single-focus", "single-change", "single-blur"])

        try click(multiView, at: CGPoint(x: 24, y: 8), eventNumber: 2)
        #expect(panel.allowsKeyFocus == true)
        #expect(multiView.acceptsFirstResponder == true)
        #expect(coordinator.activeControl === multiContainer)
        #expect(multiContainer.ownsFirstResponder(in: panel) == true)
        let multiRange = multiView.selectedRange()
        #expect(multiRange.length == 0)
        #expect(multiRange.location > 0 && multiRange.location < "alpha beta".count)
        #expect(events.map(\.0) == ["single-focus", "single-change", "single-blur", "multi-focus"])

        multiContainer.simulateUserTextEdit("line1\nline2")
        #expect(events.last?.0 == "multi-change")
        #expect(events.last?.1 == "line1\nline2")

        multiContainer.triggerEscape()
        #expect(panel.allowsKeyFocus == false)
        #expect(events.map(\.0) == ["single-focus", "single-change", "single-blur", "multi-focus", "multi-change", "multi-blur"])

        try click(singleContainer, at: CGPoint(x: 2, y: 2), eventNumber: 3)
        #expect(panel.allowsKeyFocus == true)
        #expect(coordinator.activeControl === singleContainer)
        #expect(singleContainer.ownsFirstResponder(in: panel) == true)
        #expect(events.last?.0 == "single-focus")

        controller.shutdown()

        var autoFocusRestores: [pid_t] = []
        let autoFocusCoordinator = TextInputFocusCoordinator(
            currentPID: { externalApp.processIdentifier + 1 },
            frontmostApp: { externalApp },
            activateSelf: {},
            activateApp: { autoFocusRestores.append($0.processIdentifier) }
        )
        let autoNode = singleNode.shallowCopy()
        autoNode.autoFocus = true
        let autoController = GenericSurfaceController(
            id: "autofocus-test",
            spec: GenericSurfaceSpec(anchor: "center", screen: .primary, width: .points(220), height: 80, showInFullscreen: true),
            root: autoNode,
            focusCoordinator: autoFocusCoordinator
        )
        var autoEvents: [String] = []
        autoController.onEvent = { _, handler, _, _, _ in autoEvents.append(handler) }
        autoController.start()
        let autoPanel = try #require(autoController.panels.first)
        #expect(autoPanel.allowsKeyFocus == true)
        #expect(autoFocusCoordinator.activeControl != nil)
        #expect(autoFocusCoordinator.previousApp === externalApp)
        #expect(autoEvents == ["single-focus"])
        autoController.shutdown()
        #expect(autoFocusRestores == [externalApp.processIdentifier])

        var cleanRestores: [pid_t] = []
        let cleanCoordinator = TextInputFocusCoordinator(
            currentPID: { externalApp.processIdentifier + 1 },
            frontmostApp: { externalApp },
            activateSelf: {},
            activateApp: { cleanRestores.append($0.processIdentifier) }
        )
        let untouched = GenericSurfaceController(
            id: "untouched-no-autofocus",
            spec: GenericSurfaceSpec(anchor: "center", screen: .primary, width: .points(220), height: 80, showInFullscreen: true),
            root: singleNode.shallowCopy(),
            focusCoordinator: cleanCoordinator
        )
        var untouchedFocusCount = 0
        untouched.onEvent = { _, handler, _, _, _ in
            if handler == "single-focus" { untouchedFocusCount += 1 }
        }
        untouched.start()
        untouched.shutdown()
        #expect(untouchedFocusCount == 0)
        #expect(cleanCoordinator.previousApp == nil)
        #expect(cleanRestores.isEmpty)
    }
}

@Suite("RuntimeBridge")
@MainActor
struct RuntimeBridgeTests {
    @Test func serializesReloadTeardownBeforeLaunchingReplacementAndCancelsStaleRapidReloads() async throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("quickzsh-bridge-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }

        let logFile = dir.appendingPathComponent("events.log")
        let entryFile = dir.appendingPathComponent("shell.tsx")
        try "export default null;\n".write(to: entryFile, atomically: true, encoding: .utf8)

        let runnerSource = """
        import { appendFileSync } from "node:fs";
        const logPath = \(String(reflecting: logFile.path));
        const pid = process.pid;
        appendFileSync(logPath, `start:${pid}\\n`);
        process.stdout.write(JSON.stringify({ type: "log", level: "info", message: `ready:${pid}` }) + "\\n");
        let buf = "";
        process.stdin.setEncoding("utf8");
        for await (const chunk of process.stdin) {
          buf += chunk;
          if (buf.includes('"shutdown"')) {
            await Bun.sleep(90);
            appendFileSync(logPath, `cleanup:${pid}\\n`);
            process.exit(0);
          }
        }
        """
        try runnerSource.write(to: dir.appendingPathComponent("runner.ts"), atomically: true, encoding: .utf8)

        let bunPath = RuntimeBridge.resolveBunPath()
        try #require(FileManager.default.isExecutableFile(atPath: bunPath))

        var readyPids: [String] = []
        let bridge = RuntimeBridge(
            explicitEntry: entryFile.path,
            runtimeDir: dir.path,
            bunPath: bunPath,
            reloadShutdownTimeout: 0.4
        )
        bridge.onLog = { _, message in
            if message.hasPrefix("ready:") {
                readyPids.append(String(message.dropFirst("ready:".count)))
            }
        }
        bridge.start()

        let startDeadline = Date().addingTimeInterval(3)
        while readyPids.count < 1 && Date() < startDeadline {
            try await Task.sleep(nanoseconds: 20_000_000)
        }
        let firstPid = try #require(readyPids.first)

        bridge.reload()
        bridge.reload()

        let reloadDeadline = Date().addingTimeInterval(3)
        while readyPids.count < 2 && Date() < reloadDeadline {
            try await Task.sleep(nanoseconds: 20_000_000)
        }
        try await Task.sleep(nanoseconds: 150_000_000)

        bridge.stop()

        let lines = try String(contentsOf: logFile, encoding: .utf8)
            .split(separator: "\n")
            .map(String.init)
        let starts = lines.filter { $0.hasPrefix("start:") }
        #expect(starts.count == 2)
        let cleanupIndex = try #require(lines.firstIndex(of: "cleanup:\(firstPid)"))
        let secondStartIndex = try #require(lines.lastIndex(where: { $0.hasPrefix("start:") }))
        #expect(cleanupIndex < secondStartIndex)
    }

    @Test func terminatesUnresponsiveWorkerAfterTimeoutAndLaunchesReplacement() async throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("quickzsh-bridge-hang-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }

        let entryFile = dir.appendingPathComponent("shell.tsx")
        try "export default null;\n".write(to: entryFile, atomically: true, encoding: .utf8)

        let runnerSource = """
        process.stdout.write(JSON.stringify({ type: "log", level: "info", message: `ready:${process.pid}` }) + "\\n");
        await new Promise(() => {});
        """
        try runnerSource.write(to: dir.appendingPathComponent("runner.ts"), atomically: true, encoding: .utf8)

        let bunPath = RuntimeBridge.resolveBunPath()
        try #require(FileManager.default.isExecutableFile(atPath: bunPath))

        var readyPids: [String] = []
        let bridge = RuntimeBridge(
            explicitEntry: entryFile.path,
            runtimeDir: dir.path,
            bunPath: bunPath,
            reloadShutdownTimeout: 0.15
        )
        bridge.onLog = { _, message in
            if message.hasPrefix("ready:") {
                readyPids.append(String(message.dropFirst("ready:".count)))
            }
        }
        bridge.start()

        let startDeadline = Date().addingTimeInterval(3)
        while readyPids.count < 1 && Date() < startDeadline {
            try await Task.sleep(nanoseconds: 20_000_000)
        }
        try #require(readyPids.count == 1)

        let reloadStart = Date()
        bridge.reload()
        #expect(Date().timeIntervalSince(reloadStart) < 0.05)

        let reloadDeadline = Date().addingTimeInterval(3)
        while readyPids.count < 2 && Date() < reloadDeadline {
            try await Task.sleep(nanoseconds: 20_000_000)
        }
        bridge.stop()

        try #require(readyPids.count == 2)
        #expect(readyPids[0] != readyPids[1])
    }

    @Test func advancesWorkerResetAfterAsyncTeardownSoEditsDuringReloadResync() async throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("quickzsh-bridge-edit-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }

        let entryFile = dir.appendingPathComponent("shell.tsx")
        try "export default null;\n".write(to: entryFile, atomically: true, encoding: .utf8)

        let runnerSource = """
        process.stdout.write(JSON.stringify({ type: "log", level: "info", message: `ready:${process.pid}` }) + "\\n");
        let buf = "";
        process.stdin.setEncoding("utf8");
        for await (const chunk of process.stdin) {
          buf += chunk;
          if (buf.includes('"shutdown"')) {
            await Bun.sleep(100);
            process.exit(0);
          }
        }
        """
        try runnerSource.write(to: dir.appendingPathComponent("runner.ts"), atomically: true, encoding: .utf8)

        let bunPath = RuntimeBridge.resolveBunPath()
        try #require(FileManager.default.isExecutableFile(atPath: bunPath))

        var readyPids: [String] = []
        var latestEventAck: UInt64 = 0
        let bridge = RuntimeBridge(
            explicitEntry: entryFile.path,
            runtimeDir: dir.path,
            bunPath: bunPath,
            reloadShutdownTimeout: 0.4
        )
        bridge.onWorkerReset = {
            latestEventAck = TextInputEventSequence.current
        }
        bridge.onLog = { _, message in
            if message.hasPrefix("ready:") {
                readyPids.append(String(message.dropFirst("ready:".count)))
            }
        }
        bridge.start()

        let startDeadline = Date().addingTimeInterval(3)
        while readyPids.count < 1 && Date() < startDeadline {
            try await Task.sleep(nanoseconds: 20_000_000)
        }
        try #require(readyPids.count == 1)

        let node = UINode(type: .textInput)
        node.textValue = ""
        node.onChange = "on-change"
        let input = TextInputContainerView(node: node, frame: CGRect(x: 0, y: 0, width: 180, height: 30))
        var droppedSeq: UInt64 = 0
        input.onEvent = { _, _, seq in
            if let seq { droppedSeq = seq }
        }

        bridge.reload()
        input.simulateUserTextEdit("typed-during-teardown")
        #expect(droppedSeq > latestEventAck)

        let reloadDeadline = Date().addingTimeInterval(3)
        while readyPids.count < 2 && Date() < reloadDeadline {
            try await Task.sleep(nanoseconds: 20_000_000)
        }
        bridge.stop()

        #expect(latestEventAck >= droppedSeq)
        input.update(
            node: node.shallowCopy(),
            frame: input.frame,
            insets: NSEdgeInsetsZero,
            visible: true,
            acknowledgedSeq: latestEventAck
        )
        #expect(input.currentText == "")
        _ = input.teardown(restoration: .discard)
    }
}

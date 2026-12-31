import AppKit

struct TextInputDescriptor {
    let key: String
    let frame: CGRect
    let insets: NSEdgeInsets
    let visible: Bool
    let node: UINode
}

enum TextInputEventSequence {
    private static var counter: UInt64 = 0

    static var current: UInt64 { counter }

    static func next() -> UInt64 {
        counter &+= 1
        return counter
    }
}

final class SurfacePanel: NSPanel {
    var allowsKeyFocus = false
    override var canBecomeKey: Bool { allowsKeyFocus }
    override var canBecomeMain: Bool { false }

    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect {
        frameRect
    }

    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        if super.performKeyEquivalent(with: event) {
            return true
        }
        guard allowsKeyFocus,
              isKeyWindow,
              event.type == .keyDown,
              let chars = event.charactersIgnoringModifiers?.lowercased() else {
            return false
        }
        let flags = event.modifierFlags.intersection([.command, .shift, .option, .control])
        let action: Selector?
        switch (flags, chars) {
        case (.command, "x"): action = #selector(NSText.cut(_:))
        case (.command, "c"): action = #selector(NSText.copy(_:))
        case (.command, "v"): action = #selector(NSText.paste(_:))
        case (.command, "a"): action = #selector(NSText.selectAll(_:))
        case (.command, "z"): action = Selector(("undo:"))
        case ([.command, .shift], "z"): action = Selector(("redo:"))
        default: action = nil
        }
        guard let action else { return false }
        return NSApp.sendAction(action, to: nil, from: self)
    }
}

enum TextInputFocusRestoration {
    case restoreNow
    case restoreDeferred
    case keepPending
    case discard
}

final class TextInputFocusCoordinator {
    static let shared = TextInputFocusCoordinator()

    private(set) var previousApp: NSRunningApplication?
    private(set) weak var activePanel: SurfacePanel?
    private(set) weak var activeControl: TextInputContainerView?

    private let currentPID: () -> pid_t
    private let frontmostApp: () -> NSRunningApplication?
    private let activateSelf: () -> Void
    private let activateApp: (NSRunningApplication) -> Void

    init(
        currentPID: @escaping () -> pid_t = { ProcessInfo.processInfo.processIdentifier },
        frontmostApp: @escaping () -> NSRunningApplication? = { NSWorkspace.shared.frontmostApplication },
        activateSelf: @escaping () -> Void = { NSApp.activate(ignoringOtherApps: true) },
        activateApp: @escaping (NSRunningApplication) -> Void = { $0.activate() }
    ) {
        self.currentPID = currentPID
        self.frontmostApp = frontmostApp
        self.activateSelf = activateSelf
        self.activateApp = activateApp
    }

    static func ensureEditMenu() {
        guard let app = NSApp else { return }
        if let mainMenu = app.mainMenu, menuContainsAction(mainMenu, action: #selector(NSText.paste(_:))) {
            return
        }
        let mainMenu = app.mainMenu ?? NSMenu()
        if mainMenu.items.isEmpty {
            let appItem = NSMenuItem()
            appItem.submenu = NSMenu(title: "QuickZsh")
            mainMenu.addItem(appItem)
        }
        let editItem = NSMenuItem(title: "Edit", action: nil, keyEquivalent: "")
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        let redo = editMenu.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        redo.keyEquivalentModifierMask = [.command, .shift]
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = editMenu
        mainMenu.addItem(editItem)
        app.mainMenu = mainMenu
    }

    private static func menuContainsAction(_ menu: NSMenu, action: Selector) -> Bool {
        for item in menu.items {
            if item.action == action { return true }
            if let sub = item.submenu, menuContainsAction(sub, action: action) { return true }
        }
        return false
    }

    func prepareFocus(control: TextInputContainerView, panel: SurfacePanel) {
        if activeControl === control && activePanel === panel && panel.allowsKeyFocus {
            if !panel.isKeyWindow {
                activateSelf()
                panel.makeKey()
            }
            return
        }
        registerFocus(control: control, panel: panel)
        activateSelf()
        panel.makeKey()
    }

    func adoptFocus(control: TextInputContainerView, panel: SurfacePanel) {
        if activeControl === control && activePanel === panel {
            control.notifyFocused()
            return
        }
        registerFocus(control: control, panel: panel)
        control.notifyFocused()
    }

    private func registerFocus(control: TextInputContainerView, panel: SurfacePanel) {
        if activeControl == nil {
            if previousApp == nil, let front = frontmostApp(), front.processIdentifier != currentPID() {
                previousApp = front
            }
        } else if let oldControl = activeControl, oldControl !== control {
            let oldPanel = activePanel
            activeControl = nil
            activePanel = nil
            oldControl.notifyBlurred()
            if let oldPanel, oldPanel !== panel {
                oldPanel.makeFirstResponder(nil)
                oldPanel.allowsKeyFocus = false
            }
        }
        Self.ensureEditMenu()
        panel.allowsKeyFocus = true
        activeControl = control
        activePanel = panel
    }

    func beginFocus(control: TextInputContainerView, panel: SurfacePanel, placeCaretAtEnd: Bool) {
        prepareFocus(control: control, panel: panel)
        control.focusResponder(in: panel, placeCaretAtEnd: placeCaretAtEnd)
        control.notifyFocused()
    }

    func controlDidEndEditing(_ control: TextInputContainerView) {
        guard activeControl === control || control.isFocused else { return }
        let panel = activeControl === control ? activePanel : (control.window as? SurfacePanel)
        if activeControl === control {
            activeControl = nil
            activePanel = nil
        }
        control.notifyBlurred()
        DispatchQueue.main.async { [weak self, weak panel] in
            guard let self, self.activeControl == nil else { return }
            if let panel {
                panel.allowsKeyFocus = false
            }
            self.previousApp = nil
        }
    }

    func endFocus(control: TextInputContainerView, restoration: TextInputFocusRestoration) {
        let isTracked = activeControl === control
        guard isTracked || control.isFocused else { return }
        let panel = isTracked ? activePanel : (control.window as? SurfacePanel)
        if isTracked {
            activeControl = nil
            activePanel = nil
        }
        control.notifyBlurred()
        if let panel {
            if control.ownsFirstResponder(in: panel) {
                panel.makeFirstResponder(nil)
            }
            panel.allowsKeyFocus = false
        }
        switch restoration {
        case .restoreNow:
            restoreNow()
        case .restoreDeferred:
            DispatchQueue.main.async { [weak self] in
                guard let self, self.activeControl == nil else { return }
                self.restoreNow()
            }
        case .keepPending:
            break
        case .discard:
            if activeControl == nil {
                previousApp = nil
            }
        }
    }

    func panelDidResignKey(_ panel: SurfacePanel) {
        guard activePanel === panel, let control = activeControl else { return }
        endFocus(control: control, restoration: .discard)
    }

    func resignIfOwned(by panel: SurfacePanel, restoration: TextInputFocusRestoration) {
        guard activePanel === panel, let control = activeControl else {
            if panel.allowsKeyFocus {
                panel.allowsKeyFocus = false
            }
            return
        }
        endFocus(control: control, restoration: restoration)
    }

    func resignAny(restoration: TextInputFocusRestoration) {
        guard let control = activeControl else { return }
        endFocus(control: control, restoration: restoration)
    }

    func restorePreviousAppIfUnfocused() {
        guard activeControl == nil else { return }
        restoreNow()
    }

    private func restoreNow() {
        guard let app = previousApp else { return }
        previousApp = nil
        if !app.isTerminated {
            activateApp(app)
        }
    }
}

final class TextInputContainerView: NSView, NSTextFieldDelegate, NSTextViewDelegate {
    private struct AppliedStyle: Equatable {
        let fontName: String?
        let size: Double?
        let weight: String?
        let tabular: Bool
        let monospace: Bool
        let color: String?
        let placeholder: String?
        let placeholderColor: String?
        let textAlign: String?

        init(_ node: UINode) {
            fontName = node.font
            size = node.size
            weight = node.weight
            tabular = node.tabular ?? false
            monospace = node.monospace ?? false
            color = node.color
            placeholder = node.placeholder
            placeholderColor = node.placeholderColor
            textAlign = node.textAlign
        }
    }

    override var isFlipped: Bool { true }
    override var mouseDownCanMoveWindow: Bool { false }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    let isMultiline: Bool
    var isInteractionEnabled = true
    var onEvent: ((_ handlerId: String, _ text: String?, _ eventSeq: UInt64?) -> Void)?
    private(set) var isFocused = false

    private let coordinator: TextInputFocusCoordinator
    private var node: UINode
    private var insets: NSEdgeInsets
    private var field: QuickTextField?
    private var scrollView: NSScrollView?
    private var textView: QuickTextView?
    private var appliedStyle: AppliedStyle?
    private var appliedFrame = CGRect.null
    private var appliedInsets = NSEdgeInsets(top: -1, left: -1, bottom: -1, right: -1)
    private var applyingProgrammaticValue = false
    private var lastEditSeq: UInt64 = 0
    private var lastEmittedText: String?

    init(
        node: UINode,
        frame: CGRect,
        insets: NSEdgeInsets = NSEdgeInsetsZero,
        coordinator: TextInputFocusCoordinator = .shared
    ) {
        self.node = node
        self.isMultiline = node.multiline == true
        self.insets = insets
        self.coordinator = coordinator
        super.init(frame: frame)
        wantsLayer = true
        if isMultiline {
            setupMultiline()
        } else {
            setupSingleLine()
        }
    }

    required init?(coder: NSCoder) { fatalError() }

    override func hitTest(_ point: NSPoint) -> NSView? {
        isInteractionEnabled && !isHidden ? super.hitTest(point) : nil
    }

    override func mouseDown(with event: NSEvent) {
        guard isInteractionEnabled else { return }
        focus(placeCaretAtEnd: true)
    }

    func update(
        node: UINode,
        frame: CGRect,
        insets: NSEdgeInsets,
        visible: Bool,
        acknowledgedSeq: UInt64 = TextInputEventSequence.current
    ) {
        self.node = node
        let nextStyle = AppliedStyle(node)
        let styleChanged = appliedStyle != nextStyle
        let sizeOrInsetsChanged = appliedFrame.size != frame.size || !Self.insetsEqual(appliedInsets, insets)

        if appliedFrame != frame {
            self.frame = frame
            appliedFrame = frame
        }
        self.insets = insets
        if isHidden == visible {
            isHidden = !visible
        }
        if !visible && isFocused {
            coordinator.endFocus(control: self, restoration: .restoreNow)
        }
        if styleChanged {
            applyStyle(nextStyle)
        }
        let multilineTextChanged = syncValue(acknowledgedSeq: acknowledgedSeq)
        if sizeOrInsetsChanged || styleChanged || multilineTextChanged {
            layoutInnerControl()
            appliedInsets = insets
        }
    }

    func updateLayout(frame: CGRect, insets: NSEdgeInsets, visible: Bool) {
        let sizeOrInsetsChanged = appliedFrame.size != frame.size || !Self.insetsEqual(appliedInsets, insets)
        if appliedFrame != frame {
            self.frame = frame
            appliedFrame = frame
        }
        if sizeOrInsetsChanged {
            self.insets = insets
            layoutInnerControl()
            appliedInsets = insets
        }
        if isHidden == visible {
            isHidden = !visible
        }
        if !visible && isFocused {
            coordinator.endFocus(control: self, restoration: .restoreNow)
        }
    }

    func syncAcknowledgedSeq(_ acknowledgedSeq: UInt64) {
        if syncValue(acknowledgedSeq: acknowledgedSeq) {
            layoutInnerControl()
        }
    }

    func focus(placeCaretAtEnd: Bool) {
        guard isInteractionEnabled, !isHidden, let panel = window as? SurfacePanel else { return }
        coordinator.beginFocus(control: self, panel: panel, placeCaretAtEnd: placeCaretAtEnd)
    }

    func focusResponder(in panel: SurfacePanel, placeCaretAtEnd: Bool) {
        if let field {
            if !ownsFirstResponder(in: panel) {
                panel.makeFirstResponder(field)
            }
            if let editor = field.currentEditor() as? NSTextView {
                editor.allowsUndo = true
                editor.insertionPointColor = field.textColor ?? IslandPalette.primary
                if placeCaretAtEnd {
                    let end = (field.stringValue as NSString).length
                    editor.selectedRange = NSRange(location: end, length: 0)
                }
            }
        } else if let textView {
            if panel.firstResponder !== textView {
                panel.makeFirstResponder(textView)
            }
            textView.insertionPointColor = textView.textColor ?? IslandPalette.primary
            if placeCaretAtEnd {
                let end = (textView.string as NSString).length
                textView.selectedRange = NSRange(location: end, length: 0)
            }
        }
    }

    func ownsFirstResponder(in panel: SurfacePanel) -> Bool {
        if let field {
            if panel.firstResponder === field { return true }
            if let editor = panel.firstResponder as? NSTextView, editor.delegate === field { return true }
            return false
        }
        if let textView {
            return panel.firstResponder === textView
        }
        return false
    }

    func notifyFocused() {
        guard !isFocused else { return }
        isFocused = true
        if let handler = node.onFocus {
            onEvent?(handler, nil, nil)
        }
    }

    func notifyBlurred() {
        guard isFocused else { return }
        isFocused = false
        if let handler = node.onBlur {
            onEvent?(handler, nil, nil)
        }
    }

    func teardown(restoration: TextInputFocusRestoration) -> Bool {
        let wasFocused = isFocused
        if wasFocused {
            coordinator.endFocus(control: self, restoration: restoration)
        }
        field?.delegate = nil
        field?.onPrepareFocus = nil
        field?.onEnsureFocused = nil
        field?.onDidFocus = nil
        field?.onDidBlur = nil
        textView?.delegate = nil
        textView?.onPrepareFocus = nil
        textView?.onEnsureFocused = nil
        textView?.onDidFocus = nil
        textView?.onDidBlur = nil
        textView?.onSubmit = nil
        textView?.onEscape = nil
        textView?.onBacktab = nil
        onEvent = nil
        removeFromSuperview()
        return wasFocused
    }

    var currentText: String {
        field?.stringValue ?? textView?.string ?? ""
    }

    func simulateUserTextEdit(_ text: String) {
        if let field {
            field.stringValue = text
            handleUserEdited(text)
        } else if let textView {
            textView.string = text
            textView.needsDisplay = true
            handleUserEdited(text)
        }
    }

    func triggerSubmit() {
        guard let handler = node.onSubmit else { return }
        let seq = TextInputEventSequence.next()
        onEvent?(handler, currentText, seq)
    }

    func triggerEscape() {
        handleEscape()
    }

    func controlTextDidChange(_ obj: Notification) {
        guard !applyingProgrammaticValue, let field else { return }
        handleUserEdited(field.stringValue)
    }

    func control(_ control: NSControl, textView: NSTextView, doCommandBy commandSelector: Selector) -> Bool {
        if textView.hasMarkedText() {
            return false
        }
        if commandSelector == #selector(NSResponder.insertNewline(_:)) {
            triggerSubmit()
            return true
        }
        if commandSelector == #selector(NSResponder.cancelOperation(_:)) {
            handleEscape()
            return true
        }
        if commandSelector == #selector(NSResponder.insertTab(_:)) {
            cycleSiblingFocus(forward: true)
            return true
        }
        if commandSelector == #selector(NSResponder.insertBacktab(_:)) {
            cycleSiblingFocus(forward: false)
            return true
        }
        return false
    }

    func textDidChange(_ notification: Notification) {
        guard !applyingProgrammaticValue, let textView else { return }
        textView.needsDisplay = true
        handleUserEdited(textView.string)
    }

    private func handleUserEdited(_ text: String) {
        guard let handler = node.onChange else { return }
        let seq = TextInputEventSequence.next()
        lastEditSeq = seq
        lastEmittedText = text
        onEvent?(handler, text, seq)
    }

    private func handleEscape() {
        let escapeHandler = node.onEscape
        coordinator.endFocus(control: self, restoration: .restoreNow)
        if let escapeHandler {
            onEvent?(escapeHandler, nil, nil)
        }
    }

    private func handleDidBecomeFirstResponder() {
        guard let panel = window as? SurfacePanel, panel.allowsKeyFocus else { return }
        coordinator.adoptFocus(control: self, panel: panel)
    }

    private func cycleSiblingFocus(forward: Bool) {
        guard let siblings = superview?.subviews
            .compactMap({ $0 as? TextInputContainerView })
            .filter({ $0.isInteractionEnabled && !$0.isHidden }),
              siblings.count > 1,
              let index = siblings.firstIndex(where: { $0 === self }) else {
            return
        }
        let nextIndex = (index + (forward ? 1 : -1) + siblings.count) % siblings.count
        siblings[nextIndex].focus(placeCaretAtEnd: true)
    }

    private func prepareForMouseDown() {
        guard isInteractionEnabled, !isHidden, let panel = window as? SurfacePanel else { return }
        coordinator.prepareFocus(control: self, panel: panel)
    }

    private func ensureFocusedAfterMouseDown() {
        guard isInteractionEnabled,
              !isHidden,
              let panel = window as? SurfacePanel,
              panel.allowsKeyFocus,
              coordinator.activeControl === self else { return }
        if !ownsFirstResponder(in: panel) {
            focusResponder(in: panel, placeCaretAtEnd: false)
        }
        if ownsFirstResponder(in: panel) {
            if let editor = field?.currentEditor() as? NSTextView {
                editor.allowsUndo = true
                editor.insertionPointColor = field?.textColor ?? IslandPalette.primary
            }
            notifyFocused()
        } else {
            coordinator.controlDidEndEditing(self)
        }
    }

    private func innerRect() -> CGRect {
        CGRect(
            x: insets.left,
            y: insets.top,
            width: max(1, bounds.width - insets.left - insets.right),
            height: max(1, bounds.height - insets.top - insets.bottom)
        )
    }

    private func setupSingleLine() {
        let f = QuickTextField(frame: innerRect())
        f.isBordered = false
        f.isBezeled = false
        f.drawsBackground = false
        f.focusRingType = .none
        f.isEditable = true
        f.isSelectable = true
        f.usesSingleLineMode = true
        f.lineBreakMode = .byClipping
        f.cell?.isScrollable = true
        f.cell?.wraps = false
        f.delegate = self
        f.onPrepareFocus = { [weak self] in self?.prepareForMouseDown() }
        f.onEnsureFocused = { [weak self] in self?.ensureFocusedAfterMouseDown() }
        f.onDidFocus = { [weak self] in self?.handleDidBecomeFirstResponder() }
        f.onDidBlur = { [weak self] in
            guard let self else { return }
            self.coordinator.controlDidEndEditing(self)
        }
        addSubview(f)
        self.field = f
        let initialStyle = AppliedStyle(node)
        applyStyle(initialStyle)
        syncValue(acknowledgedSeq: TextInputEventSequence.current)
        layoutInnerControl()
        appliedFrame = frame
        appliedInsets = insets
    }

    private func setupMultiline() {
        let inner = innerRect()
        let scroll = NSScrollView(frame: inner)
        scroll.drawsBackground = false
        scroll.borderType = .noBorder
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        scroll.hasHorizontalScroller = false

        let tv = QuickTextView(frame: CGRect(origin: .zero, size: inner.size))
        tv.drawsBackground = false
        tv.isEditable = true
        tv.isSelectable = true
        tv.isRichText = false
        tv.importsGraphics = false
        tv.allowsUndo = true
        tv.isAutomaticQuoteSubstitutionEnabled = false
        tv.isAutomaticDashSubstitutionEnabled = false
        tv.isAutomaticTextReplacementEnabled = false
        tv.isVerticallyResizable = true
        tv.isHorizontallyResizable = false
        tv.autoresizingMask = [.width]
        tv.textContainerInset = .zero
        tv.textContainer?.lineFragmentPadding = 0
        tv.textContainer?.widthTracksTextView = true
        tv.delegate = self
        tv.onPrepareFocus = { [weak self] in self?.prepareForMouseDown() }
        tv.onEnsureFocused = { [weak self] in self?.ensureFocusedAfterMouseDown() }
        tv.onDidFocus = { [weak self] in self?.handleDidBecomeFirstResponder() }
        tv.onDidBlur = { [weak self] in
            guard let self else { return }
            self.coordinator.controlDidEndEditing(self)
        }
        tv.onSubmit = { [weak self] in self?.triggerSubmit() }
        tv.onEscape = { [weak self] in self?.handleEscape() }
        tv.onBacktab = { [weak self] in self?.cycleSiblingFocus(forward: false) }

        scroll.documentView = tv
        addSubview(scroll)
        self.scrollView = scroll
        self.textView = tv
        let initialStyle = AppliedStyle(node)
        applyStyle(initialStyle)
        syncValue(acknowledgedSeq: TextInputEventSequence.current)
        layoutInnerControl()
        appliedFrame = frame
        appliedInsets = insets
    }

    private func resolvedFont(_ style: AppliedStyle) -> NSFont {
        IslandFont.make(
            size: CGFloat(style.size ?? 13),
            weight: IslandFont.weight(style.weight),
            tabular: style.tabular,
            monospace: style.monospace,
            family: style.fontName
        )
    }

    private func resolvedAlignment(_ textAlign: String?) -> NSTextAlignment {
        textAlign == "center" ? .center : textAlign == "right" ? .right : .left
    }

    private func shouldApplyProgrammaticValue(
        _ nextValue: String,
        current: String,
        acknowledgedSeq: UInt64,
        composing: Bool
    ) -> Bool {
        guard acknowledgedSeq >= lastEditSeq else { return false }
        guard nextValue != current else { return false }
        return !composing || nextValue != lastEmittedText
    }

    private func applyStyle(_ style: AppliedStyle) {
        appliedStyle = style
        let font = resolvedFont(style)
        let textColor = IslandPalette.parseColor(style.color, fallback: IslandPalette.primary)
        let placeholderColor = IslandPalette.parseColor(style.placeholderColor, fallback: IslandPalette.faint)
        let align = resolvedAlignment(style.textAlign)
        let para = NSMutableParagraphStyle()
        para.alignment = align

        if let field {
            field.font = font
            field.textColor = textColor
            field.alignment = align
            if let placeholder = style.placeholder, !placeholder.isEmpty {
                field.placeholderAttributedString = NSAttributedString(
                    string: placeholder,
                    attributes: [.font: font, .foregroundColor: placeholderColor, .paragraphStyle: para]
                )
            } else {
                field.placeholderAttributedString = nil
            }
            (field.currentEditor() as? NSTextView)?.insertionPointColor = textColor
        } else if let textView {
            textView.font = font
            textView.textColor = textColor
            textView.insertionPointColor = textColor
            textView.alignment = align
            textView.typingAttributes = [
                .font: font,
                .foregroundColor: textColor,
                .paragraphStyle: para,
            ]
            textView.placeholderText = style.placeholder
            textView.placeholderColor = placeholderColor
            textView.placeholderAlignment = align
            textView.needsDisplay = true
        }
    }

    @discardableResult
    private func syncValue(acknowledgedSeq: UInt64) -> Bool {
        guard let nextValue = node.textValue else { return false }
        if let field {
            let editor = field.currentEditor() as? NSTextView
            if shouldApplyProgrammaticValue(
                nextValue,
                current: field.stringValue,
                acknowledgedSeq: acknowledgedSeq,
                composing: editor?.hasMarkedText() == true
            ) {
                applyingProgrammaticValue = true
                field.stringValue = nextValue
                if let editor {
                    let end = (nextValue as NSString).length
                    editor.selectedRange = NSRange(location: end, length: 0)
                }
                applyingProgrammaticValue = false
            }
            return false
        }
        if let textView {
            if shouldApplyProgrammaticValue(
                nextValue,
                current: textView.string,
                acknowledgedSeq: acknowledgedSeq,
                composing: textView.hasMarkedText()
            ) {
                applyingProgrammaticValue = true
                textView.string = nextValue
                let end = (nextValue as NSString).length
                textView.selectedRange = NSRange(location: end, length: 0)
                textView.needsDisplay = true
                applyingProgrammaticValue = false
                return true
            }
        }
        return false
    }

    private func layoutInnerControl() {
        let inner = innerRect()
        if let field {
            let font = field.font ?? resolvedFont(AppliedStyle(node))
            let lineHeight = ceil(font.ascender - font.descender + 4)
            let fieldHeight = min(inner.height, lineHeight)
            let fieldY = inner.minY + floor((inner.height - fieldHeight) / 2)
            field.frame = CGRect(x: inner.minX, y: fieldY, width: inner.width, height: fieldHeight)
        } else if let scrollView, let textView {
            scrollView.frame = inner
            textView.minSize = CGSize(width: inner.width, height: inner.height)
            textView.maxSize = CGSize(width: inner.width, height: CGFloat.greatestFiniteMagnitude)
            textView.textContainer?.containerSize = CGSize(width: inner.width, height: CGFloat.greatestFiniteMagnitude)
            let contentHeight: CGFloat
            if let layoutManager = textView.layoutManager, let textContainer = textView.textContainer {
                layoutManager.ensureLayout(for: textContainer)
                contentHeight = max(inner.height, ceil(layoutManager.usedRect(for: textContainer).height))
            } else {
                contentHeight = max(inner.height, textView.frame.height)
            }
            let nextSize = CGSize(width: inner.width, height: contentHeight)
            if textView.frame.size != nextSize {
                textView.frame.size = nextSize
            }
        }
    }

    private static func insetsEqual(_ lhs: NSEdgeInsets, _ rhs: NSEdgeInsets) -> Bool {
        lhs.top == rhs.top && lhs.left == rhs.left && lhs.bottom == rhs.bottom && lhs.right == rhs.right
    }
}

private final class QuickTextField: NSTextField {
    var onPrepareFocus: (() -> Void)?
    var onEnsureFocused: (() -> Void)?
    var onDidFocus: (() -> Void)?
    var onDidBlur: (() -> Void)?
    private var handlingMouseDown = false

    override var acceptsFirstResponder: Bool {
        guard (window as? SurfacePanel)?.allowsKeyFocus == true else { return false }
        return super.acceptsFirstResponder
    }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func mouseDown(with event: NSEvent) {
        handlingMouseDown = true
        onPrepareFocus?()
        super.mouseDown(with: event)
        handlingMouseDown = false
        onEnsureFocused?()
    }

    override func becomeFirstResponder() -> Bool {
        let ok = super.becomeFirstResponder()
        if ok {
            if let editor = currentEditor() as? NSTextView {
                editor.allowsUndo = true
                editor.insertionPointColor = textColor ?? IslandPalette.primary
            }
            onDidFocus?()
        }
        return ok
    }

    override func textDidEndEditing(_ notification: Notification) {
        super.textDidEndEditing(notification)
        guard !handlingMouseDown else { return }
        onDidBlur?()
    }
}

private final class QuickTextView: NSTextView {
    var placeholderText: String?
    var placeholderColor: NSColor = IslandPalette.faint
    var placeholderAlignment: NSTextAlignment = .left
    var onPrepareFocus: (() -> Void)?
    var onEnsureFocused: (() -> Void)?
    var onDidFocus: (() -> Void)?
    var onDidBlur: (() -> Void)?
    var onSubmit: (() -> Void)?
    var onEscape: (() -> Void)?
    var onBacktab: (() -> Void)?

    override var acceptsFirstResponder: Bool {
        guard (window as? SurfacePanel)?.allowsKeyFocus == true else { return false }
        return super.acceptsFirstResponder
    }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func mouseDown(with event: NSEvent) {
        onPrepareFocus?()
        if window?.firstResponder !== self {
            window?.makeFirstResponder(self)
        }
        super.mouseDown(with: event)
        onEnsureFocused?()
    }

    override func becomeFirstResponder() -> Bool {
        let ok = super.becomeFirstResponder()
        if ok {
            insertionPointColor = textColor ?? IslandPalette.primary
            onDidFocus?()
        }
        return ok
    }

    override func resignFirstResponder() -> Bool {
        let ok = super.resignFirstResponder()
        if ok {
            onDidBlur?()
        }
        return ok
    }

    override func keyDown(with event: NSEvent) {
        let isReturn = event.keyCode == 36 || event.keyCode == 76
        if isReturn && !hasMarkedText() {
            let flags = event.modifierFlags.intersection([.command, .shift, .option, .control])
            if flags == .command, let onSubmit {
                onSubmit()
                return
            }
            if flags == .shift {
                insertNewline(nil)
                return
            }
        }
        super.keyDown(with: event)
    }

    override func doCommand(by selector: Selector) {
        if !hasMarkedText() {
            if selector == #selector(NSResponder.cancelOperation(_:)) {
                onEscape?()
                return
            }
            if selector == #selector(NSResponder.insertBacktab(_:)) {
                onBacktab?()
                return
            }
        }
        super.doCommand(by: selector)
    }

    override func draw(_ dirtyRect: NSRect) {
        super.draw(dirtyRect)
        guard string.isEmpty, !hasMarkedText(), let placeholder = placeholderText, !placeholder.isEmpty else { return }
        let para = NSMutableParagraphStyle()
        para.alignment = placeholderAlignment
        let attrs: [NSAttributedString.Key: Any] = [
            .font: font ?? IslandFont.make(size: 13, weight: .regular),
            .foregroundColor: placeholderColor,
            .paragraphStyle: para,
        ]
        let origin = textContainerOrigin
        let padding = textContainer?.lineFragmentPadding ?? 0
        let rect = CGRect(
            x: origin.x + padding,
            y: origin.y,
            width: max(0, bounds.width - origin.x - padding * 2),
            height: max(0, bounds.height - origin.y)
        )
        (placeholder as NSString).draw(in: rect, withAttributes: attrs)
    }
}

import AppKit

struct TextInputDescriptor {
    let key: String
    let frame: CGRect
    let insets: NSEdgeInsets
    let visible: Bool
    let node: UINode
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
        let flags = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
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
    private weak var activePanel: SurfacePanel?
    private weak var activeControl: TextInputContainerView?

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

        if activeControl == nil {
            if let front = frontmostApp(), front.processIdentifier != currentPID() {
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
        activateSelf()
        panel.makeKey()
    }

    func beginFocus(control: TextInputContainerView, panel: SurfacePanel, placeCaretAtEnd: Bool) {
        prepareFocus(control: control, panel: panel)
        control.focusResponder(in: panel, placeCaretAtEnd: placeCaretAtEnd)
        control.notifyFocused()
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
    override var isFlipped: Bool { true }
    override var mouseDownCanMoveWindow: Bool { false }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    let isMultiline: Bool
    var isInteractionEnabled = true
    var onEvent: ((_ handlerId: String, _ text: String?) -> Void)?
    private(set) var isFocused = false

    private unowned let coordinator: TextInputFocusCoordinator
    private var node: UINode
    private var insets: NSEdgeInsets = NSEdgeInsetsZero
    private var field: QuickTextField?
    private var scrollView: NSScrollView?
    private var textView: QuickTextView?
    private var applyingProgrammaticValue = false
    private var lastAppliedNodeValue: String?
    private var pendingSentValues: [String] = []

    init(node: UINode, frame: CGRect, coordinator: TextInputFocusCoordinator = .shared) {
        self.node = node
        self.isMultiline = node.multiline == true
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

    func update(node: UINode, frame: CGRect, insets: NSEdgeInsets, visible: Bool) {
        self.node = node
        self.insets = insets
        if self.frame != frame {
            self.frame = frame
        }
        isHidden = !visible
        if !visible && isFocused {
            coordinator.endFocus(control: self, restoration: .restoreNow)
        }
        applyAppearanceAndValue()
        layoutInnerControl()
    }

    func updateLayout(frame: CGRect, insets: NSEdgeInsets, visible: Bool) {
        let layoutChanged = self.frame != frame
            || self.insets.top != insets.top
            || self.insets.left != insets.left
            || self.insets.bottom != insets.bottom
            || self.insets.right != insets.right
        if layoutChanged {
            self.insets = insets
            self.frame = frame
            layoutInnerControl()
        }
        if isHidden == visible {
            isHidden = !visible
        }
        if !visible && isFocused {
            coordinator.endFocus(control: self, restoration: .restoreNow)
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
            onEvent?(handler, nil)
        }
    }

    func notifyBlurred() {
        guard isFocused else { return }
        isFocused = false
        if let handler = node.onBlur {
            onEvent?(handler, nil)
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
        if let handler = node.onSubmit {
            onEvent?(handler, currentText)
        }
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
        return false
    }

    func textDidChange(_ notification: Notification) {
        guard !applyingProgrammaticValue, let textView else { return }
        textView.needsDisplay = true
        handleUserEdited(textView.string)
    }

    private func handleUserEdited(_ text: String) {
        guard let handler = node.onChange else { return }
        pendingSentValues.append(text)
        if pendingSentValues.count > 64 {
            pendingSentValues.removeFirst(pendingSentValues.count - 64)
        }
        onEvent?(handler, text)
    }

    private func handleEscape() {
        let escapeHandler = node.onEscape
        coordinator.endFocus(control: self, restoration: .restoreNow)
        if let escapeHandler {
            onEvent?(escapeHandler, nil)
        }
    }

    private func prepareForMouseDown() {
        guard isInteractionEnabled, !isHidden, let panel = window as? SurfacePanel else { return }
        coordinator.prepareFocus(control: self, panel: panel)
    }

    private func ensureFocusedAfterMouseDown() {
        guard isInteractionEnabled, !isHidden, let panel = window as? SurfacePanel else { return }
        if !ownsFirstResponder(in: panel) {
            focusResponder(in: panel, placeCaretAtEnd: false)
        }
        notifyFocused()
    }

    private func setupSingleLine() {
        let f = QuickTextField(frame: bounds)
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
        f.onDidFocus = { [weak self] in self?.notifyFocused() }
        f.onDidBlur = { [weak self] in
            guard let self else { return }
            self.coordinator.endFocus(control: self, restoration: .discard)
        }
        addSubview(f)
        self.field = f
        applyAppearanceAndValue()
        layoutInnerControl()
    }

    private func setupMultiline() {
        let scroll = NSScrollView(frame: bounds)
        scroll.drawsBackground = false
        scroll.borderType = .noBorder
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        scroll.hasHorizontalScroller = false

        let tv = QuickTextView(frame: CGRect(origin: .zero, size: bounds.size))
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
        tv.onDidFocus = { [weak self] in self?.notifyFocused() }
        tv.onDidBlur = { [weak self] in
            guard let self else { return }
            self.coordinator.endFocus(control: self, restoration: .discard)
        }
        tv.onSubmit = { [weak self] in self?.triggerSubmit() }
        tv.onEscape = { [weak self] in self?.handleEscape() }

        scroll.documentView = tv
        addSubview(scroll)
        self.scrollView = scroll
        self.textView = tv
        applyAppearanceAndValue()
        layoutInnerControl()
    }

    private func resolvedFont() -> NSFont {
        IslandFont.make(
            size: CGFloat(node.size ?? 13),
            weight: IslandFont.weight(node.weight),
            tabular: node.tabular ?? false,
            monospace: node.monospace ?? false,
            family: node.font
        )
    }

    private func resolvedAlignment() -> NSTextAlignment {
        node.textAlign == "center" ? .center : node.textAlign == "right" ? .right : .left
    }

    private func shouldApplyProgrammaticValue(_ nextValue: String, current: String, composing: Bool) -> Bool {
        if nextValue == current {
            if let idx = pendingSentValues.lastIndex(of: nextValue) {
                pendingSentValues.removeFirst(idx + 1)
            }
            lastAppliedNodeValue = nextValue
            return false
        }
        if let idx = pendingSentValues.firstIndex(of: nextValue), idx < pendingSentValues.count - 1 {
            pendingSentValues.removeFirst(idx + 1)
            lastAppliedNodeValue = nextValue
            return false
        }
        if nextValue == lastAppliedNodeValue && !pendingSentValues.isEmpty {
            return false
        }
        if composing && nextValue == lastAppliedNodeValue {
            return false
        }
        pendingSentValues.removeAll()
        lastAppliedNodeValue = nextValue
        return true
    }

    private func applyAppearanceAndValue() {
        let font = resolvedFont()
        let textColor = IslandPalette.parseColor(node.color, fallback: IslandPalette.primary)
        let placeholderColor = IslandPalette.parseColor(node.placeholderColor, fallback: IslandPalette.faint)
        let align = resolvedAlignment()
        let para = NSMutableParagraphStyle()
        para.alignment = align

        if let field {
            field.font = font
            field.textColor = textColor
            field.alignment = align
            if let placeholder = node.placeholder, !placeholder.isEmpty {
                field.placeholderAttributedString = NSAttributedString(
                    string: placeholder,
                    attributes: [.font: font, .foregroundColor: placeholderColor, .paragraphStyle: para]
                )
            } else {
                field.placeholderAttributedString = nil
            }
            let editor = field.currentEditor() as? NSTextView
            editor?.insertionPointColor = textColor
            if let nextValue = node.textValue,
               shouldApplyProgrammaticValue(nextValue, current: field.stringValue, composing: editor?.hasMarkedText() == true) {
                applyingProgrammaticValue = true
                field.stringValue = nextValue
                if let editor {
                    let end = (nextValue as NSString).length
                    editor.selectedRange = NSRange(location: end, length: 0)
                }
                applyingProgrammaticValue = false
            }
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
            textView.placeholderText = node.placeholder
            textView.placeholderColor = placeholderColor
            textView.placeholderAlignment = align
            if let nextValue = node.textValue,
               shouldApplyProgrammaticValue(nextValue, current: textView.string, composing: textView.hasMarkedText()) {
                applyingProgrammaticValue = true
                textView.string = nextValue
                let end = (nextValue as NSString).length
                textView.selectedRange = NSRange(location: end, length: 0)
                applyingProgrammaticValue = false
            }
            textView.needsDisplay = true
        }
    }

    private func layoutInnerControl() {
        let inner = CGRect(
            x: insets.left,
            y: insets.top,
            width: max(1, bounds.width - insets.left - insets.right),
            height: max(1, bounds.height - insets.top - insets.bottom)
        )
        if let field {
            let font = field.font ?? resolvedFont()
            let lineHeight = ceil(font.ascender - font.descender + 4)
            let fieldHeight = min(inner.height, lineHeight)
            let fieldY = inner.minY + floor((inner.height - fieldHeight) / 2)
            field.frame = CGRect(x: inner.minX, y: fieldY, width: inner.width, height: fieldHeight)
        } else if let scrollView, let textView {
            scrollView.frame = inner
            textView.minSize = CGSize(width: inner.width, height: inner.height)
            textView.maxSize = CGSize(width: inner.width, height: CGFloat.greatestFiniteMagnitude)
            textView.textContainer?.containerSize = CGSize(width: inner.width, height: CGFloat.greatestFiniteMagnitude)
            if textView.frame.width != inner.width {
                textView.frame.size.width = inner.width
            }
        }
    }
}

private final class QuickTextField: NSTextField {
    var onPrepareFocus: (() -> Void)?
    var onEnsureFocused: (() -> Void)?
    var onDidFocus: (() -> Void)?
    var onDidBlur: (() -> Void)?

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func mouseDown(with event: NSEvent) {
        onPrepareFocus?()
        super.mouseDown(with: event)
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

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func mouseDown(with event: NSEvent) {
        onPrepareFocus?()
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
            let flags = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
            if flags.contains(.command) && !flags.contains(.control) && !flags.contains(.option), let onSubmit {
                onSubmit()
                return
            }
            if flags.contains(.shift) {
                insertNewline(nil)
                return
            }
        }
        super.keyDown(with: event)
    }

    override func doCommand(by selector: Selector) {
        if !hasMarkedText() && selector == #selector(NSResponder.cancelOperation(_:)) {
            onEscape?()
            return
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

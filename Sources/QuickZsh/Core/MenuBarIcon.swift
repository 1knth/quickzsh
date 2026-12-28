import AppKit

struct MenuBarTheme {
    var id: String
    var name: String
    var active: Bool
}

final class MenuBarIcon: NSObject, NSMenuDelegate {
    private static let logo = "M770 640V366L658 254H366L254 366V658L366 770H640M416 396L532 512L416 628M700 758H816"

    var themes: [MenuBarTheme] = []
    var windowManagers: [MenuBarTheme] = []
    private let statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    private let configFolder: () -> URL
    private let isEditing: () -> Bool
    private let runCommand: ([String]) -> Void
    private let updateState: () -> UpdateState
    private let appVersion: () -> String
    private let onCheckForUpdates: () -> Void

    init(
        configFolder: @escaping () -> URL,
        isEditing: @escaping () -> Bool,
        runCommand: @escaping ([String]) -> Void,
        updateState: @escaping () -> UpdateState,
        appVersion: @escaping () -> String,
        onCheckForUpdates: @escaping () -> Void
    ) {
        self.configFolder = configFolder
        self.isEditing = isEditing
        self.runCommand = runCommand
        self.updateState = updateState
        self.appVersion = appVersion
        self.onCheckForUpdates = onCheckForUpdates
        super.init()
        statusItem.button?.image = Self.image()
        let menu = NSMenu()
        menu.delegate = self
        statusItem.menu = menu
    }

    func setVisible(_ visible: Bool) {
        statusItem.isVisible = visible
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        if !themes.isEmpty {
            let themesMenu = NSMenu()
            for theme in themes {
                addCommand(["ctl", "themes", theme.id], title: theme.name, checked: theme.active, to: themesMenu)
            }
            menu.addItem(withTitle: "Themes", action: nil, keyEquivalent: "").submenu = themesMenu
        }
        if !windowManagers.isEmpty {
            let wmMenu = NSMenu()
            for wm in windowManagers {
                addCommand(["ctl", "wm", "use", wm.id], title: wm.name, checked: wm.active, to: wmMenu)
            }
            menu.addItem(withTitle: "Window Manager", action: nil, keyEquivalent: "").submenu = wmMenu
        }
        addItem("Open Config Folder", #selector(openConfigFolder), to: menu)
        addCommand(["edit"], title: "Edit Layout", checked: isEditing(), to: menu)
        menu.addItem(.separator())
        addCommand(["reload"], title: "Reload", to: menu)
        addItem("Show Log", #selector(showLog), to: menu)
        menu.addItem(.separator())
        addUpdateItem(to: menu)
        addNote("QuickZsh \(appVersion())", to: menu)
        menu.addItem(.separator())
        addItem("Quit QuickZsh", #selector(quit), to: menu)
    }

    private func addUpdateItem(to menu: NSMenu) {
        switch updateState() {
        case .checking:
            addNote("Checking for Updates...", to: menu)
        case .available(let release):
            addItem("Update to \(release.tagName)...", #selector(checkForUpdates), to: menu)
        case .downloading(let release):
            addNote("Downloading \(release.tagName)...", to: menu)
        case .installing(let release):
            addNote("Installing \(release.tagName)...", to: menu)
        case .idle, .upToDate, .failed:
            addItem("Check for Updates...", #selector(checkForUpdates), to: menu)
        }
    }

    private func addNote(_ title: String, to menu: NSMenu) {
        let item = menu.addItem(withTitle: title, action: nil, keyEquivalent: "")
        item.isEnabled = false
    }

    @discardableResult
    private func addItem(_ title: String, _ action: Selector, to menu: NSMenu) -> NSMenuItem {
        let item = menu.addItem(withTitle: title, action: action, keyEquivalent: "")
        item.target = self
        return item
    }

    private func addCommand(_ command: [String], title: String, checked: Bool = false, to menu: NSMenu) {
        let item = addItem(title, #selector(runItemCommand), to: menu)
        item.representedObject = command
        item.state = checked ? .on : .off
    }

    @objc private func runItemCommand(_ item: NSMenuItem) {
        runCommand(item.representedObject as! [String])
    }

    @objc private func openConfigFolder() {
        NSWorkspace.shared.open(configFolder())
    }

    @objc private func showLog() {
        NSWorkspace.shared.open(URL(fileURLWithPath: ServiceManager.logPath))
    }

    @objc private func checkForUpdates() {
        onCheckForUpdates()
    }

    @objc private func quit() {
        ServiceManager.quitFromDaemon()
    }

    private static func image() -> NSImage {
        let image = NSImage(size: NSSize(width: 18, height: 18), flipped: true) { bounds in
            let path = SVGPathParser.fitted(SVGPathParser.parse(logo), viewBox: [160, 160, 704, 704], in: bounds)
            let context = NSGraphicsContext.current!.cgContext
            context.addPath(path)
            context.setLineWidth(1.8)
            context.strokePath()
            return true
        }
        image.isTemplate = true
        image.accessibilityDescription = "QuickZsh"
        return image
    }
}

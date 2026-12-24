import AppKit

enum WallpaperCover {
    private static let dockRestartDuration = 2.0
    private static var windows: [NSWindow] = []
    private static var removal: DispatchWorkItem?

    static func showDuringDockRestart() {
        if windows.isEmpty {
            windows = NSScreen.screens.map(makeWindow)
            CATransaction.flush()
        }
        removal?.cancel()
        let work = DispatchWorkItem {
            for window in windows { window.close() }
            windows.removeAll()
        }
        removal = work
        DispatchQueue.main.asyncAfter(deadline: .now() + dockRestartDuration, execute: work)
    }

    private static func makeWindow(on screen: NSScreen) -> NSWindow {
        let window = NSWindow(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.isOpaque = false
        window.backgroundColor = .clear
        window.ignoresMouseEvents = true
        window.level = NSWindow.Level(Int(CGWindowLevelForKey(.desktopWindow)) + 1)
        window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
        window.orderFrontRegardless()

        let wallpaper = CGWindowListCreateImage(
            CGDisplayBounds(NotchMetrics.displayID(for: screen)),
            .optionOnScreenBelowWindow,
            CGWindowID(window.windowNumber),
            .bestResolution
        )
        let view = NSView(frame: CGRect(origin: .zero, size: screen.frame.size))
        view.wantsLayer = true
        view.layer?.contents = wallpaper
        window.contentView = view
        window.display()
        return window
    }
}

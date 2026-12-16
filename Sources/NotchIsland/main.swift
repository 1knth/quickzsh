import AppKit
import Darwin
import Foundation

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var controller: IslandController?
    private var termSource: DispatchSourceSignal?
    private var intSource: DispatchSourceSignal?

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        let ctrl = IslandController()
        self.controller = ctrl
        ctrl.start()

        signal(SIGTERM, SIG_IGN)
        signal(SIGINT, SIG_IGN)

        let term = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
        term.setEventHandler { NSApp.terminate(nil) }
        term.resume()
        self.termSource = term

        let intr = DispatchSource.makeSignalSource(signal: SIGINT, queue: .main)
        intr.setEventHandler { NSApp.terminate(nil) }
        intr.resume()
        self.intSource = intr
    }

    func applicationWillTerminate(_ notification: Notification) {
        controller?.shutdown()
    }
}

let args = Array(CommandLine.arguments.dropFirst())
if let first = args.first, first == "ctl" {
    let sub = Array(args.dropFirst())
    exit(ControlServer.send(sub.isEmpty ? ["status"] : sub))
}

for fd: Int32 in 3..<64 {
    close(fd)
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()

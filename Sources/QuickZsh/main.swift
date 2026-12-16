import AppKit
import Darwin
import Foundation

final class AppDelegate: NSObject, NSApplicationDelegate {
    private let entryPath: String
    private var host: ShellHost?
    private var termSource: DispatchSourceSignal?
    private var intSource: DispatchSourceSignal?

    init(entryPath: String) {
        self.entryPath = entryPath
        super.init()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        let shellHost = ShellHost(entryPath: entryPath)
        self.host = shellHost
        shellHost.start()

        signal(SIGTERM, SIG_IGN)
        signal(SIGINT, SIG_IGN)
        signal(SIGPIPE, SIG_IGN)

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
        host?.shutdown()
    }
}

func printUsage() {
    let text = """
    quickzsh — React-like native macOS desktop shell runtime

    Usage:
      quickzsh run [path/to/shell.tsx]   Start the shell daemon (watches & hot-reloads)
      quickzsh init [dir]                Scaffold a starter shell.tsx + tsconfig.json
      quickzsh status                    Show daemon and mounted surface status
      quickzsh list                      List active surfaces
      quickzsh reload                    Hot-reload the active shell config
      quickzsh ctl <surface> <cmd...>    Send a command to a mounted surface/component
      quickzsh stop                      Stop the running shell daemon
    """
    print(text)
}

func runInit(_ dirArg: String?) -> Int32 {
    let fm = FileManager.default
    let home = fm.homeDirectoryForCurrentUser.path
    let dir: String
    if let dirArg, !dirArg.isEmpty {
        dir = dirArg.hasPrefix("~/") ? home + String(dirArg.dropFirst()) : dirArg
    } else {
        dir = "\(home)/.config/quickzsh"
    }

    do {
        try fm.createDirectory(atPath: dir, withIntermediateDirectories: true)
    } catch {
        fputs("Failed to create \(dir): \(error.localizedDescription)\n", stderr)
        return 1
    }

    let runtimeDir = RuntimeBridge.resolveRuntimeDir()
    if !fm.fileExists(atPath: "\(runtimeDir)/runner.ts") {
        fputs("Warning: runtime not found at \(runtimeDir). Set QUICKZSH_RUNTIME or run from the quickzsh repository.\n", stderr)
    }
    let tsconfig = """
    {
      "compilerOptions": {
        "target": "ESNext",
        "module": "ESNext",
        "moduleResolution": "bundler",
        "jsx": "react-jsx",
        "jsxImportSource": "quickzsh",
        "strict": true,
        "noEmit": true,
        "paths": {
          "quickzsh": ["\(runtimeDir)/index.ts"],
          "quickzsh/jsx-runtime": ["\(runtimeDir)/jsx-runtime.ts"],
          "quickzsh/jsx-dev-runtime": ["\(runtimeDir)/jsx-runtime.ts"],
          "quickzsh/components": ["\(runtimeDir)/components/index.ts"]
        }
      }
    }
    """

    let starter = """
    import { Shell, render } from "quickzsh";
    import { NotchIsland, MusicTab, WeatherTab, TimerTab, OffTab } from "quickzsh/components";

    function MyShell() {
      return (
        <Shell>
          <NotchIsland
            id="island"
            defaultMode="music"
            weather={{ location: "San Francisco", latitude: 37.7749, longitude: -122.4194 }}
            timerPresets={[5, 15, 25]}
          >
            <MusicTab />
            <WeatherTab />
            <TimerTab />
            <OffTab />
          </NotchIsland>
        </Shell>
      );
    }

    render(<MyShell />);
    """

    let tsconfigPath = "\(dir)/tsconfig.json"
    let shellPath = "\(dir)/shell.tsx"
    do {
        if !fm.fileExists(atPath: tsconfigPath) {
            try tsconfig.write(toFile: tsconfigPath, atomically: true, encoding: .utf8)
            print("Created \(tsconfigPath)")
        } else {
            print("Kept existing \(tsconfigPath)")
        }
        if !fm.fileExists(atPath: shellPath) {
            try starter.write(toFile: shellPath, atomically: true, encoding: .utf8)
            print("Created \(shellPath)")
        } else {
            print("Kept existing \(shellPath)")
        }
        return 0
    } catch {
        fputs("Failed to write config: \(error.localizedDescription)\n", stderr)
        return 1
    }
}

func runDaemon(explicitEntry: String?) -> Never {
    signal(SIGPIPE, SIG_IGN)
    let entryPath = RuntimeBridge.resolveEntryPath(explicitEntry)
    for fd: Int32 in 3..<64 {
        close(fd)
    }
    let app = NSApplication.shared
    let delegate = AppDelegate(entryPath: entryPath)
    app.delegate = delegate
    app.run()
    exit(0)
}

let args = Array(CommandLine.arguments.dropFirst())
let cmd = args.first

switch cmd {
case "-h", "--help", "help":
    printUsage()
    exit(0)
case "init":
    exit(runInit(args.count > 1 ? args[1] : nil))
case "status", "list", "reload", "stop", "quit":
    exit(ControlServer.send([cmd!]))
case "ctl":
    let sub = Array(args.dropFirst())
    exit(ControlServer.send(["ctl"] + (sub.isEmpty ? ["status"] : sub)))
case "run", nil:
    runDaemon(explicitEntry: (cmd == "run" && args.count > 1) ? args[1] : nil)
default:
    if let first = cmd, FileManager.default.fileExists(atPath: first) {
        runDaemon(explicitEntry: first)
    }
    fputs("Unknown command '\(cmd ?? "")'\n\n", stderr)
    printUsage()
    exit(1)
}

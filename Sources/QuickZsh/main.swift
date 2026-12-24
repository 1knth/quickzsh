import AppKit
import Darwin
import Foundation

final class AppDelegate: NSObject, NSApplicationDelegate {
    private let explicitEntry: String?
    private let lockFD: Int32
    private var host: ShellHost?
    private var termSource: DispatchSourceSignal?
    private var intSource: DispatchSourceSignal?

    init(explicitEntry: String?, lockFD: Int32) {
        self.explicitEntry = explicitEntry
        self.lockFD = lockFD
        super.init()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        let shellHost = ShellHost(explicitEntry: explicitEntry)
        self.host = shellHost
        shellHost.start()

        signal(SIGTERM, SIG_IGN)
        signal(SIGINT, SIG_IGN)
        signal(SIGPIPE, SIG_IGN)
        signal(SIGHUP, SIG_IGN)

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
        if lockFD >= 0 {
            close(lockFD)
        }
    }
}

func printUsage() {
    let text = """
    quickzsh — React-like native macOS desktop shell runtime

    Usage:
      quickzsh start [path/to/shell.tsx]        Start the shell daemon in the background
      quickzsh stop                             Stop the running shell daemon
      quickzsh restart [path/to/shell.tsx]      Restart the shell daemon
      quickzsh run [path/to/shell.tsx]          Run the shell daemon in the foreground
      quickzsh reload                           Hot-reload the active shell config
      quickzsh init [dir]                       Scaffold a starter shell.tsx + tsconfig.json
      quickzsh config                           Print the config directory path
      quickzsh new <name> [--overlay|--ts]      Create a drop-in widget in widgets/<name>.tsx
      quickzsh widgets                          List drop-in widgets in the config directory
      quickzsh edit [on|off|reset [id]]         Toggle on-screen edit mode or reset positions
      quickzsh profile [id|list|toggle|...]     Switch shell profile or open the profile picker
      quickzsh status                           Show daemon and mounted surface status
      quickzsh list                             List active surfaces
      quickzsh ctl <surface> <cmd...>           Send a command to a mounted surface/component
      quickzsh logs [-f]                        Show daemon logs
      quickzsh service install [shell.tsx]      Install and start the macOS LaunchAgent
      quickzsh service uninstall                Stop and remove the macOS LaunchAgent
      quickzsh service status                   Show LaunchAgent and daemon status
    """
    print(text)
}

func resolveConfigDir() -> String {
    let home = FileManager.default.homeDirectoryForCurrentUser.path
    if let envPath = ProcessInfo.processInfo.environment["QUICKZSH_CONFIG"], !envPath.isEmpty {
        let expanded = envPath.hasPrefix("~/") ? home + String(envPath.dropFirst()) : envPath
        return URL(fileURLWithPath: expanded).deletingLastPathComponent().path
    }
    return "\(home)/.config/quickzsh"
}

func copyMissingFiles(from sourceDir: String, to destDir: String) throws -> Int {
    let fm = FileManager.default
    try fm.createDirectory(atPath: destDir, withIntermediateDirectories: true)
    var copied = 0
    for entry in try fm.contentsOfDirectory(atPath: sourceDir).sorted() {
        if entry.hasPrefix(".") { continue }
        let src = "\(sourceDir)/\(entry)"
        let dst = "\(destDir)/\(entry)"
        var isDir: ObjCBool = false
        guard fm.fileExists(atPath: src, isDirectory: &isDir) else { continue }
        if isDir.boolValue {
            copied += try copyMissingFiles(from: src, to: dst)
        } else if !fm.fileExists(atPath: dst) {
            try fm.copyItem(atPath: src, toPath: dst)
            copied += 1
        }
    }
    return copied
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
        try fm.createDirectory(atPath: "\(dir)/widgets", withIntermediateDirectories: true)
    } catch {
        fputs("Failed to create \(dir): \(error.localizedDescription)\n", stderr)
        return 1
    }

    let runtimeDir = RuntimeBridge.resolveRuntimeDir()
    if !fm.fileExists(atPath: "\(runtimeDir)/runner.ts") {
        fputs("Warning: runtime not found at \(runtimeDir). Set QUICKZSH_RUNTIME or run from an installed QuickZsh.app.\n", stderr)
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

    let examplesDir = URL(fileURLWithPath: runtimeDir)
        .deletingLastPathComponent()
        .appendingPathComponent("examples")
        .path
    let notchTemplate = "\(examplesDir)/components/NotchIsland.tsx"
    let profilesTemplate = "\(examplesDir)/profiles"
    let shellTemplate = "\(examplesDir)/shell.tsx"
    let hasNotchTemplate = fm.fileExists(atPath: notchTemplate)
    let scaffoldProfiles = hasNotchTemplate
        && fm.fileExists(atPath: profilesTemplate)
        && fm.fileExists(atPath: shellTemplate)
    let scaffoldNotch = hasNotchTemplate && (scaffoldProfiles || NotchMetrics.current().hasNotch)

    let fallbackStarter: String
    if scaffoldNotch {
        fallbackStarter = """
        import { Shell, Widgets, render } from "quickzsh";
        import { NotchIsland, MusicTab, WeatherTab, TimerTab, OffTab } from "./components/NotchIsland";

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
              <Widgets />
            </Shell>
          );
        }

        render(<MyShell />);
        """
    } else {
        fallbackStarter = """
        import { Shell, Widgets, render } from "quickzsh";

        function MyShell() {
          return (
            <Shell>
              <Widgets />
            </Shell>
          );
        }

        render(<MyShell />);
        """
    }

    let starterCSS = """
    :root {
      --accent: #34d399;
      --glass: hud;
      --radius: 16px;
      --border: #ffffff1c;
      --gap: 8px;
      --pill-px: 12px;
      --pill-py: 7px;
      --card-pad: 14px;
    }
    """

    let tsconfigPath = "\(dir)/tsconfig.json"
    let shellPath = "\(dir)/shell.tsx"
    let cssPath = "\(dir)/style.css"
    do {
        if !fm.fileExists(atPath: tsconfigPath) {
            try tsconfig.write(toFile: tsconfigPath, atomically: true, encoding: .utf8)
            print("Created \(tsconfigPath)")
        } else {
            print("Kept existing \(tsconfigPath)")
        }
        if scaffoldNotch {
            let componentsDir = "\(dir)/components"
            let userNotchPath = "\(componentsDir)/NotchIsland.tsx"
            try fm.createDirectory(atPath: componentsDir, withIntermediateDirectories: true)
            if !fm.fileExists(atPath: userNotchPath) {
                try fm.copyItem(atPath: notchTemplate, toPath: userNotchPath)
                print("Created \(userNotchPath)")
            } else {
                print("Kept existing \(userNotchPath)")
            }
        }
        if scaffoldProfiles {
            let profilesDest = "\(dir)/profiles"
            let copied = try copyMissingFiles(from: profilesTemplate, to: profilesDest)
            if copied > 0 {
                print("Created \(profilesDest) (\(copied) files)")
            } else {
                print("Kept existing \(profilesDest)")
            }
        }
        if !fm.fileExists(atPath: shellPath) {
            if scaffoldProfiles {
                try fm.copyItem(atPath: shellTemplate, toPath: shellPath)
            } else {
                try (fallbackStarter + "\n").write(toFile: shellPath, atomically: true, encoding: .utf8)
            }
            print("Created \(shellPath)")
        } else {
            print("Kept existing \(shellPath)")
        }
        if !fm.fileExists(atPath: cssPath) {
            try (starterCSS + "\n").write(toFile: cssPath, atomically: true, encoding: .utf8)
            print("Created \(cssPath)")
        } else {
            print("Kept existing \(cssPath)")
        }
        return 0
    } catch {
        fputs("Failed to write config: \(error.localizedDescription)\n", stderr)
        return 1
    }
}

func isEmptyFile(_ path: String) -> Bool {
    let contents = try? String(contentsOfFile: path, encoding: .utf8)
    return contents?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == true
}

func runNewWidget(_ subArgs: [String]) -> Int32 {
    let overlay = subArgs.contains("--overlay")
    let fluentTS = subArgs.contains("--ts") || subArgs.first(where: { !$0.hasPrefix("-") })?.hasSuffix(".ts") == true
    guard let rawName = subArgs.first(where: { !$0.hasPrefix("-") }), !rawName.isEmpty else {
        fputs("Usage: quickzsh new <name> [--overlay|--ts]\n", stderr)
        return 1
    }
    var cleanName = rawName
    if cleanName.hasSuffix(".tsx") {
        cleanName = String(cleanName.dropLast(4))
    } else if cleanName.hasSuffix(".ts") {
        cleanName = String(cleanName.dropLast(3))
    }
    let valid = !cleanName.isEmpty && cleanName.unicodeScalars.allSatisfy { CharacterSet.alphanumerics.contains($0) || $0 == "-" || $0 == "_" }
    guard valid else {
        fputs("Invalid widget name '\(rawName)' (use letters, numbers, '-' or '_')\n", stderr)
        return 1
    }

    let fm = FileManager.default
    let widgetsDir = "\(resolveConfigDir())/widgets"
    let ext = (fluentTS && !overlay) ? "ts" : "tsx"
    let filePath = "\(widgetsDir)/\(cleanName).\(ext)"
    if fm.fileExists(atPath: filePath) && !isEmptyFile(filePath) {
        fputs("Widget already exists: \(filePath)\n", stderr)
        return 1
    }

    do {
        try fm.createDirectory(atPath: widgetsDir, withIntermediateDirectories: true)
    } catch {
        fputs("Failed to create \(widgetsDir): \(error.localizedDescription)\n", stderr)
        return 1
    }

    let componentName = cleanName
        .split(whereSeparator: { $0 == "-" || $0 == "_" })
        .map { $0.prefix(1).uppercased() + $0.dropFirst() }
        .joined()

    let source: String
    if overlay {
        source = """
        import { Overlay, Ring } from "quickzsh";

        export default function \(componentName)() {
          return (
            <Overlay>
              <Ring x={80} y={80} size={48} value={0.75} label="75%" />
            </Overlay>
          );
        }
        """
    } else if fluentTS {
        source = """
        import { pill, icon, useClock } from "quickzsh";

        export default () =>
          pill(icon("sparkles").color("#34d399"), useClock().time).at("top-right");
        """
    } else {
        source = """
        import { Pill, Icon, useClock } from "quickzsh";

        export default function \(componentName)() {
          return (
            <Pill at="top-right">
              <Icon name="sparkles" size={12} color="#34d399" />
              {useClock().time}
            </Pill>
          );
        }
        """
    }

    do {
        try (source + "\n").write(toFile: filePath, atomically: true, encoding: .utf8)
        print("Created \(filePath)")
        if !overlay {
            print("It appears at the top right. Run 'quickzsh edit' to drag it somewhere else.")
        }
        return 0
    } catch {
        fputs("Failed to write \(filePath): \(error.localizedDescription)\n", stderr)
        return 1
    }
}

func runListWidgets() -> Int32 {
    let widgetsDir = "\(resolveConfigDir())/widgets"
    guard let entries = try? FileManager.default.contentsOfDirectory(atPath: widgetsDir) else {
        print("(no widgets in \(widgetsDir))")
        return 0
    }
    let files = entries.filter {
        ($0.hasSuffix(".tsx") || $0.hasSuffix(".ts"))
            && !$0.hasPrefix(".")
            && !$0.hasSuffix(".test.ts")
            && !$0.hasSuffix(".test.tsx")
    }.sorted()
    if files.isEmpty {
        print("(no widgets in \(widgetsDir))")
        return 0
    }
    for file in files {
        var status = "active"
        if file.hasPrefix("_") {
            status = "disabled"
        } else if isEmptyFile("\(widgetsDir)/\(file)") {
            status = "empty"
        }
        print("\(status)\t\(widgetsDir)/\(file)")
    }
    return 0
}

func runServiceCommand(_ subArgs: [String]) -> Int32 {
    guard let action = subArgs.first else {
        return ServiceManager.serviceStatus()
    }
    switch action {
    case "install":
        return ServiceManager.installService(explicitEntry: subArgs.count > 1 ? subArgs[1] : nil)
    case "uninstall":
        return ServiceManager.uninstallService()
    case "status":
        return ServiceManager.serviceStatus()
    default:
        fputs("Unknown service command '\(action)' (expected: install, uninstall, status)\n", stderr)
        return 1
    }
}

func runDaemon(explicitEntry: String?) -> Never {
    signal(SIGPIPE, SIG_IGN)
    signal(SIGHUP, SIG_IGN)
    for fd: Int32 in 3..<64 {
        close(fd)
    }
    guard let lockFD = ControlServer.acquireInstanceLock() else {
        fputs("quickzsh is already running. Use 'quickzsh restart' or 'quickzsh stop'.\n", stderr)
        exit(1)
    }
    let app = NSApplication.shared
    let delegate = AppDelegate(explicitEntry: explicitEntry, lockFD: lockFD)
    app.delegate = delegate
    app.run()
    exit(0)
}

let args = Array(CommandLine.arguments.dropFirst().filter { !$0.hasPrefix("-psn_") })
let cmd = args.first

switch cmd {
case "-h", "--help", "help":
    printUsage()
    exit(0)
case "init":
    exit(runInit(args.count > 1 ? args[1] : nil))
case "config":
    print(resolveConfigDir())
    exit(0)
case "new":
    exit(runNewWidget(Array(args.dropFirst())))
case "widgets":
    exit(runListWidgets())
case "start":
    exit(ServiceManager.startDaemon(explicitEntry: args.count > 1 ? args[1] : nil))
case "stop", "quit":
    exit(ServiceManager.stopDaemon())
case "restart":
    exit(ServiceManager.restartDaemon(explicitEntry: args.count > 1 ? args[1] : nil))
case "logs":
    exit(ServiceManager.showLogs(follow: args.contains("-f") || args.contains("--follow")))
case "service":
    exit(runServiceCommand(Array(args.dropFirst())))
case "status", "list", "reload":
    exit(ControlServer.send([cmd!]))
case "edit":
    exit(ControlServer.send(args))
case "profile", "profiles":
    let sub = Array(args.dropFirst())
    exit(ControlServer.send(["ctl", "profiles"] + (sub.isEmpty ? ["toggle"] : sub)))
case "ctl":
    let sub = Array(args.dropFirst())
    exit(ControlServer.send(["ctl"] + sub))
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

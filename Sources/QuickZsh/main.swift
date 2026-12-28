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
        BackgroundCursor.allow()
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
      quickzsh update [--check]                 Check for or install the latest release
      quickzsh update-themes                    Update unedited shipped themes and add new ones
      quickzsh skill                            Add the QuickZsh skill to Claude Code, Codex and other agents
      quickzsh config                           Print the config directory path
      quickzsh new <name> [--overlay|--ts]      Create a drop-in widget in widgets/<name>.tsx
      quickzsh widgets                          List drop-in widgets in the config directory
      quickzsh edit [on|off|reset [id]]         Toggle Edit Layout, or put moved widgets back
      quickzsh theme [id|list|toggle|...]       Switch theme or open the theme picker
      quickzsh status                           Show daemon and mounted surface status
      quickzsh doctor                           Check environment, config, daemon, and integrations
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
          "quickzsh/components": ["\(runtimeDir)/components/index.ts"],
          "quickzsh/parts": ["\(runtimeDir)/parts/index.ts"],
          "quickzsh/wm": ["\(runtimeDir)/wm/index.ts"]
        }
      }
    }
    """

    let examplesDir = URL(fileURLWithPath: runtimeDir)
        .deletingLastPathComponent()
        .appendingPathComponent("examples")
        .path
    let themesTemplate = "\(examplesDir)/themes"
    let shellTemplate = "\(examplesDir)/shell.tsx"
    let welcomeTemplate = "\(examplesDir)/widgets/welcome.tsx"
    let hasTemplates = [themesTemplate, shellTemplate, welcomeTemplate].allSatisfy(fm.fileExists(atPath:))
    let fallbackStarter = """
    import { Shell, Widgets, render } from "quickzsh";

    render(
      <Shell>
        <Widgets />
      </Shell>,
    );
    """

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
    let welcomePath = "\(dir)/widgets/welcome.tsx"
    do {
        if !fm.fileExists(atPath: tsconfigPath) {
            try tsconfig.write(toFile: tsconfigPath, atomically: true, encoding: .utf8)
            print("Created \(tsconfigPath)")
        } else {
            print("Kept existing \(tsconfigPath)")
        }
        let themesPath = "\(dir)/themes"
        if hasTemplates {
            if fm.fileExists(atPath: themesPath) {
                print("Kept existing \(themesPath)")
            } else {
                try fm.copyItem(atPath: themesTemplate, toPath: themesPath)
                if let manifestURL = ThemeUpdate.manifestURL(for: URL(fileURLWithPath: dir)) {
                    try? ThemeUpdate.recordInstalled(
                        shippedThemes: URL(fileURLWithPath: themesTemplate),
                        manifestURL: manifestURL
                    )
                }
                print("Created \(themesPath)")
            }
        }
        if !fm.fileExists(atPath: shellPath) {
            if hasTemplates {
                try fm.copyItem(atPath: shellTemplate, toPath: shellPath)
                if !fm.fileExists(atPath: welcomePath) {
                    try fm.copyItem(atPath: welcomeTemplate, toPath: welcomePath)
                    print("Created \(welcomePath)")
                }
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
        print("")
        print("Config ready in \(dir)")
        print("Next: quickzsh reload | quickzsh theme | quickzsh new hello | quickzsh edit")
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

func runUpdateThemes() -> Int32 {
    let configDir = URL(fileURLWithPath: resolveConfigDir())
    do {
        let report = try ThemeUpdate.run(
            shippedThemes: ThemeUpdate.shippedThemesURL,
            configDir: configDir,
            manifestURL: ThemeUpdate.manifestURL(for: configDir)
        )
        print(report.joined(separator: "\n"))
        return 0
    } catch {
        fputs("Failed to update themes: \(error.localizedDescription)\n", stderr)
        return 1
    }
}

func runSkill() -> Int32 {
    let fm = FileManager.default
    let skill = URL(fileURLWithPath: RuntimeBridge.resolveRuntimeDir())
        .deletingLastPathComponent()
        .appendingPathComponent("skills/quickzsh")
    guard fm.fileExists(atPath: skill.path) else {
        fputs("Skill not found at \(skill.path). Reinstall QuickZsh.\n", stderr)
        return 1
    }
    for folder in [".claude/skills", ".agents/skills"] {
        let skillsDir = fm.homeDirectoryForCurrentUser.appendingPathComponent(folder)
        let link = skillsDir.appendingPathComponent("quickzsh")
        do {
            try fm.createDirectory(at: skillsDir, withIntermediateDirectories: true)
            if (try? fm.destinationOfSymbolicLink(atPath: link.path)) != nil {
                try fm.removeItem(at: link)
            } else if fm.fileExists(atPath: link.path) {
                print("Kept existing \(link.path)")
                continue
            }
            try fm.createSymbolicLink(at: link, withDestinationURL: skill)
            print("Added \(link.path)")
        } catch {
            fputs("Failed to add \(link.path): \(error.localizedDescription)\n", stderr)
            return 1
        }
    }
    return 0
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
          pill(icon("sparkles").color("#34d399"), useClock(60_000).time).at("top-right");
        """
    } else {
        source = """
        import { Pill, Icon, useClock } from "quickzsh";

        export default function \(componentName)() {
          return (
            <Pill at="top-right">
              <Icon name="sparkles" size={12} color="#34d399" />
              {useClock(60_000).time}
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
        [".tsx", ".ts", ".jsx", ".js"].contains(where: $0.hasSuffix)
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

func readCodesignAuthority(at appPath: String) -> String? {
    let proc = Process()
    let errPipe = Pipe()
    proc.executableURL = URL(fileURLWithPath: "/usr/bin/codesign")
    proc.arguments = ["-dv", "--verbose=2", appPath]
    proc.standardOutput = FileHandle.nullDevice
    proc.standardError = errPipe
    do {
        try proc.run()
    } catch {
        return nil
    }
    let data = errPipe.fileHandleForReading.readDataToEndOfFile()
    proc.waitUntilExit()
    guard let text = String(data: data, encoding: .utf8) else { return nil }
    for line in text.split(separator: "\n") {
        if line.hasPrefix("Authority=") {
            return String(line.dropFirst("Authority=".count))
        }
    }
    return text.contains("Signature=adhoc") ? "ad-hoc" : nil
}

func readEnvKeys(at path: String) -> Set<String> {
    guard let raw = try? String(contentsOfFile: path, encoding: .utf8) else { return [] }
    var keys: Set<String> = []
    for line in raw.split(separator: "\n") {
        let trimmed = line.trimmingCharacters(in: .whitespaces)
        if trimmed.isEmpty || trimmed.hasPrefix("#") { continue }
        guard let eq = trimmed.firstIndex(of: "=") else { continue }
        let key = trimmed[..<eq].trimmingCharacters(in: .whitespaces)
        let value = trimmed[trimmed.index(after: eq)...].trimmingCharacters(in: CharacterSet(charactersIn: " \"'"))
        if !key.isEmpty && !value.isEmpty {
            keys.insert(key)
        }
    }
    return keys
}

func runDoctor() -> Int32 {
    let fm = FileManager.default
    let home = fm.homeDirectoryForCurrentUser.path
    var failures = 0

    let os = ProcessInfo.processInfo.operatingSystemVersion
    let osText = "\(os.majorVersion).\(os.minorVersion).\(os.patchVersion)"
    if os.majorVersion >= 14 {
        print("[ok]   macOS \(osText)")
    } else {
        print("[fail] macOS \(osText) (requires macOS 14+)")
        failures += 1
    }

    let bunPath = RuntimeBridge.resolveBunPath()
    if fm.isExecutableFile(atPath: bunPath) {
        print("[ok]   bun: \(bunPath)")
    } else {
        print("[fail] bun not found — install with: curl -fsSL https://bun.sh/install | bash")
        failures += 1
    }

    let runtimeDir = RuntimeBridge.resolveRuntimeDir()
    if fm.fileExists(atPath: "\(runtimeDir)/runner.ts") {
        print("[ok]   runtime: \(runtimeDir)")
    } else {
        print("[fail] runtime missing at \(runtimeDir) — reinstall with ./scripts/install.sh")
        failures += 1
    }

    let binDir = "\(home)/.local/bin"
    let binLink = "\(binDir)/quickzsh"
    let pathEntries = (ProcessInfo.processInfo.environment["PATH"] ?? "").split(separator: ":").map(String.init)
    if fm.isExecutableFile(atPath: binLink) {
        if pathEntries.contains(binDir) {
            print("[ok]   cli: \(binLink) (on PATH)")
        } else {
            print("[warn] cli linked at \(binLink), but ~/.local/bin is not in PATH")
        }
    } else {
        print("[warn] cli symlink not found at \(binLink) — run ./scripts/install.sh")
    }

    let configDir = resolveConfigDir()
    let shellPath = "\(configDir)/shell.tsx"
    if fm.fileExists(atPath: shellPath) {
        print("[ok]   config: \(shellPath)")
    } else {
        print("[warn] no config at \(shellPath) — run: quickzsh init")
    }

    if let status = ControlServer.request(["status"]),
       let firstLine = status.split(separator: "\n").first {
        print("[ok]   daemon: \(firstLine)")
    } else {
        print("[warn] daemon is not running — run: quickzsh start (or inspect: quickzsh logs)")
    }

    let appPath = "/Applications/QuickZsh.app"
    if fm.fileExists(atPath: appPath) {
        if let authority = readCodesignAuthority(at: appPath) {
            if authority == "ad-hoc" {
                print("[info] signing: ad-hoc (macOS may re-prompt permissions after rebuilds)")
            } else {
                print("[ok]   signing: \(authority)")
            }
        } else {
            print("[warn] signing: could not verify \(appPath)")
        }
    } else {
        print("[info] app: running from source (\(appPath) not installed)")
    }

    let wmCandidates: [(name: String, paths: [String])] = [
        ("ring-wm", ["/Applications/ring.app/Contents/MacOS/ring"]),
        ("AeroSpace", pathEntries.map { "\($0)/aerospace" } + [
            "/opt/homebrew/bin/aerospace",
            "/usr/local/bin/aerospace",
        ]),
        ("yabai", pathEntries.map { "\($0)/yabai" } + [
            "/opt/homebrew/bin/yabai",
            "/usr/local/bin/yabai",
        ]),
    ]
    let detectedWMs = wmCandidates
        .filter { candidate in candidate.paths.contains { fm.fileExists(atPath: $0) } }
        .map(\.name)
    if !detectedWMs.isEmpty {
        print("[ok]   window manager: \(detectedWMs.joined(separator: ", ")) detected")
    } else {
        print("[info] window manager: standalone mode (no supported WM installed)")
    }

    let spotifyEnvCandidates = ["\(configDir)/.env", "\(home)/.config/.env"]
    let spotifyKeys: Set<String> = ["CLIENT_ID", "CLIENT_SECRET", "REFRESH_TOKEN"]
    if let matchedEnv = spotifyEnvCandidates.first(where: { spotifyKeys.isSubset(of: readEnvKeys(at: $0)) }) {
        print("[ok]   spotify: credentials configured in \(matchedEnv)")
    } else {
        print("[info] spotify: optional (not configured; see docs/NOTCH_ISLAND.md)")
    }

    let appContents = URL(fileURLWithPath: runtimeDir).deletingLastPathComponent().deletingLastPathComponent().path
    let mediaSetting = (try? String(
        contentsOfFile: "\(home)/Library/Application Support/quickzsh/media-controls",
        encoding: .utf8
    ))?.trimmingCharacters(in: .whitespacesAndNewlines)
    if !fm.fileExists(atPath: "\(appContents)/Frameworks/MediaRemoteAdapter.framework") {
        print("[info] media: optional (not included when running from source; build the app with ./scripts/install.sh)")
    } else if mediaSetting == "on" {
        print("[ok]   media: on (the notch can show YouTube, Apple Music and other apps)")
    } else {
        print("[info] media: optional, off (adds YouTube, Apple Music and other apps to the notch; see docs/NOTCH_ISLAND.md)")
    }

    return failures == 0 ? 0 : 1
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
case "update":
    exit(Updater.runCLI(arguments: Array(args.dropFirst())))
case "update-themes":
    exit(runUpdateThemes())
case "skill":
    exit(runSkill())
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
case "doctor":
    exit(runDoctor())
case "edit":
    exit(ControlServer.send(args))
case "theme", "themes", "profile", "profiles":
    let sub = Array(args.dropFirst())
    exit(ControlServer.send(["ctl", "themes"] + (sub.isEmpty ? ["toggle"] : sub)))
case "ctl":
    let sub = Array(args.dropFirst())
    exit(ControlServer.send(["ctl"] + sub))
case nil where getppid() == 1:
    exit(FirstOpen.run())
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

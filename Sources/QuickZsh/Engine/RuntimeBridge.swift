import Foundation

final class RuntimeBridge {
    let entryPath: String
    let runtimeDir: String
    let bunPath: String

    var onCommit: (([SurfaceDescriptor]) -> Void)?
    var onCtlReply: ((String, String) -> Void)?
    var onLog: ((String, String) -> Void)?

    private var process: Process?
    private var stdinPipe: Pipe?
    private var stdoutPipe: Pipe?
    private var buffer = Data()
    private var stopping = false

    init(entryPath: String) {
        self.entryPath = entryPath
        self.runtimeDir = Self.resolveRuntimeDir()
        self.bunPath = Self.resolveBunPath()
    }

    deinit {
        stop()
    }

    func start() {
        stopping = false
        launchWorker()
    }

    func reload() {
        if let proc = process, proc.isRunning {
            send(HostMessage(type: "reload"))
        } else {
            launchWorker()
        }
    }

    func stop() {
        stopping = true
        if let proc = process, proc.isRunning {
            send(HostMessage(type: "shutdown"))
            try? stdinPipe?.fileHandleForWriting.close()
            let deadline = Date().addingTimeInterval(0.3)
            while proc.isRunning && Date() < deadline {
                usleep(10_000)
            }
            if proc.isRunning {
                proc.terminate()
            }
        }
        stdoutPipe?.fileHandleForReading.readabilityHandler = nil
        process = nil
        stdinPipe = nil
        stdoutPipe = nil
    }

    func send(_ message: HostMessage) {
        guard let proc = process, proc.isRunning,
              let pipe = stdinPipe,
              let data = try? JSONEncoder().encode(message) else { return }
        var line = data
        line.append(0x0A)
        try? pipe.fileHandleForWriting.write(contentsOf: line)
    }

    private func launchWorker() {
        if let proc = process, proc.isRunning {
            send(HostMessage(type: "shutdown"))
            try? stdinPipe?.fileHandleForWriting.close()
            proc.terminate()
        }
        stdoutPipe?.fileHandleForReading.readabilityHandler = nil
        process = nil
        stdinPipe = nil
        stdoutPipe = nil
        buffer.removeAll()

        let runner = URL(fileURLWithPath: runtimeDir).appendingPathComponent("runner.ts").path
        guard FileManager.default.fileExists(atPath: runner) else {
            onLog?("error", "Runtime runner not found at \(runner)")
            return
        }
        guard FileManager.default.isExecutableFile(atPath: bunPath) else {
            onLog?("error", "Bun runtime not found at \(bunPath)")
            return
        }

        let proc = Process()
        proc.executableURL = URL(fileURLWithPath: bunPath)
        proc.arguments = ["run", runner, entryPath]
        proc.environment = ProcessInfo.processInfo.environment

        let inPipe = Pipe()
        let outPipe = Pipe()
        proc.standardInput = inPipe
        proc.standardOutput = outPipe
        proc.standardError = FileHandle.standardError

        outPipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let chunk = handle.availableData
            if chunk.isEmpty {
                handle.readabilityHandler = nil
                return
            }
            DispatchQueue.main.async {
                self?.consume(chunk)
            }
        }

        proc.terminationHandler = { [weak self] terminated in
            DispatchQueue.main.async {
                guard let self, self.process === terminated else { return }
                self.process = nil
                self.stdinPipe = nil
                self.stdoutPipe = nil
                guard !self.stopping else { return }
                self.onLog?("warn", "TSX runtime exited with status \(terminated.terminationStatus)")
            }
        }

        do {
            try proc.run()
            self.process = proc
            self.stdinPipe = inPipe
            self.stdoutPipe = outPipe
        } catch {
            onLog?("error", "Failed to launch bun runtime: \(error.localizedDescription)")
        }
    }

    private func consume(_ chunk: Data) {
        buffer.append(chunk)
        while let newline = buffer.firstIndex(of: 0x0A) {
            let lineData = buffer.subdata(in: 0..<newline)
            buffer.removeSubrange(0...newline)
            guard !lineData.isEmpty else { continue }
            let msg: RuntimeMessage
            do {
                msg = try JSONDecoder().decode(RuntimeMessage.self, from: lineData)
            } catch {
                onLog?("error", "Failed to decode runtime message: \(error)")
                continue
            }
            switch msg.type {
            case "commit":
                onCommit?(msg.surfaces ?? [])
            case "ctlReply":
                if let reqID = msg.requestId {
                    onCtlReply?(reqID, msg.output ?? "ok")
                }
            case "log":
                onLog?(msg.level ?? "info", msg.message ?? "")
            default:
                break
            }
        }
    }

    static func resolveBunPath() -> String {
        let fm = FileManager.default
        let env = ProcessInfo.processInfo.environment
        if let explicit = env["QUICKZSH_BUN"], fm.isExecutableFile(atPath: explicit) {
            return explicit
        }
        if let pathEnv = env["PATH"] {
            for dir in pathEnv.split(separator: ":") {
                let candidate = "\(dir)/bun"
                if fm.isExecutableFile(atPath: candidate) { return candidate }
            }
        }
        let home = fm.homeDirectoryForCurrentUser.path
        let candidates = [
            "\(home)/.bun/bin/bun",
            "/opt/homebrew/bin/bun",
            "/usr/local/bin/bun"
        ]
        for candidate in candidates where fm.isExecutableFile(atPath: candidate) {
            return candidate
        }
        return "\(home)/.bun/bin/bun"
    }

    static func resolveRuntimeDir() -> String {
        let fm = FileManager.default
        let env = ProcessInfo.processInfo.environment
        if let explicit = env["QUICKZSH_RUNTIME"],
           fm.fileExists(atPath: "\(explicit)/runner.ts") {
            return explicit
        }

        let exeURL = URL(fileURLWithPath: CommandLine.arguments[0]).resolvingSymlinksInPath()
        let exeDir = exeURL.deletingLastPathComponent()
        let home = fm.homeDirectoryForCurrentUser.path

        let candidates: [URL] = [
            exeDir.appendingPathComponent("runtime"),
            exeDir.appendingPathComponent("../share/quickzsh/runtime").standardized,
            exeDir.appendingPathComponent("../../runtime").standardized,
            exeDir.appendingPathComponent("../../../runtime").standardized,
            URL(fileURLWithPath: fm.currentDirectoryPath).appendingPathComponent("runtime"),
            URL(fileURLWithPath: "\(home)/.local/share/quickzsh/runtime"),
            URL(fileURLWithPath: "\(home)/.config/quickzsh/.runtime")
        ]

        for dir in candidates {
            if fm.fileExists(atPath: dir.appendingPathComponent("runner.ts").path) {
                return dir.path
            }
        }
        return URL(fileURLWithPath: fm.currentDirectoryPath).appendingPathComponent("runtime").path
    }

    static func resolveEntryPath(_ explicit: String?) -> String {
        let fm = FileManager.default
        let home = fm.homeDirectoryForCurrentUser.path
        if let explicit, !explicit.isEmpty {
            if explicit.hasPrefix("~/") {
                return home + String(explicit.dropFirst())
            }
            if explicit.hasPrefix("/") {
                return explicit
            }
            return URL(fileURLWithPath: fm.currentDirectoryPath).appendingPathComponent(explicit).standardized.path
        }
        if let envPath = ProcessInfo.processInfo.environment["QUICKZSH_CONFIG"],
           fm.fileExists(atPath: envPath) {
            return envPath
        }
        let userConfig = "\(home)/.config/quickzsh/shell.tsx"
        if fm.fileExists(atPath: userConfig) {
            return userConfig
        }
        let runtimeParent = URL(fileURLWithPath: resolveRuntimeDir()).deletingLastPathComponent()
        let defaultExample = runtimeParent.appendingPathComponent("examples/shell.tsx").path
        if fm.fileExists(atPath: defaultExample) {
            return defaultExample
        }
        return userConfig
    }
}

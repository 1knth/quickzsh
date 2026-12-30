import AppKit
import CryptoKit
import Darwin
import Foundation

struct ReleaseVersion: Equatable, Comparable, CustomStringConvertible {
    let components: [Int]
    let prerelease: String?

    init?(_ raw: String) {
        var trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.hasPrefix("v") || trimmed.hasPrefix("V") {
            trimmed.removeFirst()
        }
        guard !trimmed.isEmpty else { return nil }
        let parts = trimmed.split(separator: "-", maxSplits: 1, omittingEmptySubsequences: false)
        let numericParts = parts[0].split(separator: ".", omittingEmptySubsequences: false)
        guard !numericParts.isEmpty else { return nil }
        var parsed: [Int] = []
        parsed.reserveCapacity(numericParts.count)
        for part in numericParts {
            guard !part.isEmpty, part.allSatisfy(\.isASCII), let value = Int(part), value >= 0 else { return nil }
            parsed.append(value)
        }
        components = parsed
        if parts.count == 2 {
            let suffix = String(parts[1])
            guard !suffix.isEmpty else { return nil }
            prerelease = suffix
        } else {
            prerelease = nil
        }
    }

    var description: String {
        let base = components.map(String.init).joined(separator: ".")
        return prerelease.map { "\(base)-\($0)" } ?? base
    }

    static func == (lhs: ReleaseVersion, rhs: ReleaseVersion) -> Bool {
        let count = max(lhs.components.count, rhs.components.count)
        for index in 0..<count {
            let left = index < lhs.components.count ? lhs.components[index] : 0
            let right = index < rhs.components.count ? rhs.components[index] : 0
            if left != right { return false }
        }
        return lhs.prerelease?.lowercased() == rhs.prerelease?.lowercased()
    }

    static func < (lhs: ReleaseVersion, rhs: ReleaseVersion) -> Bool {
        let count = max(lhs.components.count, rhs.components.count)
        for index in 0..<count {
            let left = index < lhs.components.count ? lhs.components[index] : 0
            let right = index < rhs.components.count ? rhs.components[index] : 0
            if left != right { return left < right }
        }
        switch (lhs.prerelease, rhs.prerelease) {
        case (nil, nil): return false
        case (_?, nil): return true
        case (nil, _?): return false
        case (let left?, let right?): return left.compare(right, options: [.caseInsensitive, .numeric]) == .orderedAscending
        }
    }
}

struct RemoteRelease: Equatable {
    var tagName: String
    var version: ReleaseVersion
    var releaseURL: URL
    var assetName: String
    var downloadURL: URL
    var sha256: String
}

enum UpdateState: Equatable {
    case idle
    case checking
    case upToDate
    case available(RemoteRelease)
    case downloading(RemoteRelease)
    case installing(RemoteRelease)
    case failed

    var isBusy: Bool {
        switch self {
        case .checking, .downloading, .installing: return true
        case .idle, .upToDate, .available, .failed: return false
        }
    }
}

enum UpdateError: LocalizedError, Equatable {
    case invalidResponse(String)
    case noSupportedAsset
    case untrustedURL(String)
    case downloadFailed(String)
    case checksumMismatch
    case extractionFailed(String)
    case invalidBundle(String)
    case notInstalledAsApp(String)
    case notWritable(String)
    case swapFailed(String)

    var errorDescription: String? {
        switch self {
        case .invalidResponse(let detail): return detail
        case .noSupportedAsset: return "Release does not include a QuickZsh .dmg download"
        case .untrustedURL(let url): return "Refused download from untrusted URL: \(url)"
        case .downloadFailed(let detail): return "Download failed: \(detail)"
        case .checksumMismatch:
            return "The update failed verification. Your current version is unchanged."
        case .extractionFailed(let detail): return detail
        case .invalidBundle(let detail): return detail
        case .notInstalledAsApp(let detail): return detail
        case .notWritable(let path): return "Cannot update \(path): folder is not writable"
        case .swapFailed(let detail): return "Could not install update: \(detail)"
        }
    }
}

final class TrustedRedirectDelegate: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        guard let url = request.url, Updater.isTrustedGitHubURL(url) else {
            completionHandler(nil)
            return
        }
        completionHandler(request)
    }
}

final class Updater {
    static let latestReleaseURL = URL(string: "https://api.github.com/repos/1knth/quickzsh/releases/latest")!
    static let bundleIdentifier = "com.quickzsh.app"
    static let checkInterval: TimeInterval = 24 * 60 * 60
    static let lastCheckKey = "last-update-check"

    private static let redirectDelegate = TrustedRedirectDelegate()
    static let defaultSession: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForResource = 600
        return URLSession(configuration: config, delegate: redirectDelegate, delegateQueue: nil)
    }()

    static func enclosingAppBundle(forExecutable executableURL: URL) -> URL? {
        let resolved = executableURL.resolvingSymlinksInPath()
        let macOSDir = resolved.deletingLastPathComponent()
        let contentsDir = macOSDir.deletingLastPathComponent()
        let appURL = contentsDir.deletingLastPathComponent()
        guard macOSDir.lastPathComponent == "MacOS",
              contentsDir.lastPathComponent == "Contents",
              appURL.pathExtension == "app" else {
            return nil
        }
        return appURL
    }

    static func currentAppBundle(
        executableURL: URL? = Bundle.main.executableURL,
        bundleURL: URL = Bundle.main.bundleURL
    ) -> URL? {
        if let executableURL, let enclosing = enclosingAppBundle(forExecutable: executableURL) {
            return enclosing
        }
        let resolved = bundleURL.resolvingSymlinksInPath()
        return resolved.pathExtension == "app" ? resolved : nil
    }

    static func bundleVersion(at appURL: URL) -> String? {
        let infoURL = appURL.appendingPathComponent("Contents/Info.plist")
        guard let info = NSDictionary(contentsOf: infoURL),
              let short = info["CFBundleShortVersionString"] as? String,
              !short.isEmpty,
              short != "VERSION" else { return nil }
        return short
    }

    static func bundleIdentifier(at appURL: URL) -> String? {
        let infoURL = appURL.appendingPathComponent("Contents/Info.plist")
        guard let info = NSDictionary(contentsOf: infoURL) else { return nil }
        return info["CFBundleIdentifier"] as? String
    }

    static var currentVersion: String {
        currentAppBundle().flatMap(bundleVersion(at:)) ?? "dev"
    }

    private(set) var state: UpdateState = .idle
    private var isPresentingAlert = false

    private let versionProvider: () -> String
    private let preferBundledBun: () -> Bool
    private let explicitEntry: String?
    private let defaults: UserDefaults
    private let session: URLSession

    init(
        currentVersion: @escaping () -> String = { Updater.currentVersion },
        preferBundledBun: @escaping () -> Bool = { Updater.hasBundledBun() },
        explicitEntry: String? = nil,
        defaults: UserDefaults = .standard,
        session: URLSession = Updater.defaultSession
    ) {
        self.versionProvider = currentVersion
        self.preferBundledBun = preferBundledBun
        self.explicitEntry = explicitEntry
        self.defaults = defaults
        self.session = session
    }

    func checkInBackgroundIfDue() {
        guard !state.isBusy, !isPresentingAlert else { return }
        guard ReleaseVersion(versionProvider()) != nil else { return }
        let last = defaults.double(forKey: Self.lastCheckKey)
        if last > 0, Date().timeIntervalSince1970 - last < Self.checkInterval { return }
        check(manual: false, prepareQuit: nil)
    }

    func handleMenuAction(prepareQuit: @escaping () -> Void) {
        guard !state.isBusy, !isPresentingAlert else { return }
        if case .available(let release) = state {
            presentAvailableAlert(release, current: versionProvider(), prepareQuit: prepareQuit)
            return
        }
        check(manual: true, prepareQuit: prepareQuit)
    }

    private func check(
        manual: Bool,
        prepareQuit: (() -> Void)?
    ) {
        let previous = state
        state = .checking
        let current = versionProvider()
        Self.fetchLatestRelease(
            userAgent: "quickzsh/\(current)",
            preferBundledBun: preferBundledBun(),
            session: session
        ) { [weak self] result in
            DispatchQueue.main.async {
                guard let self else { return }
                switch result {
                case .success(let release):
                    self.defaults.set(Date().timeIntervalSince1970, forKey: Self.lastCheckKey)
                    if Self.isUpdateAvailable(current: current, latest: release.version) {
                        self.state = .available(release)
                        if manual, let prepareQuit {
                            self.presentAvailableAlert(release, current: current, prepareQuit: prepareQuit)
                        }
                    } else {
                        self.state = .upToDate
                        if manual {
                            self.presentUpToDateAlert(current: current, latest: release)
                        }
                    }
                case .failure(let error):
                    let message = error.localizedDescription
                    Log.write("warn", "update check failed: \(message)")
                    self.state = manual ? .failed : previous
                    if manual {
                        self.presentErrorAlert(title: "Could not check for updates", message: message, releaseURL: nil)
                    }
                }
            }
        }
    }

    private func install(_ release: RemoteRelease, prepareQuit: @escaping () -> Void) {
        guard !state.isBusy else { return }
        let targetApp: URL
        switch Self.installTarget() {
        case .success(let url):
            targetApp = url
        case .failure(let error):
            state = .available(release)
            presentErrorAlert(
                title: "Cannot update automatically",
                message: error.localizedDescription,
                releaseURL: release.releaseURL,
                primaryOpenRelease: true
            )
            return
        }

        state = .downloading(release)
        let current = versionProvider()
        let entry = explicitEntry
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self else { return }
            do {
                let staged = try Self.downloadAndStage(release, userAgent: "quickzsh/\(current)", session: self.session) {
                    DispatchQueue.main.async { self.state = .installing(release) }
                }
                DispatchQueue.main.async {
                    do {
                        let useLaunchAgent = try Self.spawnSwapAndRelaunch(
                            targetApp: targetApp,
                            stagedApp: staged.appURL,
                            tempDir: staged.tempDir,
                            explicitEntry: entry
                        )
                        prepareQuit()
                        if useLaunchAgent {
                            Self.scheduleLaunchAgentExit()
                        } else {
                            exit(0)
                        }
                    } catch {
                        Self.unregisterFromLaunchServices(staged.appURL)
                        try? FileManager.default.removeItem(at: staged.tempDir)
                        self.state = .available(release)
                        self.presentErrorAlert(title: "Update failed", message: error.localizedDescription, releaseURL: release.releaseURL)
                    }
                }
            } catch {
                let message = error.localizedDescription
                Log.write("error", "update to \(release.tagName) failed: \(message)")
                DispatchQueue.main.async {
                    self.state = .available(release)
                    self.presentErrorAlert(title: "Update failed", message: message, releaseURL: release.releaseURL)
                }
            }
        }
    }

    private static func scheduleLaunchAgentExit(startedAt: Date = Date()) {
        DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + 0.5) {
            let elapsed = Date().timeIntervalSince(startedAt)
            if elapsed >= 2.0, !ServiceManager.isServiceLoaded() {
                exit(0)
            }
            if elapsed >= 9.0 {
                exit(0)
            }
            scheduleLaunchAgentExit(startedAt: startedAt)
        }
    }

    static func presentOnRunLoop(_ body: @escaping () -> Void) {
        RunLoop.main.perform(inModes: [.default], block: body)
    }

    private func presentAvailableAlert(
        _ release: RemoteRelease,
        current: String,
        prepareQuit: @escaping () -> Void
    ) {
        guard !isPresentingAlert, !state.isBusy else { return }
        isPresentingAlert = true
        Self.presentOnRunLoop { [weak self] in
            guard let self else { return }
            guard !self.state.isBusy else {
                self.isPresentingAlert = false
                return
            }
            let alert = NSAlert()
            alert.messageText = "QuickZsh \(release.tagName) is available"
            alert.informativeText = "You are running QuickZsh \(current). QuickZsh will install \(release.tagName) and relaunch."
            alert.addButton(withTitle: "Download & Update")
            alert.addButton(withTitle: "Release Notes")
            let later = alert.addButton(withTitle: "Later")
            later.keyEquivalent = "\u{1b}"
            NSApp.activate(ignoringOtherApps: true)
            let response = alert.runModal()
            self.isPresentingAlert = false
            switch response {
            case .alertFirstButtonReturn:
                self.install(release, prepareQuit: prepareQuit)
            case .alertSecondButtonReturn:
                NSWorkspace.shared.open(release.releaseURL)
            default:
                break
            }
        }
    }

    private func presentUpToDateAlert(current: String, latest: RemoteRelease) {
        guard !isPresentingAlert else { return }
        isPresentingAlert = true
        Self.presentOnRunLoop { [weak self] in
            defer { self?.isPresentingAlert = false }
            let alert = NSAlert()
            if ReleaseVersion(current) == nil {
                alert.messageText = "Latest release is \(latest.tagName)"
                alert.informativeText = "This build reports version \(current), so automatic version comparison is skipped."
                alert.addButton(withTitle: "OK")
                alert.addButton(withTitle: "Open Release Page")
                NSApp.activate(ignoringOtherApps: true)
                if alert.runModal() == .alertSecondButtonReturn {
                    NSWorkspace.shared.open(latest.releaseURL)
                }
                return
            }
            alert.messageText = "QuickZsh is up to date"
            alert.informativeText = "QuickZsh \(current) is the latest release (\(latest.tagName))."
            alert.addButton(withTitle: "OK")
            NSApp.activate(ignoringOtherApps: true)
            alert.runModal()
        }
    }

    private func presentErrorAlert(
        title: String,
        message: String,
        releaseURL: URL?,
        primaryOpenRelease: Bool = false
    ) {
        guard !isPresentingAlert else { return }
        isPresentingAlert = true
        Self.presentOnRunLoop { [weak self] in
            defer { self?.isPresentingAlert = false }
            let alert = NSAlert()
            alert.alertStyle = .warning
            alert.messageText = title
            alert.informativeText = message
            if primaryOpenRelease, let releaseURL {
                alert.addButton(withTitle: "Open Release Page")
                alert.addButton(withTitle: "Cancel")
                NSApp.activate(ignoringOtherApps: true)
                if alert.runModal() == .alertFirstButtonReturn {
                    NSWorkspace.shared.open(releaseURL)
                }
                return
            }
            alert.addButton(withTitle: "OK")
            if releaseURL != nil { alert.addButton(withTitle: "Open Release Page") }
            NSApp.activate(ignoringOtherApps: true)
            if alert.runModal() == .alertSecondButtonReturn, let releaseURL {
                NSWorkspace.shared.open(releaseURL)
            }
        }
    }

    static func runCLI(arguments: [String], write: (String) -> Void = { print($0) }) -> Int32 {
        if arguments == ["-h"] || arguments == ["--help"] {
            write("Usage: quickzsh update [--check]")
            return 0
        }
        guard arguments.isEmpty || arguments == ["--check"] else {
            FileHandle.standardError.write(Data("quickzsh update: unknown option \(arguments.joined(separator: " "))\nUsage: quickzsh update [--check]\n".utf8))
            return 1
        }
        let checkOnly = arguments == ["--check"]
        let current = currentVersion
        if checkOnly {
            let release: RemoteRelease
            do {
                release = try fetchLatestReleaseSync(
                    userAgent: "quickzsh/\(current)",
                    preferBundledBun: cliPrefersBundledBun()
                )
            } catch {
                FileHandle.standardError.write(Data("quickzsh update: \(error.localizedDescription)\n".utf8))
                return 1
            }
            if isUpdateAvailable(current: current, latest: release.version) {
                write("Update available: \(release.tagName) (installed: \(current))")
                write("Release: \(release.releaseURL.absoluteString)")
            } else if ReleaseVersion(current) == nil {
                write("Latest release: \(release.tagName) (running \(current))")
                write("Release: \(release.releaseURL.absoluteString)")
            } else {
                write("QuickZsh \(current) is up to date (\(release.tagName))")
            }
            return 0
        }

        let targetApp: URL
        switch cliInstallTarget() {
        case .success(let url):
            targetApp = url
        case .failure(let error):
            FileHandle.standardError.write(Data("quickzsh update: \(error.localizedDescription)\n".utf8))
            return 1
        }
        let installedVersion = bundleVersion(at: targetApp) ?? current
        let release: RemoteRelease
        do {
            release = try fetchLatestReleaseSync(
                userAgent: "quickzsh/\(installedVersion)",
                preferBundledBun: hasBundledBun(in: targetApp)
            )
        } catch {
            FileHandle.standardError.write(Data("quickzsh update: \(error.localizedDescription)\n".utf8))
            return 1
        }
        guard isUpdateAvailable(current: installedVersion, latest: release.version) else {
            if ReleaseVersion(installedVersion) == nil {
                FileHandle.standardError.write(Data("quickzsh update: cannot compare installed version \"\(installedVersion)\" against \(release.tagName)\n".utf8))
                return 1
            }
            write("QuickZsh \(installedVersion) is up to date (\(release.tagName))")
            return 0
        }

        write("Downloading QuickZsh \(release.tagName) (\(release.assetName))...")
        let staged: (appURL: URL, tempDir: URL)
        do {
            staged = try downloadAndStage(release, userAgent: "quickzsh/\(installedVersion)") {
                write("Verifying and unpacking QuickZsh \(release.tagName)...")
            }
        } catch {
            FileHandle.standardError.write(Data("quickzsh update: \(error.localizedDescription)\n".utf8))
            return 1
        }
        let backupApp = staged.tempDir.appendingPathComponent("QuickZsh-backup.app")
        var keepBackup = false
        defer {
            unregisterFromLaunchServices(staged.appURL)
            if !keepBackup {
                try? FileManager.default.removeItem(at: staged.tempDir)
            }
        }

        let serviceLoadedForTarget = ServiceManager.isServiceLoaded() && launchAgentTargetsBundle(targetApp: targetApp)
        let wasRunning = serviceLoadedForTarget || ControlServer.isDaemonRunning()
        if wasRunning, !stopRunningDaemonForCLI(serviceLoadedForTarget: serviceLoadedForTarget) {
            FileHandle.standardError.write(Data("quickzsh update: could not stop the running QuickZsh; quit it first and retry\n".utf8))
            return 1
        }

        let fm = FileManager.default
        do {
            if fm.fileExists(atPath: targetApp.path) {
                try fm.moveItem(at: targetApp, to: backupApp)
            }
            do {
                try fm.moveItem(at: staged.appURL, to: targetApp)
                if fm.fileExists(atPath: backupApp.path) {
                    unregisterFromLaunchServices(backupApp)
                    try? fm.removeItem(at: backupApp)
                }
            } catch {
                if fm.fileExists(atPath: backupApp.path) {
                    do {
                        try fm.moveItem(at: backupApp, to: targetApp)
                    } catch {
                        keepBackup = true
                    }
                }
                throw error
            }
        } catch {
            if wasRunning, fm.fileExists(atPath: targetApp.path) {
                relaunchInstalledApp(targetApp, useLaunchAgent: serviceLoadedForTarget)
            }
            let backup = keepBackup ? " (backup kept at \(backupApp.path))" : ""
            FileHandle.standardError.write(Data("quickzsh update: \(error.localizedDescription)\(backup)\n".utf8))
            return 1
        }

        if wasRunning {
            relaunchInstalledApp(targetApp, useLaunchAgent: serviceLoadedForTarget)
        }
        write("Updated \(targetApp.path) to \(release.tagName)")
        return 0
    }

    static func hasBundledBun(in appURL: URL? = Updater.currentAppBundle()) -> Bool {
        guard let appURL else { return false }
        return FileManager.default.isExecutableFile(atPath: appURL.appendingPathComponent("Contents/MacOS/bun").path)
    }

    static func launchAgentTargetsBundle(
        plistPath: String = ServiceManager.plistPath,
        targetApp: URL
    ) -> Bool {
        guard let plist = NSDictionary(contentsOfFile: plistPath),
              let programArgs = plist["ProgramArguments"] as? [String],
              let program = programArgs.first, !program.isEmpty else {
            return false
        }
        let resolvedProgram = URL(fileURLWithPath: program).resolvingSymlinksInPath().path
        let resolvedTarget = targetApp.resolvingSymlinksInPath().path
        let prefix = resolvedTarget.hasSuffix("/") ? resolvedTarget : resolvedTarget + "/"
        return resolvedProgram.hasPrefix(prefix)
    }

    private static func cliPrefersBundledBun() -> Bool {
        if let appURL = currentAppBundle() {
            return hasBundledBun(in: appURL)
        }
        let standard = URL(fileURLWithPath: "/Applications/QuickZsh.app")
        if FileManager.default.fileExists(atPath: standard.path) {
            return hasBundledBun(in: standard)
        }
        return true
    }

    private static func cliInstallTarget() -> Result<URL, UpdateError> {
        if let appURL = currentAppBundle() {
            return installTarget(bundleURL: appURL, bundleIdentifier: bundleIdentifier(at: appURL))
        }
        let standard = URL(fileURLWithPath: "/Applications/QuickZsh.app")
        if FileManager.default.fileExists(atPath: standard.path) {
            return installTarget(bundleURL: standard, bundleIdentifier: bundleIdentifier(at: standard))
        }
        return .failure(.notInstalledAsApp("Install QuickZsh.app in /Applications first, or download the DMG from GitHub Releases"))
    }

    private static func stopRunningDaemonForCLI(serviceLoadedForTarget: Bool) -> Bool {
        if serviceLoadedForTarget {
            return ServiceManager.stopDaemon() == 0
        }
        if ControlServer.isDaemonRunning() {
            _ = ControlServer.request(["stop"])
            let deadline = Date().addingTimeInterval(2.5)
            while Date() < deadline {
                if !ControlServer.isDaemonRunning() { return true }
                usleep(50_000)
            }
            return !ControlServer.isDaemonRunning()
        }
        return true
    }

    private static func relaunchInstalledApp(_ targetApp: URL, useLaunchAgent: Bool) {
        if useLaunchAgent, FileManager.default.fileExists(atPath: ServiceManager.plistPath) {
            for _ in 0..<30 {
                let result = runProcess("/bin/launchctl", ["bootstrap", ServiceManager.domainTarget, ServiceManager.plistPath])
                if result.status == 0 { return }
                usleep(100_000)
            }
        }
        _ = runProcess("/usr/bin/open", ["-n", targetApp.path, "--args", "run"])
    }

    static func isUpdateAvailable(current: String, latest: ReleaseVersion) -> Bool {
        guard let installed = ReleaseVersion(current) else { return false }
        return latest > installed
    }

    private static let trustedHosts: Set<String> = [
        "github.com",
        "api.github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
    ]
    private static let releasePathPrefix = "/1knth/quickzsh/releases/"
    private static let downloadPathPrefix = "/1knth/quickzsh/releases/download/"

    static func isTrustedGitHubURL(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "https",
              url.port == nil,
              url.user == nil,
              url.password == nil,
              let host = url.host?.lowercased(),
              let components = URLComponents(url: url, resolvingAgainstBaseURL: true),
              components.scheme?.lowercased() == "https",
              components.port == nil,
              components.user == nil,
              components.password == nil,
              components.host?.lowercased() == host else {
            return false
        }
        return trustedHosts.contains(host)
    }

    private static func isPinnedGitHubURL(_ url: URL, pathPrefix: String) -> Bool {
        guard isTrustedGitHubURL(url),
              url.host?.lowercased() == "github.com",
              let components = URLComponents(url: url, resolvingAgainstBaseURL: true) else {
            return false
        }
        let rawPath = components.percentEncodedPath
        guard rawPath.hasPrefix(pathPrefix), rawPath.count > pathPrefix.count else {
            return false
        }
        for rawSegment in rawPath.dropFirst().split(separator: "/", omittingEmptySubsequences: false) {
            guard !rawSegment.isEmpty,
                  let segment = String(rawSegment).removingPercentEncoding,
                  segment != ".",
                  segment != "..",
                  !segment.contains("/"),
                  !segment.contains("\\") else {
                return false
            }
        }
        return components.path == url.standardized.path
    }

    static func parseRelease(data: Data, preferBundledBun: Bool = true) throws -> RemoteRelease {
        guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw UpdateError.invalidResponse("GitHub returned unexpected release data")
        }
        if json["draft"] as? Bool == true || json["prerelease"] as? Bool == true {
            throw UpdateError.invalidResponse("Latest release is not a stable release")
        }
        guard let tagName = json["tag_name"] as? String, let version = ReleaseVersion(tagName) else {
            throw UpdateError.invalidResponse("Release tag is missing or invalid")
        }
        guard let htmlString = json["html_url"] as? String,
              let releaseURL = URL(string: htmlString),
              isPinnedGitHubURL(releaseURL, pathPrefix: releasePathPrefix) else {
            throw UpdateError.untrustedURL(json["html_url"] as? String ?? "")
        }
        let assets = json["assets"] as? [[String: Any]] ?? []
        let candidates = assets.compactMap { asset -> (name: String, url: URL, rawDigest: Any?)? in
            guard let name = asset["name"] as? String,
                  let urlString = asset["browser_download_url"] as? String,
                  let url = URL(string: urlString) else { return nil }
            let lower = name.lowercased()
            guard lower.contains("quickzsh"), lower.hasSuffix(".dmg") else { return nil }
            return (name, url, asset["digest"])
        }
        let preferred = candidates.first {
            let withoutBun = $0.name.lowercased().contains("without-bun")
            return preferBundledBun ? !withoutBun : withoutBun
        }
        let chosen: (name: String, url: URL, rawDigest: Any?)
        if let preferred {
            chosen = preferred
        } else if !preferBundledBun, let fallback = candidates.first {
            chosen = fallback
        } else {
            throw UpdateError.noSupportedAsset
        }
        guard isPinnedGitHubURL(chosen.url, pathPrefix: downloadPathPrefix) else {
            throw UpdateError.untrustedURL(chosen.url.absoluteString)
        }
        guard let rawDigest = chosen.rawDigest, !(rawDigest is NSNull) else {
            throw UpdateError.invalidResponse("Release asset is missing a SHA-256 digest")
        }
        guard let digestString = rawDigest as? String else {
            throw UpdateError.invalidResponse("Release asset has malformed digest")
        }
        let trimmedDigest = digestString.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedDigest.isEmpty else {
            throw UpdateError.invalidResponse("Release asset is missing a SHA-256 digest")
        }
        guard let sha256 = parseSHA256Digest(trimmedDigest) else {
            throw UpdateError.invalidResponse("Release asset has malformed digest")
        }
        return RemoteRelease(
            tagName: tagName,
            version: version,
            releaseURL: releaseURL,
            assetName: chosen.name,
            downloadURL: chosen.url,
            sha256: sha256
        )
    }

    static func parseSHA256Digest(_ raw: String?) -> String? {
        guard let raw else { return nil }
        let lower = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let prefix = "sha256:"
        guard lower.hasPrefix(prefix) else { return nil }
        let hex = String(lower.dropFirst(prefix.count))
        guard hex.count == 64, hex.allSatisfy({ $0.isASCII && $0.isHexDigit }) else { return nil }
        return hex
    }

    static func sha256Hex(ofFile url: URL) throws -> String {
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        var hasher = SHA256()
        while true {
            let chunk = try handle.read(upToCount: 64 * 1024) ?? Data()
            if chunk.isEmpty { break }
            hasher.update(data: chunk)
        }
        return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    }

    static func verifyChecksum(ofFile url: URL, expected: String) throws {
        let actual = try sha256Hex(ofFile: url)
        guard actual == expected else {
            Log.write("error", "update SHA-256 mismatch: expected \(expected), got \(actual)")
            throw UpdateError.checksumMismatch
        }
    }

    static func installTarget(
        bundleURL: URL? = Updater.currentAppBundle(),
        bundleIdentifier: String? = Updater.currentAppBundle().flatMap(Updater.bundleIdentifier(at:)) ?? Bundle.main.bundleIdentifier,
        isWritable: (String) -> Bool = { FileManager.default.isWritableFile(atPath: $0) }
    ) -> Result<URL, UpdateError> {
        guard let bundleURL else {
            return .failure(.notInstalledAsApp("Automatic updates only work from an installed QuickZsh.app bundle"))
        }
        let resolved = bundleURL.resolvingSymlinksInPath()
        guard resolved.pathExtension == "app", bundleIdentifier == Self.bundleIdentifier else {
            return .failure(.notInstalledAsApp("Automatic updates only work from an installed QuickZsh.app bundle"))
        }
        let path = resolved.path
        if path.hasPrefix("/Volumes/") || path.contains("/AppTranslocation/") {
            return .failure(.notInstalledAsApp("Move QuickZsh.app into /Applications before updating"))
        }
        let parent = resolved.deletingLastPathComponent().path
        guard isWritable(parent) else {
            return .failure(.notWritable(path))
        }
        return .success(resolved)
    }

    private static let lsregisterPath = "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"

    private static func unregisterFromLaunchServices(_ appURL: URL) {
        guard FileManager.default.isExecutableFile(atPath: lsregisterPath) else { return }
        _ = runProcess(lsregisterPath, ["-u", appURL.path])
    }

    static func swapAndRelaunchArguments(
        oldPID: pid_t,
        targetApp: URL,
        stagedApp: URL,
        tempDir: URL,
        useLaunchAgent: Bool = false,
        domainTarget: String = ServiceManager.domainTarget,
        serviceTarget: String = ServiceManager.serviceTarget,
        plistPath: String = ServiceManager.plistPath,
        explicitEntry: String? = nil,
        waitIterations: Int = 160,
        launchctlPath: String = "/bin/launchctl",
        openPath: String = "/usr/bin/open"
    ) -> [String] {
        let script = """
            trap '' HUP TERM
            old_pid="$1"
            target="$2"
            staged="$3"
            backup="$4"
            tmpdir="$5"
            use_launch_agent="$6"
            domain_target="$7"
            service_target="$8"
            plist="$9"
            shift 9
            explicit_entry="$1"
            wait_limit="$2"
            launchctl_bin="$3"
            open_bin="$4"
            lsreg="\(lsregisterPath)"
            relaunch() {
              if [ "$use_launch_agent" = "1" ] && [ -f "$plist" ]; then
                j=0
                while [ "$j" -lt 30 ]; do
                  if "$launchctl_bin" bootstrap "$domain_target" "$plist" 2>/dev/null; then
                    return 0
                  fi
                  sleep 0.1
                  j=$((j + 1))
                done
              fi
              if [ -n "$explicit_entry" ]; then
                "$open_bin" -n "$target" --args run "$explicit_entry"
              else
                "$open_bin" -n "$target" --args run
              fi
            }
            cleanup() {
              if [ -x "$lsreg" ]; then
                "$lsreg" -u "$staged" 2>/dev/null || true
                "$lsreg" -u "$backup" 2>/dev/null || true
              fi
              rm -rf "$tmpdir"
            }
            if [ "$use_launch_agent" = "1" ]; then
              "$launchctl_bin" bootout "$service_target" 2>/dev/null || true
            fi
            i=0
            while kill -0 "$old_pid" 2>/dev/null && [ "$i" -lt "$wait_limit" ]; do
              sleep 0.05
              i=$((i + 1))
            done
            if kill -0 "$old_pid" 2>/dev/null; then
              cleanup
              relaunch
              exit 1
            fi
            if [ -e "$target" ]; then
              if ! mv "$target" "$backup"; then
                cleanup
                relaunch
                exit 1
              fi
            fi
            if ! mv "$staged" "$target"; then
              if [ -e "$backup" ]; then
                mv "$backup" "$target" || exit 1
                cleanup
                relaunch
              else
                cleanup
              fi
              exit 1
            fi
            cleanup
            relaunch
            """
        let backup = tempDir.appendingPathComponent("QuickZsh-backup.app")
        return [
            "-c",
            script,
            "quickzsh-updater",
            String(oldPID),
            targetApp.path,
            stagedApp.path,
            backup.path,
            tempDir.path,
            useLaunchAgent ? "1" : "0",
            domainTarget,
            serviceTarget,
            plistPath,
            explicitEntry ?? "",
            String(max(1, waitIterations)),
            launchctlPath,
            openPath,
        ]
    }

    private static func validateHTTPResponse(_ response: URLResponse?, isDownload: Bool) throws {
        guard let http = response as? HTTPURLResponse else {
            throw isDownload
                ? UpdateError.downloadFailed("No HTTP response")
                : UpdateError.invalidResponse("No HTTP response from GitHub")
        }
        guard let finalURL = http.url else {
            throw isDownload
                ? UpdateError.downloadFailed("No URL in HTTP response")
                : UpdateError.invalidResponse("No URL in HTTP response")
        }
        guard isTrustedGitHubURL(finalURL) else {
            throw UpdateError.untrustedURL(finalURL.absoluteString)
        }
        if (300...399).contains(http.statusCode) {
            let location = http.value(forHTTPHeaderField: "Location") ?? finalURL.absoluteString
            throw UpdateError.untrustedURL(location)
        }
        guard http.statusCode == 200 else {
            throw isDownload
                ? UpdateError.downloadFailed("HTTP \(http.statusCode)")
                : UpdateError.invalidResponse("GitHub returned HTTP \(http.statusCode)")
        }
    }

    private static func fetchLatestRelease(
        userAgent: String,
        preferBundledBun: Bool,
        session: URLSession = Updater.defaultSession,
        completion: @escaping (Result<RemoteRelease, Error>) -> Void
    ) {
        var request = URLRequest(url: latestReleaseURL, timeoutInterval: 15)
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        session.dataTask(with: request) { data, response, error in
            if let error { return completion(.failure(error)) }
            do {
                try validateHTTPResponse(response, isDownload: false)
                guard let data else {
                    throw UpdateError.invalidResponse("Empty response from GitHub")
                }
                completion(.success(try parseRelease(data: data, preferBundledBun: preferBundledBun)))
            } catch {
                completion(.failure(error))
            }
        }.resume()
    }

    private static func fetchLatestReleaseSync(
        userAgent: String,
        preferBundledBun: Bool,
        session: URLSession = Updater.defaultSession
    ) throws -> RemoteRelease {
        let semaphore = DispatchSemaphore(value: 0)
        var outcome: Result<RemoteRelease, Error> = .failure(UpdateError.invalidResponse("Update check timed out"))
        fetchLatestRelease(userAgent: userAgent, preferBundledBun: preferBundledBun, session: session) { result in
            outcome = result
            semaphore.signal()
        }
        semaphore.wait()
        return try outcome.get()
    }

    static func downloadAndStage(
        _ release: RemoteRelease,
        userAgent: String,
        session: URLSession = Updater.defaultSession,
        onUnpacking: () -> Void
    ) throws -> (appURL: URL, tempDir: URL) {
        let fm = FileManager.default
        let tempDir = fm.temporaryDirectory.appendingPathComponent("quickzsh-update-\(UUID().uuidString)")
        try fm.createDirectory(at: tempDir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        do {
            let downloaded = tempDir.appendingPathComponent("update.dmg")
            try downloadFile(from: release.downloadURL, to: downloaded, userAgent: userAgent, session: session)
            try verifyChecksum(ofFile: downloaded, expected: release.sha256)
            onUnpacking()
            let stagedApp = tempDir.appendingPathComponent("QuickZsh.app")
            try extractFromDMG(downloaded, to: stagedApp, tempDir: tempDir)
            try validateBundle(at: stagedApp, expectedVersion: release.version)
            try? fm.removeItem(at: downloaded)
            return (stagedApp, tempDir)
        } catch {
            unregisterFromLaunchServices(tempDir.appendingPathComponent("QuickZsh.app"))
            try? fm.removeItem(at: tempDir)
            throw error
        }
    }

    private static func downloadFile(
        from url: URL,
        to destination: URL,
        userAgent: String,
        session: URLSession
    ) throws {
        guard isPinnedGitHubURL(url, pathPrefix: downloadPathPrefix) else {
            throw UpdateError.untrustedURL(url.absoluteString)
        }
        var request = URLRequest(url: url, timeoutInterval: 120)
        request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        let semaphore = DispatchSemaphore(value: 0)
        var outcome: Result<Void, Error> = .failure(UpdateError.downloadFailed("Download did not finish"))
        session.downloadTask(with: request) { fileURL, response, error in
            defer { semaphore.signal() }
            if let error {
                outcome = .failure(UpdateError.downloadFailed(error.localizedDescription))
                return
            }
            do {
                try validateHTTPResponse(response, isDownload: true)
                guard let fileURL else {
                    throw UpdateError.downloadFailed("Download did not produce a file")
                }
                try FileManager.default.moveItem(at: fileURL, to: destination)
                outcome = .success(())
            } catch let updateError as UpdateError {
                outcome = .failure(updateError)
            } catch {
                outcome = .failure(UpdateError.downloadFailed(error.localizedDescription))
            }
        }.resume()
        semaphore.wait()
        try outcome.get()
    }

    private static func isRegularDirectory(_ url: URL) -> Bool {
        let freshURL = URL(fileURLWithPath: url.path, isDirectory: false)
        let values = try? freshURL.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey])
        return values?.isDirectory == true && values?.isSymbolicLink == false
    }

    private static func isRegularFile(_ url: URL) -> Bool {
        let freshURL = URL(fileURLWithPath: url.path, isDirectory: false)
        let values = try? freshURL.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
        return values?.isRegularFile == true && values?.isSymbolicLink == false
    }

    static func extractFromDMG(_ dmgURL: URL, to stagedApp: URL, tempDir: URL) throws {
        let mountDir = tempDir.appendingPathComponent("mount")
        try FileManager.default.createDirectory(
            at: mountDir,
            withIntermediateDirectories: true,
            attributes: [.posixPermissions: 0o700]
        )
        let attach = runProcess("/usr/bin/hdiutil", ["attach", dmgURL.path, "-nobrowse", "-readonly", "-noautoopen", "-mountpoint", mountDir.path])
        guard attach.status == 0 else {
            Log.write("error", "hdiutil attach failed: \(attach.output)")
            throw UpdateError.extractionFailed("The update could not be unpacked. Your current version is unchanged.")
        }
        defer { _ = runProcess("/usr/bin/hdiutil", ["detach", mountDir.path, "-force"]) }
        let sourceApp = mountDir.appendingPathComponent("QuickZsh.app", isDirectory: false)
        guard isRegularDirectory(sourceApp) else {
            Log.write("error", "DMG does not contain QuickZsh.app")
            throw UpdateError.invalidBundle("The update could not be verified. Your current version is unchanged.")
        }
        let copy = runProcess("/usr/bin/ditto", [sourceApp.path, stagedApp.path])
        guard copy.status == 0 else {
            Log.write("error", "ditto copy failed: \(copy.output)")
            throw UpdateError.extractionFailed("The update could not be unpacked. Your current version is unchanged.")
        }
    }

    static func validateBundle(at appURL: URL, expectedVersion: ReleaseVersion? = nil) throws {
        let invalidBundle = UpdateError.invalidBundle("The update could not be verified. Your current version is unchanged.")
        guard isRegularDirectory(appURL) else {
            Log.write("error", "update bundle is not a directory at \(appURL.path)")
            throw invalidBundle
        }
        let contentsURL = appURL.appendingPathComponent("Contents", isDirectory: false)
        guard isRegularDirectory(contentsURL) else {
            Log.write("error", "update bundle Contents is not a directory at \(appURL.path)")
            throw invalidBundle
        }
        let infoURL = contentsURL.appendingPathComponent("Info.plist", isDirectory: false)
        guard isRegularFile(infoURL),
              let info = NSDictionary(contentsOf: infoURL),
              info["CFBundleIdentifier"] as? String == bundleIdentifier,
              info["CFBundleExecutable"] as? String == "quickzsh" else {
            Log.write("error", "update bundle Info.plist validation failed at \(appURL.path)")
            throw invalidBundle
        }
        if let expectedVersion {
            guard let stagedVersionString = bundleVersion(at: appURL),
                  let stagedVersion = ReleaseVersion(stagedVersionString),
                  stagedVersion == expectedVersion else {
                Log.write("error", "update bundle version mismatch at \(appURL.path): expected \(expectedVersion)")
                throw invalidBundle
            }
        }
        let macOSURL = contentsURL.appendingPathComponent("MacOS", isDirectory: false)
        let executable = macOSURL.appendingPathComponent("quickzsh", isDirectory: false)
        guard isRegularDirectory(macOSURL),
              isRegularFile(executable),
              FileManager.default.isExecutableFile(atPath: executable.path) else {
            Log.write("error", "update missing executable quickzsh binary at \(appURL.path)")
            throw invalidBundle
        }
        let verify = runProcess("/usr/bin/codesign", ["--verify", "--strict", "--deep", appURL.path])
        guard verify.status == 0 else {
            Log.write("error", "update codesign verification failed: \(verify.output)")
            throw invalidBundle
        }
    }

    private static func spawnSwapAndRelaunch(
        targetApp: URL,
        stagedApp: URL,
        tempDir: URL,
        explicitEntry: String?
    ) throws -> Bool {
        let useLaunchAgent = ServiceManager.isServiceLoaded() && launchAgentTargetsBundle(targetApp: targetApp)
        let arguments = swapAndRelaunchArguments(
            oldPID: getpid(),
            targetApp: targetApp,
            stagedApp: stagedApp,
            tempDir: tempDir,
            useLaunchAgent: useLaunchAgent,
            explicitEntry: explicitEntry
        )
        try spawnDetached(executable: "/bin/sh", arguments: arguments)
        return useLaunchAgent
    }

    private static func spawnDetached(executable: String, arguments: [String]) throws {
        var attr: posix_spawnattr_t?
        guard posix_spawnattr_init(&attr) == 0 else {
            throw UpdateError.swapFailed("Could not initialize spawn attributes")
        }
        defer { posix_spawnattr_destroy(&attr) }
        guard posix_spawnattr_setflags(&attr, Int16(POSIX_SPAWN_SETSID | POSIX_SPAWN_CLOEXEC_DEFAULT)) == 0 else {
            throw UpdateError.swapFailed("Could not configure detached session")
        }

        var actions: posix_spawn_file_actions_t?
        guard posix_spawn_file_actions_init(&actions) == 0 else {
            throw UpdateError.swapFailed("Could not initialize file actions")
        }
        defer { posix_spawn_file_actions_destroy(&actions) }
        posix_spawn_file_actions_addopen(&actions, STDIN_FILENO, "/dev/null", O_RDONLY, 0)
        posix_spawn_file_actions_addopen(&actions, STDOUT_FILENO, "/dev/null", O_WRONLY, 0)
        posix_spawn_file_actions_addopen(&actions, STDERR_FILENO, "/dev/null", O_WRONLY, 0)

        let cArgs = ([executable] + arguments).map { strdup($0) }
        defer { cArgs.forEach { free($0) } }
        var argv = cArgs + [nil]

        let cEnv = ProcessInfo.processInfo.environment.map { strdup("\($0.key)=\($0.value)") }
        defer { cEnv.forEach { free($0) } }
        var envp = cEnv + [nil]

        var pid: pid_t = 0
        let rc = posix_spawn(&pid, executable, &actions, &attr, &argv, &envp)
        guard rc == 0 else {
            throw UpdateError.swapFailed(String(cString: strerror(rc)))
        }
    }

    private static func runProcess(_ path: String, _ arguments: [String]) -> (status: Int32, output: String) {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: path)
        process.arguments = arguments
        process.standardInput = FileHandle.nullDevice
        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardError = pipe
        do {
            try process.run()
            let data = pipe.fileHandleForReading.readDataToEndOfFile()
            process.waitUntilExit()
            let text = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            return (process.terminationStatus, text)
        } catch {
            return (1, error.localizedDescription)
        }
    }
}

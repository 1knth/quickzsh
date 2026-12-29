import Foundation
import Testing
@testable import QuickZsh

private final class MockURLProtocol: URLProtocol {
    static let lock = NSLock()
    static var handlers: [String: (URLRequest) throws -> (HTTPURLResponse, Data)] = [:]

    static func register(id: String, handler: @escaping (URLRequest) throws -> (HTTPURLResponse, Data)) {
        lock.lock()
        handlers[id] = handler
        lock.unlock()
    }

    static func unregister(id: String) {
        lock.lock()
        handlers.removeValue(forKey: id)
        lock.unlock()
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        let id = request.value(forHTTPHeaderField: "X-Mock-ID") ?? ""
        Self.lock.lock()
        let handler = Self.handlers[id]
        Self.lock.unlock()
        guard let handler else {
            client?.urlProtocol(self, didFailWithError: URLError(.badURL))
            return
        }
        do {
            let (response, data) = try handler(request)
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    override func stopLoading() {}
}

@Suite("Updater")
struct UpdaterTests {
    @Test func releaseVersionParsesAndComparesSemverAndPrereleases() throws {
        let v04 = try #require(ReleaseVersion("v0.4"))
        let v040 = try #require(ReleaseVersion("0.4.0"))
        let v043 = try #require(ReleaseVersion("V0.4.3"))
        let v05rc1 = try #require(ReleaseVersion("v0.5-rc1"))
        let v05RC1 = try #require(ReleaseVersion("v0.5-RC1"))
        let v05rc2 = try #require(ReleaseVersion("0.5.0-rc2"))
        let v05 = try #require(ReleaseVersion("v0.5.0"))
        let v010 = try #require(ReleaseVersion("0.10"))

        #expect(v04 == v040)
        #expect(v043.description == "0.4.3")
        #expect(v05rc1 == v05RC1)
        #expect(!(v05rc1 < v05RC1) && !(v05RC1 < v05rc1))
        #expect(v04 < v043)
        #expect(v043 < v05rc1)
        #expect(v05rc1 < v05rc2)
        #expect(v05rc2 < v05)
        #expect(v05 < v010)
        #expect(ReleaseVersion("dev") == nil)
        #expect(ReleaseVersion("") == nil)
        #expect(ReleaseVersion("v0.5-") == nil)
        #expect(ReleaseVersion("0.5..1") == nil)
        #expect(Updater.isUpdateAvailable(current: "0.4.3", latest: v05))
        #expect(!Updater.isUpdateAvailable(current: "0.5.0", latest: v05))
        #expect(!Updater.isUpdateAvailable(current: "dev", latest: v05))
    }

    @Test func parseReleaseSelectsBundledOrWithoutBunAndFallsBack() throws {
        let bundledDigest = String(repeating: "a", count: 64)
        let withoutBunDigest = String(repeating: "b", count: 64)
        let bothPayload = """
        {
          "tag_name": "v0.5.0",
          "html_url": "https://github.com/1knth/quickzsh/releases/tag/v0.5.0",
          "draft": false,
          "prerelease": false,
          "assets": [
            {
              "name": "QuickZsh-0.5.0-without-bun.dmg",
              "browser_download_url": "https://github.com/1knth/quickzsh/releases/download/v0.5.0/QuickZsh-0.5.0-without-bun.dmg",
              "digest": "sha256:\(withoutBunDigest)"
            },
            {
              "name": "QuickZsh-0.5.0.dmg",
              "browser_download_url": "https://github.com/1knth/quickzsh/releases/download/v0.5.0/QuickZsh-0.5.0.dmg",
              "digest": "sha256:\(bundledDigest)"
            }
          ]
        }
        """

        let bundled = try Updater.parseRelease(data: Data(bothPayload.utf8), preferBundledBun: true)
        #expect(bundled.tagName == "v0.5.0")
        #expect(bundled.version == ReleaseVersion("0.5.0"))
        #expect(bundled.assetName == "QuickZsh-0.5.0.dmg")
        #expect(bundled.sha256 == bundledDigest)

        let withoutBun = try Updater.parseRelease(data: Data(bothPayload.utf8), preferBundledBun: false)
        #expect(withoutBun.assetName == "QuickZsh-0.5.0-without-bun.dmg")
        #expect(withoutBun.sha256 == withoutBunDigest)

        let onlyWithoutBunPayload = """
        {
          "tag_name": "v0.5.0",
          "html_url": "https://github.com/1knth/quickzsh/releases/tag/v0.5.0",
          "draft": false,
          "prerelease": false,
          "assets": [
            {
              "name": "QuickZsh-0.5.0-without-bun.dmg",
              "browser_download_url": "https://github.com/1knth/quickzsh/releases/download/v0.5.0/QuickZsh-0.5.0-without-bun.dmg",
              "digest": null
            }
          ]
        }
        """
        let fallbackToWithoutBun = try Updater.parseRelease(data: Data(onlyWithoutBunPayload.utf8), preferBundledBun: true)
        #expect(fallbackToWithoutBun.assetName == "QuickZsh-0.5.0-without-bun.dmg")
        #expect(fallbackToWithoutBun.sha256 == nil)

        let onlyBundledPayload = """
        {
          "tag_name": "v0.5.0",
          "html_url": "https://github.com/1knth/quickzsh/releases/tag/v0.5.0",
          "draft": false,
          "prerelease": false,
          "assets": [
            {
              "name": "QuickZsh-0.5.0.dmg",
              "browser_download_url": "https://github.com/1knth/quickzsh/releases/download/v0.5.0/QuickZsh-0.5.0.dmg"
            }
          ]
        }
        """
        let fallbackToBundled = try Updater.parseRelease(data: Data(onlyBundledPayload.utf8), preferBundledBun: false)
        #expect(fallbackToBundled.assetName == "QuickZsh-0.5.0.dmg")
    }

    @Test func parseReleaseRejectsDraftPrereleaseUntrustedMissingDMGAndMalformedDigest() {
        let draftPayload = """
        {
          "tag_name": "v0.5.0",
          "html_url": "https://github.com/1knth/quickzsh/releases/tag/v0.5.0",
          "draft": true,
          "prerelease": false,
          "assets": []
        }
        """
        #expect(throws: UpdateError.self) {
            _ = try Updater.parseRelease(data: Data(draftPayload.utf8))
        }

        let prereleasePayload = """
        {
          "tag_name": "v0.5.0-rc1",
          "html_url": "https://github.com/1knth/quickzsh/releases/tag/v0.5.0-rc1",
          "draft": false,
          "prerelease": true,
          "assets": []
        }
        """
        #expect(throws: UpdateError.self) {
            _ = try Updater.parseRelease(data: Data(prereleasePayload.utf8))
        }

        let untrustedAssetPayload = """
        {
          "tag_name": "v0.5.0",
          "html_url": "https://github.com/1knth/quickzsh/releases/tag/v0.5.0",
          "draft": false,
          "prerelease": false,
          "assets": [
            {
              "name": "QuickZsh-0.5.0.dmg",
              "browser_download_url": "https://example.com/QuickZsh-0.5.0.dmg"
            }
          ]
        }
        """
        #expect(throws: UpdateError.untrustedURL("https://example.com/QuickZsh-0.5.0.dmg")) {
            _ = try Updater.parseRelease(data: Data(untrustedAssetPayload.utf8))
        }

        let untrustedHTMLPayload = """
        {
          "tag_name": "v0.5.0",
          "html_url": "https://evil.example/releases/v0.5.0",
          "draft": false,
          "prerelease": false,
          "assets": [
            {
              "name": "QuickZsh-0.5.0.dmg",
              "browser_download_url": "https://github.com/1knth/quickzsh/releases/download/v0.5.0/QuickZsh-0.5.0.dmg"
            }
          ]
        }
        """
        #expect(throws: UpdateError.untrustedURL("https://evil.example/releases/v0.5.0")) {
            _ = try Updater.parseRelease(data: Data(untrustedHTMLPayload.utf8))
        }

        let noAssetPayload = """
        {
          "tag_name": "v0.5.0",
          "html_url": "https://github.com/1knth/quickzsh/releases/tag/v0.5.0",
          "draft": false,
          "prerelease": false,
          "assets": [
            {
              "name": "checksums.txt",
              "browser_download_url": "https://github.com/1knth/quickzsh/releases/download/v0.5.0/checksums.txt"
            }
          ]
        }
        """
        #expect(throws: UpdateError.noSupportedAsset) {
            _ = try Updater.parseRelease(data: Data(noAssetPayload.utf8))
        }

        let malformedDigestPayload = """
        {
          "tag_name": "v0.5.0",
          "html_url": "https://github.com/1knth/quickzsh/releases/tag/v0.5.0",
          "draft": false,
          "prerelease": false,
          "assets": [
            {
              "name": "QuickZsh-0.5.0.dmg",
              "browser_download_url": "https://github.com/1knth/quickzsh/releases/download/v0.5.0/QuickZsh-0.5.0.dmg",
              "digest": "sha256:not-a-valid-hex-digest"
            }
          ]
        }
        """
        #expect(throws: UpdateError.invalidResponse("Release asset has malformed digest")) {
            _ = try Updater.parseRelease(data: Data(malformedDigestPayload.utf8))
        }
    }

    @Test func trustedURLAllowlistAndRedirectDelegateRejectUntrustedHops() throws {
        let trustedURL = try #require(URL(string: "https://release-assets.githubusercontent.com/github-production-release-asset/1"))
        let untrustedURL = try #require(URL(string: "https://evil.example/QuickZsh.dmg"))
        let httpURL = try #require(URL(string: "http://github.com/1knth/quickzsh"))

        #expect(Updater.isTrustedGitHubURL(try #require(URL(string: "https://github.com/1knth/quickzsh/releases/download/v0.4.3/QuickZsh-0.4.3.dmg"))))
        #expect(Updater.isTrustedGitHubURL(try #require(URL(string: "https://api.github.com/repos/1knth/quickzsh/releases/latest"))))
        #expect(Updater.isTrustedGitHubURL(trustedURL))
        #expect(Updater.isTrustedGitHubURL(try #require(URL(string: "https://objects.githubusercontent.com/1"))))
        #expect(!Updater.isTrustedGitHubURL(httpURL))
        #expect(!Updater.isTrustedGitHubURL(try #require(URL(string: "https://raw.githubusercontent.com/1knth/quickzsh/main/QuickZsh.dmg"))))
        #expect(!Updater.isTrustedGitHubURL(try #require(URL(string: "https://evilgithub.com/QuickZsh.dmg"))))

        let delegate = TrustedRedirectDelegate()
        let session = URLSession(configuration: .ephemeral)
        let dummyTask = session.dataTask(with: Updater.latestReleaseURL)
        let response = try #require(HTTPURLResponse(url: Updater.latestReleaseURL, statusCode: 302, httpVersion: nil, headerFields: nil))

        var allowedResult: URLRequest?
        delegate.urlSession(session, task: dummyTask, willPerformHTTPRedirection: response, newRequest: URLRequest(url: trustedURL)) { req in
            allowedResult = req
        }
        #expect(allowedResult?.url == trustedURL)

        var blockedHostResult: URLRequest? = URLRequest(url: untrustedURL)
        delegate.urlSession(session, task: dummyTask, willPerformHTTPRedirection: response, newRequest: URLRequest(url: untrustedURL)) { req in
            blockedHostResult = req
        }
        #expect(blockedHostResult == nil)

        var blockedHTTPResult: URLRequest? = URLRequest(url: httpURL)
        delegate.urlSession(session, task: dummyTask, willPerformHTTPRedirection: response, newRequest: URLRequest(url: httpURL)) { req in
            blockedHTTPResult = req
        }
        #expect(blockedHTTPResult == nil)
    }

    @Test func parseSHA256DigestSHA256HexAndVerifyChecksum() throws {
        let validHex = "46e7a36a64b0e304f33abf73600d0bb9f97ecd701d9daff3d8520e2bde4f1b47"
        #expect(Updater.parseSHA256Digest("sha256:\(validHex)") == validHex)
        #expect(Updater.parseSHA256Digest("  SHA256:\(validHex.uppercased()) \n") == validHex)
        #expect(Updater.parseSHA256Digest(nil) == nil)
        #expect(Updater.parseSHA256Digest("md5:\(validHex)") == nil)
        #expect(Updater.parseSHA256Digest("sha256:short") == nil)
        #expect(Updater.parseSHA256Digest("sha256:\(String(repeating: "z", count: 64))") == nil)

        let temp = FileManager.default.temporaryDirectory.appendingPathComponent("quickzsh-sha-\(UUID().uuidString)")
        try Data("hello world".utf8).write(to: temp)
        defer { try? FileManager.default.removeItem(at: temp) }
        let expected = "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9"
        #expect(try Updater.sha256Hex(ofFile: temp) == expected)

        try Updater.verifyChecksum(ofFile: temp, expected: expected)
        try Updater.verifyChecksum(ofFile: temp, expected: nil)
        #expect(throws: UpdateError.checksumMismatch) {
            try Updater.verifyChecksum(ofFile: temp, expected: String(repeating: "0", count: 64))
        }
    }

    @Test func symlinkedExecutableResolvesEnclosingAppBundleAndVersion() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent("quickzsh-symlink-\(UUID().uuidString)")
        let appURL = root.appendingPathComponent("QuickZsh.app")
        let macOSDir = appURL.appendingPathComponent("Contents/MacOS")
        let binDir = root.appendingPathComponent("bin")
        try fm.createDirectory(at: macOSDir, withIntermediateDirectories: true)
        try fm.createDirectory(at: binDir, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: root) }

        let binary = macOSDir.appendingPathComponent("quickzsh")
        try Data("#!/bin/sh\n".utf8).write(to: binary)
        try fm.setAttributes([.posixPermissions: 0o755], ofItemAtPath: binary.path)

        let plist: NSDictionary = [
            "CFBundleIdentifier": Updater.bundleIdentifier,
            "CFBundleShortVersionString": "0.4.3",
        ]
        plist.write(to: appURL.appendingPathComponent("Contents/Info.plist"), atomically: true)

        let symlink = binDir.appendingPathComponent("quickzsh")
        try fm.createSymbolicLink(at: symlink, withDestinationURL: binary)

        let resolvedApp = try #require(Updater.enclosingAppBundle(forExecutable: symlink))
        #expect(resolvedApp.resolvingSymlinksInPath().path == appURL.resolvingSymlinksInPath().path)
        #expect(Updater.bundleVersion(at: resolvedApp) == "0.4.3")
        #expect(Updater.bundleIdentifier(at: resolvedApp) == Updater.bundleIdentifier)

        let plainBinary = binDir.appendingPathComponent("standalone")
        try Data("#!/bin/sh\n".utf8).write(to: plainBinary)
        #expect(Updater.enclosingAppBundle(forExecutable: plainBinary) == nil)
    }

    @Test func installTargetValidatesBundleLocationAndWritability() {
        let app = URL(fileURLWithPath: "/Applications/QuickZsh.app")
        #expect(Updater.installTarget(bundleURL: app, bundleIdentifier: Updater.bundleIdentifier, isWritable: { _ in true }) == .success(app))

        let bare = URL(fileURLWithPath: "/tmp/quickzsh")
        if case .failure(.notInstalledAsApp) = Updater.installTarget(bundleURL: bare, bundleIdentifier: nil, isWritable: { _ in true }) {
        } else {
            Issue.record("expected non-bundle binary to be rejected")
        }

        if case .failure(.notInstalledAsApp) = Updater.installTarget(bundleURL: app, bundleIdentifier: nil, isWritable: { _ in true }) {
        } else {
            Issue.record("expected missing bundle identifier to be rejected")
        }

        if case .failure(.notInstalledAsApp) = Updater.installTarget(bundleURL: app, bundleIdentifier: "com.other.app", isWritable: { _ in true }) {
        } else {
            Issue.record("expected wrong bundle identifier to be rejected")
        }

        let dmg = URL(fileURLWithPath: "/Volumes/QuickZsh/QuickZsh.app")
        if case .failure(.notInstalledAsApp) = Updater.installTarget(bundleURL: dmg, bundleIdentifier: Updater.bundleIdentifier, isWritable: { _ in true }) {
        } else {
            Issue.record("expected mounted volume bundle to be rejected")
        }

        let translocated = URL(fileURLWithPath: "/private/var/folders/x/AppTranslocation/abc/d/QuickZsh.app")
        if case .failure(.notInstalledAsApp) = Updater.installTarget(bundleURL: translocated, bundleIdentifier: Updater.bundleIdentifier, isWritable: { _ in true }) {
        } else {
            Issue.record("expected translocated bundle to be rejected")
        }

        if case .failure(.notWritable) = Updater.installTarget(bundleURL: app, bundleIdentifier: Updater.bundleIdentifier, isWritable: { _ in false }) {
        } else {
            Issue.record("expected non-writable parent to be rejected")
        }
    }

    @Test func validateBundleChecksIdentifierVersionExecutableAndBundledBun() throws {
        let fm = FileManager.default
        let temp = fm.temporaryDirectory.appendingPathComponent("quickzsh-bundle-\(UUID().uuidString).app")
        let macOSDir = temp.appendingPathComponent("Contents/MacOS")
        try fm.createDirectory(at: macOSDir, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: temp) }

        #expect(!Updater.hasBundledBun(in: temp))
        let bunURL = macOSDir.appendingPathComponent("bun")
        try Data("#!/bin/sh\n".utf8).write(to: bunURL)
        try fm.setAttributes([.posixPermissions: 0o755], ofItemAtPath: bunURL.path)
        #expect(Updater.hasBundledBun(in: temp))

        let wrongPlist: NSDictionary = ["CFBundleIdentifier": "com.other.app", "CFBundleShortVersionString": "0.5.0"]
        wrongPlist.write(to: temp.appendingPathComponent("Contents/Info.plist"), atomically: true)
        #expect(throws: UpdateError.self) {
            try Updater.validateBundle(at: temp, expectedVersion: ReleaseVersion("0.5.0"))
        }

        let staleVersionPlist: NSDictionary = ["CFBundleIdentifier": Updater.bundleIdentifier, "CFBundleShortVersionString": "0.4.3"]
        staleVersionPlist.write(to: temp.appendingPathComponent("Contents/Info.plist"), atomically: true)
        let executable = macOSDir.appendingPathComponent("quickzsh")
        try Data("#!/bin/sh\n".utf8).write(to: executable)
        try fm.setAttributes([.posixPermissions: 0o755], ofItemAtPath: executable.path)
        #expect(throws: UpdateError.invalidBundle("The update could not be verified. Your current version is unchanged.")) {
            try Updater.validateBundle(at: temp, expectedVersion: ReleaseVersion("0.5.0"))
        }

        try fm.removeItem(at: executable)
        let rightPlist: NSDictionary = ["CFBundleIdentifier": Updater.bundleIdentifier, "CFBundleShortVersionString": "0.5.0"]
        rightPlist.write(to: temp.appendingPathComponent("Contents/Info.plist"), atomically: true)
        #expect(throws: UpdateError.invalidBundle("The update could not be verified. Your current version is unchanged.")) {
            try Updater.validateBundle(at: temp, expectedVersion: ReleaseVersion("0.5.0"))
        }
    }

    @Test func launchAgentTargetsBundleMatchesOnlyMatchingApp() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent("quickzsh-plist-\(UUID().uuidString)")
        try fm.createDirectory(at: root, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: root) }

        let targetApp = root.appendingPathComponent("QuickZsh.app")
        let otherApp = root.appendingPathComponent("Other/QuickZsh.app")
        let plistFile = root.appendingPathComponent("com.quickzsh.agent.plist")
        let plist: NSDictionary = [
            "Label": ServiceManager.label,
            "ProgramArguments": [targetApp.appendingPathComponent("Contents/MacOS/quickzsh").path, "run"],
        ]
        plist.write(to: plistFile, atomically: true)

        #expect(Updater.launchAgentTargetsBundle(plistPath: plistFile.path, targetApp: targetApp))
        #expect(!Updater.launchAgentTargetsBundle(plistPath: plistFile.path, targetApp: otherApp))
        #expect(!Updater.launchAgentTargetsBundle(plistPath: root.appendingPathComponent("missing.plist").path, targetApp: targetApp))
    }

    @Test func swapScriptSwapsAbortsOnLivePIDAndRollsBackOnFailure() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent("quickzsh-swap-\(UUID().uuidString)")
        try fm.createDirectory(at: root, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: root) }

        let logFile = root.appendingPathComponent("calls.log")
        let recorder = root.appendingPathComponent("record.sh")
        let recorderScript = """
        #!/bin/sh
        echo "$(basename "$0"):$*" >> "\(logFile.path)"
        exit 0
        """
        try Data(recorderScript.utf8).write(to: recorder)
        try fm.setAttributes([.posixPermissions: 0o755], ofItemAtPath: recorder.path)

        let fakeLaunchctl = root.appendingPathComponent("launchctl")
        let fakeOpen = root.appendingPathComponent("open")
        try fm.createSymbolicLink(at: fakeLaunchctl, withDestinationURL: recorder)
        try fm.createSymbolicLink(at: fakeOpen, withDestinationURL: recorder)

        let dead = Process()
        dead.executableURL = URL(fileURLWithPath: "/usr/bin/true")
        try dead.run()
        dead.waitUntilExit()
        let deadPID = dead.processIdentifier

        let target = root.appendingPathComponent("QuickZsh.app")
        let temp1 = root.appendingPathComponent("stage1")
        let staged1 = temp1.appendingPathComponent("QuickZsh.app")
        try fm.createDirectory(at: target, withIntermediateDirectories: true)
        try fm.createDirectory(at: staged1, withIntermediateDirectories: true)
        try Data("v1".utf8).write(to: target.appendingPathComponent("version.txt"))
        try Data("v2".utf8).write(to: staged1.appendingPathComponent("version.txt"))

        let plist = root.appendingPathComponent("com.quickzsh.agent.plist")
        try Data("plist".utf8).write(to: plist)

        let launchAgentArgs = Updater.swapAndRelaunchArguments(
            oldPID: deadPID,
            targetApp: target,
            stagedApp: staged1,
            tempDir: temp1,
            useLaunchAgent: true,
            domainTarget: "gui/501",
            serviceTarget: "gui/501/com.quickzsh.agent",
            plistPath: plist.path,
            waitIterations: 2,
            launchctlPath: fakeLaunchctl.path,
            openPath: fakeOpen.path
        )
        #expect(!launchAgentArgs[1].contains(target.path))
        #expect(!launchAgentArgs[1].contains("com.quickzsh.agent"))
        #expect(launchAgentArgs[1].contains("trap '' HUP TERM"))

        let swap1 = Process()
        swap1.executableURL = URL(fileURLWithPath: "/bin/sh")
        swap1.arguments = launchAgentArgs
        try swap1.run()
        swap1.waitUntilExit()

        #expect(swap1.terminationStatus == 0)
        #expect(try String(contentsOf: target.appendingPathComponent("version.txt"), encoding: .utf8) == "v2")
        #expect(!fm.fileExists(atPath: temp1.path))
        let calls1 = try String(contentsOf: logFile, encoding: .utf8)
        #expect(calls1.contains("launchctl:bootout gui/501/com.quickzsh.agent"))
        #expect(calls1.contains("launchctl:bootstrap gui/501 \(plist.path)"))
        #expect(!calls1.contains("open:"))

        try Data().write(to: logFile)
        let temp2 = root.appendingPathComponent("stage2")
        try fm.createDirectory(at: temp2, withIntermediateDirectories: true)
        let missingStaged = temp2.appendingPathComponent("QuickZsh.app")
        let rollbackArgs = Updater.swapAndRelaunchArguments(
            oldPID: deadPID,
            targetApp: target,
            stagedApp: missingStaged,
            tempDir: temp2,
            useLaunchAgent: false,
            explicitEntry: "/tmp/custom.tsx",
            waitIterations: 2,
            launchctlPath: fakeLaunchctl.path,
            openPath: fakeOpen.path
        )
        let swap2 = Process()
        swap2.executableURL = URL(fileURLWithPath: "/bin/sh")
        swap2.arguments = rollbackArgs
        try swap2.run()
        swap2.waitUntilExit()

        #expect(swap2.terminationStatus != 0)
        #expect(try String(contentsOf: target.appendingPathComponent("version.txt"), encoding: .utf8) == "v2")
        #expect(!fm.fileExists(atPath: temp2.path))
        let calls2 = try String(contentsOf: logFile, encoding: .utf8)
        #expect(!calls2.contains("launchctl:"))
        #expect(calls2.contains("open:-n \(target.path) --args run /tmp/custom.tsx"))

        let sleeper = Process()
        sleeper.executableURL = URL(fileURLWithPath: "/bin/sleep")
        sleeper.arguments = ["10"]
        try sleeper.run()
        defer {
            sleeper.terminate()
            sleeper.waitUntilExit()
        }

        let temp3 = root.appendingPathComponent("stage3")
        let staged3 = temp3.appendingPathComponent("QuickZsh.app")
        try fm.createDirectory(at: staged3, withIntermediateDirectories: true)
        try Data("v3".utf8).write(to: staged3.appendingPathComponent("version.txt"))
        let livePIDArgs = Updater.swapAndRelaunchArguments(
            oldPID: sleeper.processIdentifier,
            targetApp: target,
            stagedApp: staged3,
            tempDir: temp3,
            useLaunchAgent: false,
            waitIterations: 2,
            launchctlPath: fakeLaunchctl.path,
            openPath: fakeOpen.path
        )
        let swap3 = Process()
        swap3.executableURL = URL(fileURLWithPath: "/bin/sh")
        swap3.arguments = livePIDArgs
        try swap3.run()
        swap3.waitUntilExit()

        #expect(swap3.terminationStatus != 0)
        #expect(try String(contentsOf: target.appendingPathComponent("version.txt"), encoding: .utf8) == "v2")
        #expect(!fm.fileExists(atPath: temp3.path))
    }

    @MainActor
    @Test func backgroundCheckThrottlesAndSkipsWhileBusy() async throws {
        let suiteName = "quickzsh-updater-test-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }

        let mockID = UUID().uuidString
        var requestCount = 0
        let payload = """
        {
          "tag_name": "v0.5.0",
          "html_url": "https://github.com/1knth/quickzsh/releases/tag/v0.5.0",
          "draft": false,
          "prerelease": false,
          "assets": [
            {
              "name": "QuickZsh-0.5.0.dmg",
              "browser_download_url": "https://github.com/1knth/quickzsh/releases/download/v0.5.0/QuickZsh-0.5.0.dmg"
            }
          ]
        }
        """
        MockURLProtocol.register(id: mockID) { request in
            requestCount += 1
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, Data(payload.utf8))
        }
        defer { MockURLProtocol.unregister(id: mockID) }

        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [MockURLProtocol.self]
        config.httpAdditionalHeaders = ["X-Mock-ID": mockID]
        let session = URLSession(configuration: config)

        let updater = Updater(
            currentVersion: { "0.4.3" },
            preferBundledBun: { true },
            defaults: defaults,
            session: session
        )

        defaults.set(Date().timeIntervalSince1970, forKey: Updater.lastCheckKey)
        updater.checkInBackgroundIfDue()
        #expect(updater.state == .idle)
        #expect(requestCount == 0)

        defaults.set(Date().timeIntervalSince1970 - Updater.checkInterval - 60, forKey: Updater.lastCheckKey)
        updater.checkInBackgroundIfDue()
        #expect(updater.state == .checking)
        updater.checkInBackgroundIfDue()
        updater.handleMenuAction {}

        let deadline = Date().addingTimeInterval(2)
        while updater.state == .checking, Date() < deadline {
            try await Task.sleep(nanoseconds: 20_000_000)
        }

        if case .available(let release) = updater.state {
            #expect(release.tagName == "v0.5.0")
        } else {
            Issue.record("expected update to become available, got \(updater.state)")
        }
        #expect(requestCount == 1)
    }

    @Test func runCLIHelpAndUnknownOption() {
        var lines: [String] = []
        let helpRC = Updater.runCLI(arguments: ["--help"], write: { lines.append($0) })
        #expect(helpRC == 0)
        #expect(lines == ["Usage: quickzsh update [--check]"])

        let badRC = Updater.runCLI(arguments: ["--bogus"], write: { _ in })
        #expect(badRC == 1)
    }

    @Test func swapScriptRetriesSlowLaunchctlBootstrap() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent("quickzsh-retry-\(UUID().uuidString)")
        try fm.createDirectory(at: root, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: root) }

        let countFile = root.appendingPathComponent("bootstrap-count")
        let logFile = root.appendingPathComponent("calls.log")
        let fakeLaunchctl = root.appendingPathComponent("launchctl")
        let launchctlScript = """
        #!/bin/sh
        echo "launchctl:$*" >> "\(logFile.path)"
        if [ "$1" = "bootstrap" ]; then
          c=0
          [ -f "\(countFile.path)" ] && c=$(cat "\(countFile.path)")
          c=$((c + 1))
          echo "$c" > "\(countFile.path)"
          [ "$c" -lt 12 ] && exit 5
        fi
        exit 0
        """
        try Data(launchctlScript.utf8).write(to: fakeLaunchctl)
        try fm.setAttributes([.posixPermissions: 0o755], ofItemAtPath: fakeLaunchctl.path)

        let fakeOpen = root.appendingPathComponent("open")
        try Data("#!/bin/sh\necho \"open:$*\" >> \"\(logFile.path)\"\nexit 0\n".utf8).write(to: fakeOpen)
        try fm.setAttributes([.posixPermissions: 0o755], ofItemAtPath: fakeOpen.path)

        let dead = Process()
        dead.executableURL = URL(fileURLWithPath: "/usr/bin/true")
        try dead.run()
        dead.waitUntilExit()

        let target = root.appendingPathComponent("QuickZsh.app")
        let temp = root.appendingPathComponent("stage")
        let staged = temp.appendingPathComponent("QuickZsh.app")
        try fm.createDirectory(at: target, withIntermediateDirectories: true)
        try fm.createDirectory(at: staged, withIntermediateDirectories: true)
        try Data("v1".utf8).write(to: target.appendingPathComponent("version.txt"))
        try Data("v2".utf8).write(to: staged.appendingPathComponent("version.txt"))

        let plist = root.appendingPathComponent("com.quickzsh.agent.plist")
        try Data("plist".utf8).write(to: plist)

        let swap = Process()
        swap.executableURL = URL(fileURLWithPath: "/bin/sh")
        swap.arguments = Updater.swapAndRelaunchArguments(
            oldPID: dead.processIdentifier,
            targetApp: target,
            stagedApp: staged,
            tempDir: temp,
            useLaunchAgent: true,
            domainTarget: "gui/501",
            serviceTarget: "gui/501/com.quickzsh.agent",
            plistPath: plist.path,
            waitIterations: 2,
            launchctlPath: fakeLaunchctl.path,
            openPath: fakeOpen.path
        )
        try swap.run()
        swap.waitUntilExit()

        #expect(swap.terminationStatus == 0)
        #expect(try String(contentsOf: target.appendingPathComponent("version.txt"), encoding: .utf8) == "v2")
        let calls = try String(contentsOf: logFile, encoding: .utf8)
        #expect(!calls.contains("open:"))
        let count = try String(contentsOf: countFile, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
        #expect(count == "12")
    }

    @Test func extractFromDMGExtractsSignedAppAndRejectsSymlinkedApp() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent("quickzsh-dmg-test-\(UUID().uuidString)")
        try fm.createDirectory(at: root, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: root) }

        let validSrc = root.appendingPathComponent("valid-src")
        let validApp = validSrc.appendingPathComponent("QuickZsh.app")
        let macOSDir = validApp.appendingPathComponent("Contents/MacOS")
        try fm.createDirectory(at: macOSDir, withIntermediateDirectories: true)
        let executable = macOSDir.appendingPathComponent("quickzsh")
        try Data("#!/bin/sh\nexit 0\n".utf8).write(to: executable)
        try fm.setAttributes([.posixPermissions: 0o755], ofItemAtPath: executable.path)
        let plist: NSDictionary = [
            "CFBundleExecutable": "quickzsh",
            "CFBundleIdentifier": Updater.bundleIdentifier,
            "CFBundleShortVersionString": "0.5.1",
        ]
        plist.write(to: validApp.appendingPathComponent("Contents/Info.plist"), atomically: true)

        let sign = Process()
        sign.executableURL = URL(fileURLWithPath: "/usr/bin/codesign")
        sign.arguments = ["--force", "--sign", "-", validApp.path]
        try sign.run()
        sign.waitUntilExit()
        #expect(sign.terminationStatus == 0)

        let validDMG = root.appendingPathComponent("valid.dmg")
        let makeValid = Process()
        makeValid.executableURL = URL(fileURLWithPath: "/usr/bin/hdiutil")
        makeValid.arguments = ["create", "-quiet", "-ov", "-volname", "QuickZshTest", "-srcfolder", validSrc.path, "-format", "UDZO", validDMG.path]
        try makeValid.run()
        makeValid.waitUntilExit()
        #expect(makeValid.terminationStatus == 0)

        let extractTemp = root.appendingPathComponent("extract-valid")
        try fm.createDirectory(at: extractTemp, withIntermediateDirectories: true)
        let extractedApp = extractTemp.appendingPathComponent("QuickZsh.app")
        try Updater.extractFromDMG(validDMG, to: extractedApp, tempDir: extractTemp)
        try Updater.validateBundle(at: extractedApp, expectedVersion: ReleaseVersion("0.5.1"))

        let symlinkSrc = root.appendingPathComponent("symlink-src")
        try fm.createDirectory(at: symlinkSrc, withIntermediateDirectories: true)
        try fm.createSymbolicLink(atPath: symlinkSrc.appendingPathComponent("QuickZsh.app").path, withDestinationPath: "/Applications")

        let symlinkDMG = root.appendingPathComponent("symlink.dmg")
        let makeSymlink = Process()
        makeSymlink.executableURL = URL(fileURLWithPath: "/usr/bin/hdiutil")
        makeSymlink.arguments = ["create", "-quiet", "-ov", "-volname", "QuickZshBad", "-srcfolder", symlinkSrc.path, "-format", "UDZO", symlinkDMG.path]
        try makeSymlink.run()
        makeSymlink.waitUntilExit()
        #expect(makeSymlink.terminationStatus == 0)

        let badTemp = root.appendingPathComponent("extract-bad")
        try fm.createDirectory(at: badTemp, withIntermediateDirectories: true)
        #expect(throws: UpdateError.invalidBundle("The update could not be verified. Your current version is unchanged.")) {
            try Updater.extractFromDMG(symlinkDMG, to: badTemp.appendingPathComponent("QuickZsh.app"), tempDir: badTemp)
        }
    }

    @MainActor
    @Test func alertRunLoopPresentationDoesNotStallMainQueue() async {
        var drainedWhileModal = false
        await withCheckedContinuation { continuation in
            DispatchQueue.main.async {
                Updater.presentOnRunLoop {
                    DispatchQueue.main.async {
                        drainedWhileModal = true
                    }
                    let deadline = Date().addingTimeInterval(0.3)
                    while !drainedWhileModal, Date() < deadline {
                        RunLoop.current.run(mode: .modalPanel, before: Date().addingTimeInterval(0.01))
                    }
                    continuation.resume()
                }
            }
        }
        #expect(drainedWhileModal)
    }
}

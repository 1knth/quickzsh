import AppKit
import CoreGraphics
import Foundation

struct TrackState: Equatable {
    var trackKey: String = ""
    var title: String = ""
    var artist: String = ""
    var isPlaying: Bool = false
    var progressMs: Double = 0
    var durationMs: Double = 0
    var fetchedAt: CFTimeInterval = 0
    var artURL: String = ""
    var volume: Int = -1
    var supportsVolume: Bool = true
    var accent: NSColor = IslandPalette.spotifyGreen

    var hasTrack: Bool { !trackKey.isEmpty }

    func currentProgressMs(now: CFTimeInterval = CACurrentMediaTime()) -> Double {
        guard durationMs > 0 else { return 0 }
        let raw = isPlaying ? progressMs + (now - fetchedAt) * 1000.0 : progressMs
        return max(0, min(durationMs, raw))
    }

    func progressFraction(now: CFTimeInterval = CACurrentMediaTime()) -> CGFloat {
        guard durationMs > 0 else { return 0 }
        return CGFloat(currentProgressMs(now: now) / durationMs)
    }
}

private actor SpotifyTokenStore {
    private var secretsPath: String
    private let tokenCachePath: String
    private let session: URLSession
    private var accessToken: String = ""
    private var tokenExpiry: TimeInterval = 0
    private var cachedEnvMtime: TimeInterval = -1
    private var cachedEnv: [String: String]?

    init(secretsPath: String, tokenCachePath: String, session: URLSession) {
        self.secretsPath = secretsPath
        self.tokenCachePath = tokenCachePath
        self.session = session
        if let cached = Self.readCachedToken(at: tokenCachePath) {
            self.accessToken = cached.token
            self.tokenExpiry = cached.expiry
        }
    }

    func updateSecretsPath(_ next: String) -> Bool {
        guard next != secretsPath else { return false }
        secretsPath = next
        cachedEnvMtime = -1
        cachedEnv = nil
        invalidate()
        return true
    }

    func invalidate() {
        accessToken = ""
        tokenExpiry = 0
        try? FileManager.default.removeItem(atPath: tokenCachePath)
    }

    func validToken() async -> String? {
        if !accessToken.isEmpty && Date().timeIntervalSince1970 < tokenExpiry {
            return accessToken
        }
        if let cached = Self.readCachedToken(at: tokenCachePath) {
            accessToken = cached.token
            tokenExpiry = cached.expiry
            return accessToken
        }
        guard let env = parseEnvFile(secretsPath),
              let clientID = env["CLIENT_ID"], !clientID.isEmpty,
              let clientSecret = env["CLIENT_SECRET"], !clientSecret.isEmpty,
              let refreshToken = env["REFRESH_TOKEN"], !refreshToken.isEmpty else {
            return nil
        }

        var req = URLRequest(url: URL(string: "https://accounts.spotify.com/api/token")!)
        req.httpMethod = "POST"
        let basic = Data("\(clientID):\(clientSecret)".utf8).base64EncodedString()
        req.setValue("Basic \(basic)", forHTTPHeaderField: "Authorization")
        req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        var comps = URLComponents()
        comps.queryItems = [
            URLQueryItem(name: "grant_type", value: "refresh_token"),
            URLQueryItem(name: "refresh_token", value: refreshToken)
        ]
        req.httpBody = comps.percentEncodedQuery?.data(using: .utf8)

        guard let (data, resp) = try? await session.data(for: req),
              let http = resp as? HTTPURLResponse, http.statusCode == 200,
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let tok = json["access_token"] as? String, !tok.isEmpty else {
            return nil
        }
        let expiresIn = (json["expires_in"] as? Double) ?? 3600
        let expiry = Date().timeIntervalSince1970 + expiresIn - 60
        accessToken = tok
        tokenExpiry = expiry

        let payload = "\(tok) \(Int(expiry))\n"
        FileManager.default.createFile(
            atPath: tokenCachePath,
            contents: payload.data(using: .utf8),
            attributes: [.posixPermissions: 0o600]
        )
        return tok
    }

    private static func readCachedToken(at path: String) -> (token: String, expiry: TimeInterval)? {
        guard let text = try? String(contentsOfFile: path, encoding: .utf8) else { return nil }
        let parts = text.trimmingCharacters(in: .whitespacesAndNewlines).split(separator: " ")
        guard parts.count >= 2, let exp = TimeInterval(parts[1]), Date().timeIntervalSince1970 < exp else {
            return nil
        }
        return (String(parts[0]), exp)
    }

    private func parseEnvFile(_ path: String) -> [String: String]? {
        var st = stat()
        guard stat(path, &st) == 0 else {
            cachedEnvMtime = -1
            cachedEnv = nil
            return nil
        }
        let mtime = Double(st.st_mtimespec.tv_sec) + Double(st.st_mtimespec.tv_nsec) * 1e-9
        if mtime == cachedEnvMtime {
            return cachedEnv
        }
        guard let text = try? String(contentsOfFile: path, encoding: .utf8) else { return nil }
        var out: [String: String] = [:]
        for rawLine in text.components(separatedBy: .newlines) {
            let line = rawLine.trimmingCharacters(in: .whitespaces)
            if line.isEmpty || line.hasPrefix("#") { continue }
            let clean = line.hasPrefix("export ") ? String(line.dropFirst(7)) : line
            guard let eq = clean.firstIndex(of: "=") else { continue }
            let key = clean[..<eq].trimmingCharacters(in: .whitespaces)
            var val = clean[clean.index(after: eq)...].trimmingCharacters(in: .whitespaces)
            if (val.hasPrefix("\"") && val.hasSuffix("\"")) || (val.hasPrefix("'") && val.hasSuffix("'")) {
                val = String(val.dropFirst().dropLast())
            }
            out[key] = val
        }
        cachedEnvMtime = mtime
        cachedEnv = out
        return out
    }
}

final class SpotifyService: @unchecked Sendable {
    var state = TrackState()
    var albumArt: CGImage?
    var onChange: ((_ trackChanged: Bool) -> Void)?
    var onNotice: ((String) -> Void)?

    private let session: URLSession
    private let tokenStore: SpotifyTokenStore
    private var pollTimer: Timer?
    private var lastArtURL: String = ""
    private var lastVolumePushAt: CFTimeInterval = 0
    private var isDraggingVolume = false
    private var pendingVolume: Int?
    private var volumeInFlight = false
    private var pollInFlight = false
    private var spotifyObserver: NSObjectProtocol?
    private var wakeObserver: NSObjectProtocol?

    init(envPath: String? = nil) {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = 8
        cfg.timeoutIntervalForResource = 12
        self.session = URLSession(configuration: cfg)
        let secretsPath = Self.resolveSecretsPath(envPath)
        let tokenCachePath = "\(NSTemporaryDirectory())quickzsh-spotify-\(getuid()).token"
        self.tokenStore = SpotifyTokenStore(secretsPath: secretsPath, tokenCachePath: tokenCachePath, session: session)
    }

    func configure(envPath: String?) {
        let next = Self.resolveSecretsPath(envPath)
        Task { [weak self] in
            guard let self else { return }
            if await self.tokenStore.updateSecretsPath(next) {
                await MainActor.run { self.poll(force: true) }
            }
        }
    }

    private static func resolveSecretsPath(_ envPath: String?) -> String {
        let fm = FileManager.default
        let home = fm.homeDirectoryForCurrentUser.path
        if let envPath, !envPath.isEmpty {
            return envPath.hasPrefix("~/") ? home + String(envPath.dropFirst()) : envPath
        }
        let appEnv = "\(home)/.config/quickzsh/.env"
        if fm.fileExists(atPath: appEnv) {
            return appEnv
        }
        return "\(home)/.config/.env"
    }

    func start() {
        poll()
        pollTimer?.invalidate()
        pollTimer = Timer.scheduledTimer(withTimeInterval: 15.0, repeats: true) { [weak self] _ in
            self?.poll()
        }

        spotifyObserver = DistributedNotificationCenter.default().addObserver(
            forName: NSNotification.Name("com.spotify.client.PlaybackStateChanged"),
            object: nil,
            queue: .main
        ) { [weak self] _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.12) {
                self?.poll(force: true)
            }
        }

        wakeObserver = NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.didWakeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) {
                self?.poll(force: true)
            }
        }
    }

    func stop() {
        pollTimer?.invalidate()
        pollTimer = nil
        if let spotifyObserver { DistributedNotificationCenter.default().removeObserver(spotifyObserver) }
        if let wakeObserver { NSWorkspace.shared.notificationCenter.removeObserver(wakeObserver) }
    }

    func poll(force: Bool = false) {
        if pollInFlight && !force { return }
        pollInFlight = true
        Task { [weak self] in
            await self?.fetchPlayer()
        }
    }

    func togglePlayPause() {
        let saved = state
        let now = CACurrentMediaTime()
        let currentPos = state.currentProgressMs(now: now)
        state.isPlaying.toggle()
        state.progressMs = currentPos
        state.fetchedAt = now
        onChange?(false)

        let endpoint = saved.isPlaying ? "/me/player/pause" : "/me/player/play"
        Task { [weak self] in
            guard let self else { return }
            let result = await self.apiRequest(method: "PUT", path: endpoint)
            await MainActor.run {
                if result.ok {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { self.poll(force: true) }
                } else {
                    self.state = saved
                    self.onChange?(false)
                    if result.status == 403 && result.error.contains("Restriction") {
                        self.poll(force: true)
                    } else if !result.error.isEmpty {
                        self.onNotice?(result.error)
                    }
                }
            }
        }
    }

    func nextTrack() {
        sendSimpleCommand(method: "POST", path: "/me/player/next")
    }

    func previousTrack() {
        sendSimpleCommand(method: "POST", path: "/me/player/previous")
    }

    func seek(toMs ms: Double) {
        let clamped = max(0, min(state.durationMs, ms))
        let saved = state
        state.progressMs = clamped
        state.fetchedAt = CACurrentMediaTime()
        onChange?(false)

        let posInt = Int(clamped.rounded())
        Task { [weak self] in
            guard let self else { return }
            let result = await self.apiRequest(method: "PUT", path: "/me/player/seek?position_ms=\(posInt)")
            await MainActor.run {
                if result.ok {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { self.poll(force: true) }
                } else {
                    self.state = saved
                    self.onChange?(false)
                    if !result.error.isEmpty { self.onNotice?(result.error) }
                }
            }
        }
    }

    func beginVolumeDrag() {
        isDraggingVolume = true
    }

    func setVolume(_ percent: Int) {
        let clamped = max(0, min(100, percent))
        state.volume = clamped
        lastVolumePushAt = CACurrentMediaTime()
        pendingVolume = clamped
        drainVolumeQueue()
    }

    func endVolumeDrag() {
        isDraggingVolume = false
        lastVolumePushAt = CACurrentMediaTime()
        drainVolumeQueue()
    }

    private func drainVolumeQueue() {
        guard !volumeInFlight, let target = pendingVolume else { return }
        volumeInFlight = true
        pendingVolume = nil
        Task { [weak self] in
            guard let self else { return }
            let result = await self.apiRequest(method: "PUT", path: "/me/player/volume?volume_percent=\(target)")
            try? await Task.sleep(nanoseconds: 140_000_000)
            await MainActor.run {
                self.volumeInFlight = false
                self.lastVolumePushAt = CACurrentMediaTime()
                if !result.ok && !result.error.isEmpty {
                    self.onNotice?(result.error)
                }
                if self.pendingVolume != nil {
                    self.drainVolumeQueue()
                }
            }
        }
    }

    private func sendSimpleCommand(method: String, path: String) {
        Task { [weak self] in
            guard let self else { return }
            let result = await self.apiRequest(method: method, path: path)
            await MainActor.run {
                if result.ok {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { self.poll(force: true) }
                } else if !result.error.isEmpty {
                    self.onNotice?(result.error)
                }
            }
        }
    }

    private func fetchPlayer() async {
        defer {
            DispatchQueue.main.async { [weak self] in self?.pollInFlight = false }
        }
        guard let token = await tokenStore.validToken() else {
            await clearIfStale()
            return
        }
        var req = URLRequest(url: URL(string: "https://api.spotify.com/v1/me/player")!)
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")

        guard let (data, resp) = try? await session.data(for: req),
              let http = resp as? HTTPURLResponse else {
            await clearIfStale()
            return
        }

        if http.statusCode == 204 {
            await MainActor.run {
                let hadTrack = self.state.hasTrack
                self.state = TrackState()
                self.albumArt = nil
                self.lastArtURL = ""
                if hadTrack { self.onChange?(true) }
            }
            return
        }
        if http.statusCode == 401 {
            await tokenStore.invalidate()
            await clearIfStale()
            return
        }
        guard http.statusCode == 200 else {
            await clearIfStale()
            return
        }

        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let item = json["item"] as? [String: Any],
              let rawName = item["name"] as? String else {
            await MainActor.run {
                let hadTrack = self.state.hasTrack
                self.state = TrackState()
                self.albumArt = nil
                self.lastArtURL = ""
                if hadTrack { self.onChange?(true) }
            }
            return
        }

        let id = (item["id"] as? String) ?? (item["uri"] as? String) ?? rawName
        let artists = item["artists"] as? [[String: Any]] ?? []
        let rawArtist = (artists.first?["name"] as? String) ?? ""
        let isPlaying = (json["is_playing"] as? Bool) ?? false
        let progressMs = (json["progress_ms"] as? Double) ?? Double((json["progress_ms"] as? Int) ?? 0)
        let durationMs = (item["duration_ms"] as? Double) ?? Double((item["duration_ms"] as? Int) ?? 0)
        let album = item["album"] as? [String: Any]
        let images = album?["images"] as? [[String: Any]] ?? []
        let artURL = (images.count > 1 ? images[1]["url"] as? String : nil) ?? (images.first?["url"] as? String) ?? ""
        let device = json["device"] as? [String: Any]
        let devVol = (device?["volume_percent"] as? Int) ?? -1
        let devSup = (device?["supports_volume"] as? Bool) ?? true

        let title = Self.cleanText(rawName)
        let artist = Self.cleanText(rawArtist)
        let key = "\(id)|\(artURL)"
        let fetchedNow = CACurrentMediaTime()

        let currentLastArt = await MainActor.run { self.lastArtURL }
        let needArt = !artURL.isEmpty && artURL != currentLastArt
        var downloadedArt: CGImage?
        var extractedAccent: NSColor?
        if needArt, let url = URL(string: artURL), let (imgData, _) = try? await session.data(from: url),
           let source = CGImageSourceCreateWithData(imgData as CFData, nil),
           let cg = CGImageSourceCreateImageAtIndex(source, 0, nil) {
            downloadedArt = cg
            extractedAccent = Self.extractAccent(from: cg)
        }

        let finalArt = downloadedArt
        let finalAccent = extractedAccent
        await MainActor.run {
            let trackChanged = self.state.trackKey != key
            let allowVolumeUpdate = !self.isDraggingVolume && (fetchedNow - self.lastVolumePushAt) > 3.5

            self.state.trackKey = key
            self.state.title = title
            self.state.artist = artist
            self.state.isPlaying = isPlaying
            self.state.progressMs = progressMs
            self.state.durationMs = durationMs
            self.state.fetchedAt = fetchedNow
            self.state.artURL = artURL
            if allowVolumeUpdate {
                self.state.volume = devVol
                self.state.supportsVolume = devSup
            }
            if let finalArt {
                self.albumArt = finalArt
                self.lastArtURL = artURL
            }
            if let finalAccent {
                self.state.accent = finalAccent
            }
            self.onChange?(trackChanged)
        }
    }

    private func clearIfStale() async {
        await MainActor.run {
            if self.state.hasTrack && (CACurrentMediaTime() - self.state.fetchedAt) > 120 {
                self.state = TrackState()
                self.albumArt = nil
                self.lastArtURL = ""
                self.onChange?(true)
            }
        }
    }

    private func apiRequest(method: String, path: String) async -> (ok: Bool, status: Int, error: String) {
        for attempt in 0..<2 {
            guard let token = await tokenStore.validToken() else {
                return (false, 0, "Spotify sign-in failed")
            }
            guard let url = URL(string: "https://api.spotify.com/v1\(path)") else {
                return (false, 0, "Invalid Spotify URL")
            }
            var req = URLRequest(url: url)
            req.httpMethod = method
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            req.setValue("0", forHTTPHeaderField: "Content-Length")
            guard let (data, resp) = try? await session.data(for: req),
                  let http = resp as? HTTPURLResponse else {
                return (false, 0, "Spotify network error")
            }
            if http.statusCode == 401 && attempt == 0 {
                await tokenStore.invalidate()
                continue
            }
            if (200..<300).contains(http.statusCode) {
                return (true, http.statusCode, "")
            }
            let errObj = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["error"] as? [String: Any]
            let msg = (errObj?["message"] as? String) ?? (errObj?["reason"] as? String) ?? "Spotify error \(http.statusCode)"
            return (false, http.statusCode, msg)
        }
        return (false, 401, "Spotify sign-in failed")
    }

    static func cleanText(_ text: String) -> String {
        var scalars: [UnicodeScalar] = []
        for s in text.unicodeScalars {
            let v = s.value
            if v == 0xFE0F || (v >= 0x2300 && v <= 0x23FF) || (v >= 0x0250 && v <= 0x02FF) { continue }
            if s.properties.generalCategory == .otherSymbol
                || s.properties.generalCategory == .modifierSymbol
                || s.properties.generalCategory == .mathSymbol {
                continue
            }
            scalars.append(s)
        }
        var out = String(String.UnicodeScalarView(scalars))
        while out.contains("  ") { out = out.replacingOccurrences(of: "  ", with: " ") }
        let trailing = CharacterSet(charactersIn: " \t-–—~·•")
        out = out.trimmingCharacters(in: trailing)
        return out.isEmpty ? text.trimmingCharacters(in: .whitespaces) : out
    }

    static func extractAccent(from image: CGImage) -> NSColor {
        let size = 24
        var bytes = [UInt8](repeating: 0, count: size * size * 4)
        guard let ctx = CGContext(
            data: &bytes,
            width: size,
            height: size,
            bitsPerComponent: 8,
            bytesPerRow: size * 4,
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ) else {
            return IslandPalette.spotifyGreen
        }
        ctx.interpolationQuality = .low
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: size, height: size))

        struct Bucket {
            var count: Double = 0
            var r: Double = 0
            var g: Double = 0
            var b: Double = 0
        }
        var buckets: [Int: Bucket] = [:]
        for i in stride(from: 0, to: bytes.count, by: 4) {
            let r = Double(bytes[i])
            let g = Double(bytes[i + 1])
            let b = Double(bytes[i + 2])
            let key = (Int(r) >> 5) << 6 | (Int(g) >> 5) << 3 | (Int(b) >> 5)
            var bucket = buckets[key] ?? Bucket()
            bucket.count += 1
            bucket.r += r
            bucket.g += g
            bucket.b += b
            buckets[key] = bucket
        }

        var bestScore: Double = 0
        var bestR: Double = 30
        var bestG: Double = 215
        var bestB: Double = 96

        for bucket in buckets.values where bucket.count > 0 {
            let r = bucket.r / bucket.count
            let g = bucket.g / bucket.count
            let b = bucket.b / bucket.count
            let mx = max(r, g, b)
            let mn = min(r, g, b)
            let sat = mx > 0 ? (mx - mn) / mx : 0
            let score = bucket.count * (sat + 0.08) * (mx > 40 ? 1.0 : 0.2)
            if score > bestScore {
                bestScore = score
                bestR = r
                bestG = g
                bestB = b
            }
        }

        let mx = max(1, bestR, bestG, bestB)
        let k = 235.0 / mx
        var r = bestR * k
        var g = bestG * k
        var b = bestB * k
        let lum = 0.299 * r + 0.587 * g + 0.114 * b
        if lum < 150 {
            let t = (150 - lum) / (255 - lum)
            r += (255 - r) * t
            g += (255 - g) * t
            b += (255 - b) * t
        }
        return NSColor(
            srgbRed: CGFloat(min(255, max(0, r)) / 255.0),
            green: CGFloat(min(255, max(0, g)) / 255.0),
            blue: CGFloat(min(255, max(0, b)) / 255.0),
            alpha: 1.0
        )
    }
}

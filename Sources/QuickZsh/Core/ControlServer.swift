import Darwin
import Foundation

final class ControlServer {
    static var socketPath: String {
        "\(NSTemporaryDirectory())quickzsh-\(getuid()).sock"
    }

    private var fd: Int32 = -1
    private var source: DispatchSourceRead?
    private let handler: ([String], @escaping (String) -> Void) -> Void

    init(handler: @escaping ([String], @escaping (String) -> Void) -> Void) {
        self.handler = handler
    }

    deinit {
        stop()
    }

    func start() {
        let path = Self.socketPath
        unlink(path)

        let sock = socket(AF_UNIX, SOCK_STREAM, 0)
        guard sock >= 0 else { return }

        var addr = sockaddr_un()
        addr.sun_family = sa_family_t(AF_UNIX)
        let bytes = Array(path.utf8)
        guard bytes.count < MemoryLayout.size(ofValue: addr.sun_path) else {
            close(sock)
            return
        }
        withUnsafeMutablePointer(to: &addr.sun_path) { ptr in
            ptr.withMemoryRebound(to: UInt8.self, capacity: bytes.count + 1) { dst in
                for i in 0..<bytes.count { dst[i] = bytes[i] }
                dst[bytes.count] = 0
            }
        }

        let bindRes = withUnsafePointer(to: &addr) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                bind(sock, $0, socklen_t(MemoryLayout<sockaddr_un>.size))
            }
        }
        guard bindRes == 0, listen(sock, 16) == 0 else {
            close(sock)
            return
        }
        _ = fcntl(sock, F_SETFL, O_NONBLOCK)
        self.fd = sock

        let src = DispatchSource.makeReadSource(fileDescriptor: sock, queue: .main)
        src.setEventHandler { [weak self] in
            self?.acceptClient()
        }
        src.resume()
        self.source = src
    }

    func stop() {
        source?.cancel()
        source = nil
        if fd >= 0 {
            close(fd)
            fd = -1
        }
        unlink(Self.socketPath)
    }

    private func acceptClient() {
        guard fd >= 0 else { return }
        let client = accept(fd, nil, nil)
        guard client >= 0 else { return }
        _ = fcntl(client, F_SETFL, 0)
        var tv = timeval(tv_sec: 0, tv_usec: 500_000)
        setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, &tv, socklen_t(MemoryLayout<timeval>.size))

        var buf = [UInt8](repeating: 0, count: 2048)
        let n = read(client, &buf, buf.count - 1)
        guard n > 0 else {
            close(client)
            return
        }
        let cmd = String(bytes: buf[0..<n], encoding: .utf8)?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let parts = cmd.split(separator: " ").map(String.init)
        handler(parts) { reply in
            let out = reply.hasSuffix("\n") ? reply : reply + "\n"
            _ = out.withCString { cstr in
                write(client, cstr, strlen(cstr))
            }
            close(client)
        }
    }

    static func send(_ args: [String]) -> Int32 {
        let path = socketPath
        let sock = socket(AF_UNIX, SOCK_STREAM, 0)
        guard sock >= 0 else { return 1 }
        defer { close(sock) }

        var addr = sockaddr_un()
        addr.sun_family = sa_family_t(AF_UNIX)
        let bytes = Array(path.utf8)
        guard bytes.count < MemoryLayout.size(ofValue: addr.sun_path) else { return 1 }
        withUnsafeMutablePointer(to: &addr.sun_path) { ptr in
            ptr.withMemoryRebound(to: UInt8.self, capacity: bytes.count + 1) { dst in
                for i in 0..<bytes.count { dst[i] = bytes[i] }
                dst[bytes.count] = 0
            }
        }

        let connRes = withUnsafePointer(to: &addr) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                connect(sock, $0, socklen_t(MemoryLayout<sockaddr_un>.size))
            }
        }
        guard connRes == 0 else { return 1 }

        let payload = args.joined(separator: " ") + "\n"
        _ = payload.withCString { write(sock, $0, strlen($0)) }

        var buf = [UInt8](repeating: 0, count: 4096)
        while true {
            let n = read(sock, &buf, buf.count)
            if n <= 0 { break }
            if let text = String(bytes: buf[0..<n], encoding: .utf8) {
                print(text, terminator: "")
            }
        }
        return 0
    }
}

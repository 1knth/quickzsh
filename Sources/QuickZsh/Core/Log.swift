import Foundation

enum Log {
    static func write(_ level: String, _ message: String) {
        FileHandle.standardError.write(Data(line(level, message).utf8))
    }

    static func line(_ level: String, _ message: String, at date: Date = .now, in timeZone: TimeZone = .current) -> String {
        let style = Date.ISO8601FormatStyle(timeZone: timeZone)
            .year().month().day()
            .dateTimeSeparator(.space)
            .time(includingFractionalSeconds: false)
        return "\(date.formatted(style)) [quickzsh:\(level)] \(message)\n"
    }
}

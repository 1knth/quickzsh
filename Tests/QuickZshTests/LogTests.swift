import Foundation
import Testing
@testable import QuickZsh

@Suite("Log")
struct LogTests {
    @Test func startsEachLineWithTheLocalDateAndTime() throws {
        let newYork = try #require(TimeZone(identifier: "America/New_York"))
        let line = Log.line("warn", "Theme failed", at: Date(timeIntervalSince1970: 1_798_440_319), in: newYork)
        #expect(line == "2026-12-28 01:45:19 [quickzsh:warn] Theme failed\n")
    }
}

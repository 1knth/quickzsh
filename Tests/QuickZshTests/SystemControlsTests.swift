import Foundation
import Testing
@testable import QuickZsh

@Suite("SystemControls")
struct SystemControlsTests {
    @Test func decodesControlMessages() throws {
        let json = #"{"type":"control","control":"brightness","value":62.5}"#
        let command = try FastRuntimeDecoder.decodeMessage(Data(json.utf8)).controlCommand
        #expect(command?.control == "brightness")
        #expect(command?.value == 62.5)
    }

    @Test func turnsSignalStrengthIntoPercent() {
        #expect(SystemControls.signalPercent(rssi: -40) == 100)
        #expect(SystemControls.signalPercent(rssi: -69) == 62)
        #expect(SystemControls.signalPercent(rssi: -120) == 0)
        #expect(SystemControls.signalPercent(rssi: 0) == 0)
    }

    @Test func leavesOutControlsTheMacDoesNotHave() throws {
        let snapshot = ControlsSnapshot(keepAwake: false, outputs: [], outputId: 0)
        let json = String(decoding: try JSONEncoder().encode(snapshot), as: UTF8.self)
        #expect(!json.contains("brightness"))
        #expect(!json.contains("trueTone"))
    }
}

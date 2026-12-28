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

    @Test func decodesMenuBarWindowManagers() throws {
        let withoutWMs = #"{"type":"menuBar","menuBarIcon":true,"themes":[{"id":"home","name":"Home","active":true}]}"#
        let decodedWithout = try FastRuntimeDecoder.decodeMessage(Data(withoutWMs.utf8))
        #expect(decodedWithout.menuBarIcon == true)
        #expect(decodedWithout.themes?.count == 1)
        #expect(decodedWithout.windowManagers == nil)

        let withWMs = #"{"type":"menuBar","menuBarIcon":true,"themes":[],"windowManagers":[{"id":"aerospace","name":"AeroSpace","active":true},{"id":"none","name":"None","active":false}]}"#
        let decodedWith = try FastRuntimeDecoder.decodeMessage(Data(withWMs.utf8))
        #expect(decodedWith.windowManagers?.count == 2)
        #expect(decodedWith.windowManagers?.first?.id == "aerospace")
        #expect(decodedWith.windowManagers?.first?.active == true)
        #expect(decodedWith.windowManagers?.last?.id == "none")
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

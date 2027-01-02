import XCTest
// Throwaway, never merged: the phone's own photo library and its own square crop, tapped like a person does, on the tiny page of trial.tsx.
final class PickerUITests: XCTestCase {
  func testPick() throws {
    continueAfterFailure = true
    let app = XCUIApplication(bundleIdentifier: "com.growthproject.app")
    app.launch()
    sleep(4)
    let rounds = Int(ProcessInfo.processInfo.environment["ROUNDS"] ?? "") ?? 12
    for round in 0..<rounds { for what in ["chat", "profile"] { one(app, what, round) } }
  }
  func shot(_ name: String) { let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }
  func one(_ app: XCUIApplication, _ what: String, _ round: Int) {
    let button = app.buttons["pick-\(what)"].firstMatch
    guard button.waitForExistence(timeout: 30) else { NSLog("PICK \(what) \(round) no button"); NSLog("%@", app.debugDescription); return }
    button.tap()
    let photos = app.images.matching(NSPredicate(format: "identifier == 'PXGGridLayout-Info' OR label BEGINSWITH 'Photo,' OR label BEGINSWITH 'Screenshot,'"))
    guard photos.firstMatch.waitForExistence(timeout: 40) else { NSLog("PICK \(what) \(round) no photo in the library"); if round == 0 { NSLog("%@", app.debugDescription) }; shot("\(what)-\(round)-library"); leave(app); return }
    let count = photos.count; let photo = photos.element(boundBy: count - 1 - (round % count)); let name = photo.label
    if photo.isHittable { photo.tap() } else { photo.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
    if what == "profile" {
      let choose = app.buttons.matching(NSPredicate(format: "label IN {'Choose', 'Done', 'Use Photo'}")).firstMatch
      if choose.waitForExistence(timeout: 20) { if round == 0 { sleep(1); shot("profile-crop") }; choose.tap() } else { NSLog("PICK \(what) \(round) no Choose"); if round == 0 { NSLog("%@", app.debugDescription) }; shot("\(what)-\(round)-crop"); leave(app); return }
    }
    let state = app.staticTexts.matching(identifier: "state").firstMatch
    let end = Date().addingTimeInterval(75); var said = ""
    while Date() < end { said = state.exists ? state.label : ""; if said.contains("RESULT") { break }; usleep(300_000) }
    NSLog("PICK \(what) \(round) of \(count) [\(name)] -> \(said)")
  }
  func leave(_ app: XCUIApplication) { let c = app.buttons["Cancel"].firstMatch; if c.exists { c.tap() }; sleep(2) }
}

import XCTest

/// 시뮬레이터 홈 화면에 위젯을 놓고 체크해 본다. 가짜 서버가 떠 있어야 한다: node android/mock/server.js 8099
final class HomeTests: XCTestCase {
    private let home = XCUIApplication(bundleIdentifier: "com.apple.springboard"), app = XCUIApplication()
    private func plans() throws -> [String] {
        let v = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(string: "http://localhost:8099/mock")!)) as! [String: Any]
        return v["plans"] as! [String]
    }
    private func shot(_ name: String) { try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(filePath: "/tmp/gps-home/\(name).png")) }
    private func found(_ e: XCUIElement, _ what: String, _ t: TimeInterval = 20) throws -> XCUIElement {
        if e.waitForExistence(timeout: t) { return e }
        shot("fail"); print("TREE \(what)\n" + home.debugDescription); XCTFail("없음: \(what)"); return e
    }

    private func login() {
        continueAfterFailure = false
        try? FileManager.default.createDirectory(atPath: "/tmp/gps-home", withIntermediateDirectories: true)
        app.launch()
        let field = app.textFields.firstMatch
        if field.waitForExistence(timeout: 10) { field.tap(); field.typeText("http://localhost:8099"); app.buttons["열기"].tap() }
        // 웹 화면은 로그인했다고 알리지 않는다. 쿠키가 바뀐 것만 보고 위젯에 넘어가야 한다.
        let button = app.webViews.buttons["로그인"]; XCTAssertTrue(button.waitForExistence(timeout: 30))
        for _ in 0..<5 where !app.webViews.staticTexts["로그인됨"].exists { sleep(2); button.tap(); _ = app.webViews.staticTexts["로그인됨"].waitForExistence(timeout: 4) } // 창이 닫히는 동안의 누르기는 먹지 않는다
        sleep(5); shot("1-app"); XCTAssertTrue(app.webViews.staticTexts["로그인됨"].exists)
    }

    /// 첨부는 로그인해야 보인다. 브라우저로 보내지 않고 앱 안에서 연다.
    func testAttachmentOpensInApp() throws {
        login(); app.webViews.links["사진"].tap()
        let title = app.navigationBars.matching(NSPredicate(format: "identifier CONTAINS 'run' OR label CONTAINS 'run'")).firstMatch
        if !title.waitForExistence(timeout: 15) { shot("fail"); print("TREE 사진\n" + app.debugDescription); XCTFail("사진이 앱 안에서 열려야 한다") }
    }
    func testCheckOnHomeScreen() throws {
        login()
        XCUIDevice.shared.press(.home); sleep(2)
        home.coordinate(withNormalizedOffset: .init(dx: 0.5, dy: 0.62)).press(forDuration: 2); sleep(1); shot("2-edit")
        try found(home.buttons["Edit"], "Edit").tap(); sleep(1)
        try found(home.buttons["Add Widget"], "Add Widget").tap(); sleep(2); shot("3-gallery")
        let search = try found(home.searchFields.firstMatch, "search"); search.tap(); search.typeText("GPS"); sleep(2); shot("4-search")
        try found(home.collectionViews.cells.matching(NSPredicate(format: "label CONTAINS 'GPS'")).firstMatch, "GPS cell").tap(); sleep(3); shot("5-pages")
        for _ in 0..<3 { home.swipeLeft(); sleep(1) } // 목표 한눈에 세 크기 다음이 작은 다음 단계
        shot("6-next")
        try found(home.buttons.matching(NSPredicate(format: "label ENDSWITH 'Add Widget'")).firstMatch, "Add").tap(); sleep(2)
        XCUIDevice.shared.press(.home); sleep(8); shot("7-home")

        XCTAssertTrue(try plans().contains("p2 doing"))
        // 체크 칸은 스위치로 나온다. 읽어 주는 이름이 계획 제목이어야 한다.
        try found(home.switches["5km를 멈추지 않고 달리기"], "체크 칸").tap(); usleep(700_000); shot("8-tapped")
        for _ in 0..<15 where try !plans().contains("p2 done") { sleep(1) }
        shot("9-after")
        XCTAssertTrue(try plans().contains("p2 done"), "위젯에서 누른 체크가 서버에 닿아야 한다")
    }
}

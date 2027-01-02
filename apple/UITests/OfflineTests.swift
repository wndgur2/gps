import XCTest

/// 한 번 열어 둔 앱은 서버에 닿지 않아도 새로 열려야 한다. 진짜 서버와 진짜 웹 앱으로 본다: node apple/UITests/real.mjs
final class OfflineTests: XCTestCase {
    private let app = XCUIApplication()
    private func serve(_ to: String) throws { _ = try Data(contentsOf: URL(string: "http://localhost:8097/\(to)")!) }
    private func need(_ e: XCUIElement, _ what: String, _ t: TimeInterval = 30) {
        if e.waitForExistence(timeout: t) { return }
        add(XCTAttachment(screenshot: XCUIScreen.main.screenshot())); print("TREE \(what)\n" + app.debugDescription); XCTFail("없음: \(what)")
    }
    /// 글자는 아이폰에서는 이름에, Mac에서는 값에 나온다. 값이 숫자인 요소도 있어서 값은 글자에서만 본다.
    private func seeGoal(_ what: String) {
        let title = "끊겨도 보이는 목표", end = Date() + 40
        let named = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", title)).firstMatch, text = app.webViews.staticTexts.matching(NSPredicate(format: "value CONTAINS %@", title)).firstMatch
        while !named.exists, !text.exists, Date() < end { usleep(500_000) }
        if !named.exists, !text.exists { print("TREE \(what)\n" + app.debugDescription); XCTFail("없음: \(what)") }
    }

    func testOpensWithoutServer() throws {
        continueAfterFailure = false
        try serve("up"); app.launch()
        let field = app.textFields.firstMatch
        need(field, "주소 칸"); field.tap(); field.typeText("http://localhost:8098"); app.buttons["열기"].firstMatch.tap()
        let word = app.webViews.secureTextFields.firstMatch
        need(word, "비밀번호 칸"); sleep(2); word.tap(); word.typeText("offline-check\n")
        seeGoal("로그인한 뒤의 목표"); sleep(20) // 화면을 저장해 둘 때까지
        app.terminate(); try serve("down")
        app.launch(); seeGoal("끊긴 채로 연 목표")
        XCTAssertFalse(app.staticTexts["GPS를 열지 못했어요"].exists)
        // 다시 이어지면 그대로 쓴다
        try serve("up"); app.terminate(); app.launch(); seeGoal("다시 이어진 뒤의 목표")
    }
}

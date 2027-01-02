import SwiftUI
import XCTest

final class LogicTests: XCTestCase {
    private var store: Store!
    override func setUp() { store = Store(dir: FileManager.default.temporaryDirectory.appending(path: "gps-\(UUID().uuidString)")) }
    override func tearDown() { try? FileManager.default.removeItem(at: store.dir) }
    private let now = Day.date("2027-01-13")!
    private func state(_ ops: [Op] = [], on: String = "2027-01-13") -> GPSState { GPSState(feed: Sample.feed(on: now), fetchedOn: on, ops: ops) }

    func testOrigin() {
        XCTAssertEqual(Store.origin(" GPS.example.com/x "), "https://gps.example.com")
        XCTAssertEqual(Store.origin("https://a.com:443"), "https://a.com"); XCTAssertEqual(Store.origin("https://a.com:8443/"), "https://a.com:8443")
        XCTAssertEqual(Store.origin("http://localhost:8099"), "http://localhost:8099")
        for bad in ["http://a.com", "https://me:pw@a.com", "ftp://a.com", "", "https://"] { XCTAssertNil(Store.origin(bad), bad) }
    }
    func testCookieStaysHome() {
        store.setServer("https://a.com")
        XCTAssertTrue(store.sameOrigin(URL(string: "https://a.com/x"))); XCTAssertFalse(store.sameOrigin(URL(string: "https://a.com.evil.com/"))); XCTAssertFalse(store.sameOrigin(URL(string: "http://a.com/")))
    }
    func testRoutes() {
        for r in [Route.open("p1/b2"), .open(""), .add(type: "worry", today: false), .add(type: "plan", today: true)] { XCTAssertEqual(Route(r.url), r) }
        XCTAssertNil(Route(URL(string: "https://open/x")!)); XCTAssertNil(Route(URL(string: "gps://open/%22%3Balert(1)")!))
        XCTAssertEqual(Route(URL(string: "gps://add/zzz")!), .add(type: "plan", today: false))
    }
    func testPendingChangesShow() {
        let s = state([.status("p3", "done"), .create(type: "plan", title: "새 계획", link: "g1", date: "2027-01-13")])
        XCTAssertEqual(s.goal("g1")!.next.map(\.title), ["봄 10km 대회 나가기", "새 계획"])
        XCTAssertEqual(s.today("2027-01-13").last?.title, "새 계획"); XCTAssertTrue(s.days["2027-01-16"]!.contains { $0.id == "p3" && $0.done })
    }
    func testTheme() throws {
        // 고르지 않은 계정과 옛 서버의 답에는 theme 칸이 없다
        let plain = try JSONDecoder().decode(Feed.self, from: Data(#"{"goals":[]}"#.utf8)); XCTAssertNil(GPSState(feed: plain, fetchedOn: "").theme)
        let feed = try JSONDecoder().decode(Feed.self, from: Data(##"{"goals":[],"theme":{"accent":["#2f66a8","#7db0f5"],"on":["#ffffff","#1f1c17"]}}"##.utf8))
        var e = EnvironmentValues(); e.colorScheme = .light
        XCTAssertEqual(Ink.moss.resolve(in: e), Color(hex: 0x386f3b))
        e.theme = GPSState(feed: feed, fetchedOn: "").theme
        XCTAssertEqual(Ink.moss.resolve(in: e), Color(hex: 0x2f66a8)); XCTAssertEqual(Ink.onMoss.resolve(in: e), Color(hex: 0xffffff)); XCTAssertEqual(Ink.ink.resolve(in: e), Color(hex: 0x1f1c17))
        XCTAssertEqual(Color.button(nil), Color(hex: 0x386f3b)); XCTAssertEqual(Color.button(e.theme), Color(hex: 0x2f66a8))
        XCTAssertEqual(Color.button(.init(accent: ["#8293a3", "#aabbcc"], on: ["#1f1c17", "#1f1c17"])), Color(hex: 0x65727f))
        e.colorScheme = .dark
        XCTAssertEqual(Ink.moss.resolve(in: e), Color(hex: 0x7db0f5)); XCTAssertEqual(Ink.onMoss.resolve(in: e), Color(hex: 0x1f1c17))
    }
    func testNextDayUsesCalendar() {
        let t = state().today("2027-01-15")
        XCTAssertEqual(t.map(\.id), ["p6"]); XCTAssertEqual(state().goalNames(t[0]), "영어 회의에서 먼저 말하기")
    }
    func testQueue() {
        store.enqueue(.status("p", "done")); store.enqueue(.status("p", "todo")); store.enqueue(.status("q", "done"))
        XCTAssertEqual(store.ops().map(\.op), [.status("p", "todo"), .status("q", "done")])
        let start = Date(); store.markSent(store.ops()[0])
        store.dropSent(before: start); XCTAssertEqual(store.ops().count, 2, "받기 시작한 뒤에 보낸 것은 남아야 한다")
        store.dropSent(before: Date().addingTimeInterval(1)); XCTAssertEqual(store.ops().map(\.op), [.status("q", "done")])
    }
    func testQueueKeepsOrderWithinAMillisecond() {
        let all = (0..<200).map { Op.status("p\($0)", "done") }
        all.forEach(store.enqueue); XCTAssertEqual(store.ops().map(\.op), all)
    }
    func testOnlyOneSideSends() {
        store.enqueue(.status("p", "done")); let q = store.ops()[0], mine = store.claim(q)!
        XCTAssertNil(store.claim(q), "앱과 위젯이 함께 잡으면 안 된다"); XCTAssertTrue(store.isBusy())
        store.enqueue(.status("p", "todo")); XCTAssertEqual(store.ops().map(\.op), [.status("p", "done"), .status("p", "todo")], "보내는 중인 것 위에 새 것이 겹친다")
        try? FileManager.default.setAttributes([.modificationDate: Date().addingTimeInterval(-60)], ofItemAtPath: mine.file.path)
        XCTAssertFalse(store.isBusy(), "보내다 꺼진 것은 놓아준다"); XCTAssertNotNil(store.claim(store.ops()[0]))
    }
    func testSentCheckWaitsForItsPage() {
        store.enqueue(.check("pg1", "b2", true)); store.enqueue(.check("pg2", "x", true)); store.enqueue(.status("p", "done")); store.ops().forEach(store.markSent)
        let later = Date().addingTimeInterval(1)
        store.dropSent(before: later); XCTAssertEqual(store.ops().map(\.op), [.check("pg1", "b2", true), .check("pg2", "x", true)], "기본 데이터에는 페이지 내용이 없다")
        store.dropSent(before: later, page: "pg1"); XCTAssertEqual(store.ops().map(\.op), [.check("pg2", "x", true)])
    }
    func testServerChangeClears() {
        store.setServer("https://a.com"); store.setCookie("x"); store.enqueue(.status("p", "done")); store.setDraft("글")
        store.clear(); XCTAssertEqual(store.session?.cookie, "x"); XCTAssertTrue(store.ops().isEmpty)
        store.setServer("https://b.com"); XCTAssertNil(store.session?.cookie); XCTAssertNil(store.draft)
    }
    func testMonths() {
        XCTAssertEqual(Day.weeks(month: "2027-01").count, 6); XCTAssertEqual(Day.weeks(month: "2026-02").count, 4)
        XCTAssertEqual(Day.key(Day.weeks(month: "2027-01")[0][0]), "2026-12-27"); XCTAssertEqual(Day.key(Day.week(of: now)[0]), "2027-01-10")
    }
    func testNumbers() { XCTAssertEqual(PageView.numbers(Sample.page.lines!).compactMap { $0 }, ["1.", "2.", "•", "3."]) }
    func testUserKinds() throws {
        for (json, id) in [(#"{"goals":[],"user":7}"#, "7"), (#"{"goals":[],"user":"u1"}"#, "u1")] { XCTAssertEqual(try JSONDecoder().decode(Feed.self, from: Data(json.utf8)).user?.id, id) }
        XCTAssertNil(try JSONDecoder().decode(Feed.self, from: Data(#"{"goals":[]}"#.utf8)).user)
    }

    func testOwnerOfOldData() throws {
        XCTAssertNil(store.owner, "받아 둔 것이 없으면 주인도 없다")
        for (json, id) in [(#"{"goals":[]}"#, "owner"), (#"{"goals":[],"user":"u1"}"#, "u1")] { store.save("feed.json", try JSONDecoder().decode(Feed.self, from: Data(json.utf8))); XCTAssertEqual(store.owner, id) }
    }

    /// 가짜 서버가 떠 있을 때만: node android/mock/server.js 8099, TEST_RUNNER_GPS_MOCK=http://localhost:8099
    func testAgainstMockServer() async throws {
        guard let base = ProcessInfo.processInfo.environment["GPS_MOCK"] else { throw XCTSkip("가짜 서버 없음") }
        func tell(_ v: String) async throws { var r = URLRequest(url: URL(string: base + "/mock")!); r.httpMethod = "POST"; r.httpBody = Data(v.utf8); _ = try await URLSession.shared.data(for: r) }
        // 막 켠 시뮬레이터는 처음 얼마 동안 연결이 멈추곤 한다. 1초 간격으로 열 번 잇달아 바로 답할 때까지 기다린다.
        var quick = 0
        for _ in 0..<60 where quick < 10 {
            let at = Date(); var r = URLRequest(url: URL(string: base + "/mock")!); r.timeoutInterval = 8
            let ok = (try? await URLSession(configuration: .ephemeral).data(for: r)) != nil
            quick = ok && -at.timeIntervalSinceNow < 1 ? quick + 1 : 0; try await Task.sleep(for: .seconds(1))
        }
        XCTAssertEqual(quick, 10, "가짜 서버가 답하지 않는다")
        Net.patience = 60; store.setServer(base); let sync = Sync(store: store)
        var ok = await sync.refresh(); XCTAssertFalse(ok, "쿠키가 없으면 로그인이 필요하다")
        store.setCookie("mock")
        ok = await sync.refresh()
        XCTAssertTrue(ok)
        for _ in 0..<3 where store.state() == nil { await sync.refresh() } // 첫 받기도 멈출 수 있다. 앱처럼 다음에 다시 받는다.
        XCTAssertEqual(store.state()?.goals.count, 3); XCTAssertNotNil(Covers(store: store).image("/covers/run.jpg", 100))
        func plan(_ id: String) -> Item? { store.state()?.goals[0].plans.first { $0.id == id } }

        // 막 켠 시뮬레이터에서 첫 보내기가 멈추면 줄에 남는다. 앱처럼 다음에 다시 보낸다.
        for _ in 0..<3 where store.ops().first?.sent == nil { await sync.push(.status("p2", "done")) }
        XCTAssertNotNil(store.ops().first?.sent); await sync.refresh()
        XCTAssertTrue(store.ops().isEmpty); XCTAssertTrue(plan("p2")!.done)

        try await tell(#"{"down":true}"#)
        store.enqueue(.status("p3", "done")); await sync.refresh(); XCTAssertEqual(store.ops().count, 1); XCTAssertTrue(plan("p3")!.done, "끊겨도 체크는 보인다")
    
        try await tell(#"{"down":false}"#); await sync.refresh(); XCTAssertTrue(store.ops().isEmpty); XCTAssertTrue(plan("p3")!.done)

        try await tell(#"{"reject":true}"#)
        await sync.push(.status("p4", "done")); XCTAssertFalse(plan("p4")!.done, "거절되면 되돌린다")
        await sync.push(.create(type: "plan", title: "잃으면 안 되는 글")); XCTAssertEqual(store.draft, "잃으면 안 되는 글")
        try await tell(#"{"reject":false}"#)

        await sync.page("pg1"); XCTAssertEqual(store.page("pg1")?.title, "대회 준비물")
        await sync.push(.check("pg1", "b2", true)); XCTAssertEqual(store.pendingChecks("pg1"), ["b2": true])
        await sync.refresh(); XCTAssertEqual(store.pendingChecks("pg1"), ["b2": true], "페이지를 다시 받기 전에는 체크가 남아 있다")
        await Sync(store: store).page("pg1"); XCTAssertEqual(store.pendingChecks("pg1"), [:]); XCTAssertEqual(store.page("pg1")?.lines?.first { $0.block == "b2" }?.checked, true)

        // 앱에서 고치면, 방금 받은 페이지라도 새로 받는다
        func pages() async throws -> Int { let (d, _) = try await URLSession.shared.data(from: URL(string: base + "/mock")!); return ((try JSONSerialization.jsonObject(with: d) as! [String: Any])["log"] as! [String]).filter { $0.contains("/page/") }.count }
        let app = Sync(store: store); try await tell(#"{"clear":true}"#)
        await app.refresh(); await app.page("pg1", gap: 0); await app.page("pg1", gap: 120); var asked = try await pages(); XCTAssertEqual(asked, 1)
        try await tell(#"{"bump":true}"#); await app.refresh(); await app.page("pg1", gap: 120); asked = try await pages(); XCTAssertEqual(asked, 2)

        // 그림 한 장을 놓쳤으면 내용이 그대로여도 다시 받는다
        try FileManager.default.removeItem(at: Covers(store: store).file("/covers/run.jpg")); await sync.refresh(); XCTAssertNotNil(Covers(store: store).image("/covers/run.jpg", 100))

        // 앱과 위젯이 같은 줄을 동시에 비워도 한 번씩만, 적은 순서대로 간다
        func quicks() async throws -> Int { let (d, _) = try await URLSession.shared.data(from: URL(string: base + "/mock")!); return ((try JSONSerialization.jsonObject(with: d) as! [String: Any])["log"] as! [String]).filter { $0.contains("/api/quick") }.count }
        try await tell(#"{"clear":true,"delay":300}"#); let other = Sync(store: store)
        store.enqueue(.status("p6", "done")); async let a = sync.refresh(); try await Task.sleep(for: .milliseconds(100))
        await other.push(.status("p6", "todo")); _ = await a
        await sync.refresh(); let sends = try await quicks(); XCTAssertEqual(sends, 2)
        XCTAssertTrue(store.ops().isEmpty); XCTAssertEqual(store.state()?.goals[1].plans.first { $0.id == "p6" }?.done, false, "마지막에 누른 것이 남는다")

        // 한꺼번에 불러도 서로 기다리다 멈추지 않는다
        try await tell(#"{"delay":20}"#)
        let all = Task { await withTaskGroup(of: Void.self) { g in for i in 0..<30 { g.addTask { if i % 3 == 0 { _ = await sync.refresh() } else { await sync.push(.status("p8", i % 2 == 0 ? "done" : "todo")) } } } }; return true }
        let late = Task { try await Task.sleep(for: .seconds(60)); all.cancel(); XCTFail("멈췄다") }
        _ = await all.value; late.cancel(); await sync.refresh(); XCTAssertTrue(store.ops().isEmpty)

        // 보내다 꺼진 옛 변경이 새 변경보다 늦게 가면 안 된다
        store.enqueue(.status("p7", "done")); let dead = store.claim(store.ops()[0])!
        try FileManager.default.setAttributes([.modificationDate: Date().addingTimeInterval(-60)], ofItemAtPath: dead.file.path)
        await sync.push(.status("p7", "todo")); await sync.refresh()
        XCTAssertTrue(store.ops().isEmpty); XCTAssertEqual(store.state()?.goals[1].plans.first { $0.id == "p7" }?.done, false)

        // 답을 기다리는 사이 서버를 바꾸면 옛 답도, 옛 서버의 로그아웃도 새 서버에 남지 않는다
        for signedOut in [false, true] {
            store.setServer(base); store.setCookie("mock"); try await tell(#"{"delay":1000,"signedOut":\#(signedOut)}"#)
            async let old = sync.refresh(); try await Task.sleep(for: .milliseconds(300))
            store.setServer("https://other.invalid"); store.setCookie("new"); _ = await old
            XCTAssertNil(store.feed); XCTAssertNil(store.meta); XCTAssertEqual(store.session?.cookie, "new")
        }
        try await tell(#"{"delay":0,"signedOut":false}"#); store.setServer(base); store.setCookie("mock"); await sync.refresh()
        try await tell(#"{"signedOut":true}"#); ok = await sync.refresh(); XCTAssertFalse(ok); XCTAssertNil(store.session?.cookie)
        try await tell(#"{"signedOut":false}"#)
    }
}

import Foundation
import WidgetKit

/// 서버와의 통신. 쿠키는 저장된 서버 주소로만 나가고, 어디에도 기록하지 않는다.
struct Net: Sendable {
    enum Failure: Error { case signedOut, otherUser, later }
    struct Reply: Sendable { var code: Int; var body: Data; var etag: String? }

    /// 리다이렉트는 따라가지 않는다. 쿠키가 다른 곳으로 새지 않게 한다.
    private final class Stay: NSObject, URLSessionTaskDelegate {
        func urlSession(_: URLSession, task: URLSessionTask, willPerformHTTPRedirection _: HTTPURLResponse, newRequest _: URLRequest) async -> URLRequest? { nil }
    }
    /// 바깥 그림은 https 안에서만 옮겨 간다.
    private final class Secure: NSObject, URLSessionTaskDelegate {
        func urlSession(_: URLSession, task: URLSessionTask, willPerformHTTPRedirection _: HTTPURLResponse, newRequest r: URLRequest) async -> URLRequest? { r.url?.scheme == "https" ? r : nil }
    }
    /// 막 켠 시뮬레이터는 느려서, 검사에서만 첫 요청 전에 늘린다
    nonisolated(unsafe) static var patience: TimeInterval = 8
    private static let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = patience; c.timeoutIntervalForResource = max(20, patience); c.httpShouldSetCookies = false; c.httpCookieAcceptPolicy = .never; c.urlCache = nil
        return URLSession(configuration: c)
    }()

    var store: Store
    /// `path`는 `/`로 시작하는 서버 안쪽 경로만 받는다.
    func call(_ path: String, body: Data? = nil, etag: String? = nil) async throws -> Reply {
        guard let s = store.session, path.hasPrefix("/"), !path.hasPrefix("//"), let u = URL(string: s.server + path), store.sameOrigin(u) else { throw Failure.later }
        guard let cookie = s.cookie else { throw Failure.signedOut }
        var r = URLRequest(url: u)
        r.setValue("gps=" + cookie, forHTTPHeaderField: "Cookie")
        // 이 기기에서 계정이 바뀌었으면 서버가 409로 거절한다. 이전 사람의 변경이 섞이지 않는다.
        if let user = store.feed?.user { r.setValue(user.id, forHTTPHeaderField: "X-GPS-User") }
        if let etag { r.setValue(etag, forHTTPHeaderField: "If-None-Match") }
        if let body { r.httpMethod = "POST"; r.httpBody = body; r.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        let (d, res) = try await Net.session.data(for: r, delegate: Stay())
        // 기다리는 사이 서버를 바꿨으면 버린다. 옛 서버의 내용이나 로그아웃이 새 서버에 섞이지 않는다.
        guard let h = res as? HTTPURLResponse, store.session?.server == s.server else { throw Failure.later }
        if h.statusCode == 401 { throw Failure.signedOut }
        if h.statusCode == 409 { throw Failure.otherUser }
        return Reply(code: h.statusCode, body: d, etag: h.value(forHTTPHeaderField: "ETag"))
    }
    static func image(_ u: URL) async -> Data? {
        guard u.scheme == "https", let (d, r) = try? await session.data(for: URLRequest(url: u), delegate: Secure()), (r as? HTTPURLResponse)?.statusCode == 200, d.count < 20 << 20 else { return nil }
        return d
    }
}

/// 보내기와 받기를 한 줄로 세운다. 보내기가 끝난 뒤에 받으므로 늦게 온 옛 응답이 새 체크를 덮지 않는다.
actor Sync {
    static let shared = Sync(store: .shared)
    let store: Store
    private var running: Task<Bool, Never>?
    private var sending: Task<Void, Error>?
    private var touched = Date.distantPast
    init(store: Store) { self.store = store }

    /// 로그인이 풀렸으면 false. 이미 받고 있으면 끝난 뒤에 다시 받아, 그 사이에 바뀐 것을 놓치지 않는다.
    @discardableResult func refresh() async -> Bool {
        while let running { _ = await running.value }
        return await start()
    }

    /// 위젯이 그리기 전에 부른다. 여러 위젯이 한꺼번에 불러도 한 번만 받고,
    /// 방금 위젯을 눌렀거나 `gap`초 안에 받았으면 저장된 것으로 바로 그린다.
    func refreshIfOld(gap: TimeInterval) async {
        if touched.timeIntervalSinceNow > -15 { return }
        if let running { _ = await running.value; return }
        if let m = store.meta, m.on == Day.key(Date()), abs(m.at.timeIntervalSinceNow) < gap, !store.ops().contains(where: { $0.sent == nil }) { return }
        await start()
    }
    @discardableResult private func start() async -> Bool {
        // 비우는 일은 작업이 끝나기 전에 스스로 한다. 밖에서 비우면, 먼저 깨어난 쪽이 끝난 작업을 쉬지 않고 다시 기다려 멈춘다.
        let t = Task { defer { running = nil }; return await run() }
        running = t
        return await t.value
    }
    private func run() async -> Bool {
        do { try await flush(); try await fetch(); return true }
        catch Net.Failure.signedOut { store.setCookie(nil); return false }
        catch Net.Failure.otherUser { store.clear(); try? await fetch(); return true }
        catch { return true }
    }

    /// 위젯에서 누른 것. 먼저 쌓아 두고 보낸다. 연결이 없으면 남아 있다가 다음에 나간다.
    func push(_ op: Op) async {
        store.enqueue(op); touched = Date()
        do { try await flush() } catch Net.Failure.signedOut { store.setCookie(nil) } catch Net.Failure.otherUser { store.clear() } catch {}
        touched = Date()
    }
    func touch() { touched = Date() }

    private func flush() async throws {
        while let sending { _ = try? await sending.value }
        let t = Task { defer { sending = nil }; try await send() }
        sending = t
        try await t.value
    }
    private func send() async throws {
        let net = Net(store: store)
        while true {
            // 앱과 위젯은 다른 프로세스다. 옛 변경이 새 변경보다 늦게 닿지 않게, 다른 쪽이 보내는 중이면 끝나기를 기다린다.
            let limit = Date().addingTimeInterval(10)
            while store.isBusy() { if Date() > limit { throw Net.Failure.later }; try await Task.sleep(for: .milliseconds(100)) }
            // 기다리는 사이 다른 쪽이 보냈거나, 보내다 만 옛 변경이 돌아왔을 수 있으므로 매번 맨 앞부터 다시 본다
            guard let next = store.ops().first(where: { $0.sent == nil }) else { return }
            guard let q = store.claim(next) else { if FileManager.default.fileExists(atPath: next.file.path) { throw Net.Failure.later }; continue }
            var done = false; defer { if !done { store.release(q) } }
            var r = try await net.call("/api/quick", body: JSONEncoder().encode(q.op))
            if (400..<500).contains(r.code), ![408, 429].contains(r.code), q.op.link != nil { // 연결할 목표가 사라졌으면 글만이라도 남긴다
                var o = q.op; o.link = nil; r = try await net.call("/api/quick", body: JSONEncoder().encode(o))
            }
            switch r.code {
            case 200..<300: done = true; store.markSent(q)
            case 408, 429, 300..<400, 500...: throw Net.Failure.later
            default: // 서버가 거절했다. 체크는 되돌리고, 새로 쓴 글은 잃지 않게 빠른 추가에 남긴다.
                if q.op.op == .create { store.setDraft([store.draft, q.op.title, q.op.body].compactMap { $0 }.joined(separator: "\n")) }
                done = true; store.drop(q)
            }
        }
    }

    private func fetch() async throws {
        let net = Net(store: store), on = Day.key(Date()), start = Date(), meta = store.meta
        let r = try await net.call("/api/widget?on=\(on)", etag: meta?.on == on && store.feed != nil ? meta?.etag : nil)
        switch r.code {
        case 200:
            _ = try JSONDecoder().decode(Feed.self, from: r.body) // 모양이 다르면 저장하지 않는다
            store.write("feed.json", r.body); store.save("meta.json", Store.Meta(on: on, etag: r.etag, at: start)); store.agePages()
        case 304: store.save("meta.json", Store.Meta(on: on, etag: meta?.etag, at: start))
        default: throw Net.Failure.later
        }
        store.dropSent(before: start)
        if let m = store.look(at: Date()).month { await month(m) }
        // 지난번에 받지 못한 그림도 여기서 다시 받으므로, 내용이 그대로(304)여도 부른다
        if let s = store.state() { await Covers(store: store).fetch(s.goals.compactMap(\.cover) + (s.favorites + s.recent).compactMap(\.cover)) }
    }

    /// 넘겨 본 달. 이번 달은 기본 데이터에 들어 있다.
    func month(_ key: String) async {
        let rev = store.feed?.rev ?? 0
        guard key != Day.month(Date()), store.month(key)?.rev != rev, let r = try? await Net(store: store).call("/api/widget?on=\(key)-01"), r.code == 200, let f = try? JSONDecoder().decode(Feed.self, from: r.body) else { return }
        store.save("month-\(key).json", Store.Month(rev: rev, days: f.days ?? [:]))
    }
    /// 고정한 페이지
    func page(_ id: String, gap: TimeInterval = 0) async {
        let file = store.url(Store.pageFile(id)), at = (try? file.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate
        if let at, touched.timeIntervalSinceNow > -15 || at.timeIntervalSinceNow > -gap { return }
        let start = Date()
        guard let p = id.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(.init(charactersIn: "-_"))), let r = try? await Net(store: store).call("/api/widget/page/" + p) else { return }
        if r.code == 200, (try? JSONDecoder().decode(PageFeed.self, from: r.body)) != nil { store.write(Store.pageFile(id), r.body); store.dropSent(before: start, page: id) } else if r.code == 404 { store.remove(Store.pageFile(id)) }
    }
}

enum Widgets {
    static func reload() { WidgetCenter.shared.reloadAllTimelines() }
}

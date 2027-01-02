import Foundation

/// 앱과 위젯이 함께 쓰는 저장소. 위젯은 여기만 보고 그린다.
///
/// 앱과 위젯은 서로 다른 프로세스라서, 잠금 대신 파일 하나를 통째로 바꿔 쓰는 방식만 쓴다.
/// 보낼 변경은 하나가 파일 하나다.
struct Store: Sendable {
    static let group = Bundle.main.object(forInfoDictionaryKey: "GPSGroup") as? String ?? ""
    static let shared: Store = {
        let fm = FileManager.default
        let root = (group.isEmpty ? nil : fm.containerURL(forSecurityApplicationGroupIdentifier: group)) ?? fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return Store(dir: root.appending(path: "GPS", directoryHint: .isDirectory))
    }()

    let dir: URL
    init(dir: URL) {
        self.dir = dir
        for d in [dir, dir.appending(path: "queue"), dir.appending(path: "covers")] { try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true) }
        // 로그인 쿠키가 들어 있으므로 백업에 넣지 않는다
        var u = dir; var v = URLResourceValues(); v.isExcludedFromBackup = true; try? u.setResourceValues(v)
    }

    // MARK: 파일
    func url(_ name: String) -> URL { dir.appending(path: name) }
    func read<T: Decodable>(_ name: String, _: T.Type = T.self) -> T? { (try? Data(contentsOf: url(name))).flatMap { try? JSONDecoder().decode(T.self, from: $0) } }
    func write(_ name: String, _ data: Data) {
        #if os(iOS)
        try? data.write(to: url(name), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        #else
        try? data.write(to: url(name), options: .atomic)
        #endif
    }
    func save<T: Encodable>(_ name: String, _ v: T) { if let d = try? JSONEncoder().encode(v) { write(name, d) } }
    func remove(_ name: String) { try? FileManager.default.removeItem(at: url(name)) }

    // MARK: 서버와 로그인
    struct Session: Codable, Equatable { var server: String; var cookie: String? }
    var session: Session? { read("session.json") }
    var server: URL? { session.flatMap { URL(string: $0.server) } }

    /// 입력한 주소를 `https://host[:port]` 모양으로 정리한다. 쓸 수 없는 주소면 nil.
    static func origin(_ text: String) -> String? {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let u = URLComponents(string: t.contains("://") ? t : "https://" + t), let scheme = u.scheme?.lowercased(), let host = u.host?.lowercased(), !host.isEmpty, u.user == nil, u.password == nil else { return nil }
        guard host.range(of: #"^([a-z0-9.\-]+|\[[0-9a-f:]+\])$"#, options: .regularExpression) != nil else { return nil }
        let local = host == "localhost" || host == "127.0.0.1"
        guard scheme == "https" || (scheme == "http" && local) else { return nil }
        let port = u.port.flatMap { $0 == (scheme == "https" ? 443 : 80) ? nil : ":\($0)" } ?? ""
        return "\(scheme)://\(host)\(port)"
    }
    func sameOrigin(_ u: URL?) -> Bool { guard let s = session?.server, let u, u.host() != nil else { return false }; return Store.origin(u.absoluteString) == s }

    func setServer(_ origin: String) {
        guard origin != session?.server else { return }
        clear() // 다른 서버의 내용과 섞이지 않게
        save("session.json", Session(server: origin))
    }
    /// 로그인 정보만 남기고 받아 둔 내용과 보낼 변경을 비운다.
    func clear() {
        let keep = session
        for f in (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? [] { try? FileManager.default.removeItem(at: f) }
        for d in ["queue", "covers"] { try? FileManager.default.createDirectory(at: url(d), withIntermediateDirectories: true) }
        if let keep { save("session.json", keep) }
    }
    /// 바뀌었으면 true
    @discardableResult func setCookie(_ cookie: String?) -> Bool {
        guard var s = session, s.cookie != cookie else { return false }
        s.cookie = cookie; save("session.json", s); return true
    }

    // MARK: 받아 둔 데이터
    struct Meta: Codable { var on: String; var etag: String?; var at: Date }
    struct Month: Codable { var rev: Int; var days: [String: [Feed.Entry]] }
    var meta: Meta? { read("meta.json") }
    var feed: Feed? { read("feed.json") }
    /// 받아 둔 내용의 주인. 계정이 생기기 전에 받은 것은 서버의 처음 계정("owner") 것이다.
    var owner: String? { feed.map { $0.user?.id ?? "owner" } }
    func page(_ id: String) -> PageFeed? { read(Store.pageFile(id)) }
    static func pageFile(_ id: String) -> String { "page-" + id.filter { $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" } + ".json" }
    /// 서버의 내용이 바뀌었으니 받아 둔 페이지도 다음에 그릴 때 새로 받게 한다.
    func agePages() {
        for f in (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? [] where f.lastPathComponent.hasPrefix("page-") {
            try? FileManager.default.setAttributes([.modificationDate: Date(timeIntervalSince1970: 0)], ofItemAtPath: f.path)
        }
    }
    func month(_ key: String) -> Month? { read("month-\(key).json") }

    func state() -> GPSState? {
        guard let feed, let meta else { return nil }
        let seen = [look(at: Date()).month].compactMap { $0 }.compactMap { month($0)?.days }
        return GPSState(feed: feed, fetchedOn: meta.on, months: seen, ops: ops().map(\.op))
    }

    // MARK: 보낼 변경
    /// 파일 이름 끝이 상태다: json 보낼 것, busy 보내는 중, sent 보낸 것
    struct Queued { var file: URL; var op: Op; var sent: Date? }
    /// 적은 순서대로. 보낸 것은 새 데이터를 받을 때까지 겹쳐 그리려고 남겨 둔다.
    func ops() -> [Queued] {
        let files = (try? FileManager.default.contentsOfDirectory(at: url("queue"), includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
        return files.filter { ["json", "busy", "sent"].contains($0.pathExtension) }.sorted { $0.lastPathComponent < $1.lastPathComponent }.compactMap { f in
            guard let d = try? Data(contentsOf: f), let op = try? JSONDecoder().decode(Op.self, from: d) else { return nil }
            return Queued(file: f, op: op, sent: f.pathExtension == "sent" ? (try? f.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast : nil)
        }
    }
    func enqueue(_ op: Op) {
        let old = ops(), last = old.last.flatMap { Int($0.file.lastPathComponent.prefix(15)) } ?? 0
        for q in old where op.replaces(q.op) && q.file.pathExtension != "busy" { try? FileManager.default.removeItem(at: q.file) }
        // 같은 밀리초에 적어도 순서가 지켜지게 마지막 것보다 늘 크게 한다. UUID는 앱과 위젯이 동시에 적을 때 이름이 겹치지 않게 한다.
        save(String(format: "queue/%015ld-%@.json", max(Int(Date().timeIntervalSince1970 * 1000), last + 1), String(UUID().uuidString.prefix(8))), op)
    }
    /// 앱과 위젯 가운데 하나만 보내게 한다. 이름 바꾸기는 한쪽만 성공한다.
    /// 파일 잠금은 쓰지 않는다. 잠근 채 앱이 멈추면 iOS가 앱을 끝낸다.
    func claim(_ q: Queued) -> Queued? {
        var r = q; r.file = q.file.deletingPathExtension().appendingPathExtension("busy")
        try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: q.file.path)
        return (try? FileManager.default.moveItem(at: q.file, to: r.file)) == nil ? nil : r
    }
    /// 보내지 못했으면 다음에 다시 보낸다.
    func release(_ q: Queued) { try? FileManager.default.moveItem(at: q.file, to: q.file.deletingPathExtension().appendingPathExtension("json")) }
    /// 다른 쪽이 보내는 중이면 true. 보내다 꺼진 것은 요청 제한 시간(20초)이 지나면 다시 보낼 것으로 되돌린다.
    func isBusy() -> Bool {
        var busy = false
        for q in ops() where q.file.pathExtension == "busy" {
            let at = (try? FileManager.default.attributesOfItem(atPath: q.file.path))?[.modificationDate] as? Date
            if let at, at.timeIntervalSinceNow < -30 { release(q) } else if at != nil { busy = true }
        }
        return busy
    }
    func markSent(_ q: Queued) {
        let to = q.file.deletingPathExtension().appendingPathExtension("sent")
        // 보내는 사이에 서버를 바꿔 지워졌으면 그대로 둔다
        guard (try? FileManager.default.moveItem(at: q.file, to: to)) != nil else { return }
        try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: to.path)
    }
    func drop(_ q: Queued) { try? FileManager.default.removeItem(at: q.file) }
    /// 이 시각보다 먼저 보낸 변경은 그 뒤에 받은 데이터에 들어 있으니 겹쳐 그릴 필요가 없다.
    /// 페이지 안의 체크는 기본 데이터에 없으므로, 그 페이지를 새로 받았을 때만 지운다.
    func dropSent(before t: Date, page: String? = nil) {
        for q in ops() { if let s = q.sent, s < t, q.op.op == .check ? q.op.id == page : page == nil { drop(q) } }
    }
    func pendingChecks(_ page: String) -> [String: Bool] {
        ops().reduce(into: [:]) { if $1.op.op == .check, $1.op.id == page, let b = $1.op.block { $0[b] = $1.op.checked } }
    }

    // MARK: 위젯에서 넘겨 본 것
    /// 넘겨 본 달과 고른 날은 그날에만 기억하고, 다음 날에는 오늘로 돌아온다.
    struct Look: Codable, Equatable { var on: String; var month: String?; var day: String?; var weekDay: String? }
    func look(at d: Date) -> Look { let on = Day.key(d); let l: Look? = read("look.json"); return l?.on == on ? l! : Look(on: on) }
    func setLook(_ f: (inout Look) -> Void) { var l = look(at: Date()); f(&l); save("look.json", l) }
    /// 다음 목표, 다음 고민 단추를 누른 횟수
    func turns(_ what: String) -> Int { (read("turns.json") as [String: Int]?)?[what] ?? 0 }
    func turn(_ what: String) { var t: [String: Int] = read("turns.json") ?? [:]; t[what, default: 0] += 1; save("turns.json", t) }
    /// 방금 마친 계획. 다음 단계 위젯에서 2분 동안 되돌릴 수 있다.
    struct Undo: Codable { var id: String; var at: Date }
    func undo(at d: Date) -> String? { (read("undo.json") as Undo?).flatMap { d.timeIntervalSince($0.at) < 120 ? $0.id : nil } }

    /// 쓰다 만 글, 그리고 서버가 받지 않은 글. 빠른 추가를 열면 이어서 쓴다.
    var draft: String? { (try? String(contentsOf: url("draft.txt"), encoding: .utf8)).flatMap { $0.isEmpty ? nil : $0 } }
    func setDraft(_ t: String?) { if let t, !t.isEmpty { write("draft.txt", Data(t.utf8)) } else { remove("draft.txt") } }
}
